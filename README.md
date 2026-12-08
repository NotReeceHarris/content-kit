# Content Kit

A prototype Git-based CMS in the spirit of [Pages CMS](https://pagescms.org), with
no server: a static site on GitHub Pages that reads and commits content through
the GitHub API. Same stack as Discussion Kit (SvelteKit, Tailwind, static
adapter).

- Edit collections and single files through forms generated from `.pages.yml`
- Markdown editor with preview, and a media library with uploads
- Every save is a commit, with a check for changes made since you opened the file
- A demo mode that needs no GitHub account

## Try it

Needs Node 22.13 or newer.

```sh
npm install
npm run dev
```

Click **Try the demo**. It runs against an in-memory repository, so no account or
token is needed and nothing is sent to GitHub.

## Use it on a real repository

1. Set up **Sign in with GitHub**: see
   [oauth-proxy/README.md](oauth-proxy/README.md). Until you have, the sign-in
   screen asks for a
   [fine-grained token](https://github.com/settings/personal-access-tokens/new)
   instead, with **Contents: read and write** on your content repository.
2. Sign in and choose a repository from the list of those your GitHub App is
   installed on. The app remembers it; switch with the repository button in the
   header. With a token you type `owner/name` instead, and a deployed copy opens
   the repository it was built from.
3. If the repository has no `.pages.yml`, open **Configuration** and commit the
   starter template.

Every save is a real commit. The first time, a repository opens on its default
branch; if it has more than one, the header has a branch picker, and the app
remembers your choice. Try a scratch repository or branch first.

## Deploy

1. In the repository, set **Settings → Pages → Source** to **GitHub Actions**.
2. Push to `main`. The workflow type-checks, tests, builds and publishes.

The workflow assumes a project site (`<user>.github.io/<repo>`). For a custom
domain or a `<user>.github.io` repository, set `BASE_PATH` to `''` in
`.github/workflows/deploy.yml`.

For sign-in on the deployed site, its address must be a callback URL of your
GitHub App and its origin allowed by the Worker.

> **Security note.** Your sign-in is kept in the browser's `localStorage`, which
> is shared by everything on the same origin. All project sites under
> `<user>.github.io` share one origin, so any other page you publish there could
> read it. Use a custom domain for a real deployment, and give the sign-in access
> to the content repository only (a GitHub App installed on it, or a fine-grained
> token).

## App settings: `cms.config.ts`

| Option | Default | Purpose |
| --- | --- | --- |
| `site.name`, `site.description` | Content Kit | Shown in the header and sign-in screen |
| `repo.owner`, `repo.name` | with a GitHub App, none: users pick from the list. Otherwise the repository it was built from | Opened after sign-in |
| `repo.branch` | the default branch | |
| `allowRepoSwitch` | `true` | Let users open other repositories |
| `configPath` | `.pages.yml` | Content configuration file |
| `auth.oauth.clientId`, `.proxyUrl` | empty | Sign in with GitHub |
| `auth.oauth.appSlug` | empty | Your GitHub App's URL name, for install links |
| `auth.oauth.scope` | `repo` | Used by an OAuth app only |
| `auth.allowToken` | `true` | Token sign-in, only while GitHub sign-in isn't set up |
| `demo` | `true` | Show the demo button |

`allowRepoSwitch: false` keeps the app's screens on one repository. It is not a
security boundary: what a user can change is decided by their GitHub access.

## Content settings: `.pages.yml`

Content is described by a file in the content repository, using a subset of the
[Pages CMS format](https://pagescms.org/docs/configuration/).

```yaml
media:
  input: static/uploads   # folder in the repository
  output: /uploads        # prefix written into content
  categories: [image]

content:
  - name: blog
    label: Blog posts
    type: collection
    path: content/blog
    filename: '{primary}.md'
    view:
      fields: [title, date, draft]
    fields:
      - { name: title, type: string, required: true }
      - { name: date, type: date }
      - { name: description, type: text, options: { maxlength: 200 } }
      - { name: draft, type: boolean, default: true }
      - { name: body, type: rich-text }
```

| Area | Supported | Not yet |
| --- | --- | --- |
| Content | `collection`, `file`, `group`, `components`, subfolders, `exclude`, `operations`, `view.fields` / `primary` / `default` | `actions`, `i18n`, `settings`, custom `delimiters` |
| Formats | YAML front matter, JSON, YAML, plain source | TOML, JSON front matter, datagrid (these open as source) |
| Fields | string, text, rich-text, code, number, boolean, date, select, image, file, object, uuid | `reference` (plain text), `block` (raw YAML), top-level list files (source) |
| Field options | `list`, `required`, `pattern`, `default`, `hidden`, `readonly`, `minlength`, `maxlength`, number `min` / `max` | date `min` / `max`, image `rename` / `maxsize` |
| Media | several libraries, `categories`, `extensions` | `rename`, `maxsize`, creating folders |

Uploaded filenames are always converted to lowercase with hyphens, whatever
`rename` says. The subset has had little testing against real-world configs.

## How saving works

- Each save is one atomic commit (`createCommitOnBranch`), so a rename or a
  multi-file upload can't half-happen.
- Before writing, the app checks that the file is still the version you opened. If
  it changed, you choose between loading theirs and overwriting. Unrelated commits
  on the branch don't block you.
- Front matter and YAML edits are spliced into the original text: unknown keys,
  comments and formatting stay. Rewriting a list reformats that list only.
- JSON files keep key order and indentation but are re-serialised, so inline
  objects expand onto several lines.
- A file that can't be parsed opens as plain text instead of being rewritten.

## Development

```sh
npm test         # unit tests
npm run check    # type check
npm run build    # static site in build/
```

```
cms.config.ts            app settings
src/lib/content/         .pages.yml reader, file parsing, validation
src/lib/github/          Backend interface: GitHub API and in-memory demo
src/lib/components/      editor, form fields, media library
src/routes/              pages
oauth-proxy/             sign-in Cloudflare Worker
tests/                   unit tests
```

The tests validate the GraphQL queries against GitHub's published schema, but
mock the responses. A valid query can still behave differently from its mock, so
try changes to `src/lib/github/github.ts` against a scratch repository too.

## Prototype limits

- A collection folder loads in one query, with no pagination. Very large folders
  will be slow or fail.
- Uploads are capped at 10 MB.
- With a token, repository suggestions show the first 100. So does the branch
  list.
- No drafts or pull request workflow: saves go straight to the selected branch.
- Links don't include the repository, so a shared URL opens in whichever
  repository the viewer last used.
- Unit tests cover content parsing, both backends, token renewal and the sign-in
  Worker, not the Svelte components or session handling.

## License

[GPL-3.0](LICENSE)
