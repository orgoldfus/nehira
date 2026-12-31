# Nehira (נהירא)

Nehira is a local Hebrew study guide to the Babylonian Talmud. A learner
selects an amud (one side of a folio) and opens a sugya (a discussion that
may span several amudim). See [README.md](README.md) for the study flow,
configuration and cache behavior, and [ARTWORK.md](ARTWORK.md) for illustrations.

## Run and verify

Run commands from the repository root. Use `mise run setup` to install the
Bun toolchain pinned in [mise.toml](mise.toml) and dependencies from
`bun.lock`. The dev, test and build tasks include setup.

- `mise run dev` serves the app at `http://127.0.0.1:5173` by default.
  Bun loads `.env`. Opening a page or lesson can trigger paid OpenAI calls.
  For a local UI check without generation, use `OPENAI_API_KEY='' mise run dev`.
- `mise run test` runs the suite with external services mocked. To focus on
  one file after setup, run `mise exec -- bun test --no-env-file test/sugyot.test.ts`.
- Run `mise run ci` after code, test or tooling changes. It runs formatting
  checks, lint, tests, mise task validation, type checking and the browser
  build. The build replaces `dist/`. The separate `mise run secrets` task
  scans committed Git history.
- For UI changes, check the affected flow in Hebrew at desktop and mobile
  widths. `src/Picker.tsx` renders different controls at 650px and below.

## Editing conventions

- Use strict TypeScript, explicit local import extensions, single quotes and
  no semicolons. `mise run format` formats source, tests and mise configuration.
- Keep the React UI right-to-left and user-facing copy in Hebrew, including
  server errors. Preserve hash links in `src/navigation.ts` and existing
  browser bookmarks in `src/main.tsx`.
- Keep `server/index.ts` bound to loopback and preserve its API origin checks.
  Everything in `public/` ships to the browser. Keep credentials server-side.
  Exclude keys, source text, prompts and model responses from logs.
- Add regression tests under `test/` for changed behavior. Follow
  `test/database.test.ts` to inject services into `createLibrary` and use
  in-memory or temporary SQLite databases. Leave the user's `.data/` intact.

## Mapping and lesson generation

- `src/study.ts` defines the shared types. Segment ranges are **1-based and
  inclusive**. A page link uses the selected amud's local start. The SQLite
  lesson key in `server/database.ts` uses the first part of the entire sugya.
- In `server/sugyot.ts`, map only uncovered ranges. Use `pages()` to walk
  valid amudim within a tractate. Test a sugya opened from both sides of
  a page boundary and verify that both resolve to one lesson.
- In `server/analysis.ts`, use only Gemara for mapping and diagrams.
  Diagram citations count continuously from 1 across the sugya's excerpts.
  Use `citation()` to resolve them. Preceding context and commentary belong
  only in the explanation and never change citation numbering.
- Keep model output validation before persistence in `server/library.ts`.
  Preserve shared in-flight requests, retries after failure and access to
  saved lessons when generation is disabled. Prompt changes alone do not
  invalidate saved lessons.
