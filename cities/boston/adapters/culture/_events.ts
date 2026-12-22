import type { AdapterContext } from '../../../../server/src/core/adapter.ts';
import { plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type EventKind } from '../../../../shared/model.ts';
import { matchVenue, venue as byKey } from './_venues.ts';

export interface Raw {
  id: string | number; title: string; start?: number; end?: number; t?: number; kind?: EventKind; detail?: string;
  /** location text used only to match a venue and as a label */
  where?: string; city?: string; venue?: string; lat?: number; lon?: number; url?: string; allDay?: boolean; severity?: 0 | 1 | 2; cancelled?: boolean; props?: Record<string, unknown>;
}
const PRIVATE = /thesis|dissertation|office hours|doctoral defense|admissions? interview|\b(AA|NA|al-anon) meeting|support group|grief|recovery meeting|private event|blood pressure|staff only|members? only/i;
const VIRTUAL = /^(virtual|online|zoom)\b|\((virtual|online)\)|via zoom|webinar/i;
export const guess = (s: string, dflt: EventKind): EventKind =>
  /fireworks|drone show/i.test(s) ? 'fireworks' : /parade|procession/i.test(s) ? 'parade' : /farmers.? market|holiday market|\bmarket\b/i.test(s) ? 'market' : /festival|tree lighting|\bfair\b|carnival|block party|first night|menorah lighting/i.test(s) ? 'festival'
    : /\b(film|screening|movie|cinema)\b/i.test(s) ? 'film' : /concert|recital|orchestra|symphony|choir|chorus|jazz|\bband\b|quartet|ensemble|opera|live music/i.test(s) ? 'concert' : /theat(er|re)\b|\bplay\b|musical|ballet|dance|comedy|improv/i.test(s) ? 'theater'
      : /exhibit|gallery|museum|curator/i.test(s) ? 'museum' : /lecture|talk|seminar|colloquium|symposium|author|reading|panel|conversation with/i.test(s) ? 'lecture' : /protest|\brally\b|vigil/i.test(s) ? 'demonstration' : dflt;

/** Providers without a publication time get the moment we first saw the listing, so it stays stable between polls. */
const seen = new Map<string, number>();
export const firstSeen = (id: string, now = Date.now()) => { if (seen.size > 2e4) seen.clear(); let t = seen.get(id); if (!t) seen.set(id, t = now); return t; };

/** Window (now-6h … +7 d), clip, locate, dedupe, bound. Coordinates come from the feed or the venue list, never from guessing. */
export function emit(ctx: AdapterContext, source: string, raws: Raw[], o: { kind: EventKind; max?: number; days?: number; scope?: string; requirePlace?: boolean } ) {
  const now = Date.now(), from = now - 6 * 3600e3, to = now + (o.days ?? 7) * 86400e3, out = new Map<string, CityEvent>(), dup = new Set<string>();
  for (const r of raws.sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
    const title = plain(r.title, 110); if (!title || !r.start || r.start > to || r.cancelled) continue;
    const day = 86400e3, end = r.end && r.end > r.start ? r.end : undefined, over = end ?? (r.allDay ? r.start + day : r.start + 3 * 3600e3);
    if (over < from || (!end && r.start < from && !r.allDay) || PRIVATE.test(title) || VIRTUAL.test(title)) continue;
    const v = r.venue ? byKey(r.venue) : matchVenue(r.where, r.city);
    const has = Number.isFinite(r.lat) && Number.isFinite(r.lon) && !!r.lat;
    const lat = v?.lat ?? (has ? r.lat : undefined), lon = v?.lon ?? (has ? r.lon : undefined);
    if (lat != null && !inBounds(lat, lon!)) continue;
    if (lat == null && (o.requirePlace || (r.where && VIRTUAL.test(r.where)))) continue;
    const k = `${title.toLowerCase()}|${Math.floor(r.start / 6e5)}|${v?.key ?? lat?.toFixed(3)}`; if (dup.has(k)) continue; dup.add(k);
    const id = `${source}:${r.id}`;
    out.set(id, { id, kind: r.kind ?? guess(title, o.kind), source, title, detail: r.detail ? plain(r.detail, 160) : undefined, lat, lon, place: v?.name ?? (r.where ? plain(r.where, 80) : undefined),
      t: r.t ?? firstSeen(id, now), start: r.start, end, expires: Math.max(over, r.start) + 6 * 3600e3, severity: r.severity ?? 0, basis: 'scheduled', url: r.url && /^https?:\/\//.test(r.url) ? r.url : undefined,
      props: { ...(v ? { venue: v.key } : {}), ...(r.allDay ? { allDay: true } : {}), ...r.props } });
    if (out.size >= (o.max ?? 150)) break;
  }
  ctx.setEvents([...out.values()], o.scope);
}
