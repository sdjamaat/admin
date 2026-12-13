import * as functions from "firebase-functions/v1"
import { initializeApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"
const admin = { initializeApp, auth: getAuth, firestore: getFirestore }
import { ThaaliSubmissionEmailData } from "./types"
import { myCustomError } from "./logger"
import { handleContact, reserveContact, verifyTurnstile } from "./contact"
import * as email from "./email"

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
              subject: `New contact form submission from ${submission.name}`,
              html: email.contactAdminHtml(submission),
            }),
            email.sendEmail({
              to: submission.email,
              subject: "We received your message - San Diego Jamaat",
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
        subject: `New registration: ${registration.firstname} ${registration.lastname}`,
        html: email.registrationAdminHtml(registration),
      }),
      email.sendEmail({
        to: submission.email,
        subject: "Thank you for registering - San Diego Jamaat",
        html: email.registrationReceiptHtml(registration),
      }),
    ])
  })

/*
Removes an admin user account and deletes data from db
*/
export const deleteAdminAccount = functions.https.onCall(
  async (data: any) => {
    const callerUID = data.caller.uid
    const adminData = await admin
      .firestore()
      .collection("admins")
      .doc(callerUID)
      .get()
    const canManageAdmins = adminData.data()?.permissions.manage_admin_accounts
    if (canManageAdmins === true) {
      await admin.auth().deleteUser(data.user.uid)
      await admin.firestore().collection("admins").doc(data.user.uid).delete()
    } else {
      throw Error(
        "Insufficient permissions. User is not authorized to perform this action"
      )
    }
  }
)

/*
Deactivates new accounts by default after registration
*/
export const disableNewRegistration = functions.https.onCall(
  async (data: any) => {
    const callerUID = data.caller.uid
    await admin
      .auth()
      .updateUser(callerUID, {
        disabled: true,
      })
      .then((userRecord) => {
        console.log("Successfully updated user", userRecord.toJSON())
      })
      .catch((error) => {
        console.log("Error updating user:", error)
      })
  }
)

export const sendEmailAfterThaaliSubmission = functions.https.onCall(
  async (data: ThaaliSubmissionEmailData) => {
    const html = email.thaaliSubmissionHtml(data)
    // One separate email per family member, as SendGrid's sendMultiple did.
    const thaali_submission_emails = [...data.userEmails].map(to => ({
      to,
      replyTo: "Faiz-ul-Mawaid San Diego <faizulmawaidilburhaniyah.sd@gmail.com>",
      subject: `Thaali selections received - ${data.hijriMonthName} ${data.hijriYear}`,
      html,
    }))

    let sentSuccessfully = false
    let numTry = 0
    const maxRetry = 3

    while (sentSuccessfully === false && numTry < maxRetry) {
      numTry += 1
      try {
        await email.sendEmailBatch(thaali_submission_emails)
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
