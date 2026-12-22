import { parseGtfsRoutes, parseTripUpdates, parseVehiclePositions, unzip, type GtfsRoute } from '@twinfile/feeds';

export { unzip };
export type { GtfsRoute };

/** Just enough protobuf for Mapbox vector tiles: fields by number, each a list of varints, 32/64-bit values or byte slices. */
type Field = number | Buffer;
export function pb(buf: Buffer): Map<number, Field[]> {
  const out = new Map<number, Field[]>(); let i = 0;
  const varint = () => { let r = 0, m = 1, b; do { if (i >= buf.length) throw new Error('truncated protobuf'); b = buf[i++]; r += (b & 127) * m; m *= 128; } while (b & 128); return r; };
  while (i < buf.length) {
    const tag = varint(), no = Math.floor(tag / 8), wt = tag & 7; let v: Field;
    if (wt === 0) v = varint();
    else if (wt === 1) { v = buf.subarray(i, i + 8); i += 8; }
    else if (wt === 2) { const n = varint(); if (i + n > buf.length) throw new Error('truncated protobuf'); v = buf.subarray(i, i + n); i += n; }
    else if (wt === 5) { v = buf.readFloatLE(i); i += 4; }
    else throw new Error('bad protobuf wire type ' + wt);
    (out.get(no) ?? out.set(no, []).get(no)!).push(v);
  }
  return out;
}

export interface RtVehicle { id: string; label?: string; trip?: string; route?: string; lat: number; lon: number; bearing?: number; speed?: number; t?: number; status?: number; stop?: string; occupancy?: number }
/** GTFS-realtime VehiclePositions. */
export function vehiclePositions(buf: Buffer): { t?: number; vehicles: RtVehicle[] } {
  const rec = parseVehiclePositions(buf);
  return {
    t: rec.t,
    vehicles: rec.vehicles.map((v) => ({
      id: v.vehicleId, label: v.label, trip: v.trip, route: v.route, lat: v.lat, lon: v.lon,
      bearing: v.bearing, speed: v.speed, t: v.t, status: v.status, stop: v.stop, occupancy: v.occupancy,
    })),
  };
}

export interface RtStopTime { stop: string; t?: number; delay?: number }
export interface RtTripUpdate { trip?: string; route?: string; dir?: number; vehicle?: string; t?: number; stops: RtStopTime[] }
/** GTFS-realtime TripUpdates. Arrival time wins; otherwise departure. */
export function tripUpdates(buf: Buffer): { t?: number; trips: RtTripUpdate[] } {
  const rec = parseTripUpdates(buf);
  return {
    t: rec.t,
    trips: rec.trips.map((trip) => ({ trip: trip.trip, route: trip.route, dir: trip.dir, vehicle: trip.vehicle, t: trip.t, stops: trip.stops })),
  };
}

export function gtfsRoutes(zip: Buffer): Record<string, GtfsRoute> {
  return parseGtfsRoutes(zip);
}
