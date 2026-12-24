# lwsluiter.au

The website of Lucas William Sluiter.

- `index.html` is the whole site.
- `data/essays.json` holds the essays. Edit it through the editor at /admin, not by hand.
- `admin/` is the editor. Its code is in `tools/editor`; after changing it, run `npm install && npm run build` there to remake `admin/editor.js`.
- `draft/` opens a draft shared by link; `shared/` holds those copies, encrypted. Drafts themselves are in the private repository `lwsluiter-drafts`.
- `admin/old/` is the previous editor, kept as a fallback.
