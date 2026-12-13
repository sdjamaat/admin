const { test } = require("node:test")
const assert = require("node:assert/strict")
const thaali = require("../lib/thaali.js")

// Minimal in-memory stand-ins for the Firestore and Auth calls thaali.ts makes.
function fakeDb(store) {
  return {
    store,
    collection: col => ({
      doc: id => ({ col, id, get: async () => ({ data: () => store[col]?.[id] }) }),
    }),
    runTransaction: async callback => {
      const pending = []
      await callback({
        getAll: async (...refs) => refs.map(ref => ({ data: () => store[ref.col]?.[ref.id] })),
        set: (ref, value) => pending.push([ref, value]),
      })
      for (const [ref, value] of pending) (store[ref.col] = store[ref.col] || {})[ref.id] = value
    },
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

test("members can send the confirmation to any valid address", async () => {
  const db = fakeDb(seed())
  const kid = signedIn("kid", "z@x.com")
  assert.deepEqual(await thaali.thaaliRecipients(db, kid, [" Friend@Example.com "]), ["friend@example.com"])
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["not-an-email"]), /valid email/)
  await assert.rejects(thaali.thaaliRecipients(db, kid, [42]), /valid email/)
  const tooMany = Array.from({ length: thaali.MAX_RECIPIENTS_PER_CALL + 1 }, (_, i) => `p${i}@x.com`)
  await assert.rejects(thaali.thaaliRecipients(db, kid, tooMany), /at most/)
})

test("each member has a daily email allowance", async () => {
  const db = fakeDb(seed())
  const kid = signedIn("kid", "z@x.com")
  const now = Date.UTC(2026, 11, 13)
  for (let i = 0; i < thaali.MAX_EMAILS_PER_DAY; i++) {
    await thaali.thaaliRecipients(db, kid, [`p${i}@x.com`], now)
  }
  assert.equal(db.store.thaaliEmailQuotas.kid.count, thaali.MAX_EMAILS_PER_DAY)
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["one-more@x.com"], now), /Too many/)
  // Another member has their own allowance, and the caller's resets after a day.
  await thaali.thaaliRecipients(db, signedIn("head", "h@x.com"), undefined, now)
  await thaali.thaaliRecipients(db, kid, ["next-day@x.com"], now + 24 * 60 * 60 * 1000 + 1)
  assert.equal(db.store.thaaliEmailQuotas.kid.count, 1)
})

test("a call that goes over the allowance sends nothing", async () => {
  const db = fakeDb(seed())
  const kid = signedIn("kid", "z@x.com")
  const now = Date.UTC(2026, 11, 13)
  db.store.thaaliEmailQuotas = { kid: { count: thaali.MAX_EMAILS_PER_DAY - 1, resetAt: now + 1000 } }
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["a@x.com", "b@x.com"], now), /Too many/)
  assert.equal(db.store.thaaliEmailQuotas.kid.count, thaali.MAX_EMAILS_PER_DAY - 1)
  db.store.thaaliEmailQuotas.kid.count = "corrupt"
  await assert.rejects(thaali.thaaliRecipients(db, kid, ["a@x.com"], now), /Too many/)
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
