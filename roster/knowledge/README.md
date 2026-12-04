# Collavue Guide knowledge base

This folder is what Collavue Guide knows. Each `.md` file is one guide note:

- The block between the `---` lines describes the note: `id`, `title`, `audience` (`brand`, `creator` or `both`), `topic`, `keywords`, example `questions` (separated by `|`), and optional `actions` (`Label -> /app/route`, separated by `;`).
- The text below it is the answer. The first paragraph is the short answer; `- ` lines become bullets; `**bold**` works.

The same notes are kept as Google Docs in the [Collavue Guide · training data](https://drive.google.com/drive/folders/1JHdgn9zOmDCKeu3q5lyiSVBt7ghxr240) folder in Google Drive, so the team can edit them there. `HOW-TO-TRAIN.md` is the guide for editors; it is also in that folder as "How to train Collavue Guide". After editing, export the docs back into this folder (or edit here) and run:

```bash
npm run knowledge
```

That rebuilds `src/knowledge/articles.json`, which the app ships with. In production the backend reads the Drive folder directly and re-indexes it, so edits go live without an app update.

Guide notes are general information, not legal or tax advice. Keep rules and numbers current, and note the source.
