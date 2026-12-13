import { HttpsError } from "firebase-functions/v1/https"
import type { Auth } from "firebase-admin/auth"
import type { Firestore } from "firebase-admin/firestore"

/*
Server-side checks for the member website's callables.
Both require a signed-in caller (context.auth). The client never chooses whose
account is disabled, and thaali emails are capped per call and per day.
*/

const normalize = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : ""

/*
Default addresses for a thaali confirmation: the caller's own email and their
family head's email (the same list the website sends to after a submission).
*/
export async function thaaliRecipientsFor(
  db: Firestore,
  callerUid: string,
  tokenEmail?: string,
): Promise<string[]> {
  const user = (await db.collection("users").doc(callerUid).get()).data()
  if (!user) {
    throw new HttpsError("failed-precondition", "No member record found for this account.")
  }
  const emails = [user.email, tokenEmail]
  if (user.familyid) {
    const family = (await db.collection("families").doc(user.familyid).get()).data()
    emails.push(family?.head?.email)
  }
  const out: string[] = []
  for (const email of emails) {
    const e = normalize(email)
    if (e && !out.includes(e)) out.push(e)
  }
  return out
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MAX_RECIPIENTS_PER_CALL = 5
export const MAX_EMAILS_PER_DAY = 20
const DAY = 24 * 60 * 60 * 1000

/*
Picks who gets the confirmation. With no requested addresses it goes to the
caller and their family head. Members may also send it to any other address,
up to MAX_RECIPIENTS_PER_CALL valid addresses per call.
*/
export function chooseRecipients(defaults: string[], requested: unknown): string[] {
  if (!Array.isArray(requested) || requested.length === 0) return defaults
  const out: string[] = []
  for (const value of requested) {
    const e = normalize(value)
    if (!EMAIL_RE.test(e) || e.length > 254) {
      throw new HttpsError("invalid-argument", "Please enter a valid email address.")
    }
    if (!out.includes(e)) out.push(e)
  }
  if (out.length > MAX_RECIPIENTS_PER_CALL) {
    throw new HttpsError(
      "invalid-argument",
      `Confirmation emails can go to at most ${MAX_RECIPIENTS_PER_CALL} addresses at once.`,
    )
  }
  return out
}

/*
Counts emails against the caller's daily allowance in thaaliEmailQuotas/{uid}
so one account cannot use up the shared email quota.
*/
export async function reserveThaaliEmails(
  db: Firestore,
  callerUid: string,
  count: number,
  now = Date.now(),
) {
  const ref = db.collection("thaaliEmailQuotas").doc(callerUid)
  await db.runTransaction(async transaction => {
    const [snap] = await transaction.getAll(ref)
    const current = snap.data()
    const active = current && Number.isFinite(current.resetAt) && current.resetAt > now
    const used = active ? current.count : 0
    // Corrupted state must fail closed, not silently reset the allowance.
    if (!Number.isInteger(used) || used < 0 || used + count > MAX_EMAILS_PER_DAY) {
      throw new HttpsError(
        "resource-exhausted",
        "Too many confirmation emails today. Please try again tomorrow.",
      )
    }
    const resetAt = active ? current.resetAt : now + DAY
    transaction.set(ref, { count: used + count, resetAt, expiresAt: new Date(resetAt) })
  })
}

export async function thaaliRecipients(
  db: Firestore,
  auth: { uid: string; token?: { email?: string } } | undefined,
  requested: unknown,
  now = Date.now(),
): Promise<string[]> {
  if (!auth?.uid) {
    throw new HttpsError("unauthenticated", "Please log in again.")
  }
  const defaults = await thaaliRecipientsFor(db, auth.uid, auth.token?.email)
  const recipients = chooseRecipients(defaults, requested)
  await reserveThaaliEmails(db, auth.uid, recipients.length, now)
  return recipients
}

/*
Disables the caller's own account right after sign-up, when new accounts
need an admin to turn them on. Only ever acts on context.auth.uid.
*/
export async function disableOwnAccount(adminAuth: Auth, callerUid: string | undefined) {
  if (!callerUid) {
    throw new HttpsError("unauthenticated", "Please log in again.")
  }
  await adminAuth.updateUser(callerUid, { disabled: true })
}
