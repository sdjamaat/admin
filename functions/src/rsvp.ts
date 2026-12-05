import { HttpsError } from "firebase-functions/v1/https"

// Firestore document that holds the current RSVP destination.
// Only the Admin SDK (Cloud Functions) reads and writes it, so it needs no client rules.
export const RSVP_DOC = { collection: "settings", id: "rsvp" }

const MAX_URL_LENGTH = 2048

export interface RsvpLink {
  url: string | null
  updatedAt: string | null
  updatedBy: string | null
}

/*
Accepts an absolute http(s) URL and returns it normalized.
Throws "invalid-argument" for anything else so a typo cannot break the link
or turn it into a javascript:/data: URL.
*/
export function validateRsvpUrl(input: unknown): string {
  if (typeof input !== "string") {
    throw new HttpsError("invalid-argument", "Enter a URL.")
  }
  const value = input.trim()
  if (!value || value.length > MAX_URL_LENGTH || /\s/.test(value)) {
    throw new HttpsError("invalid-argument", "Enter a valid URL.")
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new HttpsError(
      "invalid-argument",
      "Enter a full URL that starts with https://",
    )
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpsError(
      "invalid-argument",
      "The URL must start with https:// or http://",
    )
  }
  if (parsed.username || parsed.password) {
    throw new HttpsError(
      "invalid-argument",
      "The URL must not contain a username or password.",
    )
  }
  if (isRsvpLink(parsed.hostname, parsed.pathname)) {
    throw new HttpsError(
      "invalid-argument",
      "The URL cannot point back to the RSVP link itself.",
    )
  }
  return parsed.toString()
}

// Stops an admin from creating a redirect loop.
function isRsvpLink(hostname: string, pathname: string): boolean {
  const host = hostname.toLowerCase()
  const isMainSite =
    host === "sandiegojamaat.net" || host === "www.sandiegojamaat.net"
  return isMainSite && /^\/rsvp\/?$/i.test(pathname)
}

export function canManageLinks(adminData: unknown): boolean {
  if (!adminData || typeof adminData !== "object") return false
  const data = adminData as {
    admin?: unknown
    permissions?: Record<string, unknown>
  }
  if (data.admin !== true || !data.permissions) return false
  return (
    data.permissions.manage_links === true ||
    data.permissions.manage_admin_accounts === true
  )
}

const NO_RSVP_MESSAGE =
  "There is no RSVP open right now. Please check back later."

// Shown when no destination is set. Static HTML only: nothing user-supplied goes in it.
export const NO_RSVP_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>RSVP - Anjuman-e-Mohammedi San Diego</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f7f7f9; color: #222; }
  main { max-width: 420px; margin: 24px; padding: 32px 28px; background: #fff; border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08); text-align: center; }
  h1 { font-size: 1.4rem; margin: 0 0 12px; }
  p { line-height: 1.5; margin: 0 0 20px; }
  a { color: #4169e1; }
</style>
</head>
<body>
<main>
  <h1>No RSVP open</h1>
  <p>${NO_RSVP_MESSAGE}</p>
  <a href="https://sandiegojamaat.net">Go to sandiegojamaat.net</a>
</main>
</body>
</html>`

export interface RedirectResponse {
  status: number
  location?: string
  body?: string
}

/*
Decides what the public RSVP endpoint returns.
A stored URL is validated again so a bad manual edit in the console cannot
send visitors to an unsafe scheme.
*/
export function resolveRsvpRedirect(storedUrl: unknown): RedirectResponse {
  if (storedUrl === undefined || storedUrl === null || storedUrl === "") {
    return {
      status: 404,
      body: NO_RSVP_PAGE,
    }
  }
  try {
    return { status: 302, location: validateRsvpUrl(storedUrl) }
  } catch {
    return {
      status: 404,
      body: NO_RSVP_PAGE,
    }
  }
}
