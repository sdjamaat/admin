import sgMail from "@sendgrid/mail"
import * as functions from "firebase-functions/v1"
import { Resend } from "resend"

// Templates below reproduce the SendGrid dynamic templates we used before.
export const FROM = "SD Jamaat Webmaster <webmaster@sandiegojamaat.net>"

// Pinned to the commit that added functions/assets/email-logo.png, so the
// URL never changes. Served by jsDelivr's CDN from this public repo.
const LOGO_URL =
  "https://cdn.jsdelivr.net/gh/sdjamaat/admin@619109c5f327de8d565718422f015385eb7df55f/functions/assets/email-logo.png"

export interface EmailMessage {
  to: string | string[]
  cc?: string[]
  replyTo?: string
  subject: string
  html: string
}

let client: Resend | undefined
// Created lazily so offline tests and builds never need the API key.
const resend = () => (client ??= new Resend(process.env.RESEND_API_KEY))

async function sendWithResend(message: EmailMessage): Promise<void> {
  const { error } = await resend().emails.send({ from: FROM, ...message })
  if (error) throw new Error(`Resend: ${error.name}`)
}

// TEMPORARY SendGrid fallback while Resend proves itself in production.
// Remove this, the @sendgrid/mail dependency and SENDGRID_API_KEY after
// 2027-02-28 if the logs show no "falling back to SendGrid" warnings.
async function sendWithSendGrid(message: EmailMessage): Promise<void> {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY!)
  await sgMail.send({ from: FROM, ...message })
}

// Sends through Resend; if that fails (or RESEND_API_KEY is unset) and a
// SendGrid key is configured, retries the same message through SendGrid.
// Throws only when every configured provider fails.
export async function sendEmail(message: EmailMessage): Promise<void> {
  try {
    await sendWithResend(message)
  } catch (err) {
    if (!process.env.SENDGRID_API_KEY) throw err
    // Log only the error class/name: never recipients or message content.
    functions.logger.warn("Resend send failed, falling back to SendGrid", {
      error: err instanceof Error ? err.message : "unknown",
    })
    await sendWithSendGrid(message)
  }
}

const escape = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const UNMONITORED = "Note: This is an unmonitored inbox. Please do not reply to this email."

const layout = (heading: string, body: string, footer: string) => `<!DOCTYPE html>
<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff">
<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:arial,helvetica,sans-serif;font-size:14px;line-height:22px;color:#000000">
<tr><td style="padding:30px 10px 0" align="center"><img src="${LOGO_URL}" width="120" alt="Anjuman-e-Mohammedi San Diego" style="display:block;width:120px;height:auto;border:0"></td></tr>
<tr><td style="padding:10px 10px 0;text-align:center">${heading}</td></tr>
<tr><td style="padding:18px 10px">${body}</td></tr>
<tr><td style="padding:0 10px"><div style="border-top:2px solid #9b9999"></div></td></tr>
<tr><td style="padding:18px 10px;text-align:center;color:#b3b0b0;font-size:13px;line-height:18px">${footer}</td></tr>
</table></td></tr></table></body></html>`

const h3 = (text: string) => `<h3 style="margin:12px 0">${text}</h3>`

const fieldList = (rows: [string, unknown][]) =>
  `<ul>${rows
    .map(
      ([label, value]) =>
        `<li><strong>${escape(label)}</strong>: <span style="white-space:pre-wrap">${escape(value)}</span></li>`,
    )
    .join("")}</ul>`

const signoff = (greeting: string) => `<br>${greeting}<br>Webmaster`

interface ContactSubmission {
  name: string
  email: string
  phone: string
  message: string
}

export const contactAdminSubject = (s: ContactSubmission) =>
  `[SDJ Website] Contact Form Submission - ${s.name}`

export const contactAdminHtml = (s: ContactSubmission) =>
  layout(
    h3("New 'Contact Us' Form Submission"),
    `Salaam-e-Jameel,<br><br>
${escape(s.name)} has submitted information via the 'Contact Us' form on the jamaat website. Please find their information attached below:
${fieldList([
  ["Name", s.name],
  ["Email", s.email],
  ["Phone", s.phone],
  ["Message", s.message],
])}
You can reply to this email to respond to ${escape(s.name)} directly.<br>
${signoff("WasSalaam.")}`,
    "Sent from the 'Contact Us' form on sandiegojamaat.net.",
  )

export const CONTACT_RECEIPT_SUBJECT = "[SDJ Website] We received your message"

export const contactReceiptHtml = (s: ContactSubmission) =>
  layout(
    h3("Thank You for Contacting Us"),
    `Salaams,<br><br>
This email confirms that we have received your message via the 'Contact Us' form on the San Diego Jamaat website. A member of the jamaat will get back to you soon.<br><br>
A copy of your submission is listed below:
${fieldList([
  ["Name", s.name],
  ["Email", s.email],
  ["Phone", s.phone],
  ["Message", s.message],
])}
${signoff("WasSalaam,")}`,
    UNMONITORED,
  )

interface Registration {
  firstname: string
  lastname: string
  email: string
  phone: string
  familyhead: string
}

const FIREBASE_USERS_URL =
  "https://console.firebase.google.com/project/sdj-production/authentication/users"

export const registrationAdminSubject = (r: Registration) =>
  `[SDJ Website] New User Registration - ${r.firstname} ${r.lastname}`

export const registrationAdminHtml = (r: Registration) =>
  layout(
    h3("New User Registration Alert"),
    `Salaam-e-Jameel,<br><br>
${escape(r.firstname)} has registered as a new user on the jamaat website. Please find their information attached below:
${fieldList([
  ["Name", `${r.firstname} ${r.lastname}`],
  ["Head of Family", r.familyhead],
  ["Email", r.email],
  ["Phone", r.phone],
])}
New user accounts are automatically disabled. To enable this account, visit the Firebase console <a href="${FIREBASE_USERS_URL}" style="color:#1188E6;text-decoration:none">here</a>.<br>
${signoff("WasSalaam.")}`,
    UNMONITORED,
  )

export const REGISTRATION_RECEIPT_SUBJECT =
  "[SDJ Website] Welcome to Anjuman-e-Mohammedi San Diego"

export const registrationReceiptHtml = (r: Registration) =>
  layout(
    h3("Welcome to Anjuman-e-Mohammedi San Diego"),
    `Salaams,<br><br>
This email confirms that you have successfully registered on the San Diego Jamaat web portal. Please note that admin approval of your account is required before you are able to login. When your account is approved, an administrator will reach out to you.<br><br>
If you have any further questions or concerns in the meantime, please reach out to <a href="mailto:admin@sandiegojamaat.net" style="color:#1188E6;text-decoration:none">admin@sandiegojamaat.net</a> for help.<br><br>
Your registration details are listed below:
${fieldList([
  ["Name", `${r.firstname} ${r.lastname}`],
  ["Head of Family", r.familyhead],
  ["Email", r.email],
  ["Phone", r.phone],
])}
${signoff("WasSalaam,")}`,
    UNMONITORED,
  )

interface ThaaliSelection {
  itemName: string
  itemDate: string
  thaaliChoice: string
}

interface ThaaliSubmission {
  familyDisplayName: string
  hijriMonthName: string
  hijriYear: string
  itemSelections: ThaaliSelection[]
}

export const thaaliSubmissionSubject = (d: ThaaliSubmission) =>
  `[SDJ Website] ${d.hijriMonthName} ${d.hijriYear} Thaali Selections Received!`

const selectionList = (items: ThaaliSelection[]) =>
  (items || [])
    .map(
      i => `<div style="padding:5px;border-left:1px solid gray;margin-bottom:8px"><div style="padding-left:10px">
<div style="padding-bottom:5px">${escape(i.itemName)}</div>
<div style="padding-bottom:5px;color:gray">${escape(i.itemDate)}</div>
<div style="padding-bottom:5px;color:gray">Size: ${escape(i.thaaliChoice)}</div>
</div></div>`,
    )
    .join("")

export const thaaliSubmissionHtml = (d: ThaaliSubmission) =>
  layout(
    `${h3("Thaali Submission Confirmation")}${h3(`${escape(d.hijriMonthName)} ${escape(d.hijriYear)}`)}`,
    `Salaams,<br><br>
This email confirms that you have successfully submitted thaali preferences for ${escape(d.familyDisplayName)}.<br><br>
A copy of your family's thaali choices is recorded below:<br><br>
${selectionList(d.itemSelections)}`,
    "Faiz-ul-Mawaid il-Burhaniyah San Diego",
  )

interface ThaaliChange {
  itemName: string
  itemDate: string
  previousChoice: string
  newChoice: string
}

interface ThaaliEdit extends ThaaliSubmission {
  editedBy: string
  changes: ThaaliChange[]
}

export const thaaliEditSubject = (d: ThaaliEdit) =>
  `[SDJ Website] ${d.hijriMonthName} ${d.hijriYear} Thaali Selections Updated`

export const thaaliEditHtml = (d: ThaaliEdit) =>
  layout(
    `${h3("Thaali Selections Updated")}${h3(`${escape(d.hijriMonthName)} ${escape(d.hijriYear)}`)}`,
    `Salaams,<br><br>
This email confirms that ${escape(d.editedBy)} updated the thaali selections for ${escape(d.familyDisplayName)}.<br><br>
<strong>What changed:</strong><br><br>
${(d.changes || [])
  .map(
    c => `<div style="padding:5px;border-left:3px solid #faad14;background:#fffbe6;margin-bottom:8px"><div style="padding-left:10px">
<div style="padding-bottom:5px">${escape(c.itemName)}</div>
<div style="padding-bottom:5px;color:gray">${escape(c.itemDate)}</div>
<div style="padding-bottom:5px">Size: <span style="color:gray;text-decoration:line-through">${escape(c.previousChoice)}</span> &rarr; <strong>${escape(c.newChoice)}</strong></div>
</div></div>`,
  )
  .join("")}<br>
Your family's full thaali selections for the month are now:<br><br>
${selectionList(d.itemSelections)}`,
    "Faiz-ul-Mawaid il-Burhaniyah San Diego",
  )
