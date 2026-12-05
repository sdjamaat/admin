const { test } = require("node:test")
const assert = require("node:assert/strict")
const {
  validateRsvpUrl,
  canManageLinks,
  resolveRsvpRedirect,
} = require("../lib/rsvp.js")

test("accepts and normalizes http(s) URLs", () => {
  assert.equal(
    validateRsvpUrl("  https://forms.gle/abc123  "),
    "https://forms.gle/abc123",
  )
  assert.equal(
    validateRsvpUrl("http://example.com/rsvp?event=urs"),
    "http://example.com/rsvp?event=urs",
  )
})

test("rejects unsafe or malformed URLs", () => {
  for (const bad of [
    undefined,
    42,
    "",
    "   ",
    "forms.gle/abc123",
    "javascript:alert(1)",
    "data:text/html,hi",
    "ftp://example.com/file",
    "https://user:pass@example.com",
    "https://exa mple.com",
    "https://example.com/" + "a".repeat(2100),
  ]) {
    assert.throws(
      () => validateRsvpUrl(bad),
      { code: "invalid-argument" },
      String(bad),
    )
  }
})

test("rejects URLs that would loop back to the RSVP link", () => {
  for (const loop of [
    "https://sandiegojamaat.net/rsvp",
    "https://SanDiegoJamaat.net/RSVP",
    "https://www.sandiegojamaat.net/rsvp/",
  ]) {
    assert.throws(
      () => validateRsvpUrl(loop),
      { code: "invalid-argument" },
      loop,
    )
  }
  // Other pages on the main site are fine.
  assert.equal(
    validateRsvpUrl("https://sandiegojamaat.net/events/rsvp-form"),
    "https://sandiegojamaat.net/events/rsvp-form",
  )
})

test("only admins with manage_links or manage_admin_accounts can manage links", () => {
  assert.equal(canManageLinks(undefined), false)
  assert.equal(canManageLinks({ admin: true }), false)
  assert.equal(
    canManageLinks({ admin: true, permissions: { fmb: true } }),
    false,
  )
  assert.equal(
    canManageLinks({ admin: false, permissions: { manage_links: true } }),
    false,
  )
  assert.equal(
    canManageLinks({ admin: true, permissions: { manage_links: "true" } }),
    false,
  )
  assert.equal(
    canManageLinks({ admin: true, permissions: { manage_links: true } }),
    true,
  )
  assert.equal(
    canManageLinks({
      admin: true,
      permissions: { manage_admin_accounts: true },
    }),
    true,
  )
})

test("redirects to a stored URL and returns 404 when none is set", () => {
  assert.deepEqual(resolveRsvpRedirect("https://forms.gle/abc123"), {
    status: 302,
    location: "https://forms.gle/abc123",
  })
  for (const empty of [undefined, null, ""]) {
    const result = resolveRsvpRedirect(empty)
    assert.equal(result.status, 404)
    assert.match(result.body, /There is no RSVP open right now/)
    assert.match(result.body, /name="viewport"/)
  }
  // A bad value written by hand in the console must not be followed.
  const unsafe = resolveRsvpRedirect("javascript:alert(1)")
  assert.equal(unsafe.status, 404)
  assert.equal(unsafe.location, undefined)
})
