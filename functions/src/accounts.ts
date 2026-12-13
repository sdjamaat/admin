import { HttpsError } from "firebase-functions/v1/https"
import type { Auth } from "firebase-admin/auth"
import type { Firestore } from "firebase-admin/firestore"

/*
Account management for the admin panel (users and admins).
Everything here runs with the Admin SDK, so the caller's permission is checked
against their own document in "admins" before anything is changed.
*/

export type AdminPermission =
  | "manage_user_accounts"
  | "manage_admin_accounts"
  | "fmb"
  | "manage_links"

// Permissions a new admin starts with. They can be changed on the Admins tab.
export const DEFAULT_ADMIN_PERMISSIONS: Record<AdminPermission, boolean> = {
  manage_user_accounts: true,
  manage_admin_accounts: false,
  fmb: false,
  manage_links: false,
}

const PERMISSION_KEYS = Object.keys(DEFAULT_ADMIN_PERMISSIONS) as AdminPermission[]

// Keeps only known permissions; anything not set to true is false.
export function sanitizePermissions(input: any): Record<AdminPermission, boolean> {
  const out = {} as Record<AdminPermission, boolean>
  for (const key of PERMISSION_KEYS) out[key] = input?.[key] === true
  return out
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8

export function hasPermission(
  adminData: { permissions?: Record<string, unknown> } | undefined,
  permission: AdminPermission,
): boolean {
  return adminData?.permissions?.[permission] === true
}

/*
Returns the caller's admin document, or throws if they are signed out
or do not have the permission.
*/
export async function assertCaller(
  db: Firestore,
  callerUid: string | undefined,
  permission: AdminPermission,
) {
  if (!callerUid) {
    throw new HttpsError("unauthenticated", "Please log in again.")
  }
  const snap = await db.collection("admins").doc(callerUid).get()
  const data = snap.data()
  if (!hasPermission(data, permission)) {
    throw new HttpsError(
      "permission-denied",
      "You do not have permission to do this.",
    )
  }
  return { uid: callerUid, ...data }
}

const requireUid = (input: any): string => {
  const uid = input?.uid
  if (typeof uid !== "string" || !uid.trim()) {
    throw new HttpsError("invalid-argument", "Missing account id.")
  }
  return uid
}

const requireText = (value: unknown, label: string, max = 100): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new HttpsError("invalid-argument", `Enter a ${label}.`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw new HttpsError("invalid-argument", `The ${label} is too long.`)
  }
  return text
}

const requireEmail = (value: unknown): string => {
  const email = requireText(value, "email address", 254).toLowerCase()
  if (!EMAIL_RE.test(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.")
  }
  return email
}

// ITS and phone are stored as numbers by the website's registration form.
const requireNumber = (value: unknown, label: string, digits: [number, number]) => {
  const text = typeof value === "number" ? String(value) : String(value ?? "").replace(/[\s()+-]/g, "")
  if (!/^\d+$/.test(text) || text.length < digits[0] || text.length > digits[1]) {
    throw new HttpsError("invalid-argument", `Enter a valid ${label}.`)
  }
  return Number(text)
}

const requireYob = (value: unknown, now = new Date()): string => {
  const text = String(value ?? "").trim()
  const year = Number(text)
  if (!/^\d{4}$/.test(text) || year < 1900 || year > now.getFullYear()) {
    throw new HttpsError("invalid-argument", "Enter a valid year of birth.")
  }
  return text
}

export interface UserUpdate {
  firstname: string
  lastname: string
  email: string
  phone: number
  its: number
  yob: string
}

export function validateUserUpdate(input: any, now = new Date()): UserUpdate {
  return {
    firstname: requireText(input?.firstname, "first name"),
    lastname: requireText(input?.lastname, "last name"),
    email: requireEmail(input?.email),
    phone: requireNumber(input?.phone, "phone number", [7, 15]),
    its: requireNumber(input?.its, "ITS number", [5, 10]),
    yob: requireYob(input?.yob, now),
  }
}

export interface NewAdmin {
  name: string
  email: string
  password: string
}

export function validateNewAdmin(input: any): NewAdmin {
  const password = input?.password
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpsError(
      "invalid-argument",
      `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    )
  }
  return {
    name: requireText(input?.name, "name"),
    email: requireEmail(input?.email),
    password,
  }
}

/*
The changes to a family document that keep it in step with an edited user:
the head's copy of their details, or their slot in the members list.
Returns null when the family holds nothing about this user.
*/
export function familyChangesForUserUpdate(
  family: any,
  uid: string,
  update: UserUpdate,
): Record<string, unknown> | null {
  if (!family) return null
  if (family.head?.uid === uid) {
    return {
      "head.firstname": update.firstname,
      "head.lastname": update.lastname,
      "head.email": update.email,
      "head.its": update.its,
      "head.yob": update.yob,
      displayname: `${update.lastname} Family (${update.firstname})`,
    }
  }
  const members: any[] = Array.isArray(family.members) ? family.members : []
  const index = members.findIndex(m => m?.uid === uid)
  if (index === -1) return null
  const next = members.map(m => ({ ...m }))
  next[index] = {
    ...next[index],
    firstname: update.firstname,
    lastname: update.lastname,
    its: update.its,
    yob: update.yob,
  }
  return { members: next }
}

export type FamilyChangeOnDelete =
  | { kind: "none" }
  | { kind: "delete-family" }
  | { kind: "update"; changes: Record<string, unknown> }

/*
What deleting a user does to their family:
- a member's slot is kept (so they can be invited again) but unlinked from the account;
- a head of family takes the family with them, but only once no other
  registered members are left, so nobody loses their family by surprise.
*/
export function familyChangeForUserDelete(
  family: any,
  uid: string,
): FamilyChangeOnDelete {
  if (!family) return { kind: "none" }
  const members: any[] = Array.isArray(family.members) ? family.members : []
  if (family.head?.uid === uid) {
    const registered = members.filter(m => m?.uid && m.uid !== uid)
    if (registered.length > 0) {
      throw new HttpsError(
        "failed-precondition",
        `This is the head of family and ${registered.length} other ` +
          `registered member${registered.length === 1 ? " is" : "s are"} ` +
          "still in the family. Delete those accounts first.",
      )
    }
    return { kind: "delete-family" }
  }
  const index = members.findIndex(m => m?.uid === uid)
  if (index === -1) return { kind: "none" }
  const next = members.map(m => ({ ...m }))
  next[index] = { ...next[index], uid: null }
  return { kind: "update", changes: { members: next } }
}

const authErrorToHttps = (error: any): never => {
  switch (error?.code) {
    case "auth/email-already-exists":
      throw new HttpsError("already-exists", "That email address is already used by another account.")
    case "auth/invalid-email":
      throw new HttpsError("invalid-argument", "Enter a valid email address.")
    case "auth/invalid-password":
      throw new HttpsError("invalid-argument", "That password is not allowed.")
    default:
      throw error
  }
}

const ignoreMissingAuthUser = (error: any) => {
  if (error?.code !== "auth/user-not-found") throw error
}

export async function createAdminAccount(
  db: Firestore,
  auth: Auth,
  callerUid: string | undefined,
  input: any,
) {
  await assertCaller(db, callerUid, "manage_admin_accounts")
  const admin = validateNewAdmin(input)
  const user = await auth
    .createUser({
      email: admin.email,
      password: admin.password,
      displayName: admin.name,
    })
    .catch(authErrorToHttps)
  try {
    await db.collection("admins").doc(user.uid).set({
      uid: user.uid,
      email: admin.email,
      name: admin.name,
      admin: true,
      permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
    })
  } catch (error) {
    // Do not leave a login behind that has no admin record.
    await auth.deleteUser(user.uid).catch(() => undefined)
    throw error
  }
  return { uid: user.uid }
}

export async function deleteAdminAccount(
  db: Firestore,
  auth: Auth,
  callerUid: string | undefined,
  input: any,
) {
  await assertCaller(db, callerUid, "manage_admin_accounts")
  const uid = requireUid(input)
  if (uid === callerUid) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.")
  }
  // A registered member who was promoted keeps their website login;
  // only their admin access is removed.
  const isRegisteredUser = (await db.collection("users").doc(uid).get()).data()
  if (!isRegisteredUser) {
    await auth.deleteUser(uid).catch(ignoreMissingAuthUser)
  }
  await db.collection("admins").doc(uid).delete()
  return { keptLogin: !!isRegisteredUser }
}

export async function updateUserAccount(
  db: Firestore,
  auth: Auth,
  callerUid: string | undefined,
  input: any,
) {
  await assertCaller(db, callerUid, "manage_user_accounts")
  const uid = requireUid(input)
  const update = validateUserUpdate(input)

  const userRef = db.collection("users").doc(uid)
  const userSnap = await userRef.get()
  const current = userSnap.data()
  if (!current) {
    throw new HttpsError("not-found", "That account no longer exists.")
  }

  // Change the login email first: it fails if another account already uses it.
  if (update.email !== String(current.email || "").toLowerCase()) {
    await auth.updateUser(uid, { email: update.email }).catch(authErrorToHttps)
  }

  const batch = db.batch()
  batch.update(userRef, { ...update })
  if (current.familyid) {
    const familyRef = db.collection("families").doc(current.familyid)
    const familySnap = await familyRef.get()
    const changes = familyChangesForUserUpdate(familySnap.data(), uid, update)
    if (changes) batch.update(familyRef, changes)
  }
  const adminRef = db.collection("admins").doc(uid)
  if ((await adminRef.get()).data()) {
    batch.update(adminRef, { email: update.email })
  }
  await batch.commit()
}

export async function deleteUserAccount(
  db: Firestore,
  auth: Auth,
  callerUid: string | undefined,
  input: any,
) {
  await assertCaller(db, callerUid, "manage_user_accounts")
  const uid = requireUid(input)
  if (uid === callerUid) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.")
  }

  const userRef = db.collection("users").doc(uid)
  const current = (await userRef.get()).data()

  const batch = db.batch()
  if (current?.familyid) {
    const familyRef = db.collection("families").doc(current.familyid)
    const change = familyChangeForUserDelete((await familyRef.get()).data(), uid)
    if (change.kind === "delete-family") batch.delete(familyRef)
    if (change.kind === "update") batch.update(familyRef, change.changes)
  }
  batch.delete(userRef)
  // Their login is going away, so any admin access goes with it.
  batch.delete(db.collection("admins").doc(uid))

  await auth.deleteUser(uid).catch(ignoreMissingAuthUser)
  await batch.commit()
}

/*
Gives a registered user admin access (admin: true) with the given permissions,
or takes it away (admin: false). They keep using their existing login;
promoting also re-enables that login in case new registrations start disabled.
*/
export async function setAdminAccess(
  db: Firestore,
  auth: Auth,
  callerUid: string | undefined,
  input: any,
) {
  await assertCaller(db, callerUid, "manage_admin_accounts")
  const uid = requireUid(input)
  if (uid === callerUid) {
    throw new HttpsError("failed-precondition", "You cannot change your own admin access.")
  }
  const user = (await db.collection("users").doc(uid).get()).data()
  if (!user) {
    throw new HttpsError("not-found", "That account no longer exists.")
  }
  const adminRef = db.collection("admins").doc(uid)

  if (input?.admin !== true) {
    await adminRef.delete()
    return { admin: false }
  }

  const permissions = sanitizePermissions(input?.permissions)
  const existing = (await adminRef.get()).data()
  await auth.updateUser(uid, { disabled: false })
  await adminRef.set({
    uid,
    email: user.email,
    name: existing?.name || `${user.firstname} ${user.lastname}`.trim(),
    admin: true,
    permissions,
  })
  return { admin: true, permissions }
}
