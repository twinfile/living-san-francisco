import { describe, expect, it } from 'vitest';
import { saneShipSize } from '@twinfile/feeds';
import { shipClass } from '../server/src/adapters/sea/_ais.ts';
import { plausibleVesselLength, vesselLength } from '../web/src/live/fleet.ts';

describe('AIS ship size', () => {
  it('keeps a fireboat length and drops a 254 m search-and-rescue report', () => {
    expect(saneShipSize(26, 6, 51)).toEqual({ length: 26, beam: 6 });
    expect(saneShipSize(254, 33, 51)).toEqual({ length: undefined, beam: 33 });
    expect(shipClass({ type: 51, length: 26, name: 'FIREBOAT PHOENIX' }).kindName).toBe('Search and rescue vessel');
  });
  it('draws a harbour craft at a harbour size when the reported length is impossible', () => {
    expect(plausibleVesselLength({ length: 26, class: 'other' })).toBe(26);
    expect(plausibleVesselLength({ length: 254, class: 'other' })).toBeUndefined();
    expect(vesselLength({ length: 254, class: 'other' })).toBe(20);
    expect(vesselLength({ length: 180, class: 'cargo' })).toBe(180);
  });
});
