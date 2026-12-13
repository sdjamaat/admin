const { test } = require("node:test")
const assert = require("node:assert/strict")
const accounts = require("../lib/accounts.js")

// Minimal in-memory stand-ins for the Firestore and Auth calls accounts.ts makes.
function fakeDb(initial = {}) {
  const store = JSON.parse(JSON.stringify(initial))
  const setPath = (obj, path, value) => {
    const keys = path.split(".")
    let cur = obj
    for (const k of keys.slice(0, -1)) cur = cur[k] = cur[k] || {}
    cur[keys.at(-1)] = value
  }
  const ref = (col, id) => ({
    get: async () => ({ data: () => (store[col]?.[id] ? JSON.parse(JSON.stringify(store[col][id])) : undefined) }),
    set: async data => { (store[col] = store[col] || {})[id] = data },
    update: async changes => {
      if (!store[col]?.[id]) throw new Error(`no doc ${col}/${id}`)
      for (const [k, v] of Object.entries(changes)) setPath(store[col][id], k, v)
    },
    delete: async () => { if (store[col]) delete store[col][id] },
  })
  return {
    store,
    collection: col => ({ doc: id => ref(col, id) }),
    batch() {
      const ops = []
      return {
        update: (r, c) => ops.push(() => r.update(c)),
        delete: r => ops.push(() => r.delete()),
        commit: async () => { for (const op of ops) await op() },
      }
    },
  }
}

function fakeAuth(users = {}) {
  const state = { users: { ...users }, next: 1 }
  const notFound = () => Object.assign(new Error("not found"), { code: "auth/user-not-found" })
  return {
    state,
    createUser: async ({ email }) => {
      if (Object.values(state.users).some(u => u.email === email)) {
        throw Object.assign(new Error("dup"), { code: "auth/email-already-exists" })
      }
      const uid = `new${state.next++}`
      state.users[uid] = { email }
      return { uid }
    },
    updateUser: async (uid, { email }) => {
      if (!state.users[uid]) throw notFound()
      if (Object.entries(state.users).some(([id, u]) => id !== uid && u.email === email)) {
        throw Object.assign(new Error("dup"), { code: "auth/email-already-exists" })
      }
      state.users[uid].email = email
    },
    deleteUser: async uid => {
      if (!state.users[uid]) throw notFound()
      delete state.users[uid]
    },
  }
}

const ADMINS = {
  boss: { uid: "boss", permissions: { manage_user_accounts: true, manage_admin_accounts: true } },
  helper: { uid: "helper", permissions: { manage_user_accounts: true, manage_admin_accounts: false } },
  nobody: { uid: "nobody", permissions: { manage_user_accounts: false, manage_admin_accounts: false } },
}

const family = () => ({
  familyid: "fam1",
  displayname: "Ali Family (Hasan)",
  head: { uid: "head", firstname: "Hasan", lastname: "Ali", email: "h@x.com", its: 11111111, yob: "1970" },
  members: [
    { uid: "kid", firstname: "Zahra", lastname: "Ali", its: 22222222, yob: "2000" },
    { uid: null, firstname: "Member 3", lastname: "", its: null, yob: null },
  ],
})

const seed = () => ({
  admins: ADMINS,
  users: {
    head: { uid: "head", familyid: "fam1", familyhead: true, firstname: "Hasan", lastname: "Ali", email: "h@x.com", its: 11111111, phone: 6195550100, yob: "1970", title: "None" },
    kid: { uid: "kid", familyid: "fam1", familyhead: false, firstname: "Zahra", lastname: "Ali", email: "z@x.com", its: 22222222, phone: 6195550101, yob: "2000" },
  },
  families: { fam1: family() },
})

const authUsers = () => ({ head: { email: "h@x.com" }, kid: { email: "z@x.com" }, boss: { email: "b@x.com" }, helper: { email: "e@x.com" } })

const edit = (over = {}) => ({ uid: "kid", firstname: "Zahra", lastname: "Ali-Khan", email: "z@x.com", phone: "(619) 555-0199", its: "22222222", yob: "2001", ...over })

test("validateUserUpdate normalizes and rejects bad input", () => {
  const v = accounts.validateUserUpdate(edit({ email: " Z@X.com ", firstname: " Zahra " }))
  assert.deepEqual(v, { firstname: "Zahra", lastname: "Ali-Khan", email: "z@x.com", phone: 6195550199, its: 22222222, yob: "2001" })
  assert.throws(() => accounts.validateUserUpdate(edit({ email: "nope" })), /valid email/)
  assert.throws(() => accounts.validateUserUpdate(edit({ its: "12ab" })), /ITS/)
  assert.throws(() => accounts.validateUserUpdate(edit({ yob: "1850" })), /year of birth/)
  assert.throws(() => accounts.validateUserUpdate(edit({ lastname: "  " })), /last name/)
})

test("validateNewAdmin requires a long enough password", () => {
  assert.throws(() => accounts.validateNewAdmin({ name: "A", email: "a@x.com", password: "short" }), /at least 8/)
  assert.equal(accounts.validateNewAdmin({ name: "A", email: "A@x.com", password: "longenough" }).email, "a@x.com")
})

test("callers without the permission are refused", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await assert.rejects(accounts.updateUserAccount(db, auth, "nobody", edit()), /permission/)
  await assert.rejects(accounts.deleteUserAccount(db, auth, undefined, { uid: "kid" }), /log in/)
  await assert.rejects(accounts.createAdminAccount(db, auth, "helper", { name: "N", email: "n@x.com", password: "password1" }), /permission/)
  await assert.rejects(accounts.deleteAdminAccount(db, auth, "helper", { uid: "boss" }), /permission/)
  assert.ok(db.store.users.kid)
})

test("editing a member updates the user, the login email and the family slot", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await accounts.updateUserAccount(db, auth, "helper", edit({ email: "zahra@x.com" }))
  const user = db.store.users.kid
  assert.equal(user.lastname, "Ali-Khan")
  assert.equal(user.email, "zahra@x.com")
  assert.equal(user.phone, 6195550199)
  assert.equal(user.familyhead, false, "fields not in the form are kept")
  assert.equal(auth.state.users.kid.email, "zahra@x.com")
  assert.equal(db.store.families.fam1.members[0].lastname, "Ali-Khan")
  assert.equal(db.store.families.fam1.members[0].yob, "2001")
  assert.equal(db.store.families.fam1.members[1].firstname, "Member 3")
})

test("editing a head of family updates the family's head and display name", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await accounts.updateUserAccount(db, auth, "helper", edit({ uid: "head", firstname: "Hasnain", lastname: "Ali", email: "h@x.com", its: 11111111, yob: "1970" }))
  assert.equal(db.store.families.fam1.head.firstname, "Hasnain")
  assert.equal(db.store.families.fam1.displayname, "Ali Family (Hasnain)")
  assert.equal(db.store.users.head.title, "None")
})

test("an email already used by another login is refused and nothing changes", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await assert.rejects(accounts.updateUserAccount(db, auth, "helper", edit({ email: "h@x.com" })), /already used/)
  assert.equal(db.store.users.kid.lastname, "Ali")
})

test("deleting a member removes the account and unlinks the family slot", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await accounts.deleteUserAccount(db, auth, "helper", { uid: "kid" })
  assert.equal(db.store.users.kid, undefined)
  assert.equal(auth.state.users.kid, undefined)
  assert.equal(db.store.families.fam1.members[0].uid, null)
  assert.equal(db.store.families.fam1.members[0].firstname, "Zahra")
})

test("a head of family cannot be deleted while other members are registered", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await assert.rejects(accounts.deleteUserAccount(db, auth, "helper", { uid: "head" }), /Delete those accounts first/)
  assert.ok(db.store.users.head)
  assert.ok(auth.state.users.head)
})

test("deleting the last registered head removes the family too", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await accounts.deleteUserAccount(db, auth, "helper", { uid: "kid" })
  await accounts.deleteUserAccount(db, auth, "helper", { uid: "head" })
  assert.equal(db.store.families.fam1, undefined)
  assert.equal(db.store.users.head, undefined)
})

test("deleting an account whose login is already gone still removes the record", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth({})
  await accounts.deleteUserAccount(db, auth, "helper", { uid: "kid" })
  assert.equal(db.store.users.kid, undefined)
})

test("creating an admin makes a login and an admin record with default permissions", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  const { uid } = await accounts.createAdminAccount(db, auth, "boss", { name: " New Admin ", email: "New@x.com", password: "password1" })
  assert.equal(auth.state.users[uid].email, "new@x.com")
  assert.deepEqual(db.store.admins[uid], {
    uid, email: "new@x.com", name: "New Admin", admin: true,
    permissions: { manage_user_accounts: true, manage_admin_accounts: false, fmb: false, manage_links: false },
  })
  await assert.rejects(accounts.createAdminAccount(db, auth, "boss", { name: "Again", email: "new@x.com", password: "password1" }), /already used/)
})

test("admins cannot delete themselves; others can be deleted", async () => {
  const db = fakeDb(seed())
  const auth = fakeAuth(authUsers())
  await assert.rejects(accounts.deleteAdminAccount(db, auth, "boss", { uid: "boss" }), /your own account/)
  await accounts.deleteAdminAccount(db, auth, "boss", { uid: "helper" })
  assert.equal(db.store.admins.helper, undefined)
  assert.equal(auth.state.users.helper, undefined)
})
