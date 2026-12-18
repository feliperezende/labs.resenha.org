#!/usr/bin/env node
// Fill empty metadata on src/data/filmes.json.
//
//   npm run enrich                 # every title that still has gaps
//   npm run enrich -- tt1234567    # one IMDb id already in the file
//   npm run enrich -- --add tt1234567
//       append a stub to the watchlist, then fill what the sources know
//   npm run enrich -- --refresh
//       also replace ratings the file already has
//
// No key required. Two public sources:
//   - Cinemeta (https://v3-cinemeta.strem.io) for plot, cast, directors,
//     runtime, year and a cached IMDb rating
//   - IMDb's suggestion API for the official poster, saved to
//     public/filmes/{imdbId}.jpg
//
// Optional, closer to the live IMDb record:
//   OMDB_API_KEY  (free key from https://www.omdbapi.com/apikey.aspx)
//   When set, empty rating / votes / plot / cast / runtime / year / poster
//   and the Country line prefer OMDb. The key is read from the environment,
//   never from argv.
//
// Production countries (ISO 3166-1 alpha-2, main country first):
//   OMDb Country, else the name-matched Cinemeta country string, else
//   Wikidata P495. English names are mapped; an unknown name is skipped.
//
// Hand-written fields are left alone: synopsisPt, whereToWatch, titlePt,
// recommendation, status, myRating, opinion, reason, group, aka, id.
// A rating is written only when a source returns a number. Missing stays null.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = join(root, 'src', 'data', 'filmes.json');
const posterDir = join(root, 'public', 'filmes');

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const add = args.includes('--add');
const onlyId = args.find((arg) => /^tt\d{7,8}$/.test(arg));

const data = JSON.parse(readFileSync(dataPath, 'utf8'));
const omdbKey = process.env.OMDB_API_KEY || '';

function allTitles() {
  return [...data.watchlist, ...data.weeks.flatMap((week) => week.picks)];
}

function empty(value) {
  return value == null || value === '' || (Array.isArray(value) && value.length === 0);
}

function decode(text) {
  return String(text)
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'labs.resenha.org enrich (personal site)', accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function sameTitle(a, b) {
  const left = fold(a);
  const right = fold(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

async function imdbSuggestion(imdbId) {
  const body = await getJson(`https://v3.sg.media-imdb.com/suggestion/x/${imdbId}.json`);
  return body.d?.find((item) => item.id === imdbId) || body.d?.[0] || null;
}

// Cinemeta's /movie/ route sometimes returns a different film for a series id
// (same imdb id, wrong name). Only keep a record whose name matches the IMDb
// suggestion or the title already in the file.
async function fromCinemeta(imdbId, acceptedNames, preferredType = 'movie') {
  const found = [];
  const order = preferredType === 'series' ? ['series', 'movie'] : ['movie', 'series'];
  for (const type of order) {
    try {
      const body = await getJson(`https://v3-cinemeta.strem.io/meta/${type}/${imdbId}.json`);
      const meta = body.meta;
      if (meta?.name && (meta.imdb_id === imdbId || meta.id === imdbId)) found.push(meta);
    } catch {
      // the other type may still exist
    }
  }
  const names = acceptedNames.filter(Boolean);
  const match = found.find((meta) => names.some((name) => sameTitle(meta.name, name)));
  if (match) return match;
  if (found.length > 0) {
    console.warn(`  cinemeta ignorado (${found.map((meta) => meta.name).join(' / ')}) — não bate com o título do IMDb`);
  }
  return null;
}

// Genre labels as Cinemeta, OMDb and JustWatch print them, mapped to pt-BR.
// An unknown label is skipped, never guessed.
const GENRE_PT = {
  action: 'Ação',
  adventure: 'Aventura',
  animation: 'Animação',
  biography: 'Biografia',
  comedy: 'Comédia',
  crime: 'Crime',
  documentary: 'Documentário',
  drama: 'Drama',
  family: 'Família',
  'kids family': 'Família',
  fantasy: 'Fantasia',
  history: 'História',
  horror: 'Terror',
  music: 'Música',
  musical: 'Musical',
  mystery: 'Mistério',
  romance: 'Romance',
  'sci fi': 'Ficção Científica',
  'science fiction': 'Ficção Científica',
  thriller: 'Suspense',
  'mystery thriller': 'Suspense',
  war: 'Guerra',
  western: 'Faroeste',
  sport: 'Esporte',
};

function genresPt(labels) {
  const out = [];
  for (const raw of labels) {
    const key = String(raw || '')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const mapped = GENRE_PT[key];
    if (!mapped) {
      if (key) console.warn(`  gênero sem tradução: ${raw}`);
      continue;
    }
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

async function fromJustWatch(title) {
  const query = `query ($q: String!) {
    popularTitles(country: BR, first: 8, filter: {searchQuery: $q}) {
      edges { node { content(country: BR, language: "pt-BR") { externalIds { imdbId } genres { translation(language: "en") } } } }
    }
  }`;
  const searches = [title.titleOriginal, title.titlePt].filter(Boolean);
  for (const q of searches) {
    const response = await fetch('https://apis.justwatch.com/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'labs.resenha.org enrich (personal site)' },
      body: JSON.stringify({ query, variables: { q } }),
    });
    if (!response.ok) throw new Error(`${response.status} justwatch`);
    const body = await response.json();
    for (const edge of body.data?.popularTitles?.edges || []) {
      const content = edge.node?.content;
      if (content?.externalIds?.imdbId !== title.imdbId) continue;
      return (content.genres || []).map((genre) => genre.translation).filter(Boolean);
    }
  }
  return [];
}

// English names as OMDb and Cinemeta print them. Not a guess about a title.
const COUNTRY_CODES = {
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  brazil: 'BR',
  spain: 'ES',
  france: 'FR',
  australia: 'AU',
  canada: 'CA',
  venezuela: 'VE',
  colombia: 'CO',
  'new zealand': 'NZ',
  japan: 'JP',
  austria: 'AT',
  'czech republic': 'CZ',
  czechia: 'CZ',
  germany: 'DE',
  iceland: 'IS',
  iraq: 'IQ',
  mexico: 'MX',
  italy: 'IT',
  argentina: 'AR',
  portugal: 'PT',
  ireland: 'IE',
  'republic of ireland': 'IE',
  'south korea': 'KR',
  'korea, republic of': 'KR',
  'republic of korea': 'KR',
  china: 'CN',
  'hong kong': 'HK',
  taiwan: 'TW',
  india: 'IN',
  'south africa': 'ZA',
  sweden: 'SE',
  norway: 'NO',
  denmark: 'DK',
  finland: 'FI',
  netherlands: 'NL',
  belgium: 'BE',
  switzerland: 'CH',
  poland: 'PL',
  russia: 'RU',
  'russian federation': 'RU',
  ukraine: 'UA',
  turkey: 'TR',
  israel: 'IL',
  greece: 'GR',
  hungary: 'HU',
  romania: 'RO',
  chile: 'CL',
  peru: 'PE',
  uruguay: 'UY',
  cuba: 'CU',
  'puerto rico': 'PR',
  luxembourg: 'LU',
  'united arab emirates': 'AE',
  qatar: 'QA',
  singapore: 'SG',
  thailand: 'TH',
  indonesia: 'ID',
  philippines: 'PH',
  'west germany': 'DE',
  'soviet union': 'SU',
  yugoslavia: 'YU',
};

function codesFromCountryText(text) {
  if (!text || text === 'N/A') return [];
  const codes = [];
  for (const part of String(text).split(',')) {
    const key = part.trim().toLowerCase();
    if (!key) continue;
    const code = COUNTRY_CODES[key];
    if (!code) {
      console.warn(`  país não mapeado: ${part.trim()}`);
      continue;
    }
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

async function fromWikidata(imdbId) {
  const query = `
    SELECT ?code WHERE {
      ?item wdt:P345 "${imdbId}" .
      ?item p:P495 ?stmt .
      ?stmt ps:P495 ?country .
      ?country wdt:P297 ?code .
    }`;
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`;
  const body = await getJson(url);
  const codes = [];
  for (const row of body.results?.bindings ?? []) {
    const code = row.code?.value;
    if (code && /^[A-Z]{2}$/.test(code) && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

async function fromOmdb(imdbId) {
  if (!omdbKey) return null;
  const url = `https://www.omdbapi.com/?i=${imdbId}&apikey=${encodeURIComponent(omdbKey)}&plot=full`;
  const body = await getJson(url);
  if (body.Response === 'False') {
    console.warn(`  omdb: ${body.Error || 'sem resultado'}`);
    return null;
  }
  return body;
}

function posterFromSuggestion(hit) {
  const image = hit?.i?.imageUrl;
  if (!image) return null;
  // The unsized suggestion URL is the master file. A SX500 rewrite is soft
  // once the stories view shows the poster at most of the phone width.
  return image.replace(/\._V1_.*\.(jpg|png)$/i, '._V1_.jpg');
}

async function downloadPoster(imdbId, hit) {
  const dest = join(posterDir, `${imdbId}.jpg`);
  if (existsSync(dest) && !refresh) return false;
  const url = posterFromSuggestion(hit) || posterFromSuggestion(await imdbSuggestion(imdbId));
  if (!url) {
    console.warn(`  pôster: suggestion API não trouxe imagem para ${imdbId}`);
    return false;
  }
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', referer: 'https://www.imdb.com/' } });
  if (!response.ok) throw new Error(`pôster ${response.status} ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error(`pôster de ${imdbId} não é um JPEG (${bytes.length} bytes)`);
  }
  mkdirSync(posterDir, { recursive: true });
  writeFileSync(dest, bytes);
  console.log(`  pôster: public/filmes/${imdbId}.jpg (${bytes.length} bytes)`);
  return true;
}

function fill(title, key, value) {
  if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) return false;
  // A fresh --add stub uses kind "film" as a placeholder before we know the type.
  const placeholderKind = key === 'kind' && title.kind === 'film' && empty(title.titlePt);
  if (!refresh && !empty(title[key]) && !placeholderKind) return false;
  title[key] = value;
  console.log(`  ${key}`);
  return true;
}

function kindFrom(meta, omdb) {
  const type = (omdb?.Type || meta?.type || '').toLowerCase();
  if (type === 'series' || type === 'episode') return 'series';
  return 'film';
}

function votesLabel(votes) {
  const n = Number(String(votes).replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 1000) {
    const mil = n / 1000;
    const digits = mil >= 10 ? 0 : 1;
    return `${mil.toFixed(digits).replace('.', ',')} mil`;
  }
  return String(n);
}

async function enrich(title) {
  if (title.type === 'video') {
    console.log(`${title.youtubeId || title.id}  vídeo — sem consulta ao IMDb`);
    return;
  }
  console.log(`${title.imdbId}  ${title.titlePt || title.titleOriginal || '(sem título)'}`);
  const hit = await imdbSuggestion(title.imdbId);
  const accepted = [hit?.l, title.titleOriginal, title.titlePt];
  const [meta, omdb] = await Promise.all([
    fromCinemeta(
      title.imdbId,
      accepted,
      title.type === 'series' || ['series', 'miniseries', 'docuseries'].includes(title.kind) ? 'series' : 'movie',
    ),
    fromOmdb(title.imdbId),
  ]);
  if (!meta && !omdb) console.warn('  nenhuma fonte devolveu ficha');

  fill(title, 'titleOriginal', omdb?.Title || meta?.name);
  fill(title, 'year', omdb?.Year || meta?.year);
  fill(title, 'kind', meta || omdb ? kindFrom(meta, omdb) : null);
  const mediaType = ['series', 'miniseries', 'docuseries'].includes(title.kind) ? 'series' : title.kind ? 'movie' : null;
  fill(title, 'type', mediaType);
  if (title.type === 'series' && empty(title.seasons)) {
    console.log('  seasons: preencha à mão (o script não inventa a contagem)');
  }
  fill(title, 'synopsisEn', omdb?.Plot && omdb.Plot !== 'N/A' ? omdb.Plot : meta?.description && decode(meta.description));

  const cast = omdb?.Actors && omdb.Actors !== 'N/A'
    ? omdb.Actors.split(',').map((name) => name.trim()).filter(Boolean)
    : (meta?.cast || []).map(decode);
  fill(title, 'cast', cast);

  const directors = omdb?.Director && omdb.Director !== 'N/A'
    ? omdb.Director.split(',').map((name) => name.trim()).filter(Boolean)
    : (meta?.director || []).map(decode);
  fill(title, 'directors', directors);

  const runtime = omdb?.Runtime && omdb.Runtime !== 'N/A'
    ? Number.parseInt(omdb.Runtime, 10)
    : Number.parseInt(meta?.runtime || '', 10);
  if (!title.runtimeLabel) {
    fill(title, 'runtimeMinutes', Number.isFinite(runtime) ? runtime : null);
  }

  const released = omdb?.Released && omdb.Released !== 'N/A' ? omdb.Released : meta?.released;
  if (released) {
    const parsed = omdb?.Released && omdb.Released !== 'N/A'
      ? new Date(omdb.Released)
      : new Date(meta.released);
    if (!Number.isNaN(parsed.getTime())) {
      fill(title, 'releaseDate', parsed.toISOString().slice(0, 10));
    }
  }

  const ratingRaw = omdb?.imdbRating && omdb.imdbRating !== 'N/A' ? omdb.imdbRating : meta?.imdbRating;
  const rating = ratingRaw == null || ratingRaw === '' ? null : Number(ratingRaw);
  if (rating != null && Number.isFinite(rating)) {
    const wrote = fill(title, 'imdbRating', rating);
    if (wrote || refresh) {
      title.imdbFetchedAt = new Date().toISOString().slice(0, 10);
      title.imdbSource = omdb ? 'https://www.omdbapi.com/' : 'https://v3-cinemeta.strem.io';
    }
  } else if (empty(title.imdbRating)) {
    console.log('  imdbRating: fonte sem nota — deixado vazio');
  }

  const votes = omdb?.imdbVotes && omdb.imdbVotes !== 'N/A' ? votesLabel(omdb.imdbVotes) : null;
  fill(title, 'imdbVotesLabel', votes);

  let countries = codesFromCountryText(omdb?.Country);
  if (countries.length === 0) countries = codesFromCountryText(meta?.country);
  if (countries.length === 0) {
    try {
      countries = await fromWikidata(title.imdbId);
    } catch (error) {
      console.warn(`  wikidata: ${error.message}`);
    }
  }
  if (countries.length === 0) console.log('  country: fonte sem país — deixado vazio');
  fill(title, 'country', countries);

  let genres = genresPt(omdb?.Genre && omdb.Genre !== 'N/A' ? omdb.Genre.split(',') : meta?.genres || meta?.genre || []);
  if (genres.length === 0) {
    try {
      genres = genresPt(await fromJustWatch(title));
    } catch (error) {
      console.warn(`  justwatch: ${error.message}`);
    }
  }
  if (genres.length === 0) console.log('  genres: fonte sem gênero — deixado vazio');
  fill(title, 'genres', genres);

  try {
    await downloadPoster(title.imdbId, hit);
  } catch (error) {
    console.warn(`  pôster: ${error.message}`);
  }
}

function stub(imdbId) {
  return {
    id: imdbId,
    kind: 'film',
    type: 'movie',
    titlePt: '',
    titleOriginal: '',
    year: '',
    imdbId,
    imdbRating: null,
    imdbVotesLabel: null,
    poster: null,
    synopsisPt: '',
    synopsisEn: null,
    cast: [],
    directors: [],
    releaseDate: null,
    runtimeMinutes: null,
    whereToWatch: [],
    recommendation: null,
    status: 'to-watch',
    myRating: null,
    opinion: null,
  };
}

if (add) {
  if (!onlyId) {
    console.error('usage: npm run enrich -- --add tt1234567');
    process.exit(1);
  }
  if (allTitles().some((title) => title.imdbId === onlyId)) {
    console.error(`${onlyId} já está no arquivo`);
    process.exit(1);
  }
  data.watchlist.push(stub(onlyId));
  console.log(`acrescentado à minha lista: ${onlyId}`);
}

const targets = allTitles().filter((title) => !onlyId || title.imdbId === onlyId);
if (targets.length === 0) {
  console.error(onlyId ? `${onlyId} não está em src/data/filmes.json` : 'nenhum título');
  process.exit(1);
}

let failed = 0;
for (const title of targets) {
  try {
    await enrich(title);
  } catch (error) {
    failed += 1;
    console.error(`  erro: ${error.message}`);
  }
}

writeFileSync(dataPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`\ngravado ${dataPath}`);
if (!omdbKey) {
  console.log('OMDB_API_KEY não está definida — notas vieram do cache do Cinemeta, quando ele tinha.');
}
if (failed) process.exit(1);
