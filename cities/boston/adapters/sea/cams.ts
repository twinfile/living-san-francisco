import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { userAgent } from '../../../../server/src/core/http.ts';
import type { Entity } from '../../../../shared/model.ts';

/** National Park Service webcams: public domain stills the parks publish at fixed addresses. Positions and directions are from the NPS API. */
const LIGHT = [42.327926, -70.890107], HILL = [42.37636, -71.06079], DORCHESTER = [42.33284, -71.04579];
const CAMS: [id: string, name: string, at: number[], heading: number, image: string, page: string][] = [
  ['boston-light-east', 'Boston Light, looking east', LIGHT, 90, 'boha/east-001', 'D5BED697-F515-890D-5B26E4B45F0CE3D8'],
  ['boston-light-north', 'Boston Light, looking north', LIGHT, 0, 'boha/north-001', 'D64C5AE8-0B37-21E1-5B7A8BE3F83A5E9C'],
  ['boston-light-south', 'Boston Light, looking south', LIGHT, 180, 'boha/south-001', 'D5607165-B7B3-D1D0-E3C4108889ED095E'],
  ['boston-light-west', 'Boston Light, looking west', LIGHT, 270, 'boha/west-001', 'CFA25A47-F869-239A-B5B838DCE750B775'],
  ['bunker-hill-south', 'Bunker Hill Monument, looking south', HILL, 180, 'bost/se-ts', 'B1447BC9-A568-BC47-B0BE8A051F9D441E'],
  ['bunker-hill-east', 'Bunker Hill Monument, looking east', HILL, 90, 'bost/ne-ts', 'B157B8BD-C808-C652-965AA8D1EC0CCCA4'],
  ['bunker-hill-north', 'Bunker Hill Monument, looking north', HILL, 0, 'bost/nw-ts', 'B168A52D-A28F-0833-AB8832CB627D347E'],
  ['bunker-hill-west', 'Bunker Hill Monument, looking west', HILL, 270, 'bost/sw-ts', 'B17835F2-AC01-8A62-F2F0EC85B33643D3'],
  ['dorchester-heights-north', 'Dorchester Heights, looking north', DORCHESTER, 0, 'bost/north-001', 'EC95E4C8-7524-4F4F-8B5E-993B4BAEAD6F'],
  ['dorchester-heights-east', 'Dorchester Heights, looking east', DORCHESTER, 90, 'bost/east-001', '5A35A7A4-0CCF-4AF4-A02A-545094FB42E1'],
  ['dorchester-heights-south', 'Dorchester Heights, looking south', DORCHESTER, 180, 'bost/south-001', 'D450CFAD-8FC5-4A69-BA51-CCC666A1C9AA'],
  ['dorchester-heights-west', 'Dorchester Heights, looking west', DORCHESTER, 270, 'bost/west-001', '9AAE89A9-533B-47A4-A5C4-A568562EFB62'],
];
export default defineAdapter({
  id: 'nps-webcams',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const out: Entity[] = [], now = Date.now(); let ok = 0;
    for (const [id, label, [lat, lon], heading, img, page] of CAMS) {
      const [park, file] = img.split('/'), image = `https://www.nps.gov/webcams-${park}/${file}.jpeg`;
      // only the timestamp is needed; the picture itself is loaded by whoever looks at it
      const r = await fetch(image, { method: 'HEAD', headers: { 'user-agent': userAgent() }, signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(15e3)]) }).catch(() => undefined);
      const t = r?.ok ? Date.parse(r.headers.get('last-modified') ?? '') : NaN; if (!t) continue;
      ok++; if (now - t > 2 * 3600e3) continue; // a frozen camera is not a live view
      out.push({ id: 'nps-webcams:' + id, kind: 'camera', source: 'nps-webcams', basis: 'observed', label, lat, lon, heading, t, expires: now + 45 * 60e3, props: { image, attribution: 'National Park Service', status: 'New still every minute', url: 'https://www.nps.gov/media/webcam/view.htm?id=' + page } });
    }
    if (!ok) throw new Error('no NPS webcam responded');
    ctx.setEntities(out);
  },
});
