import { Resend } from "resend"

export const FROM = "San Diego Jamaat <webmaster@sandiegojamaat.net>"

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

// Resend returns `{ error }` instead of throwing; normalize to a thrown error
// so callers can keep using try/catch and Promise.all.
export async function sendEmail(message: EmailMessage): Promise<void> {
  const { error } = await resend().emails.send({ from: FROM, ...message })
  if (error) throw new Error(`Resend: ${error.name}`)
}

// Sends each message as its own email (recipients don't see each other).
// Resend accepts up to 100 emails per batch call.
export async function sendEmailBatch(messages: EmailMessage[]): Promise<void> {
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map(m => ({ from: FROM, ...m }))
    const { error } = await resend().batch.send(chunk)
    if (error) throw new Error(`Resend: ${error.name}`)
  }
}

const escape = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const layout = (body: string) => `<!DOCTYPE html>
<html><body style="font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.5;max-width:600px;margin:0 auto;padding:16px">
${body}
<p style="color:#777;font-size:12px;margin-top:32px">San Diego Jamaat &middot; sandiegojamaat.net</p>
</body></html>`

const fieldTable = (rows: [string, unknown][]) =>
  `<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(
      ([label, value]) =>
        `<tr><td style="font-weight:bold;vertical-align:top">${escape(label)}</td><td style="white-space:pre-wrap">${escape(value)}</td></tr>`,
    )
    .join("")}</table>`

interface ContactSubmission {
  name: string
  email: string
  phone: string
  message: string
}

export const contactAdminHtml = (s: ContactSubmission) =>
  layout(`<h2>New contact form submission</h2>
${fieldTable([
  ["Name", s.name],
  ["Email", s.email],
  ["Phone", s.phone],
  ["Message", s.message],
])}
<p>Reply to this email to respond directly to ${escape(s.name)}.</p>`)

export const contactReceiptHtml = (s: ContactSubmission) =>
  layout(`<p>Salaam ${escape(s.name)},</p>
<p>Thank you for contacting San Diego Jamaat. We have received your message and will get back to you soon.</p>
${fieldTable([["Your message", s.message]])}`)

interface Registration {
  firstname: string
  lastname: string
  email: string
  phone: string
  familyhead: string
}

export const registrationAdminHtml = (r: Registration) =>
  layout(`<h2>New user registration</h2>
${fieldTable([
  ["First name", r.firstname],
  ["Last name", r.lastname],
  ["Email", r.email],
  ["Phone", r.phone],
  ["Family head", r.familyhead],
])}
<p>Please review and activate this account in the admin portal.</p>`)

export const registrationReceiptHtml = (r: Registration) =>
  layout(`<p>Salaam ${escape(r.firstname)},</p>
<p>Thank you for registering with San Diego Jamaat. Your account will be reviewed and activated by an administrator shortly.</p>
${fieldTable([
  ["Name", `${r.firstname} ${r.lastname}`],
  ["Email", r.email],
  ["Phone", r.phone],
  ["Family head", r.familyhead],
])}`)

interface ThaaliSelection {
  itemName: string
  itemDate: string
  thaaliChoice: string
}

export const thaaliSubmissionHtml = (d: {
  familyDisplayName: string
  hijriMonthName: string
  hijriYear: string
  itemSelections: ThaaliSelection[]
}) =>
  layout(`<p>Salaam ${escape(d.familyDisplayName)},</p>
<p>Your thaali selections for <strong>${escape(d.hijriMonthName)} ${escape(d.hijriYear)}</strong> have been received.</p>
<table cellpadding="6" style="border-collapse:collapse;border:1px solid #ddd">
<tr style="background:#f4f4f4"><th align="left">Date</th><th align="left">Item</th><th align="left">Choice</th></tr>
${(d.itemSelections || [])
  .map(
    i =>
      `<tr><td>${escape(i.itemDate)}</td><td>${escape(i.itemName)}</td><td>${escape(i.thaaliChoice)}</td></tr>`,
  )
  .join("")}
</table>
<p>If anything looks wrong, reply to this email to reach Faiz-ul-Mawaid.</p>`)
