import {
  cloudflareRadarOutages,
  iodaOutages,
  iodaSignals,
  ripeAtlasProbes,
  ripestatRouting,
  type InternetOutage,
} from '@twinfile/feeds';
import { defineAdapter, plain } from '../../core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

const internet = CITY.feeds?.internet ?? {};
const country = CITY.feeds?.holidays?.country ?? 'US';

function iodaTarget() {
  return internet.ioda ?? { entityType: 'country' as const, entityCode: country, name: CITY.region };
}

function mentionsCity(row: InternetOutage): boolean {
  const text = `${row.title} ${row.detail ?? ''} ${row.location ?? ''} ${(row.locations ?? []).join(' ')}`;
  const match = internet.cloudflare?.match;
  if (match) return new RegExp(match, 'i').test(text);
  return new RegExp(`${CITY.name}|${CITY.region}`, 'i').test(text);
}

const atlas = defineAdapter({
  id: 'ripe-atlas',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const census = await ripeAtlasProbes({ bounds: BOUNDS });
    ctx.env('internet', {
      probesOnline: census.online,
      droppedLastHour: census.droppedLastHour,
      networks: census.networks,
      anchors: census.anchors,
    }, census.t);
    const total = census.online + census.droppedLastHour;
    ctx.setEvents(census.droppedLastHour >= 4 && census.dropShare > 0.2 ? [{
      id: 'ripe-atlas:drop-' + Math.floor(census.t / 36e5),
      kind: 'internet-outage',
      source: 'ripe-atlas',
      title: `${census.droppedLastHour} of ${total} ${CITY.name} internet probes went offline within an hour`,
      detail: 'Measurement probes lose contact when their network or power fails. A few always do; this many is unusual.',
      t: census.t,
      severity: census.dropShare > 0.4 ? 2 : 1,
      basis: 'observed',
      url: census.citation.url,
      expires: census.t + 2 * 3600e3,
      props: { share: Math.round(census.dropShare * 100) / 100 },
    }] : []);
  },
});

const ioda = defineAdapter({
  id: 'ioda',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const target = iodaTarget();
    const [events, signals] = await Promise.all([
      iodaOutages({ entityType: target.entityType, entityCode: target.entityCode, hours: 24, limit: 20, timeoutMs: 40_000 }),
      iodaSignals({ entityType: target.entityType, entityCode: target.entityCode, hours: 6, timeoutMs: 40_000 }),
    ]);
    const place = target.name ?? signals.name ?? CITY.region;
    ctx.env('reachability', {
      region: place,
      bgpPrefixes24: signals.bgpPrefixes24,
      activeBlocks24: signals.activeBlocks24,
      telescope: signals.telescope,
      source: signals.citation.attribution,
    }, signals.t);
    ctx.setEvents(events.map((row): CityEvent => ({
      id: row.id,
      kind: 'internet-outage',
      source: 'ioda',
      title: `Internet disruption detected in ${row.location ?? place}`,
      detail: row.signal ? `Signal: ${row.signal}. Lasted ${Math.round((row.durationSec ?? 0) / 60)} minutes so far.` : row.detail,
      t: row.t,
      start: row.start,
      end: row.end,
      severity: (row.score ?? 0) > 10000 ? 2 : 1,
      basis: 'observed',
      url: row.url,
      expires: (row.end ?? row.t) + 6 * 36e5,
      props: { signal: row.signal },
    })));
  },
});

const cloudflare = defineAdapter({
  id: 'cloudflare-radar',
  intervalMs: 15 * 60e3,
  requires: ['CLOUDFLARE_RADAR_TOKEN'],
  async poll(ctx) {
    const rows = await cloudflareRadarOutages({
      token: ctx.secret('CLOUDFLARE_RADAR_TOKEN')!,
      location: internet.cloudflare?.location ?? country,
      dateRange: '7d',
      limit: 20,
    });
    ctx.setEvents(rows.filter(mentionsCity).map((row): CityEvent => ({
      id: row.id,
      kind: 'internet-outage',
      source: 'cloudflare-radar',
      title: `Internet outage: ${plain(row.title || CITY.region, 80)}`,
      detail: plain(row.detail, 300),
      t: row.t,
      start: row.start,
      end: row.end,
      severity: 2,
      basis: 'observed',
      url: row.url,
      props: { cause: row.cause },
    })));
  },
});

const bgp = defineAdapter({
  id: 'ripestat-bgp',
  intervalMs: 60 * 60e3,
  async poll(ctx) {
    const networks = internet.networks ?? {};
    const out: object[] = [], ev: CityEvent[] = [];
    let t = 0;
    for (const [asn, name] of Object.entries(networks)) {
      const row = await ripestatRouting({ asn, timeoutMs: 45_000 });
      t = Math.max(t, row.t);
      out.push({
        as: row.asn,
        name,
        visible: row.visibleShare === undefined ? undefined : Math.round(row.visibleShare * 1000) / 1000,
        prefixes4: row.prefixes4,
        neighbours: row.neighbours,
      });
      if (row.visibleShare !== undefined && (row.peersTotal ?? 0) > 50 && row.visibleShare < 0.5) {
        ev.push({
          id: `ripestat-bgp:${row.asn}-${Math.floor(row.t / 36e5)}`,
          kind: 'internet-outage',
          source: 'ripestat-bgp',
          title: `${name} network has partly vanished from the global internet`,
          detail: `Only ${Math.round(row.visibleShare * 100)}% of RIPE route collectors can see ${row.asn}.`,
          t: row.t,
          severity: 2,
          basis: 'observed',
          url: row.url,
          expires: row.t + 3 * 36e5,
          props: {},
        });
      }
    }
    ctx.env('routing', { networks: out }, t || Date.now());
    ctx.setEvents(ev);
  },
});

export default [atlas, ioda, cloudflare, bgp];
