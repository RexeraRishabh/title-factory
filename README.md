# title-factory

## Adding a feature

1. Add one file, `src/features/NAME.ts`, exporting a feature: its `routes` (method, pattern, an example address and a handler), and optionally its `fileSection` for the file page, its `styles` and its upload `problems` (see `src/feature.ts`).
2. Add one line to the list in `src/features/index.ts`; the list's order is the order of sections on the file page.
3. Add one browser case under `e2e/cases` with `"feature"` set to the feature's name.
4. Add one entry to `featureMap` in `mainworks.json`, keeping the entries in alphabetical order by name.

`src/server.ts`, `src/pages/file.ts` and `src/pages/layout.ts` only loop over the list; a feature never edits them.
