'use strict';
// The live feed against a fake chain.
const assert = require('assert');
const { makeFeed } = require('../live.js');
const { makeChain } = require('./fakechain.js');
(async () => {
  const C = makeChain();
  C.addTrade('buy', 1.5); C.addTrade('sell', 0.8); C.addTrade('buy', 2, C.dev); C.addTrade('buy', 3, null, { transfer: true }); C.addTrade('buy', 12);
  const feed = makeFeed({ rpc: C.rpc, cluster: () => 'devnet', rpcUrl: () => 'http://fake', solUsd: async () => 200, fetchJson: async () => [] });
  const d = await feed.get({ mint: C.mint, symbol: 'MTRX' });
  assert.strictEqual(d.venue, 'pump', 'finds the pump.fun curve');
  assert.ok(Math.abs(d.curve.progress - 40) < 0.5, 'curve progress ' + d.curve.progress);
  assert.ok(d.price.sol > 0 && Math.abs(d.price.usd - d.price.sol * 200) < 1e-12, 'price in SOL and USD');
  assert.ok(d.mcapUsd > 0, 'market cap');
  assert.strictEqual(d.safety.mintRevoked, true); assert.strictEqual(d.safety.freezeRevoked, true);
  assert.strictEqual(d.safety.devPct, 2, 'dev holds 2%');
  assert.ok(Math.abs(d.safety.top10Pct - 4.4) < 0.01, 'top 10 leaves out the curve: ' + d.safety.top10Pct);
  // Trades are polled in the background on the first call; wait for them.
  await new Promise((ok) => setTimeout(ok, 50));
  const t = (await feed.get({ mint: C.mint })).trades;
  assert.strictEqual(t.length, 4, 'four trades, the transfer left out: ' + t.length);
  assert.deepStrictEqual(t.map((x) => x.side).sort(), ['buy', 'buy', 'buy', 'sell']);
  assert.ok(t.some((x) => x.dev && x.side === 'buy'), 'the dev buy is tagged');
  assert.ok(t.some((x) => Math.abs(x.sol - 12) < 1e-9), 'the whale buy amount');
  assert.ok(t.every((x) => x.wallet.includes('…')), 'wallets are shortened');
  console.log('Live feed passes');
})().catch((e) => { console.error(e); process.exit(1); });
