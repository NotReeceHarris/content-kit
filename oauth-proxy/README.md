# Sign in with GitHub

Finishing a GitHub sign-in needs the app's client secret, and GitHub doesn't
allow that call from a browser. This small Cloudflare Worker does that one step,
and renews tokens when they expire. Everything else goes from the browser
straight to GitHub.

Setup takes a GitHub App, the Worker and three values in `cms.config.ts`.

## 1. Register a GitHub App

Open this link with the `<...>` parts replaced, or fill in the same fields under
[Developer settings](https://github.com/settings/apps/new):

```
https://github.com/settings/apps/new?name=<unique-name>&url=https://<user>.github.io/<repo>/&callback_urls[]=https://<user>.github.io/<repo>/auth/callback&callback_urls[]=http://localhost:5173/auth/callback&contents=write&webhook_active=false
```

Check these before creating it:

- **Callback URLs:** where you host the CMS, plus `localhost` for development.
- **Webhook:** not active.
- **Repository permissions:** Contents, read and write. Nothing else is needed.
- **Request user authorization (OAuth) during installation:** off.
- **Where can this app be installed:** if the content repository belongs to
  another account or an organisation, choose **Any account**, or register the app
  under that organisation instead.

Leave token expiry on; the app renews tokens itself.

Then note the **Client ID**, and generate a **client secret**.

## 2. Install the app on the content repository

On the app's settings page, choose **Install App**, then pick the account and
only the repositories to edit. Without this step you can sign in, but not save,
and a private repository won't open.

## 3. Deploy the Worker

In `wrangler.toml`, set `GITHUB_CLIENT_ID`, and set `ALLOWED_ORIGINS` to where
the CMS is hosted. An origin is the scheme and host only, with no path. Then,
from this folder:

```sh
npx wrangler deploy
npx wrangler secret put GITHUB_CLIENT_SECRET
```

The secret goes only into Wrangler's prompt. Never put it in a file here.

## 4. Configure the app

In `cms.config.ts`:

```ts
auth: {
  oauth: {
    clientId: '<Client ID>',
    proxyUrl: 'https://content-kit-oauth.<your-subdomain>.workers.dev',
    appSlug: '<the last part of github.com/apps/...>'
  }
}
```

The sign-in screen now shows **Sign in with GitHub** and no token field. To try
it locally, run `npm run dev` and open <http://localhost:5173>.

## What the sign-in can reach

Only what both you and the app can: the repositories it is installed on, and only
their contents.

The browser keeps the access token (8 hours) and the refresh token that renews it
(6 months) in `localStorage`. **Sign out** removes them from that browser; to cut
off access entirely, revoke the app under GitHub's
[Applications settings](https://github.com/settings/apps/authorizations).

## Using an OAuth app instead

It also works: leave `appSlug` empty, and there is nothing to install. The catch
is reach. An OAuth app can't be limited to one repository, and the default `repo`
scope covers every repository you can access, private ones included. If your
content is public, set `auth.oauth.scope` to `public_repo`. Organisation
repositories may also need an owner to approve the app.
