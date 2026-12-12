const { test } = require("node:test")
const assert = require("node:assert/strict")
const {
  validateRsvpUrl,
  canManageLinks,
  resolveRsvpRedirect,
  buildRsvpLocation,
  handleRsvpRequest,
  FORWARDED_PARAMS,
  MAX_LOCATION_LENGTH,
} = require("../lib/rsvp.js")
const http = require("node:http")

const BASE = "https://script.google.com/macros/s/DEPLOY_ID/exec"
const EVENT = "2026-12-14-some-miqaat"

// What the function answers for one request, with a fixed stored URL.
const call = (path, options = {}) =>
  handleRsvpRequest(options.method || "GET", path, async () =>
    "stored" in options ? options.stored : BASE,
  )

// Parses a Location back into [name, value] pairs.
const pairs = location => [...new URL(location).searchParams.entries()]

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

test("AC-1 forwards p, e and q with a 302 to the stored URL", async () => {
  const res = await call(`/rsvpRedirect?p=rsvp&e=${EVENT}&q=Ali%20%26%20Sons`)
  assert.equal(res.status, 302)
  assert.equal(
    res.headers.Location,
    `${BASE}?p=rsvp&e=${EVENT}&q=Ali%20%26%20Sons`,
  )
  const noQuery = await call("/rsvpRedirect")
  assert.equal(noQuery.status, 302)
  assert.equal(noQuery.headers.Location, BASE)
})

test("AC-2 drops every parameter outside the allow-list, matching case exactly", async () => {
  assert.deepEqual([...FORWARDED_PARAMS], ["p", "e", "q"])
  const res = await call(
    "/?p=rsvp&e=x&k=secret&a=1&t=2&utm_source=a&P=up&E=up&Q=up&q%20=sp",
  )
  assert.deepEqual(pairs(res.headers.Location), [
    ["p", "rsvp"],
    ["e", "x"],
  ])
})

test("AC-3 incoming values replace stored ones, other stored params stay, fragment dropped", () => {
  const stored = "https://example.com/form?e=old&keep=a%20b&e=older&x=1#top"
  const location = buildRsvpLocation(stored, "e=new&utm_source=z")
  assert.equal(location, "https://example.com/form?keep=a%20b&x=1&e=new")
  // Stored parameters are untouched when nothing replaces them.
  assert.equal(
    buildRsvpLocation(stored, ""),
    "https://example.com/form?e=old&keep=a%20b&e=older&x=1",
  )
})

test("AC-4 values survive exactly, repeated names keep order", async () => {
  const values = [
    "Ali & Sons #1",
    "Noor-ul-Ain",
    "Fāṭima Ḥusayn عائشة 李",
    "a+b",
    "100%",
    "",
    "https://evil.example",
    "x=y&e=z",
  ]
  for (const value of values) {
    const res = await call(`/?p=rsvp&q=${encodeURIComponent(value)}`)
    assert.equal(res.status, 302, value)
    assert.equal(new URL(res.headers.Location).searchParams.get("q"), value)
    assert.equal(new URL(res.headers.Location).host, "script.google.com")
  }
  // A space may arrive as "+" or "%20"; a stray "%" is kept as typed.
  for (const [query, expected] of [
    ["q=Ali+Sons", "Ali Sons"],
    ["q=Ali%20Sons", "Ali Sons"],
    ["q=100%", "100%"],
    ["q=100%25", "100%"],
    ["q", ""],
  ]) {
    const res = await call(`/?${query}`)
    assert.equal(new URL(res.headers.Location).searchParams.get("q"), expected, query)
  }
  const repeated = await call("/?e=a&p=rsvp&e=b")
  assert.deepEqual(pairs(repeated.headers.Location), [
    ["e", "a"],
    ["p", "rsvp"],
    ["e", "b"],
  ])
})

test("AC-5 answers 400 without a redirect when Location would pass 2048 characters", async () => {
  const fits = 2048 - `${BASE}?q=`.length
  const ok = await call(`/?q=${"a".repeat(fits)}`)
  assert.equal(ok.status, 302)
  assert.equal(ok.headers.Location.length, MAX_LOCATION_LENGTH)

  const tooLong = await call(`/?q=${"a".repeat(fits + 1)}`)
  assert.equal(tooLong.status, 400)
  assert.equal(tooLong.headers.Location, undefined)
  assert.equal(tooLong.body, "This RSVP link is too long.")
  // Encoding counts: 700 "&" become 2100 characters.
  const encoded = await call(`/?q=${"%26".repeat(700)}`)
  assert.equal(encoded.status, 400)
})

test("AC-6 parameters cannot change scheme, host or path, or break a header", async () => {
  for (const query of [
    "p=//evil.example",
    "e=https://evil.example/x",
    "q=%0d%0aSet-Cookie:%20a=b",
    "q=%0aLocation:%20https://evil.example",
    "p=@evil.example",
    "e=../../x",
    "q=#frag",
  ]) {
    const res = await call(`/?${query}`)
    const parsed = new URL(res.headers.Location)
    assert.equal(parsed.protocol, "https:", query)
    assert.equal(parsed.host, "script.google.com", query)
    assert.equal(parsed.pathname, "/macros/s/DEPLOY_ID/exec", query)
    assert.equal(parsed.username, "", query)
    assert.equal(parsed.hash, "", query)
    assert.doesNotMatch(res.headers.Location, /[\r\n\s]/, query)
  }
  // The stored URL is still validated on every hit.
  for (const stored of [
    "javascript:alert(1)",
    "ftp://example.com",
    "https://user:pw@example.com",
    "https://sandiegojamaat.net/rsvp",
  ]) {
    const res = await call(`/?p=rsvp&e=${EVENT}`, { stored })
    assert.equal(res.status, 404, stored)
    assert.equal(res.headers.Location, undefined, stored)
  }
})

test("AC-7 GET and HEAD redirect, other methods answer 405 with Allow", async () => {
  let reads = 0
  const read = async () => {
    reads++
    return BASE
  }
  for (const method of ["GET", "HEAD"]) {
    const res = await handleRsvpRequest(method, "/?e=x", read)
    assert.equal(res.status, 302, method)
  }
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "get"]) {
    const res = await handleRsvpRequest(method, "/?e=x", read)
    assert.equal(res.status, 405, method)
    assert.equal(res.headers.Allow, "GET, HEAD", method)
    assert.equal(res.headers.Location, undefined, method)
  }
  assert.equal(reads, 2)
})

test("AC-8 with no stored URL, the static 404 page ignores the query string", async () => {
  for (const stored of [undefined, null, ""]) {
    const res = await call(
      "/?p=rsvp&e=<script>alert(1)</script>&q=%3Cb%3EAli%3C/b%3E&x=" +
        "z".repeat(3000),
      { stored },
    )
    assert.equal(res.status, 404)
    assert.match(res.headers["Content-Type"], /text\/html/)
    assert.equal(res.body, resolveRsvpRedirect(null).body)
    assert.doesNotMatch(res.body, /script>alert|Ali|zzz/)
  }
})

test("AC-9 every response is Cache-Control: no-store", async () => {
  const fits = 2048 - `${BASE}?q=`.length
  const responses = [
    await call("/?e=x"), // 302
    await call(`/?q=${"a".repeat(fits + 1)}`), // 400
    await call("/?e=x", { stored: null }), // 404
    await call("/?e=x", { method: "POST" }), // 405
  ]
  assert.deepEqual(
    responses.map(r => r.status),
    [302, 400, 404, 405],
  )
  for (const res of responses) {
    assert.equal(res.headers["Cache-Control"], "no-store")
  }
})

test("AC-1 AC-4 AC-6 over real HTTP: Location parses back to what was sent", async () => {
  const server = http.createServer(async (req, res) => {
    const result = await handleRsvpRequest(req.method, req.url, async () => BASE)
    res.writeHead(result.status, result.headers)
    res.end(req.method === "HEAD" ? undefined : result.body)
  })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address()
  try {
    const sent = new URLSearchParams([
      ["p", "rsvp"],
      ["e", EVENT],
      ["q", "Ali & Sons #1\r\nX-Evil: 1"],
      ["k", "secret"],
    ])
    for (const method of ["GET", "HEAD"]) {
      const res = await fetch(`http://127.0.0.1:${port}/rsvp?${sent}`, {
        method,
        redirect: "manual",
      })
      assert.equal(res.status, 302)
      assert.equal(res.headers.get("x-evil"), null)
      assert.equal(res.headers.get("cache-control"), "no-store")
      assert.deepEqual(pairs(res.headers.get("location")), [
        ["p", "rsvp"],
        ["e", EVENT],
        ["q", "Ali & Sons #1\r\nX-Evil: 1"],
      ])
    }
    const post = await fetch(`http://127.0.0.1:${port}/rsvp?e=x`, {
      method: "POST",
      redirect: "manual",
    })
    assert.equal(post.status, 405)
    assert.equal(post.headers.get("allow"), "GET, HEAD")
  } finally {
    server.close()
  }
})
