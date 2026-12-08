/** Files in the demo repository */

const art = (a: string, b: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="${a}"/><circle cx="470" cy="110" r="70" fill="${b}"/><path d="M0 360 190 150l130 140 90-90 230 160z" fill="${b}" opacity=".7"/></svg>\n`;

export const SEED: Record<string, string> = {
	'.pages.yml': `media:
  input: media
  output: /media

components:
  seo:
    type: object
    fields:
      - { name: description, label: Description, type: text }
      - { name: noindex, label: Hide from search engines, type: boolean }

content:
  - name: posts
    label: Posts
    type: collection
    path: content/posts
    filename: '{year}-{month}-{day}-{primary}.md'
    view:
      fields: [title, date, draft]
      default: { sort: date, order: desc }
    fields:
      - { name: title, label: Title, type: string, required: true }
      - { name: date, label: Date, type: date }
      - { name: draft, label: Draft, type: boolean }
      - { name: cover, label: Cover image, type: image }
      - { name: tags, label: Tags, type: string, list: true }
      - { name: seo, label: SEO, component: seo }
      - { name: body, label: Body, type: rich-text }

  - name: pages
    label: Pages
    type: collection
    path: content/pages
    filename: '{primary}.md'
    fields:
      - { name: title, label: Title, type: string, required: true }
      - { name: body, label: Body, type: rich-text }

  - name: settings
    label: Site settings
    type: file
    path: data/settings.json
    fields:
      - { name: siteName, label: Site name, type: string, required: true }
      - { name: tagline, label: Tagline, type: string }
      - name: theme
        label: Theme
        type: select
        options: { values: [light, dark, system] }
      - name: links
        label: Navigation links
        type: object
        list: true
        fields:
          - { name: label, label: Label, type: string, required: true }
          - { name: url, label: URL, type: string, required: true }
`,
	'content/posts/2026-11-02-hello-world.md': `---
title: Hello world
date: 2026-11-02
draft: false
cover: /media/mountains.svg
tags: [news, meta]
# comments and keys the form doesn't know about are kept on save
layout: post
---

Welcome to **Content Kit**, a CMS that is nothing but static files.

## How it works

- You edit a form
- The app builds the file
- GitHub stores it as a commit
`,
	'content/posts/2026-11-20-second-post.md': `---
title: A second post
date: 2026-11-20
draft: false
tags: [guides]
---

Everything here lives in memory. Nothing leaves your browser.
`,
	'content/posts/2026-12-01-work-in-progress.md': `---
title: Work in progress
date: 2026-12-01
draft: true
---

Still writing this one.
`,
	'content/pages/about.md': `---
title: About
---

This page is a Markdown file with front matter.
`,
	'data/settings.json': `{
  "siteName": "My static site",
  "tagline": "Published from a Git repository",
  "theme": "system",
  "links": [
    { "label": "Home", "url": "/" },
    { "label": "About", "url": "/about" }
  ]
}
`,
	'media/mountains.svg': art('#1e293b', '#60a5fa'),
	'media/sunrise.svg': art('#7c2d12', '#fbbf24')
};
