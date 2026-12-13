import { HttpsError } from "firebase-functions/v1/https"
import type { Auth } from "firebase-admin/auth"
import type { Firestore } from "firebase-admin/firestore"

/*
Server-side checks for the member website's callables.
The client never chooses whose account is changed or who gets an email:
both come from the signed-in caller (context.auth) and their Firestore records.
*/

const normalize = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : ""

/*
Addresses a thaali confirmation may go to: the caller's own email and their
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

/*
Picks who gets the confirmation. With no requested addresses it goes to everyone
allowed; otherwise only to the requested addresses that are allowed.
Requests for any other address are refused, so this cannot mail strangers.
*/
export function chooseRecipients(allowed: string[], requested: unknown): string[] {
  if (!Array.isArray(requested) || requested.length === 0) return allowed
  const wanted = requested.map(normalize).filter(Boolean)
  const chosen = allowed.filter(e => wanted.includes(e))
  if (chosen.length === 0 || wanted.some(e => !allowed.includes(e))) {
    throw new HttpsError(
      "permission-denied",
      "Confirmation emails can only be sent to your own or your family head's email.",
    )
  }
  return chosen
}

export async function thaaliRecipients(
  db: Firestore,
  auth: { uid: string; token?: { email?: string } } | undefined,
  requested: unknown,
): Promise<string[]> {
  if (!auth?.uid) {
    throw new HttpsError("unauthenticated", "Please log in again.")
  }
  const allowed = await thaaliRecipientsFor(db, auth.uid, auth.token?.email)
  return chooseRecipients(allowed, requested)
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
