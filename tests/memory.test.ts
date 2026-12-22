import { describe, expect, it } from 'vitest';
import v8 from 'node:v8';
import vm from 'node:vm';
import { Store } from '../server/src/core/store.ts';
import { xmlAll, xmlText } from '../server/src/core/adapter.ts';

// A piece cut from a string (a regex match, a slice, a trim) can share the memory of the string it came from, which
// then cannot be freed while the piece lives. An event that stays listed for a week would keep the whole feed it was
// read from, one copy for each poll that brought a new event. The store must own what it keeps.
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc') as () => void;

describe('memory', () => {
  it('does not keep a feed\'s whole text alive for the sake of an event cut from it', () => {
    const s = new Store(); gc(); const before = process.memoryUsage().heapUsed;
    // in a function of its own, so nothing of a feed is still on the stack when memory is measured
    const poll = (n: number) => {
      // a feed of several megabytes that brings one new event each time it is read
      const feed = `<rss><item><title>Reading group “number ${n}” at the library</title><link>https://example.org/events/${n}-0123456789abcdef</link></item><pad>${'x'.repeat(4e6)}</pad></rss>`;
      for (const { inner } of xmlAll(feed, 'item')) s.putEvent({ id: 'lib:' + n, kind: 'community', source: 'lib', title: xmlText(inner, 'title'), url: xmlText(inner, 'link'), t: 1, severity: 0, basis: 'scheduled', props: {} });
    };
    for (let n = 0; n < 5; n++) poll(n);
    expect(s.events.size).toBe(5); expect(s.events.get('lib:3')!.title).toBe('Reading group “number 3” at the library');
    // the engine remembers the text of the last regex match; match something small so the last feed is not held by that
    /y/.exec('y');
    gc(); gc();
    expect((process.memoryUsage().heapUsed - before) / 1e6).toBeLessThan(4);
  });
});
