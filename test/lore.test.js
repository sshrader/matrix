'use strict';
// MF-7 story levels from the coin's numbers.
const assert = require('assert');
const lore = require('../lore.js');
const L = (s) => lore.levelNow(s);
assert.strictEqual(L(null), 0, 'no coin, no breach');
assert.strictEqual(L({ coin: {}, curve: { progress: 19.9 } }), 0);
assert.strictEqual(L({ coin: {}, curve: { progress: 20 } }), 1, 'firewall 1 at 20%');
assert.strictEqual(L({ coin: {}, curve: { progress: 79 } }), 3);
assert.strictEqual(L({ coin: {}, curve: { progress: 99.9, complete: false }, mcapUsd: 9e9 }), 4, 'market cap does nothing before graduation');
assert.strictEqual(L({ coin: {}, curve: { progress: 100, complete: true }, mcapUsd: 100000 }), 5, 'graduation opens the core');
assert.strictEqual(L({ coin: {}, curve: { progress: 100, complete: true }, mcapUsd: 1e6 }), 7, 'vault 2 at $1M');
assert.strictEqual(L({ coin: {}, curve: null, venue: 'dex', mcapUsd: 3e7 }), 9, 'a DEX coin counts as graduated');
const b = lore.breachOf({ coin: {}, curve: { progress: 63 } }, 3);
assert.deepStrictEqual([b.stage, b.firewalls, b.next.id, b.next.need], ['curve', 3, 4, '80% decrypted']);
const logs = lore.logsFor(2, null);
assert.ok(logs[2].text && logs[3].text === undefined && logs.length === 10, 'sealed logs carry no text');
assert.ok(lore.LEVELS.every((l, i) => l.id === i), 'level ids are in order');
console.log('Lore passes');
