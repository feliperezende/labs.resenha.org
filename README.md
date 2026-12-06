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

The page title is "filmes & séries". Movies and series share Minha lista and
Recomendações da semana. A chip row filters both: Todos, Filmes, Séries.
`?tipo=filme` and `?tipo=serie` select the same filter; no param is Todos.

`/filmes/stories` is a full-screen stories view. With no `c`, it opens the family collection, so older links keep working. `?c=familia|semana|series|lista|videos` selects a collection, and `?semana=YYYY-MM-DD` picks the week for family and for the adult weekly picks. Finishing a collection continues into the next one, and the last one closes. `/filmes` has a row of story bubbles plus a "ver em stories" button on each section. Dexter is left out of every collection.

### Schema (`schemaVersion: 2`)

Top level: `updated` (`YYYY-MM-DD`), `taste` (one line, shown as a note),
`watchlist` (Minha lista), `weeks` (Recomendações da semana, rendered newest
first).

Each week is `{ "weekOf": "YYYY-MM-DD", "picks": [ ... ] }`.

A title:

| field | required | notes |
| --- | --- | --- |
| `id` | yes | unique slug, used as the anchor |
| `kind` | yes | `film`, `series`, `miniseries`, `documentary`, `docuseries`, `special` |
| `type` | yes | `movie`, `series`, or `video`. Drives the filter. A feature documentary or a one-off special is `movie`; a miniseries or docuseries is `series`. Videos live in the top-level `videos` array and are not looked up on IMDb |
| `seasons` | series | season count, integer ≥ 1. The card shows this instead of a movie runtime |
| `episodes` | no | episode count when the full order is known |
| `seasonEpisodes` | no | episode count per season, in season order, e.g. `[6, 6]`. Must sum to `episodes` and match `seasons` |
| `titlePt` | yes | name shown on the card |
| `titleOriginal` | yes | hidden when it matches `titlePt` |
| `year` | yes | number, or `"2025–"` while a series is still running |
| `imdbId` | movies | `tt` + 7 or 8 digits. The card links to `https://www.imdb.com/title/{imdbId}/`. Omit for `video` |
| `synopsisPt` | yes | pt-BR. `synopsisEn` is optional reference text |
| `cast` | yes | main cast. `castLabel` overrides the heading (`elenco`, `vozes`, `com`) |
| `whereToWatch` | yes | `{ "name", "kind", "detail?" }`. `kind` is `stream`, `theatrical` or `buy` |
| `status` | watchlist | `to-watch` or `watched`. With `myRating`, a watched card shows `assistido · nota 10/10`. With `opinion` and no `myRating`, it shows `assistido · gostei` and no score |
| `imdbRating` | no | number 0–10, or `null` when IMDb has no score. Never invent one |
| `imdbVotesLabel` | no | already formatted, e.g. `"17 mil"` |
| `imdbFetchedAt`, `imdbSource` | no | when and where the score was read |
| `poster` | no | `null` uses `public/filmes/{imdbId}.jpg`. A path or `https://` URL overrides it |
| `directors`, `creators` | no | string arrays |
| `releaseDate` | no | `YYYY-MM-DD`. Brazil-only dates belong in `whereToWatch.detail` |
| `runtimeMinutes` | series | movie length, or a typical episode length. `runtimeLabel` replaces it when the episode length is a range (e.g. `"45–62 min"`). A series needs one of the two |
| `recommendation` | watchlist | `{ "by", "on", "channel" }`. `by` is a person; `channel` is e.g. `"TikTok"` |
| `myRating`, `opinion` | no | filled in after he watches it. `myRating` is optional, 0–10. `opinion` can stand alone, with no number |
| `watchedOn` | no | `YYYY-MM-DD`, the day he watched it |
| `watchedWith` | no | who he watched it with. The card prints `com {watchedWith}` |
| `familyFriendly` | no | `true` prints `para a família` |
| `audienceLabel` | no | sticker used instead of `para a família`, e.g. `para os pequenos` |
| `ageRating` | no | classificação indicativa, e.g. `Livre`, `6`, `10`. Shown on the card and on the stories slide |
| `reason` | picks | why it fits, pt-BR |
| `group` | no | `"familia"` files the pick under "com o filho" |
| `alsoWeeks` | no | dates (`YYYY-MM-DD`) when an entry already on the page is also a pick that week. The card is tagged and not copied |
| `aka` | no | other titles in circulation |

### Episódios assistidos

Séries com `episodes` ganham um marcador de progresso no card e um slide
"Episódios" no carrossel, agrupado por temporada quando `seasonEpisodes`
existe. Tocar num episódio marca ou desmarca como assistido. O estado fica no
`localStorage` do navegador, na chave `filmes:episodios:<id>`, no formato
`["1:1", "2:5"]` (temporada:episódio); não altera `filmes.json` nem
sincroniza entre dispositivos.

`npm run enrich` fills empty metadata for ids already in the file. It reads
the IMDb suggestion API (official title and poster) and Cinemeta for plot,
cast, runtime and a cached rating. A Cinemeta row is kept only when its name
matches the IMDb title — the movie route sometimes returns a different film
for a series id. Set `OMDB_API_KEY`
(https://www.omdbapi.com/apikey.aspx) and the same command prefers OMDb for
rating, votes, plot, cast and runtime. It does not overwrite `synopsisPt`,
`whereToWatch`, `titlePt`, `recommendation`, `status`, `myRating`, `opinion`,
`reason`, `group`, `type`, `seasons` or `episodes`. It sets `type` from `kind`
when `type` is still empty, and it does not invent a season count. `--refresh`
replaces ratings too. `--add tt1234567`
appends a stub to the watchlist first. A source with no score leaves
`imdbRating` null.

## Deploy

Pushes to `master` build and publish through `.github/workflows/deploy.yml`.
Details, including the custom-domain switch, are in `docs/DEPLOY.md`.

## Stack

- Astro 7 (static output) + content collections (glob loader, Zod schema)
- Tailwind CSS v4 (CSS-first `@theme` in `src/styles/global.css`)
- No client-side JS beyond CSS animations; no framework islands