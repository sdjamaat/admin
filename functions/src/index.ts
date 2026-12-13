import * as functions from "firebase-functions/v1"
import { initializeApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"
const admin = { initializeApp, auth: getAuth, firestore: getFirestore }
import { ThaaliSubmissionEmailData } from "./types"
import { myCustomError } from "./logger"
import { handleContact, reserveContact, verifyTurnstile } from "./contact"
import * as email from "./email"
import * as accounts from "./accounts"
import * as thaali from "./thaali"

admin.initializeApp()

const JAMAAT_INBOX = "umoor-dakhiliya@sandiegojamaat.net"
const JAMAAT_ADMINS = [
  "ibrahim.0814@gmail.com",
  "qsdoctor@gmail.com",
  "saifees@gmail.com",
  "chhatri@gmail.com",
]

// Keep the legacy trigger deployed as a no-op so direct client writes cannot
// bypass CAPTCHA or send mail. Remove it in a later cleanup after rules are locked.
export const newContactFormSubmission = functions.firestore
  .document("contact/{contactID}")
  .onCreate(async () => undefined)

export const submitContactForm = functions
  .runWith({ secrets: ["TURNSTILE_SECRET_KEY"], maxInstances: 10 })
  .https.onCall(async (data, context) => {
    const secret = process.env.TURNSTILE_SECRET_KEY
    const hostnames = (process.env.CONTACT_ALLOWED_HOSTNAMES || "")
      .split(",")
      .map(hostname => hostname.trim())
      .filter(Boolean)
    return handleContact(data, context.rawRequest.ip, {
      verify: token => verifyTurnstile(token, secret, hostnames),
      reserve: (submission, ip) =>
        reserveContact(admin.firestore(), submission, ip, secret!),
      send: async submission => {
        try {
          await Promise.all([
            email.sendEmail({
              to: JAMAAT_INBOX,
              cc: JAMAAT_ADMINS,
              replyTo: submission.email,
              subject: email.contactAdminSubject(submission),
              html: email.contactAdminHtml(submission),
            }),
            email.sendEmail({
              to: submission.email,
              subject: email.CONTACT_RECEIPT_SUBJECT,
              html: email.contactReceiptHtml(submission),
            }),
          ])
        } catch {
          // Do not log submitted content, tokens, or provider responses with PII.
          functions.logger.error("Contact email delivery failed")
          throw new functions.https.HttpsError(
            "unavailable",
            "Could not deliver your message. Please try again later.",
          )
        }
      },
    })
  })

/*
Triggered when a new user completes all the registration forms on the website and creates an account
We send some of their information to jamaat admins to let them know
*/
export const newUserRegistration = functions.firestore
  .document("users/{userID}")
  .onCreate(async (change) => {
    const submission = change.data() || {}
    const registration = {
      firstname: submission.firstname,
      lastname: submission.lastname,
      email: submission.email,
      phone: submission.phone,
      familyhead: submission.familyhead ? "Yes" : "No",
    }
    return Promise.all([
      email.sendEmail({
        to: JAMAAT_INBOX,
        cc: [submission.email, ...JAMAAT_ADMINS].filter(Boolean),
        subject: email.registrationAdminSubject(registration),
        html: email.registrationAdminHtml(registration),
      }),
      email.sendEmail({
        to: submission.email,
        subject: email.REGISTRATION_RECEIPT_SUBJECT,
        html: email.registrationReceiptHtml(registration),
      }),
    ])
  })

/*
Account management callables for the admin panel (see accounts.ts).
Each one checks the signed-in caller's permissions on the server.
*/
export const createAdminAccount = functions.https.onCall((data, context) =>
  accounts.createAdminAccount(admin.firestore(), admin.auth(), context.auth?.uid, data)
)

export const deleteAdminAccount = functions.https.onCall((data, context) =>
  accounts.deleteAdminAccount(admin.firestore(), admin.auth(), context.auth?.uid, data?.user)
)

export const updateUserAccount = functions.https.onCall((data, context) =>
  accounts.updateUserAccount(admin.firestore(), admin.auth(), context.auth?.uid, data)
)

export const deleteUserAccount = functions.https.onCall((data, context) =>
  accounts.deleteUserAccount(admin.firestore(), admin.auth(), context.auth?.uid, data)
)

export const setAdminAccess = functions.https.onCall((data, context) =>
  accounts.setAdminAccess(admin.firestore(), admin.auth(), context.auth?.uid, data)
)

/*
Deactivates new accounts by default after registration.
Only the signed-in caller's own account is disabled; data is ignored.
*/
export const disableNewRegistration = functions.https.onCall(
  async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError("unauthenticated", "Please log in again.")
    }
    try {
      await thaali.disableOwnAccount(admin.auth(), context.auth.uid)
      functions.logger.info("Disabled new registration", { uid: context.auth.uid })
    } catch (error) {
      functions.logger.error("Error disabling new registration", { uid: context.auth.uid, error })
    }
  }
)

/*
Sends the thaali confirmation. Requires a signed-in member; recipients come from
their own user and family records, never from the client (see thaali.ts).
*/
export const sendEmailAfterThaaliSubmission = functions.https.onCall(
  async (data: ThaaliSubmissionEmailData, context) => {
    const recipients = await thaali.thaaliRecipients(
      admin.firestore(),
      context.auth,
      data?.userEmails,
    )
    const html = email.thaaliSubmissionHtml(data)
    // One separate email per family member, as SendGrid's sendMultiple did.
    const thaali_submission_emails = recipients.map(to => ({
      to,
      replyTo: "Faiz-ul-Mawaid San Diego <faizulmawaidilburhaniyah.sd@gmail.com>",
      subject: email.thaaliSubmissionSubject(data),
      html,
    }))

    let sentSuccessfully = false
    let numTry = 0
    const maxRetry = 3

    while (sentSuccessfully === false && numTry < maxRetry) {
      numTry += 1
      try {
        await Promise.all(thaali_submission_emails.map(email.sendEmail))
        sentSuccessfully = true
        return Promise.resolve()
      } catch (err) {
        myCustomError(
          "Failed to send thaali confirmation email, error is attached here:",
          err
        )
      }
    }
    return Promise.resolve()
  }
)
