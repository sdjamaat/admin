# RSVP link

Admins can choose where the RSVP short links send people, without a code change or a deploy:

- `https://sandiegojamaat.net/rsvp`
- `https://rsvp.sandiegojamaat.net`

## How it works

```text
visitor ──> sandiegojamaat.net/rsvp ─┐
                                     ├─ Netlify redirect (website repo) ──> rsvpRedirect function ──302──> configured URL
visitor ──> rsvp.sandiegojamaat.net ─┘
```

- The destination is stored in Firestore at `settings/rsvp` (`url`, `updatedAt`, `updatedBy`).
- `rsvpRedirect` (public HTTP function) reads that document and answers with a `302` to the stored URL. It sends `Cache-Control: no-store`, so a change takes effect at once. When no URL is set, it shows a short "no RSVP open right now" page with status `404`.
- `getRsvpLink` and `setRsvpLink` (callable functions) let the admin panel read and change the URL. They check the caller's `admins/{uid}` document on the server. Only admins with `permissions.manage_links` or `permissions.manage_admin_accounts` can use them.
- `setRsvpLink` accepts only absolute `http://` or `https://` URLs with no username or password. It refuses URLs that point back to the RSVP short links, so an admin cannot create a redirect loop. `rsvpRedirect` checks the stored value again before it redirects.
- The browser never writes `settings/rsvp` directly. Only the Admin SDK writes it, so no Firestore rule change is needed. Keep client access to `settings/**` denied.

## Admin panel

**Links → RSVP Link** shows the current destination, who changed it last and when. It also lets you save a new URL or clear the link.

Admins with **Manage Admin Accounts** see this page automatically. To give access to someone else, edit their account in **Users → Manage Accounts** and set **Manage Links (RSVP)** to `True`.

## One-time setup

1. **Deploy the functions.** Merging this change to `main` runs the `Deploy Firebase Functions` workflow, which deploys `rsvpRedirect`, `getRsvpLink` and `setRsvpLink` to `sdj-production`. Then confirm that the function is public:

   ```shell
   curl -sI https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect
   ```

   You should get `404` before a link is set, or `302` after a link is set. If you get `403`, grant `allUsers` the **Cloud Functions Invoker** role on `rsvpRedirect`.

2. **Add the redirects to the website** (`sdjamaat/website`, `netlify.toml`). Put these rules **above** the existing `/*` catch-all rule, because Netlify uses the first rule that matches:

   ```toml
   [[redirects]]
     from = "/rsvp"
     to = "https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect"
     status = 302
     force = true

   [[redirects]]
     from = "https://rsvp.sandiegojamaat.net/*"
     to = "https://us-central1-sdj-production.cloudfunctions.net/rsvpRedirect"
     status = 302
     force = true
   ```

   The `/rsvp` rule works as soon as the website deploys.

3. **Connect the subdomain (optional).** In Netlify, open the website site and go to **Domain management → Add a domain alias**. Add `rsvp.sandiegojamaat.net`. Then, at the DNS provider for `sandiegojamaat.net`, add the `CNAME` record that Netlify shows (`rsvp` → `<website-site>.netlify.app`). Netlify issues the HTTPS certificate automatically. If the subdomain cannot be set up, `sandiegojamaat.net/rsvp` continues to work by itself.
