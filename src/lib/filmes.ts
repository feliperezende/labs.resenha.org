// Helpers for src/data/filmes.json. The page imports these at build time.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { withBase } from '../config/site';

export type TitleKind =
  | 'film'
  | 'series'
  | 'miniseries'
  | 'documentary'
  | 'docuseries'
  | 'special'
  | 'video';

/** Coarse type used by the Todos / Filmes / Séries / Vídeos filter. */
export type MediaType = 'movie' | 'series' | 'video';

export type WatchStatus = 'to-watch' | 'watched';
export type WhereKind = 'stream' | 'theatrical' | 'buy';

export interface WhereToWatch {
  name: string;
  kind: WhereKind;
  /** Free text already in pt-BR: a date, a price, "sem streaming". */
  detail?: string;
}

export interface Recommendation {
  /** Person who recommended it. Null when the source is a channel. */
  by?: string | null;
  /** ISO date, YYYY-MM-DD. */
  on: string;
  /** Where it was seen, when nobody in particular recommended it. e.g. "TikTok". */
  channel?: string | null;
  /** Link to the recommendation, when there is one. */
  url?: string | null;
}

export interface TitleEntry {
  id: string;
  kind: TitleKind;
  /** `movie`, `series`, or `video`. Documentaries and one-off specials are movies. */
  type: MediaType;
  /** Season count. Required when type is series. */
  seasons?: number | null;
  /** Episode count for the run, when the full order is known. */
  episodes?: number | null;
  /** Episode count per season, in season order. e.g. [6, 6] for two seasons. */
  seasonEpisodes?: number[] | null;
  titlePt: string;
  titleOriginal: string;
  /** Release year. A trailing en dash marks a series still running: "2025–". */
  year: number | string;
  /** Required for movies and series. Videos use youtubeId instead. */
  imdbId?: string;
  /** Null when IMDb has no score yet. Never invent one. */
  imdbRating?: number | null;
  /** Display label as published, already in pt-BR. e.g. "17 mil", "779". */
  imdbVotesLabel?: string | null;
  imdbFetchedAt?: string;
  /** Page the score was read from. The card still links to IMDb. */
  imdbSource?: string;
  /**
   * Null uses public/filmes/{imdbId}.jpg.
   * A path is passed through withBase(); an http(s) URL is used as-is.
   */
  poster?: string | null;
  synopsisPt: string;
  synopsisEn?: string | null;
  cast: string[];
  /** Overrides the cast heading. "elenco" by default, "vozes" or "com" for docs. */
  castLabel?: string | null;
  directors?: string[];
  creators?: string[];
  /** ISO date of the primary release. Brazil-specific dates live in whereToWatch. */
  releaseDate?: string | null;
  /** Feature length for a movie, or a typical episode length for a series. */
  runtimeMinutes?: number | null;
  /** Episode-length range for a series, used instead of runtimeMinutes. e.g. "45–62 min". */
  runtimeLabel?: string | null;
  whereToWatch: WhereToWatch[];
  recommendation?: Recommendation | null;
  status?: WatchStatus;
  /** Felipe's own score, 0–10, filled in after he watches it. */
  myRating?: number | null;
  /** When he watched it. YYYY-MM-DD. */
  watchedOn?: string | null;
  /** Who he watched it with. Shown as "com {watchedWith}". */
  watchedWith?: string | null;
  /** Family-friendly title. Shown as "para a família" unless audienceLabel is set. */
  familyFriendly?: boolean | null;
  /** Sticker instead of "para a família". e.g. "para os pequenos". */
  audienceLabel?: string | null;
  /** Brazilian age rating. e.g. "Livre", "6", "10". */
  ageRating?: string | null;
  opinion?: string | null;
  /** Why this week's pick fits. Required on weekly picks. */
  reason?: string | null;
  /** "familia" groups the pick under "com o filho". */
  group?: string | null;
  /**
   * Extra weeks this same entry belongs to. The card stays where it already
   * lives and only gains a tag, so the week does not render a second card.
   */
  alsoWeeks?: string[] | null;
  /** Other titles in circulation, shown under the main one. */
  aka?: string[];
  /** YouTube id, e.g. vwCx2FraWYg. Required when type is video. */
  youtubeId?: string | null;
  /** Watch URL. Required when type is video. */
  videoUrl?: string | null;
  /** Person talking. */
  speaker?: string | null;
  /** Channel or event, when it is not the speaker. */
  channel?: string | null;
  /** Who pointed at it, with a link. Shown as "via {by}". */
  via?: { by: string; url: string; on?: string | null } | null;
  /** When the video was added to the page. YYYY-MM-DD. */
  addedAt?: string | null;
  /**
   * Production countries, ISO 3166-1 alpha-2, main country first.
   * Omitted when no source lists one (videos, usually).
   */
  country?: string[] | null;
  /** Genres in pt-BR, e.g. "Suspense", "Ficção Científica". */
  genres?: string[] | null;
}

export interface Week {
  weekOf: string;
  picks: TitleEntry[];
}

export interface FilmesData {
  schemaVersion: number;
  updated: string;
  taste: string;
  watchlist: TitleEntry[];
  weeks: Week[];
  /** YouTube talks and other videos. Not looked up on IMDb. */
  videos?: TitleEntry[];
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const KIND_LABEL: Record<TitleKind, string> = {
  film: 'filme',
  series: 'série',
  miniseries: 'minissérie',
  documentary: 'documentário',
  docuseries: 'série documental',
  special: 'especial',
};

export function kindLabel(kind: TitleKind): string {
  return KIND_LABEL[kind] ?? kind;
}

export function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

export function formatRating(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}

export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours && mins) return `${hours}h ${String(mins).padStart(2, '0')}min`;
  if (hours) return `${hours}h`;
  return `${mins} min`;
}

/** Movie runtime, or seasons plus episode length for a series. */
export function lengthText(title: TitleEntry): string | null {
  if (title.type === 'series') {
    const parts: string[] = [];
    if (title.seasons != null) {
      parts.push(title.seasons === 1 ? '1 temporada' : `${title.seasons} temporadas`);
    }
    if (title.episodes != null) {
      parts.push(title.episodes === 1 ? '1 episódio' : `${title.episodes} episódios`);
    }
    const episode =
      title.runtimeLabel ?? (title.runtimeMinutes != null ? formatRuntime(title.runtimeMinutes) : null);
    if (episode) parts.push(`${episode}/ep`);
    return parts.length ? parts.join(' · ') : null;
  }
  if (title.runtimeLabel) return title.runtimeLabel;
  if (title.runtimeMinutes == null) return null;
  return formatRuntime(title.runtimeMinutes);
}

export function imdbUrl(imdbId: string): string {
  return `https://www.imdb.com/title/${imdbId}/`;
}

const REGION_NAMES = new Intl.DisplayNames(['pt-BR'], { type: 'region' });

/** Up to three flag emojis, main country first, with the pt-BR country name. */
export function originFlags(title: TitleEntry, limit = 3): { emoji: string; name: string }[] {
  const flags = [];
  for (const code of title.country ?? []) {
    if (!/^[A-Za-z]{2}$/.test(code)) continue;
    const iso = code.toUpperCase();
    const emoji = String.fromCodePoint(...iso.split('').map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
    flags.push({ emoji, name: REGION_NAMES.of(iso) ?? iso });
    if (flags.length >= limit) break;
  }
  return flags;
}

/** First four-digit year, so "2014–" and "1990–1991" filter as 2014 and 1990. */
export function startYear(year: number | string | null | undefined): string {
  const match = String(year ?? '').match(/\d{4}/);
  return match ? match[0] : '';
}

export function posterSrc(title: TitleEntry): string {
  if (title.poster) {
    if (/^https?:\/\//.test(title.poster)) return title.poster;
    return withBase(title.poster);
  }
  if (title.type === 'video' && title.youtubeId) {
    const videoFile = join(process.cwd(), 'public', 'filmes', `yt-${title.youtubeId}.jpg`);
    if (!existsSync(videoFile)) {
      throw new Error(
        `Miniatura ausente para ${title.youtubeId} (${title.titlePt}). ` +
          `Salve em public/filmes/yt-${title.youtubeId}.jpg.`,
      );
    }
    return withBase(`/filmes/yt-${title.youtubeId}.jpg`);
  }
  const file = join(process.cwd(), 'public', 'filmes', `${title.imdbId}.jpg`);
  if (!existsSync(file)) {
    throw new Error(
      `Pôster ausente para ${title.imdbId} (${title.titlePt}). ` +
        `Salve em public/filmes/${title.imdbId}.jpg ou rode npm run enrich.`,
    );
  }
  return withBase(`/filmes/${title.imdbId}.jpg`);
}

export function recommendationText(rec: Recommendation): string {
  const when = formatDate(rec.on);
  if (rec.by) return `indicado por ${rec.by} · ${when}`;
  if (rec.channel) {
    const source = /^lista\b/i.test(rec.channel) ? rec.channel : `visto no ${rec.channel}`;
    return `${source} · ${when}`;
  }
  return when;
}

export function statusLabel(status: WatchStatus): string {
  return status === 'watched' ? 'assistido' : 'a assistir';
}

/** "hoje", "ontem", "há 4 dias" from an ISO date. */
export function relativeWhen(iso: string, now = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const then = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - then) / 86400000);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 14) return `há ${days} dias`;
  const weeks = Math.round(days / 7);
  if (weeks < 8) return weeks === 1 ? 'há 1 semana' : `há ${weeks} semanas`;
  return formatDate(iso);
}

/** "para a família", or a more specific sticker such as "para os pequenos". */
export function familySticker(title: TitleEntry): string | null {
  if (title.audienceLabel) return title.audienceLabel;
  if (title.familyFriendly) return 'para a família';
  return null;
}

/** Classificação indicativa, written out so it is not read as an IMDb score. */
export function ageText(rating: string | null | undefined): string | null {
  if (!rating) return null;
  if (/^livre$/i.test(rating)) return 'livre';
  if (/^\d{1,2}$/.test(rating)) return `${rating} anos`;
  return rating;
}

/** The big "onde assistir" chip. A cinema date keeps "desde" or "a partir de". */
export function watchChip(title: TitleEntry): { label: string; when: string | null } {
  const place = title.whereToWatch[0];
  if (!place) return { label: '—', when: null };
  if (place.kind === 'theatrical') {
    const match = place.detail?.match(/(a partir de|desde)\s+([^.;]+)/i);
    const when = match ? `${match[1].toLowerCase()} ${match[2].trim()}` : null;
    return { label: 'cinema', when };
  }
  return { label: place.name, when: null };
}

/** Felipe does not want Dexter, including spin-offs, in any list. */
export function isDexter(title: TitleEntry): boolean {
  if (title.imdbId === 'tt33043892') return true;
  return /dexter/i.test(`${title.id} ${title.titlePt} ${title.titleOriginal}`);
}

/** Watched badge, matching the card: "assistido · gostei" or "assistido · nota 10/10". */
export function watchedBadge(title: TitleEntry): string | null {
  if (title.status !== 'watched') return null;
  if (title.myRating != null) {
    const score = Number.isInteger(title.myRating) ? String(title.myRating) : formatRating(title.myRating);
    return `assistido · nota ${score}/10`;
  }
  if (title.opinion) return `assistido · ${title.opinion}`;
  return 'assistido';
}

function withoutDexter(titles: TitleEntry[]): TitleEntry[] {
  return titles.filter((title) => !isDexter(title));
}

/** Weeks that have family picks, newest first, with only those picks. */
export function familyWeeks(data: FilmesData): Week[] {
  return [...data.weeks]
    .sort((a, b) => b.weekOf.localeCompare(a.weekOf))
    .map((week) => ({
      ...week,
      picks: withoutDexter(week.picks.filter((pick) => pick.group === 'familia')),
    }))
    .filter((week) => week.picks.length > 0);
}

/**
 * Adult picks for one week: the week's own cards, then titles that already
 * live elsewhere and are tagged for this week. The family block stays out.
 */
export function adultWeekPicks(data: FilmesData, weekOf: string): TitleEntry[] {
  const week = data.weeks.find((item) => item.weekOf === weekOf);
  const own = withoutDexter((week?.picks ?? []).filter((pick) => pick.group !== 'familia'));
  const ids = new Set(own.map((pick) => pick.id));
  const all = [...data.watchlist, ...data.weeks.flatMap((item) => item.picks)];
  const linked = withoutDexter(
    all.filter(
      (title) => title.alsoWeeks?.includes(weekOf) && !ids.has(title.id) && title.group !== 'familia',
    ),
  );
  return [...own, ...linked];
}

/** Every recommended series, once, in page order. */
export function allSeries(data: FilmesData): TitleEntry[] {
  const weeks = [...data.weeks].sort((a, b) => b.weekOf.localeCompare(a.weekOf));
  const ordered = [...data.watchlist, ...weeks.flatMap((week) => week.picks)];
  const seen = new Set<string>();
  const series: TitleEntry[] = [];
  for (const title of ordered) {
    if (title.type !== 'series' || isDexter(title) || seen.has(title.id)) continue;
    seen.add(title.id);
    series.push(title);
  }
  return series;
}

export function watchlistStories(data: FilmesData): TitleEntry[] {
  return withoutDexter(data.watchlist);
}

export function allVideos(data: FilmesData): TitleEntry[] {
  return withoutDexter(data.videos ?? []);
}

export function assertFilmes(data: FilmesData): void {
  if (data.schemaVersion !== 2) {
    throw new Error(`filmes.json: schemaVersion deve ser 2 (veio ${data.schemaVersion})`);
  }
  const all = [...data.watchlist, ...data.weeks.flatMap((week) => week.picks), ...(data.videos ?? [])];
  const ids = new Set<string>();
  for (const title of all) {
    if (title.type === 'video') {
      if (!title.youtubeId || !/^[A-Za-z0-9_-]{11}$/.test(title.youtubeId)) {
        throw new Error(`filmes.json: youtubeId inválido em ${title.id}`);
      }
      if (!title.videoUrl) throw new Error(`filmes.json: videoUrl ausente em ${title.id}`);
      if (title.runtimeMinutes == null && !title.runtimeLabel) {
        throw new Error(`filmes.json: duração ausente em ${title.id}`);
      }
    } else if (!title.imdbId || !/^tt\d{7,8}$/.test(title.imdbId)) {
      throw new Error(`filmes.json: imdbId inválido em ${title.id}: ${title.imdbId}`);
    }
    if (ids.has(title.id)) throw new Error(`filmes.json: id duplicado: ${title.id}`);
    ids.add(title.id);
    if (title.type !== 'movie' && title.type !== 'series' && title.type !== 'video') {
      throw new Error(`filmes.json: type deve ser "movie", "series" ou "video" em ${title.id}`);
    }
    if (title.type === 'series') {
      if (!Number.isInteger(title.seasons) || (title.seasons ?? 0) < 1) {
        throw new Error(`filmes.json: seasons obrigatório em ${title.id}`);
      }
      if (title.runtimeMinutes == null && !title.runtimeLabel) {
        throw new Error(`filmes.json: duração do episódio ausente em ${title.id}`);
      }
      if (title.seasonEpisodes != null) {
        if (
          !Array.isArray(title.seasonEpisodes) ||
          title.seasonEpisodes.length !== title.seasons ||
          title.seasonEpisodes.some((count) => !Number.isInteger(count) || count < 1)
        ) {
          throw new Error(`filmes.json: seasonEpisodes inválido em ${title.id}`);
        }
        const total = title.seasonEpisodes.reduce((sum, count) => sum + count, 0);
        if (title.episodes != null && total !== title.episodes) {
          throw new Error(`filmes.json: seasonEpisodes não soma episodes em ${title.id}`);
        }
      }
    }
    if (!title.titlePt || !title.synopsisPt) {
      throw new Error(`filmes.json: título ou sinopse vazios em ${title.id}`);
    }
    if (!title.whereToWatch?.length) {
      throw new Error(`filmes.json: whereToWatch vazio em ${title.id}`);
    }
    if (title.imdbRating != null && (title.imdbRating < 0 || title.imdbRating > 10)) {
      throw new Error(`filmes.json: nota fora de 0–10 em ${title.id}`);
    }
    if (title.myRating != null && (title.myRating < 0 || title.myRating > 10)) {
      throw new Error(`filmes.json: myRating fora de 0–10 em ${title.id}`);
    }
    if (title.watchedOn != null && !/^\d{4}-\d{2}-\d{2}$/.test(title.watchedOn)) {
      throw new Error(`filmes.json: watchedOn inválido em ${title.id}`);
    }
    for (const week of title.alsoWeeks ?? []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) {
        throw new Error(`filmes.json: alsoWeeks inválido em ${title.id}`);
      }
    }
    if (title.type !== 'video') {
      if (!title.country?.length) throw new Error(`filmes.json: country ausente em ${title.id}`);
    }
    for (const code of title.country ?? []) {
      if (!/^[A-Z]{2}$/.test(code)) throw new Error(`filmes.json: country inválido em ${title.id}: ${code}`);
    }
    posterSrc(title);
  }
  for (const title of [...data.watchlist, ...(data.videos ?? [])]) {
    if (title.status !== 'to-watch' && title.status !== 'watched') {
      throw new Error(`filmes.json: status inválido em ${title.id}`);
    }
  }
  for (const week of data.weeks) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week.weekOf)) {
      throw new Error(`filmes.json: weekOf inválido: ${week.weekOf}`);
    }
    for (const pick of week.picks) {
      if (!pick.reason) throw new Error(`filmes.json: reason ausente em ${pick.id}`);
    }
  }
}
