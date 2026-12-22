import WebSocket from 'ws';
import { AISSTREAM_URL, aisHubVessels, aisStreamSubscribe, openWatersVessels, parseAisStreamMessage } from '@twinfile/feeds';
import { defineAdapter } from '../../core/adapter.ts';
import type { Entity } from '../../../../shared/model.ts';
import { claim, Fleet, isTransitBoat, SEA } from './_ais.ts';

const BOUNDS = { south: SEA[0], west: SEA[1], north: SEA[2], east: SEA[3] };

/** Live AIS from volunteer shore stations over a websocket. */
const aisstream = defineAdapter({
  id: 'aisstream',
  intervalMs: 30e3,
  staleAfterMs: 5 * 60e3,
  requires: ['AISSTREAM_API_KEY'],
  stream: (ctx) => new Promise<void>((resolve, reject) => {
    const fleet = new Fleet('aisstream', ctx), out = new Map<string, Entity>();
    let last = Date.now(), subscribed = false;
    const ws = new WebSocket(AISSTREAM_URL, { perMessageDeflate: true, handshakeTimeout: 15e3, maxPayload: 1 << 20 });
    const end = (e?: Error) => { clearInterval(tick); ctx.signal.removeEventListener('abort', stop); ws.removeAllListeners(); ws.on('error', () => {}); ws.terminate(); fleet.save(true); e ? reject(e) : resolve(); };
    const stop = () => end();
    const tick = setInterval(() => {
      if (out.size) { ctx.upsertEntities([...out.values()]); out.clear(); }
      fleet.save();
      if (Date.now() - last > 5 * 60e3) end(new Error('no AIS messages for 5 minutes'));
    }, 2000);
    ctx.signal.addEventListener('abort', stop);
    ws.on('open', () => ws.send(JSON.stringify(aisStreamSubscribe(BOUNDS, ctx.secret('AISSTREAM_API_KEY')!))));
    ws.on('error', (e) => end(new Error('aisstream: ' + e.message)));
    ws.on('close', (code) => end(new Error(`aisstream closed (${code})${subscribed ? '' : ' before accepting the subscription'}`)));
    ws.on('message', (raw) => {
      let parsed: unknown; try { parsed = JSON.parse(raw.toString()); } catch { return; }
      const m = parseAisStreamMessage(parsed);
      if (!m) return;
      if ('error' in m) return end(new Error('aisstream: ' + m.error));
      last = Date.now(); subscribed = true; ctx.alive();
      if (m.kind === 'static') {
        fleet.learn(m.mmsi, { name: m.name, type: m.type, length: m.length, beam: m.beam, dest: m.dest, call: m.callsign, imo: m.imo, draught: m.draught });
        return;
      }
      if (m.lat == null || m.lon == null) return;
      if (!fleet.statics.get(m.mmsi)?.name && m.name) fleet.learn(m.mmsi, { name: m.name, type: m.type, length: m.length, beam: m.beam });
      const e = fleet.entity({ mmsi: m.mmsi, lat: m.lat, lon: m.lon, sog: m.sog, cog: m.cog, hdg: m.heading, nav: m.nav, t: m.t });
      if (e && claim(m.mmsi, 'aisstream', m.t)) out.set(e.id, e);
    });
  }),
});

/** AISHub: the pooled feed available to people who contribute a receiver. One request per minute at most. */
const aishub = defineAdapter({
  id: 'aishub',
  intervalMs: 90e3,
  requires: ['AISHUB_USERNAME'],
  async poll(ctx) {
    const rows = await aisHubVessels({ bounds: BOUNDS, username: ctx.secret('AISHUB_USERNAME')! });
    const fleet = new Fleet('aishub', ctx), list: Entity[] = [];
    for (const v of rows) {
      fleet.learn(v.mmsi, { name: v.name, type: v.type, length: v.length, beam: v.beam, dest: v.dest, call: v.callsign, imo: v.imo, draught: v.draught });
      const e = fleet.entity({ mmsi: v.mmsi, lat: v.lat, lon: v.lon, sog: v.sog, cog: v.cog, hdg: v.heading, nav: v.nav, t: v.t });
      if (e && claim(v.mmsi, 'aishub', v.t)) list.push(e);
    }
    fleet.save(true);
    ctx.setEntities(list);
  },
});

/** Open Waters AIS: a snapshot of every vessel heard by volunteer receivers, coastal authorities and partner networks.
 *  Free for personal use and readable without an account; a personal token (optional) raises the limits. */
const openwaters = defineAdapter({
  id: 'openwaters',
  intervalMs: 20e3,
  optional: ['OPENWATERS_TOKEN'],
  async poll(ctx) {
    const rows = await openWatersVessels({ bounds: BOUNDS, token: ctx.secret('OPENWATERS_TOKEN') });
    const fleet = new Fleet('openwaters', ctx), list: Entity[] = [], now = Date.now();
    for (const v of rows) {
      fleet.learn(v.mmsi, { name: v.name, type: v.type, length: v.length, beam: v.beam, dest: v.dest, call: v.callsign, imo: v.imo, draught: v.draught });
      if (isTransitBoat(v.name ?? fleet.statics.get(v.mmsi)?.name, now)) continue;
      const e = fleet.entity({ mmsi: v.mmsi, lat: v.lat, lon: v.lon, sog: v.sog, cog: v.cog, hdg: v.heading, nav: v.nav, t: v.t });
      if (e && claim(v.mmsi, 'openwaters', v.t)) list.push(e);
    }
    fleet.save();
    ctx.setEntities(list);
  },
});

export default [aisstream, aishub, openwaters];
