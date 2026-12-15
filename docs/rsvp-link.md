# RSVP link

Admins can choose where `https://sandiegojamaat.net/rsvp` sends people, without a code change or a deploy.

The admin stores one **Base URL**, once: for the miqaat RSVP app, its `/exec` address. Each short link carries its own miqaat in the query string, and the function passes it on:

```text
sandiegojamaat.net/rsvp?p=rsvp&e=2026-12-14-some-miqaat
  -> https://script.google.com/macros/s/<deployment-id>/exec?p=rsvp&e=2026-12-14-some-miqaat
```

Short-link shape: `sandiegojamaat.net/rsvp?p=rsvp&e=<event id>`, optionally with `&q=<family name>`.

## How it works

```text
visitor ──> sandiegojamaat.net/rsvp ──> Netlify redirect (website repo) ──> rsvpRedirect function ──302──> configured URL
```

- The destination is stored in Firestore at `settings/rsvp` (`url`, `updatedAt`, `updatedBy`).
- `rsvpRedirect` (public HTTP function) reads that document and answers with a `302` to the stored URL plus the forwarded query parameters (see below). Every answer sends `Cache-Control: no-store`, so a change takes effect at once. When no URL is set, it shows a short static "no RSVP open right now" page with status `404`, whatever the query string; nothing from the query string goes in the page.
- Only `GET` and `HEAD` redirect. Any other method gets `405` with `Allow: GET, HEAD`.
- `getRsvpLink` and `setRsvpLink` (callable functions) let the admin panel read and change the URL. They check the caller's `admins/{uid}` document on the server. Only admins with `permissions.manage_links` or `permissions.manage_admin_accounts` can use them.
- `setRsvpLink` accepts only absolute `http://` or `https://` URLs with no username or password. It refuses `sandiegojamaat.net/rsvp` itself, so an admin cannot create a redirect loop. `rsvpRedirect` checks the stored value again before it redirects.
- The browser never writes `settings/rsvp` directly. Only the Admin SDK writes it, so no Firestore rule change is needed. Keep client access to `settings/**` denied.

## Query string forwarding

The code is in `functions/src/rsvp.ts` (`FORWARDED_PARAMS`, `buildRsvpLocation`, `handleRsvpRequest`).

- **Allow-list.** Only `p` (page), `e` (event id) and `q` (family name) are forwarded. Names match exactly, case included (`E` is dropped). Every other parameter, such as `k`, `utm_source` or `fbclid`, is dropped. To forward another parameter, add it to `FORWARDED_PARAMS`.
- **Merge rule.** If the stored URL already has a parameter with the same name as a forwarded one, the incoming value replaces every stored value of that name. Stored parameters with other names stay as stored. A fragment (`#...`) on the stored URL is dropped. Forwarded parameters go after the kept stored ones, in the order they arrived; repeated names (`e=a&e=b`) keep all values in order.
- **Values arrive unchanged.** Each value is decoded once and encoded once (`encodeURIComponent`, so a space becomes `%20`), so `Ali & Sons #1`, `a+b`, `100%`, an empty value or a URL-looking value reach the app exactly as sent. A raw `+` in the incoming query means a space, as in any web form.
- **Safety.** Scheme, host and path always come from the stored URL, and the stored URL is validated again on every hit (http or https, no user name or password, not `sandiegojamaat.net/rsvp`). Encoded values cannot hold a line break, so they cannot add a header.
- **Length limit.** If the resulting `Location` is longer than 2048 characters, the function answers `400` with a short static message and does not redirect.

The Netlify rule in the website repo passes the query string to the function unchanged: Netlify forwards query parameters by default when a rule does not match on them.

### Manual check

Run after a deploy (replace the hosts for a preview):

```shell
# 1. Event and name are forwarded through the website redirect and the function
curl -sIL --max-redirs 5 'https://sandiegojamaat.net/rsvp?p=rsvp&e=2026-12-14-some-miqaat&q=Ali%20%26%20Sons' | grep -i -E '^(HTTP|location)'

# 2. Other parameters are dropped
curl -sI 'https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect?p=rsvp&e=x&k=secret&utm_source=a' | grep -i '^location'

# 3. Wrong method: prints 405
curl -s -o /dev/null -w '%{http_code}\n' -X POST 'https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect?p=rsvp&e=x'

# 4. Nothing stored (before a link is set): prints 404
curl -s -o /dev/null -w '%{http_code}\n' 'https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect?p=rsvp&e=x'
```

Command 1 should show a `302` to the function, then a `302` whose `Location` ends with `?p=rsvp&e=2026-12-14-some-miqaat&q=Ali%20%26%20Sons`. Command 2 shows `p` and `e` but neither `k` nor `utm_source`.

## Admin panel

**Links → RSVP Link** shows the current Base URL, who changed it last and when, and the short-link shape. It also lets you save a new Base URL or clear the link. Saving refuses a URL that points back to the short link.

Admins with **Manage Admin Accounts** see this page automatically. To give access to someone else, edit their account in **Users → Manage Accounts** and set **Manage Links (RSVP)** to `True`.

## One-time setup

1. **Deploy the functions.** After this change is merged to `main`, release it to the `production` branch. That runs the `Deploy Firebase Functions` workflow, which deploys `rsvpRedirect`, `getRsvpLink` and `setRsvpLink` to `sdj-production`. Then confirm that the function is public:

   ```shell
   curl -sI https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect
   ```

   You should get `404` before a link is set, or `302` after a link is set. If you get `403`, grant `allUsers` the **Cloud Functions Invoker** role on `rsvpRedirect`.

2. **Add the redirect to the website** (`sdjamaat/website`, `netlify.toml`). Put this rule **above** the existing `/*` catch-all rule, because Netlify uses the first rule that matches:

   ```toml
   [[redirects]]
     from = "/rsvp"
     to = "https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect"
     status = 302
     force = true
   ```

   The link works as soon as the website deploys. No Netlify dashboard or DNS change is needed.
