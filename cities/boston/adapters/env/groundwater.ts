import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';
import type { Entity } from '../../../../shared/model.ts';

/**
 * Groundwater under the filled land, from the Boston Groundwater Trust's observation wells. Much of Back Bay, the South
 * End and the waterfront stands on wood pilings that last only while they stay wet, so the Trust reads about 800 wells
 * by hand, each a few times a year. A well is shown with its latest reading from the past year and that reading's date.
 */
const B = 'https://services7.arcgis.com/d28nFfYG1m1OL0Al/arcgis/rest/services/Wells_public/FeatureServer', DAY = 864e5;
type Well = { attributes: { well_id: string; loc_address?: string; well_depth?: number; rim_elev?: number }; geometry?: { x: number; y: number } };
type Reading = { attributes: { well_id: string; measurement_date: number; GW_Elev: number | null } };

export default defineAdapter({
  id: 'groundwater',
  intervalMs: 12 * 3600e3,
  staleAfterMs: 45 * DAY,
  async poll(ctx) {
    const wells = await ctx.json<{ features: Well[] }>(`${B}/5/query?where=${encodeURIComponent("well_status='Active'")}&outFields=well_id,loc_address,well_depth,rim_elev&outSR=4326&f=json`, { timeoutMs: 60000 });
    const since = new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10), last = new Map<string, { t: number; v: number }>();
    for (let off = 0; off < 30000; off += 2000) {
      const d = await ctx.json<{ features: Reading[]; exceededTransferLimit?: boolean }>(`${B}/4/query?where=${encodeURIComponent(`measurement_date > DATE '${since}'`)}&outFields=well_id,measurement_date,GW_Elev&orderByFields=${encodeURIComponent('measurement_date DESC')}&resultOffset=${off}&resultRecordCount=2000&f=json`, { timeoutMs: 60000 });
      for (const f of d.features ?? []) { const a = f.attributes; if (a.GW_Elev != null && Number.isFinite(a.GW_Elev) && !last.has(a.well_id)) last.set(a.well_id, { t: a.measurement_date, v: a.GW_Elev }); }
      if (!d.exceededTransferLimit || !d.features?.length) break;
    }
    const out: Entity[] = [];
    for (const w of wells.features ?? []) {
      const a = w.attributes, r = last.get(a.well_id), g = w.geometry; if (!r || !g || !Number.isFinite(g.x) || !Number.isFinite(g.y)) continue;
      out.push({
        id: 'groundwater:' + a.well_id, kind: 'gauge', source: 'groundwater', basis: 'observed', label: `Groundwater well ${a.well_id}`, lat: g.y, lon: g.x, t: r.t,
        props: { readings: readings([['Water level', r.v, 'ft, elevation as the Trust publishes it'], ['Top of well', a.rim_elev, 'ft'], ['Well depth', a.well_depth, 'ft']]), place: a.loc_address?.trim() || undefined, url: 'https://www.bostongroundwater.org/' },
      });
    }
    if (!out.length) throw new Error('no groundwater readings in the past year');
    ctx.setEntities(out);
  },
});
