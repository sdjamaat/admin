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

// Incoming query parameters that rsvpRedirect passes on to the stored URL.
// p = page, e = event id, q = family name. Names match exactly, case included.
// Every other parameter is dropped.
export const FORWARDED_PARAMS: readonly string[] = ["p", "e", "q"]

// Longest Location header rsvpRedirect will send.
export const MAX_LOCATION_LENGTH = 2048

export const TOO_LONG_MESSAGE = "This RSVP link is too long."

export interface RedirectResponse {
  status: number
  location?: string
  body?: string
}

// Decodes one "name=value" piece of a query string the way browsers do
// ("+" is a space, a bad "%" sequence is kept as typed).
function decodePair(piece: string): [string, string] {
  const pair = new URLSearchParams(piece).entries().next().value
  return pair ? [pair[0], pair[1]] : ["", ""]
}

function splitQuery(query: string): string[] {
  return query.replace(/^\?/, "").split("&").filter(piece => piece !== "")
}

/*
Builds the redirect target: the stored URL plus the allowed incoming parameters.
- An incoming allowed parameter replaces every stored parameter of the same name.
- Other stored parameters stay exactly as stored.
- The fragment of the stored URL is dropped.
- Each value is decoded once and encoded once, so it arrives unchanged.
Scheme, host and path always come from the stored URL.
*/
export function buildRsvpLocation(storedUrl: string, rawQuery: string): string {
  const base = new URL(storedUrl)

  const incoming: Array<[string, string]> = []
  for (const piece of splitQuery(rawQuery)) {
    const [name, value] = decodePair(piece)
    if (FORWARDED_PARAMS.includes(name)) incoming.push([name, value])
  }
  const replaced = new Set(incoming.map(([name]) => name))

  const kept = splitQuery(base.search).filter(
    piece => !replaced.has(decodePair(piece)[0]),
  )
  const added = incoming.map(
    ([name, value]) =>
      `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
  )
  const query = [...kept, ...added].join("&")

  return `${base.protocol}//${base.host}${base.pathname}${query ? `?${query}` : ""}`
}

/*
Decides what the public RSVP endpoint returns.
A stored URL is validated again so a bad manual edit in the console cannot
send visitors to an unsafe scheme.
*/
export function resolveRsvpRedirect(
  storedUrl: unknown,
  rawQuery = "",
): RedirectResponse {
  if (storedUrl === undefined || storedUrl === null || storedUrl === "") {
    return { status: 404, body: NO_RSVP_PAGE }
  }
  let base: string
  try {
    base = validateRsvpUrl(storedUrl)
  } catch {
    return { status: 404, body: NO_RSVP_PAGE }
  }
  const location = buildRsvpLocation(base, rawQuery)
  if (location.length > MAX_LOCATION_LENGTH) {
    return { status: 400, body: TOO_LONG_MESSAGE }
  }
  return { status: 302, location }
}

export const ALLOWED_METHODS = "GET, HEAD"

export interface RsvpHttpResponse {
  status: number
  headers: Record<string, string>
  body?: string
}

/*
The whole rsvpRedirect answer, apart from reading Firestore.
readStoredUrl is only called for GET and HEAD.
Every answer carries Cache-Control: no-store, so a new link takes effect at once.
*/
export async function handleRsvpRequest(
  method: string,
  url: string,
  readStoredUrl: () => Promise<unknown>,
): Promise<RsvpHttpResponse> {
  const headers: Record<string, string> = { "Cache-Control": "no-store" }
  if (method !== "GET" && method !== "HEAD") {
    headers.Allow = ALLOWED_METHODS
    headers["Content-Type"] = "text/plain; charset=utf-8"
    return { status: 405, headers, body: "Method not allowed." }
  }
  const queryStart = url.indexOf("?")
  const rawQuery = queryStart === -1 ? "" : url.slice(queryStart + 1)
  const result = resolveRsvpRedirect(await readStoredUrl(), rawQuery)
  if (result.location) {
    headers.Location = result.location
    return { status: result.status, headers }
  }
  headers["Content-Type"] =
    result.status === 404
      ? "text/html; charset=utf-8"
      : "text/plain; charset=utf-8"
  return { status: result.status, headers, body: result.body }
}
