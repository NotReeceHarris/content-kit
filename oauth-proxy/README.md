# OAuth token-exchange proxy

Only needed for the "Continue with GitHub" button. Token sign-in works without it.

GitHub's token endpoint doesn't allow browser requests, so this Cloudflare
Worker (the same one Discussion Kit uses) does that single step: it receives
`POST { code }` and returns `{ access_token }`.

## Setup

1. Create an OAuth app at <https://github.com/settings/developers>. Set the
   callback URL to `https://<user>.github.io/<repo>/auth/callback`, matching
   where you host the CMS.
2. In `wrangler.toml`, set `GITHUB_CLIENT_ID` and `ALLOWED_ORIGINS`. An origin is
   the scheme and host only, with no path.
3. Deploy from this folder and add the client secret:

   ```sh
   npx wrangler deploy
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```

4. In `cms.config.ts`, set `auth.oauth.clientId` and `auth.oauth.proxyUrl`.

An OAuth app has one callback URL, so this setup won't sign you in on
`localhost`. Use token sign-in for local development.

## Access granted

An OAuth app can't be limited to one repository. The default `repo` scope grants
access to every repository the user can reach, private ones included. If your
content is public, set `auth.oauth.scope` to `public_repo`. For access to a
single repository, use a fine-grained token instead.

Organisation repositories may also need an organisation owner to approve the
OAuth app.
