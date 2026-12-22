import type { Basis } from '../../../../shared/model.ts';
import { ts } from '../../../../server/src/core/adapter.ts';
import { mbta, type Getter } from './_mbta.ts';

export interface Prediction { route: string; name: string; color: string; headsign: string; dir: number; minutes: number | null; t: number | null; status: string; stopsAway?: number; track?: string; vehicle?: string; basis: Basis }

/** Next departures at one MBTA stop or parent station. One API request; callers cache and budget. */
export async function stopPredictions(ctx: Getter, stopId: string, limit = 24): Promise<Prediction[]> {
  if (!/^[\w.-]{1,40}$/.test(stopId)) throw new Error('bad stop id');
  const d = await mbta(ctx, `/predictions?filter[stop]=${stopId}&include=route,trip,schedule`
    + '&fields[route]=short_name,long_name,color,type&fields[trip]=headsign,name&fields[schedule]=departure_time,arrival_time');
  const inc = new Map<string, any>((d.included ?? []).map((i: any) => [i.type + ':' + i.id, i.attributes])), now = Date.now(), out: Prediction[] = [];
  for (const p of d.data ?? []) {
    const a = p.attributes, rel = (k: string) => p.relationships?.[k]?.data?.id as string | undefined;
    if (a.schedule_relationship === 'SKIPPED' || a.schedule_relationship === 'CANCELLED') continue;
    const route = rel('route') ?? '', r = inc.get('route:' + route), trip = inc.get('trip:' + rel('trip')), sch = inc.get('schedule:' + rel('schedule'));
    if (a.departure_time == null && a.arrival_time != null) continue; // terminates here
    const live = ts(a.departure_time ?? a.arrival_time), plan = ts(sch?.departure_time), t = live ?? plan;
    if (t == null && !a.status) continue;
    if (t != null && t < now - 45e3) continue;
    // an explicit status ("Boarding") wins; otherwise say how it compares with the timetable
    const late = live != null && plan != null ? Math.round((live - plan) / 60e3) : 0;
    out.push({
      route, name: r?.short_name || r?.long_name || route, color: '#' + (r?.color ?? 'FFC72C'), headsign: trip?.headsign ?? '', dir: a.direction_id,
      minutes: t == null ? null : Math.max(0, Math.round((t - now) / 60e3)), t: t ?? null,
      status: a.status ?? (r?.type === 2 || r?.type === 4 ? (live == null ? 'Scheduled' : late >= 3 ? `${late} min late` : 'On time') : ''),
      vehicle: rel('vehicle'), basis: live != null ? 'estimated' : 'scheduled',
    });
  }
  return out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0)).slice(0, limit);
}

/** What the engine's /api/predictions route calls: the feed whose connection to borrow, and the question to ask with it. */
export const PREDICTIONS = { adapter: 'mbta-vehicles', run: (ctx: Getter, stop: string) => stopPredictions(ctx, stop) };
