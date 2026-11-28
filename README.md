# labs.resenha.org

A living lab notebook — curated technical experiments across systems, mobile and web.
Astro + Tailwind v4, static, deployed to GitHub Pages by GitHub Actions.

## Commands

```
npm install
npm run dev -- --port 4322     # http://localhost:4322
npm run build                  # → dist/
npm run preview
```

## Content

Experiments are markdown files in `src/content/experiments/<slug>.md`; the frontmatter
schema lives in `src/content.config.ts`. Pages read the collection — never hardcode
cards in a template.

Adding an entry:

```
npm run new:entry -- my-project   # scaffold (optional helper, see scripts/)
```

The prose sections (`Hypothesis`, `Retrospective`) are written by hand, in Felipe's
voice. Entries generated from repo evidence carry a `DRAFT` comment at the top.

## Filmes

`/filmes` is Felipe's watch page: what people recommended to him, and a weekly
pick list. The UI is pt-BR. Everything on the page comes from one file:

```
src/data/filmes.json
```

Posters live in `public/filmes/{imdbId}.jpg` (downloaded, so the page makes no
third-party image request). Adding a title is appending an object and pushing.

### Schema (`schemaVersion: 1`)

Top level: `updated` (`YYYY-MM-DD`), `taste` (one line, shown as a note),
`watchlist` (Minha lista), `weeks` (Recomendações da semana, rendered newest
first).

Each week is `{ "weekOf": "YYYY-MM-DD", "picks": [ ... ] }`.

A title:

| field | required | notes |
| --- | --- | --- |
| `id` | yes | unique slug, used as the anchor |
| `kind` | yes | `film`, `series`, `miniseries`, `documentary`, `docuseries`, `special` |
| `titlePt` | yes | name shown on the card |
| `titleOriginal` | yes | hidden when it matches `titlePt` |
| `year` | yes | number, or `"2025–"` while a series is still running |
| `imdbId` | yes | `tt` + 7 or 8 digits. The card links to `https://www.imdb.com/title/{imdbId}/` |
| `synopsisPt` | yes | pt-BR. `synopsisEn` is optional reference text |
| `cast` | yes | main cast. `castLabel` overrides the heading (`elenco`, `vozes`, `com`) |
| `whereToWatch` | yes | `{ "name", "kind", "detail?" }`. `kind` is `stream`, `theatrical` or `buy` |
| `status` | watchlist | `to-watch` or `watched` |
| `imdbRating` | no | number 0–10, or `null` when IMDb has no score. Never invent one |
| `imdbVotesLabel` | no | already formatted, e.g. `"17 mil"` |
| `imdbFetchedAt`, `imdbSource` | no | when and where the score was read |
| `poster` | no | `null` uses `public/filmes/{imdbId}.jpg`. A path or `https://` URL overrides it |
| `directors`, `creators` | no | string arrays |
| `releaseDate` | no | `YYYY-MM-DD`. Brazil-only dates belong in `whereToWatch.detail` |
| `runtimeMinutes` | no | feature length, or a typical episode. `runtimeLabel` replaces it (a range) |
| `recommendation` | watchlist | `{ "by", "on", "channel" }`. `by` is a person; `channel` is e.g. `"TikTok"` |
| `myRating`, `opinion` | no | filled in after he watches it. `myRating` is 0–10 |
| `reason` | picks | why it fits, pt-BR |
| `group` | no | `"familia"` files the pick under "com o filho" |
| `aka` | no | other titles in circulation |

`npm run enrich` fills empty metadata for ids already in the file. It reads
the IMDb suggestion API (official title and poster) and Cinemeta for plot,
cast, runtime and a cached rating. A Cinemeta row is kept only when its name
matches the IMDb title — the movie route sometimes returns a different film
for a series id. Set `OMDB_API_KEY`
(https://www.omdbapi.com/apikey.aspx) and the same command prefers OMDb for
rating, votes, plot, cast and runtime. It does not overwrite `synopsisPt`,
`whereToWatch`, `titlePt`, `recommendation`, `status`, `myRating`, `opinion`,
`reason` or `group`. `--refresh` replaces ratings too. `--add tt1234567`
appends a stub to the watchlist first. A source with no score leaves
`imdbRating` null.

## Deploy

Pushes to `master` build and publish through `.github/workflows/deploy.yml`.
Details, including the custom-domain switch, are in `docs/DEPLOY.md`.

## Stack

- Astro 7 (static output) + content collections (glob loader, Zod schema)
- Tailwind CSS v4 (CSS-first `@theme` in `src/styles/global.css`)
- No client-side JS beyond CSS animations; no framework islands