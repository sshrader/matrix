// Checks the miner's SHA-256 against Node's.
const assert=require('assert');const crypto=require('crypto');let msgs=[];global.self={postMessage:(m)=>msgs.push(m)};
require('../public/miner-worker.js');
const t=Date.now();self.onmessage({data:{prefix:'875001|abc|hello|',zeros:5}});
const f=msgs.find(m=>m.type==='found');const real=crypto.createHash('sha256').update('875001|abc|hello|'+f.nonce).digest('hex');
assert.strictEqual(f.hex,real);
// long message (multi-block)
msgs=[];const long='x'.repeat(130)+'|';self.onmessage({data:{prefix:long,zeros:2}});const g=msgs.find(m=>m.type==='found');assert.strictEqual(g.hex,crypto.createHash('sha256').update(long+g.nonce).digest('hex'));console.log('Miner SHA-256 matches');
