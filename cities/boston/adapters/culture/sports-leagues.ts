import { localTime, defineAdapter, ts, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { firstSeen } from './_events.ts';
import { matchVenue } from './_venues.ts';

/**
 * MLB and NHL data. Both leagues' website terms restrict automated access (MLB: "use automated scripts to collect information";
 * NHL: "unauthorized automated means to compile information"), so these stay dormant until the operator has cleared their own use
 * and sets SPORTS_LEAGUE_FEEDS_OK=1. Without them TD Garden's own calendar still supplies the Bruins and Celtics schedule.
 */
const requires = ['SPORTS_LEAGUE_FEEDS_OK'], DAY = 86400e3;
/** Poll fast only while a game is on or about to start. */
const idle = new Map<string, number>();
const due = (id: string) => Date.now() >= (idle.get(id) ?? 0);
const next = (id: string, out: CityEvent[]) => {
  const now = Date.now(), hot = out.some((e) => e.props.state === 'live' || (e.props.state === 'pre' && e.start! - now < 15 * 60e3 && now - e.start! < 4 * 3600e3));
  const soon = Math.min(...out.filter((e) => e.props.state === 'pre' && e.start! > now).map((e) => e.start! - now - 15 * 60e3), 3 * 3600e3);
  idle.set(id, hot ? 0 : now + Math.max(60e3, soon));
};
const make = (source: string, gid: unknown, league: string, home: string, away: string, start: number, place: string, state: 'pre' | 'live' | 'final', score: string | undefined, period: string | undefined, color: string): CityEvent => {
  const v = matchVenue(place), now = Date.now();
  return { id: `${source}:${gid}`, kind: 'sports', source, title: `${away} at ${home}`, detail: state === 'pre' ? undefined : [score, state === 'live' ? period : 'final'].filter(Boolean).join(', '), lat: v?.lat, lon: v?.lon, place: v?.name ?? place,
    t: state === 'pre' ? firstSeen(source + gid) : state === 'live' ? now : start, start, severity: 2, basis: state === 'pre' ? 'scheduled' : 'observed', expires: start + 12 * 3600e3, props: { venue: v?.key, league, home, away, score, state, period, color } };
};

const mlb = defineAdapter({
  id: 'mlb-statsapi', intervalMs: 30e3, requires, staleAfterMs: 4 * 3600e3,
  async poll(ctx: AdapterContext) {
    if (!due('mlb')) return ctx.alive();
    const d = (t: number) => new Date(t).toISOString().slice(0, 10), now = Date.now();
    const r = await ctx.json(`https://statsapi.mlb.com/api/v1/schedule?sportId=1&teamId=111&hydrate=linescore&startDate=${d(now - DAY)}&endDate=${d(now + 10 * DAY)}`);
    const out: CityEvent[] = [];
    for (const day of r.dates ?? []) for (const g of day.games) {
      if (g.teams.home.team.id !== 111 || !ts(g.gameDate)) continue;
      const s = g.status.abstractGameState, state = s === 'Live' ? 'live' : s === 'Final' ? 'final' : 'pre', l = g.linescore;
      out.push(make('mlb-statsapi', g.gamePk, 'MLB', 'Boston Red Sox', g.teams.away.team.name, g.status.startTimeTBD ? localTime(g.officialDate)! : ts(g.gameDate)!, g.venue?.name ?? 'Fenway Park', state,
        state === 'pre' ? undefined : `${g.teams.away.score ?? 0}-${g.teams.home.score ?? 0}`, l?.currentInning ? `${l.inningState ?? ''} ${l.currentInningOrdinal ?? l.currentInning}`.trim() : undefined, '#BD3039'));
    }
    ctx.setEvents(out); next('mlb', out);
  },
});
const nhl = defineAdapter({
  id: 'nhl-web', intervalMs: 30e3, requires, staleAfterMs: 4 * 3600e3,
  async poll(ctx: AdapterContext) {
    if (!due('nhl')) return ctx.alive();
    const r = await ctx.json('https://api-web.nhle.com/v1/scoreboard/BOS/now'), out: CityEvent[] = [], now = Date.now();
    for (const day of r.gamesByDate ?? []) for (const g of day.games) {
      const start = ts(g.startTimeUTC); if (g.homeTeam.abbrev !== 'BOS' || !start || start < now - DAY || start > now + 10 * DAY) continue;
      const state = /LIVE|CRIT/.test(g.gameState) ? 'live' : /OFF|FINAL/.test(g.gameState) ? 'final' : 'pre', p = g.periodDescriptor;
      out.push(make('nhl-web', g.id, 'NHL', 'Boston Bruins', g.awayTeam.name?.default ?? g.awayTeam.commonName?.default ?? g.awayTeam.abbrev, start, g.venue?.default ?? 'TD Garden', state,
        state === 'pre' ? undefined : `${g.awayTeam.score ?? 0}-${g.homeTeam.score ?? 0}`, p ? (p.periodType === 'REG' ? `period ${p.number}` : p.periodType) : undefined, '#FFB81C'));
    }
    ctx.setEvents(out); next('nhl', out);
  },
});
export default [mlb, nhl];
