import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/** Cambridge GIS public art points (PDDL), outdoor works only. */
export default defineAdapter({
  id: 'cambridge-public-art',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json('https://raw.githubusercontent.com/cambridgegis/cambridgegis_data_landmark/main/Public_Art/LANDMARK_PublicArt.geojson'), out: Entity[] = [];
    for (const f of d.features) {
      const p = f.properties, [lon, lat] = f.geometry?.coordinates ?? []; if (!inBounds(lat, lon) || !/exterior/i.test(p.Interior_Exterior ?? '')) continue;
      const name = plain(p.Title, 80); if (!name) continue;
      out.push({ id: 'cambridge-public-art:' + (f.id ?? p.OBJECTID), kind: 'art', source: 'cambridge-public-art', label: name, lat, lon, t: Date.parse(p.last_edited_date ?? '') || Date.parse('2021-09-14'), basis: 'observed',
        props: { artist: plain(p.Artist_Full_Name, 60) || undefined, year: p.Art_Year || undefined, medium: plain(p.Object_Type, 40) || undefined, kind: p.Website_Category, place: plain(p.Location, 60) } });
    }
    ctx.setEntities(out);
  },
});
