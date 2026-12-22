import { defineAdapter, plain, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';
import { ckan, DAY, dayStr, HOUR, local, money, sentence, soda, title } from './_util.ts';

const WORK: Record<string, string> = {
  ERECT: 'New building', INTREN: 'Interior renovation', INTEXT: 'Interior and exterior work', EXTREN: 'Exterior renovation', NROCC: 'Change of occupancy', CHGOCC: 'Change of occupancy',
  ELECTRICAL: 'Electrical work', COB: 'City building work', ADDITION: 'Addition', RAZE: 'Demolition', INTDEM: 'Interior demolition', EXTDEM: 'Exterior demolition', FA: 'Fire alarm work', SPRINK: 'Sprinkler work',
  SOL: 'Solar installation', ROOF: 'Roofing', PLUMBING: 'Plumbing', GAS: 'Gas work', FOUND: 'Foundation', TMPUSOC: 'Temporary use', PARTIAL: 'Partial occupancy', OTHER: 'Building work', LVOLT: 'Low-voltage work', SIGNES: 'Sign', OSEAT: 'Outdoor seating',
};
/** Valued at $100k or more, last 14 days. One- to four-family homes, applicants and comments are left out. */
const boston = defineAdapter({
  id: 'boston-building-permits',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT permitnumber p, worktype w, permittypedescr k, description d, declared_valuation v, issued_date i, occupancytype o, address a, city c, y_latitude la, x_longitude lo FROM "6ddcd912-32a0-43df-9908-63574f8c7e77" WHERE issued_date >= '${dayStr(-14)}' AND (length(declared_valuation) >= 11 OR worktype IN ('ERECT','RAZE')) ORDER BY issued_date DESC LIMIT 800`);
    const out: CityEvent[] = [];
    for (const r of rows) {
      const val = +String(r.v ?? '').replace(/[$,]/g, ''), t = ts(r.i + 'Z'), home = /^[1-4]-?\d?FAM|1-2FAM|1-3FAM|1-4FAM/i.test(r.o ?? ''), la = +r.la, lo = +r.lo;
      if (!t || home || !inBounds(la, lo) || !(val >= 1e5 || /ERECT|RAZE/.test(r.w))) continue;
      const what = WORK[r.w] ?? sentence(r.d ?? r.k), addr = plain(r.a, 60);
      out.push({ id: 'boston-building-permits:' + r.p, kind: 'permit', source: 'boston-building-permits', title: `${what}${val >= 1e5 ? `, ${money(val)}` : ''}: ${addr}`, detail: `${plain(r.k, 60)} issued`, lat: la, lon: lo,
        place: `${addr}, ${r.c}`, t, severity: val >= 1e7 || r.w === 'RAZE' ? 1 : 0, basis: 'observed', props: { value: val || undefined, work: what } });
    }
    ctx.setEvents(out.sort((a, b) => Number(b.props.value ?? 0) - Number(a.props.value ?? 0)).slice(0, 300));
  },
});

const article80 = defineAdapter({
  id: 'boston-article80',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await ckan(ctx, `SELECT project_id id, project__project_name n, project_status s, neighborhood h, last_filed_date f, last_board_approved_date b, total_residential_units u, gross_square_footage g, website_url url, latitude la, longitude lo FROM "32e3dc10-182d-4f51-bbd9-4c28b525f1ed" WHERE project_status <> 'Construction Complete'`);
    const day = (s: any) => { const m = /^(\d+)\/(\d+)\/(\d{4})/.exec(s ?? ''); return m ? local(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`) : undefined; };
    const out: CityEvent[] = [];
    for (const r of rows) {
      const la = +r.la, lo = +r.lo, t = Math.max(day(r.f) ?? 0, day(r.b) ?? 0); if (!inBounds(la, lo) || !t) continue;
      // approvals older than six years that never started are not news
      if (/approved/i.test(r.s) && Date.now() - t > 6 * 365 * DAY) continue;
      const u = +r.u, g = +r.g;
      out.push({ id: 'boston-article80:' + r.id, kind: 'development', source: 'boston-article80', title: plain(r.n, 80), detail: [r.s, u > 0 && `${u} homes`, g > 0 && `${Math.round(g / 1000)}k sq ft`].filter(Boolean).join(', '),
        lat: la, lon: lo, place: r.h, t, severity: g > 5e5 ? 1 : 0, basis: 'scheduled', url: /^https?:/.test(r.url ?? '') ? r.url : undefined, props: { status: r.s, homes: u || undefined, sqft: g || undefined } });
    }
    ctx.setEvents(out.slice(0, 450));
  },
});

const cambridgeDev = defineAdapter({
  id: 'cambridge-development-log',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await soda(ctx, 'data.cambridgema.gov', 'wjwg-93qh', { select: ':updated_at as up,project_id,address,project_name,neighborhood,status,project_type,total_gfa,primary_use,latitude,longitude', limit: 400 });
    const out: CityEvent[] = [];
    for (const r of rows) {
      const la = +r.latitude, lo = +r.longitude, t = ts(r.up); if (!inBounds(la, lo) || !t || /complete/i.test(r.status)) continue;
      const g = +r.total_gfa, name = plain(r.project_name || r.address, 80);
      out.push({ id: `cambridge-development-log:${r.project_id}:${title(r.status ?? '').replace(/\W/g, '')}`, kind: 'development', source: 'cambridge-development-log', title: name, detail: [sentence(r.status), r.primary_use, g > 0 && `${Math.round(g / 1000)}k sq ft`].filter(Boolean).join(', '),
        lat: la, lon: lo, place: `${plain(r.address, 60)}, Cambridge`, t, severity: g > 3e5 ? 1 : 0, basis: 'scheduled', props: { status: r.status, sqft: g || undefined } });
    }
    ctx.setEvents([...new Map(out.map((e) => [e.id, e])).values()]);
  },
});

const cambridgePermits = defineAdapter({
  id: 'cambridge-building-permits',
  intervalMs: 12 * HOUR,
  async poll(ctx) {
    const out: CityEvent[] = [], since = `${dayStr(-30)}T00:00:00`;
    const sets: [string, string, string, string][] = [
      ['9qm7-wbdc', 'New construction', 'id,full_address,latitude,longitude,issue_date,total_cost_of_construction,proposed_building_use', ''],
      ['qu2z-8suj', 'Alteration', 'id,full_address,latitude,longitude,issue_date,total_cost,current_property_use', ''],
      ['kcfi-ackv', 'Demolition', 'id,full_address,latitude,longitude,issue_date', ''],
    ];
    for (const [id, what] of sets) {
      const rows = await soda(ctx, 'data.cambridgema.gov', id, { where: `issue_date >= '${since}'`, order: 'issue_date DESC', limit: 200 });
      for (const r of rows) {
        const la = +r.latitude, lo = +r.longitude, t = local(r.issue_date), val = +(r.total_cost_of_construction ?? r.total_cost ?? 0), use = `${r.current_property_use ?? ''} ${r.proposed_building_use ?? ''}`;
        if (!t || !inBounds(la, lo) || (what === 'Alteration' && (!(val >= 1e5) || /one|two|three|family|residen|condo/i.test(use)))) continue;
        const addr = plain(String(r.full_address).split(',')[0], 60);
        out.push({ id: `cambridge-building-permits:${id}:${r.id}`, kind: 'permit', source: 'cambridge-building-permits', title: `${what}${val >= 1e5 ? `, ${money(val)}` : ''}: ${addr}`, lat: la, lon: lo, place: `${addr}, Cambridge`, t,
          severity: what === 'Demolition' ? 1 : 0, basis: 'observed', props: { value: val || undefined, work: what } });
      }
    }
    ctx.setEvents(out.slice(0, 200));
  },
});

/** Applications carry names and phone numbers; only type, subtype, address and dates are requested. */
const somerville = defineAdapter({
  id: 'somerville-permits',
  intervalMs: 6 * HOUR,
  async poll(ctx) {
    const rows = await soda(ctx, 'data.somervillema.gov', 'nneb-s3f7', { select: 'application_number,application_type,application_subtype,issue_date,application_address,application_latitude,application_longitude,application_neighborhood', limit: 300, order: 'issue_date DESC',
      where: `issue_date >= '${dayStr(-30)}' AND (application_subtype like '%New%' OR application_subtype like '%Demol%' OR application_subtype like 'Commercial%' OR application_type in ('Public Event License','Food Establishment','Farmers Market'))` });
    const out: CityEvent[] = [];
    for (const r of rows) {
      const la = +r.application_latitude, lo = +r.application_longitude, t = local(r.issue_date), addr = title(plain(String(r.application_address ?? '').split(',')[0], 60));
      if (!t || !inBounds(la, lo)) continue;
      const biz = /food|market|event/i.test(r.application_type);
      out.push({ id: 'somerville-permits:' + r.application_number, kind: biz ? 'business' : 'permit', source: 'somerville-permits', title: `${r.application_type}${r.application_subtype && r.application_subtype !== r.application_type ? ` (${String(r.application_subtype).toLowerCase()})` : ''}: ${addr}`, lat: la, lon: lo,
        place: `${addr}, Somerville`, t, severity: 0, basis: 'observed', props: { neighborhood: r.application_neighborhood } });
    }
    ctx.setEvents(out);
  },
});
export default [boston, article80, cambridgeDev, cambridgePermits, somerville];
