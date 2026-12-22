import { ipawsAlerts } from '@twinfile/feeds';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

const LOCAL = /san francisco|california|bay area|san mateo|marin|alameda|oakland/i;
const SKIP = /test|demo|weather|flood|storm|snow|wind|tornado|marine|rip|thunder|winter|coastal/i;

/** FEMA IPAWS archive, kept to Bay Area and California civil alerts. Weather stays with NWS. */
export default defineAdapter({
  id: 'fema-ipaws',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const rows = await ipawsAlerts({ days: 14, timeoutMs: 40_000 });
    const out: CityEvent[] = [];
    for (const row of rows) {
      const text = `${row.event} ${row.headline ?? ''} ${row.area}`;
      if (SKIP.test(text) || !LOCAL.test(row.area) || row.t > Date.now() - 3600e3) continue;
      if (!/san francisco|bay area|san mateo|marin|alameda|oakland|^california$|california,/i.test(row.area) && !/san francisco/i.test(text)) continue;
      out.push({
        id: row.id, kind: 'emergency-alert', source: 'fema-ipaws',
        title: plain(row.headline ?? row.event, 140),
        detail: plain(row.description ?? row.area, 240) || undefined,
        place: row.area, t: row.t, severity: 1, basis: 'historical',
        props: { event: row.event, office: row.office },
      });
    }
    ctx.setEvents(out.slice(0, 40));
  },
});
