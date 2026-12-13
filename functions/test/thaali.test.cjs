const { test } = require("node:test")
const assert = require("node:assert/strict")
const thaali = require("../lib/thaali.js")

// Minimal in-memory stand-ins for the Firestore and Auth calls thaali.ts makes.
function fakeDb(store) {
  return {
    collection: col => ({
      doc: id => ({ get: async () => ({ data: () => store[col]?.[id] }) }),
    }),
  }
}

function fakeAuth(uids) {
  const users = Object.fromEntries(uids.map(uid => [uid, { disabled: false }]))
  return {
    users,
    updateUser: async (uid, changes) => {
      if (!users[uid]) throw Object.assign(new Error("not found"), { code: "auth/user-not-found" })
      Object.assign(users[uid], changes)
    },
  }
}

const seed = () => ({
  users: {
    head: { uid: "head", familyid: "fam1", email: "H@x.com" },
    kid: { uid: "kid", familyid: "fam1", email: "z@x.com" },
    loner: { uid: "loner", email: "l@x.com" },
  },
  families: { fam1: { head: { uid: "head", email: "h@x.com" } } },
})

const signedIn = (uid, email) => ({ uid, token: { email } })

test("thaali emails need a signed-in caller", async () => {
  const db = fakeDb(seed())
  await assert.rejects(thaali.thaaliRecipients(db, undefined, ["victim@evil.com"]), /log in/)
  await assert.rejects(thaali.thaaliRecipients(db, {}, []), /log in/)
})

test("thaali emails go to the caller and their family head by default", async () => {
  const db = fakeDb(seed())
  assert.deepEqual(await thaali.thaaliRecipients(db, signedIn("kid", "z@x.com"), undefined), ["z@x.com", "h@x.com"])
  assert.deepEqual(await thaali.thaaliRecipients(db, signedIn("head", "h@x.com"), []), ["h@x.com"])
  assert.deepEqual(await thaali.thaaliRecipients(db, signedIn("loner", "l@x.com"), undefined), ["l@x.com"])
})

test("the website's current userEmails lists still work", async () => {
  const db = fakeDb(seed())
  // Submission: [own email, head email]; resend: [own email].
  assert.deepEqual(await thaali.thaaliRecipients(db, signedIn("kid", "z@x.com"), ["z@x.com", "h@x.com"]), ["z@x.com", "h@x.com"])
  assert.deepEqual(await thaali.thaaliRecipients(db, signedIn("kid", "z@x.com"), [" Z@X.com "]), ["z@x.com"])
})

test("thaali emails never go to addresses outside the caller's family", async () => {
  const db = fakeDb(seed())
  const kid = signedIn("kid", "z@x.com")
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["victim@evil.com"]), /own or your family head/)
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["z@x.com", "victim@evil.com"]), /own or your family head/)
  await assert.rejects(thaali.thaaliRecipients(db, signedIn("loner", "l@x.com"), ["h@x.com"]), /own or your family head/)
})

test("a signed-in caller with no member record cannot send", async () => {
  const db = fakeDb(seed())
  await assert.rejects(thaali.thaaliRecipients(db, signedIn("stranger", "s@x.com"), undefined), /No member record/)
})

test("disableOwnAccount only disables the caller", async () => {
  const auth = fakeAuth(["head", "kid"])
  await assert.rejects(thaali.disableOwnAccount(auth, undefined), /log in/)
  assert.equal(auth.users.head.disabled, false)
  await thaali.disableOwnAccount(auth, "kid")
  assert.equal(auth.users.kid.disabled, true)
  assert.equal(auth.users.head.disabled, false)
})
