<h1 align="center">
  <a href="https://nehira.up.railway.app/">
    <img src="public/nehira-share.jpg" width="520" alt="נהירא – מדריך לסוגיות התלמוד הבבלי">
  </a>
</h1>

<p align="center">
  Nehira is a Hebrew study guide to the Babylonian Talmud.
</p>

<div dir="rtl">

[פתחו את נהירא](https://nehira.up.railway.app/) לצד דף הגמרא ובחרו מסכת, דף ועמוד. מצאו את הסוגיה לפי הכותרת ומילות הפתיחה. לחצו על הכותרת כדי לקרוא סיכום קצר ולראות את מהלך הדיון בתרשים.

- לחצו על שלב בתרשים כדי לראות את ההסבר לצד לשון הגמרא.
- פתחו את ״הסבר מורחב לסוגיה״ כדי להכיר את הרקע והמושגים ולהבין איך התפתח הדיון ומה התברר בסופו.
- פתחו את ״לשון הסוגיה המלאה״ כדי לקרוא את המקור לפי סדר העמודים, עם קישורים לספריא.
- לחצו על הסימנייה כדי לחזור לסוגיה דרך ״שמורים״ באותו דפדפן.
- כדי לעבור לדף אחר, בחרו ״חזרה לסוגיות״ ולחצו על מראה המקום בראש הרשימה.

**סוגיה שנמשכת על פני כמה עמודים** מופיעה בכל אחד מהם עם מילות הפתיחה מאותו עמוד. הסיכום, ההסבר, התרשים והסימנייה משותפים לכל העמודים של הסוגיה.

</div>

## Getting started

Install [mise](https://mise.jdx.dev/getting-started.html) 2026.12.22 or later. After cloning the repository, review [mise.toml](mise.toml) and run commands from the repository root.

**To run without OpenAI calls**, override any key in `.env` for this session. You can browse tractates, see previously mapped discussions and read saved lessons. A new local database starts empty.

```sh
OPENAI_API_KEY='' mise run dev
```

**To map pages and generate lessons**, [configure an OpenAI API key](#configuration) and start the server normally. Opening a page or lesson can trigger paid API calls.

```sh
mise run dev
```

Either command installs the pinned version of Bun and the dependencies in `bun.lock`, then starts [Nehira on 127.0.0.1:5173](http://127.0.0.1:5173/). Nehira needs an internet connection to fetch missing texts from Sefaria or generate new content.

## Configuration

If you don’t have a `.env` file, copy [`.env.example`](.env.example) to `.env` in the repository root. Set `OPENAI_API_KEY` there and restart the server. Bun loads `.env` automatically. Keep the key server-side and out of version control.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Unset | Enables page mapping and lesson generation. |
| `OPENAI_MODEL` | `gpt-6.3-astra` | Selects the model for mapping, explanations, and diagrams. |
| `PORT` | `5173` | Sets the local server port. |
| `NEHIRA_DB_PATH` | `.data/nehira.sqlite` | Sets the path to the local SQLite database. |

The server uses `reasoning.effort = medium` for all three operations. If you change models, choose one that supports this setting and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Railway

The Dockerfile starts `server/railway.ts`. It accepts requests for the Railway public domain on `PORT` (8080 by default) and forwards them to the loopback server. The health check is `/healthz`.

Use one replica and a persistent volume mounted at `/data`. Production requires an existing `nehira.sqlite` at the volume root and refuses to start if the file is missing or empty. For a first import, use SQLite's `.backup` command to take a consistent snapshot. Keep the database and `.env` out of the build. Subsequent deploys reuse the volume, and local changes do not sync to Railway.

Railway builds and deploys [Nehira](https://nehira.up.railway.app/) on every push to `main` in `orgoldfus/nehira`. Check the commit and deployment status in the production service's **Deployments** tab. The volume is attached to one deployment at a time, so expect a brief interruption.

Leave `OPENAI_API_KEY` unset to use the saved lessons without model calls. To enable generation, add the key to the service's **Variables** and deploy the change. Anyone who can reach the public site can then trigger paid requests. Nehira has no accounts or usage quotas.

## Development

| Command | What it does |
| --- | --- |
| `mise tasks ls` | Lists all tasks and their descriptions. |
| `mise run setup` | Installs the toolchain and dependencies without starting the server. |
| `mise run test` | Runs the tests with mocked external services and no API charges. |
| `mise run format` | Formats the source code, tests, and mise configuration. |
| `mise run check` | Checks formatting, runs the linter and tests, and validates mise tasks. |
| `mise run build` | Checks types and builds the browser assets in `dist/`. |
| `mise run start` | Serves the build created by `mise run build`. |
| `mise run ci` | Runs both GitHub Actions application jobs (`check` and `build`) locally, installing dependencies once. |
| `mise run secrets` | Installs Gitleaks if needed and scans Git history for secrets. |

Use the Git-ignored `mise.local.toml` for personal tool settings. Keep the API key in `.env`.

### Updating tools

`mise.lock` records tool versions and checksums.

1. Change the tool version in `mise.toml`, run `mise lock`, and review the changes to `mise.lock`.
2. When upgrading Bun, also update `packageManager`, `engines`, and `@types/bun` in `package.json`. Run `mise exec -- bun install` to refresh `bun.lock`.
3. Run `mise run ci` and commit the updated lockfiles with the version changes.

## Server logs

The server writes one JSON line per event to the console. Each API request has a `requestId`, also returned in the `X-Request-ID` response header. Use it to trace Sefaria and OpenAI calls across a request, including calls made when mapping extends to adjacent pages.

- `request.finished` reports the HTTP status, duration in milliseconds, cache usage, number of model calls, and total tokens reported for the request.
- `request.aborted` means the connection closed before the response finished.
- `openai.finished` reports the operation (`map`, `explain`, or `diagram`), model, reasoning effort, duration, and input and output token counts for each call. Input counts include cached tokens. Output counts include reasoning tokens.
- `sefaria.fetched` records a new source download.

To investigate a failure, look for a `warn` or `error` event with the same request ID. Logs include source references but omit API keys, source texts, prompts, and model responses.

## Storage and caching

The local server creates the SQLite database on first use. Everyone using the same server shares its saved content. Bookmarks stay in each browser.

A **page** is one side of a folio (an *amud*). A **sugya** is a discussion that can span several pages. Each sugya has one lesson, regardless of which page you open it from.

- **Pages.** The server reads the source text and mapping from SQLite, fetches only missing texts from Sefaria, and maps only uncovered segments. If mapping fails, you can retry from the page.
- **Lessons.** The server loads the saved summary, extended explanation, and diagram. For a new lesson, it makes two model calls in parallel and saves the results together. Expanding the explanation requires no additional request.
- **Commentary.** The server also caches commentary pages. When you open a lesson saved before commentary support was added, the server refreshes the summary and explanation if an API key and relevant commentary are available. It keeps the original diagram. If the refresh fails, the saved explanation remains available.
- **Concurrent requests.** Requests for the same content within one server process share the work in progress. If loading fails or the model response fails validation, a later request can retry.

Saved content survives restarts. Model and prompt changes apply only to newly generated content. To move the database, stop the server before copying the file. On systems with ephemeral disks, point `NEHIRA_DB_PATH` to persistent storage.

## Content generation

### Mapping a page

The server sends the model only unmapped Gemara segments from the selected page and its immediate neighbors in the same tractate. If a sugya reaches the edge of the supplied text, the server adds one page in that direction and repeats the mapping until it finds the boundary or reaches the end of the tractate.

Each sugya groups the questions, objections, answers, and evidence around one central issue. The number of sugyot varies by page.

### Generating a lesson

Both model calls receive the Gemara segments for the entire sugya, numbered consecutively across pages. Each call may incur a charge.

- **Summary and explanation (`explain`).** The model also receives Rashi’s commentary and the Steinsaltz explanation from Sefaria, aligned with the numbered Gemara segments and limited to the sugya. The prompt asks the model to distinguish the Gemara from commentary and attribute interpretations and disagreements to the relevant commentators. It targets a 40–70 word summary and a 150–350 word explanation in 3–5 paragraphs with headings. Links to the supplied commentaries and edition details appear below the explanation.
- **Diagram (`diagram`).** The model receives only the numbered Gemara segments. Each step cites a segment in the sugya.

If commentary is missing, the server generates the explanation from the available sources. After a temporary fetch failure, it retries on the next visit. It requests an updated summary and explanation only if it finds additional relevant commentary.

For the introduction, the server separately gathers up to 5,000 characters of preceding context from the same page and, if needed, up to two earlier pages in the same tractate. It stops at a marker indicating the start of a Mishnah. If a source is unavailable, the explanation uses the available context. This background appears only in the explanation and does not affect the full text of the sugya or the diagram’s citation numbers.

## Sources and limitations

- Page boundaries for 37 tractates come from Sefaria’s [Shape API](https://www.sefaria.org/api/shape/Talmud). The server fetches Hebrew text through [Texts v3](https://developers.sefaria.org/reference/get-v3-texts) and displays the edition and license details Sefaria provides.
- The page lists only sugyot with at least one segment on the selected page. The server checks segment coverage, continuity, and citation ranges. These checks cannot verify the accuracy of an explanation. Consult the original text when studying.
- The Nehira logo pairs the [Hebrew wordmark](public/nehira.svg) with an [open book](public/book.svg).
- See [Artwork and generation prompt](ARTWORK.md) for details about the illustration.

### Gemara reader

Run `mise run build` and `OPENAI_API_KEY='' mise run start`, then open
any amud with **לפתיחת דף הגמרא**. Direct links carry the Sefaria ref, for
example [Shabbat 88a](http://127.0.0.1:5173/daf/index.html?ref=Shabbat.88a).
Old links without a ref still open Berakhot 2a. The reader fetches the
[experimental TorahLM layout](https://torahlm.org/daf/api) and TorahApp
renderer directly in the browser. It requires internet access. The reader
retains the provider's credit and uses the William Davidson edition for
noncommercial study. No layout data goes into SQLite.

If the provider lacks a layout (currently including Niddah) or cannot
highlight a segment, **עימוד חלופי · ספריא** identifies a reading layout
using the same Sefaria Gemara segments as the diagram. The browser adds
Rashi and Tosafot in the margins when available. Only the Gemara is
interactive in either layout.

At widths of 1024 CSS pixels and above, the printed page and the diagram
appear side by side. Select a passage to follow its discussion or use the
diagram to step through multiple explanations of the same passage.
Crossing an amud boundary follows the citation to its local segment. On
smaller screens, use **תרשים** and **דף גמרא** to switch views in place.
The printed page stays mounted while studying this amud. The original
bilingual TorahApp credit appears at the foot of the page and zooms with it.

Free reading requests saved data in the background with `?saved`. These
requests skip mapping and lesson generation. The wide view loads the lesson
automatically. With an API key configured, opening an uncached discussion
or requesting its diagram can trigger generation.

### Railway review environments

Railway creates an isolated volume for each `*-pr-<number>` environment.
On its first start the server downloads `nehira.sqlite` from the private
review bucket, checks the database and installs it only if the file is absent.
Subsequent deploys keep that PR's copy. Review environments disable model
generation. The page picker and direct reader links work as in production.

The service uses two server-only JSON variables with fields `endpoint`,
`bucketName`, `region`, `accessKeyId` and `secretAccessKey`.

- `NEHIRA_REVIEW_SOURCE` holds read-only credentials for the dedicated snapshot
  bucket. The PR inherits these from the base environment. Only allow trusted
  PRs to run with access to this copy of study data.
- `NEHIRA_REVIEW_PUBLISH` uses Railway references to the current environment's
  own bucket. Only production publishes. Never copy literal production write
  credentials into a PR. The server publishes a consistent SQLite snapshot
  on startup and checks for changes every five minutes. If publishing fails,
  existing snapshots remain available and the server retries.

Use a bucket dedicated to the study cache. Keep user data and credentials out
of the database. The production server continues to require its existing
volume and never initializes it from a review snapshot.
