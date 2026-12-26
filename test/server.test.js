'use strict';
// Server tests against a fake chain. No packages needed.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

let failed = 0;
function check(label, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ' ' + (extra || ''))); if (!ok) failed++; }

(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-'));
  process.env.LAUNCH_RETRY_MS = '5';
  const ADMIN = 'a'.repeat(32);
  const chain = require('../chain.js');
  const wallet = () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    return { address: chain.b58encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)), sign: (m) => crypto.sign(null, Buffer.from(m), privateKey).toString('base64') };
  };
  const txs = {};
  const rpc = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c));
    req.on('end', () => { const j = JSON.parse(b); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: j.method === 'getTransaction' ? txs[j.params[0]] || null : 42 })); });
  });
  await new Promise((ok) => rpc.listen(0, '127.0.0.1', ok));
  process.env.DEVNET_RPC_URL = 'http://127.0.0.1:' + rpc.address().port;

  const server = require('../server.js');
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (p, body, opts = {}) => {
    const h = { 'Content-Type': 'application/json' };
    if (opts.admin !== false) h['X-Admin-Token'] = opts.admin || ADMIN;
    if (opts.session) h['X-Launch-Session'] = opts.session;
    const r = await fetch(base + p, { method: 'POST', headers: h, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
  const pub = async () => (await fetch(base + '/api/state')).json();

  // Off until ADMIN_TOKEN is set.
  check('the launcher is off without ADMIN_TOKEN', (await post('/api/admin/state', {})).status === 503);
  process.env.ADMIN_TOKEN = ADMIN;
  check('a wrong token is refused', (await post('/api/admin/state', {}, { admin: 'b'.repeat(32) })).status === 401);
  check('no token is refused', (await post('/api/admin/challenge', { wallet: wallet().address }, { admin: false })).status === 401);
  const st = (await post('/api/admin/state', {})).json;
  check('the right token opens admin state on devnet', st.cluster === 'devnet' && st.program === chain.PROGRAMS.devnet && Array.isArray(st.rows));
  check('admin state does not leak the RPC address', !JSON.stringify(st).includes(String(rpc.address().port)));

  // The RPC proxy: admin only when public launches are off; open (rate limited) to visitors while they are on.
  process.env.PUBLIC_LAUNCH = 'off';
  check('with PUBLIC_LAUNCH=off the RPC proxy refuses the public', (await post('/api/rpc/devnet', { method: 'getBalance', params: [] }, { admin: false })).status === 401);
  check('with PUBLIC_LAUNCH=off the public launcher is off', (await post('/api/launch/state', {}, { admin: false })).status === 503);
  delete process.env.PUBLIC_LAUNCH;
  const pubRpc = await post('/api/rpc/devnet', { method: 'getBalance', params: ['x'] }, { admin: false });
  check('visitors can reach the RPC proxy for a launch', pubRpc.status === 200 && pubRpc.json.result === 42);
  check('visitors still cannot call other RPC methods', (await post('/api/rpc/devnet', { method: 'getProgramAccounts' }, { admin: false })).status === 400);
  const via = await post('/api/rpc/devnet', { jsonrpc: '2.0', id: 7, method: 'getBalance', params: ['x'] });
  check('the RPC proxy forwards for the admin', via.status === 200 && via.json.result === 42, JSON.stringify(via.json));
  check('an unlisted RPC method is refused', (await post('/api/rpc/devnet', { method: 'getProgramAccounts' })).status === 400);

  const empty = await pub();
  check('public state has no coin yet', empty.coin === null && empty.cluster === 'devnet');

  // The launch flow.
  const me = wallet();
  const ch = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const forged = await post('/api/admin/reserve', { wallet: me.address, nonce: ch.nonce, signature: wallet().sign(ch.message) });
  check('a signature from another wallet is refused', forged.status === 401);
  const ch2 = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const rs = await post('/api/admin/reserve', { wallet: me.address, nonce: ch2.nonce, signature: me.sign(ch2.message) });
  check('the signed wallet gets a session', rs.status === 200 && !!rs.json.token);
  const session = rs.json.token;
  check('a session alone, without the admin token, is refused', (await post('/api/admin/metadata', {}, { admin: false, session })).status === 401);

  const png = Buffer.alloc(200); Buffer.from('89504e470d0a1a0a', 'hex').copy(png); png.writeUInt32BE(128, 16); png.writeUInt32BE(128, 20);
  const logo = 'data:image/png;base64,' + png.toString('base64');
  const a = await post('/api/admin/metadata', { logo, name: 'Quantum Breach', symbol: 'BREACH' }, { session });
  check('the coin details are saved', a.status === 201 && !!a.json.id, JSON.stringify(a.json));
  check('a second coin in the same session is refused', (await post('/api/admin/metadata', { logo, name: 'Other', symbol: 'OTH' }, { session })).status === 409);
  const meta = await (await fetch(base + '/metadata/' + a.json.id + '.json')).json();
  check('metadata is served publicly', meta.symbol === 'BREACH');

  const fakeTx = (mint, uri, opts = {}) => {
    const program = chain.PROGRAMS.devnet;
    const keys = [opts.payer || me.address, mint, program, chain.poolFor(mint, program), opts.platform || st.platformId];
    return { meta: { err: opts.err || null }, transaction: { message: { header: { numRequiredSignatures: 2 }, accountKeys: keys, instructions: [{ programIdIndex: 2, data: chain.b58encode(Buffer.concat([Buffer.from([1, 2, 3]), Buffer.from(uri)])) }] } } };
  };
  const sigOf = () => chain.b58encode(crypto.randomBytes(64));
  const launch = async (opts, uri) => { const mint = wallet().address, signature = sigOf(); txs[signature] = fakeTx(mint, uri || a.json.uri, opts); return { mint, res: await post('/api/admin/launched', { id: a.json.id, mint, signature }, { session }) }; };
  check('another platform is refused', (await launch({ platform: wallet().address })).res.status === 422);
  check('another wallet\'s transaction is refused', (await launch({ payer: wallet().address })).res.status === 422);
  check('a failed transaction is refused', (await launch({ err: { x: 1 } })).res.status === 422);
  check('different metadata is refused', (await launch({}, 'https://example.com/other.json')).res.status === 422);
  const la = await launch();
  check('a real launch is listed', la.res.status === 200, JSON.stringify(la.res.json));
  check('the session ends after the launch', (await post('/api/admin/metadata', { logo, name: 'X', symbol: 'X' }, { session })).status === 401);

  const after = await pub();
  check('the terminal shows the newest coin', after.coin && after.coin.mint === la.mint && after.coin.symbol === 'BREACH' && after.venue === 'launchlab', JSON.stringify(after));
  const ca = wallet().address;
  process.env.TOKEN_CA = ca; process.env.TOKEN_SYMBOL = '$MTRX';
  const pinned = await pub();
  check('TOKEN_CA takes over', pinned.coin.mint === ca && pinned.coin.symbol === 'MTRX', JSON.stringify(pinned));
  delete process.env.TOKEN_CA; delete process.env.TOKEN_SYMBOL;

  // pump.fun: listed only with the platform's fee share in it.
  const platform = wallet();
  process.env.PLATFORM_WALLET = platform.address;
  const ch3 = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const s2 = (await post('/api/admin/reserve', { wallet: me.address, nonce: ch3.nonce, signature: me.sign(ch3.message) })).json.token;
  const p1 = await post('/api/admin/metadata', { logo, name: 'Pumped', symbol: 'PMP' }, { session: s2 });
  const pumpTx = (mint, shares) => {
    const keys = [me.address, mint, chain.PUMP, chain.curveFor(mint), chain.PUMP_FEES];
    const ixs = [{ programIdIndex: 2, data: chain.b58encode(Buffer.concat([Buffer.from([214, 144, 76, 236, 95, 139, 49, 180]), Buffer.from(p1.json.uri)])) }];
    if (shares) {
      const parts = shares.map(([who, bps]) => { const x = Buffer.alloc(34); chain.b58decode(who).copy(x); x.writeUInt16LE(bps, 32); return x; });
      ixs.push({ programIdIndex: 4, data: chain.b58encode(Buffer.concat([Buffer.from([111, 251, 49, 6, 78, 78, 106, 18]), Buffer.from([shares.length, 0, 0, 0]), ...parts])) });
    }
    return { meta: { err: null }, transaction: { message: { header: { numRequiredSignatures: 2 }, accountKeys: keys, instructions: ixs } } };
  };
  const pumpLaunch = async (shares) => { const mint = wallet().address, signature = sigOf(); txs[signature] = pumpTx(mint, shares); return { mint, res: await post('/api/admin/launched', { id: p1.json.id, mint, signature }, { session: s2 }) }; };
  check('a pump.fun launch without the share is refused', (await pumpLaunch(null)).res.status === 422);
  check('a share to another wallet is refused', (await pumpLaunch([[me.address, 9900], [wallet().address, 100]])).res.status === 422);
  const pl = await pumpLaunch([[me.address, 9900], [platform.address, 100]]);
  check('a pump.fun launch with the share is listed', pl.res.status === 200, JSON.stringify(pl.res.json));
  const rows = (await post('/api/admin/state', {})).json.rows;
  check('admin sees both coins, newest first', rows.length === 2 && rows[0].mint === pl.mint && rows[0].shareBps === 100);
  check('the terminal now shows the pump.fun coin', (await pub()).venue === 'pump');
  delete process.env.PLATFORM_WALLET;

  check('a coin can be taken off the list', (await post('/api/admin/remove', { id: rows[0].id })).status === 200 && (await pub()).coin.mint === la.mint);

  // Pinata: with PINATA_JWT the image and metadata are pinned as public IPFS files and the coin's uri points there.
  const pins = [];
  let pinFail = false;
  const pinata = http.createServer(async (rq, rs) => {
    const body = await new Response(rq, { headers: { 'content-type': rq.headers['content-type'] } }).formData().catch(() => null);
    pins.push({ auth: rq.headers.authorization, network: body && body.get('network'), size: body && body.get('file') ? body.get('file').size : 0 });
    rs.setHeader('Content-Type', 'application/json');
    if (pinFail) { rs.statusCode = 403; return rs.end('{"error":"no"}'); }
    rs.end(JSON.stringify({ data: { cid: 'bafkrei' + String(pins.length).padStart(52, 'a') } }));
  }).listen(0);
  await new Promise((ok) => pinata.once('listening', ok));
  process.env.PINATA_JWT = 'test-jwt'; process.env.PINATA_UPLOAD_URL = 'http://127.0.0.1:' + pinata.address().port + '/v3/files';
  const newSession = async () => { const c = (await post('/api/admin/challenge', { wallet: me.address })).json; return (await post('/api/admin/reserve', { wallet: me.address, nonce: c.nonce, signature: me.sign(c.message) })).json.token; };
  const s3 = await newSession();
  const ip = await post('/api/admin/metadata', { logo, name: 'Pinned', symbol: 'PIN' }, { session: s3 });
  check('with PINATA_JWT the metadata uri is on IPFS', ip.status === 201 && ip.json.ipfs === true && ip.json.uri === 'https://ipfs.io/ipfs/bafkrei' + '2'.padStart(52, 'a'), JSON.stringify(ip.json));
  check('the image is pinned first and named in the metadata', ip.json.image === 'https://ipfs.io/ipfs/bafkrei' + '1'.padStart(52, 'a'));
  check('pins are public and sent with the key', pins.length === 2 && pins.every((x) => x.network === 'public' && x.auth === 'Bearer test-jwt' && x.size > 50));
  await post('/api/admin/release', {}, { session: s3 });
  process.env.PINATA_GATEWAY = 'https://mf7.mypinata.cloud/';
  const s4 = await newSession();
  const gw = await post('/api/admin/metadata', { logo, name: 'Gate', symbol: 'GATE' }, { session: s4 });
  check('PINATA_GATEWAY sets the IPFS host', gw.json.uri.startsWith('https://mf7.mypinata.cloud/ipfs/'), JSON.stringify(gw.json));
  await post('/api/admin/release', {}, { session: s4 });
  pinFail = true;
  const s5 = await newSession();
  const bad = await post('/api/admin/metadata', { logo, name: 'Fail', symbol: 'FAIL' }, { session: s5 });
  check('a refused Pinata key stops the launch with a clear error', bad.status === 502 && /PINATA_JWT/.test(bad.json.error), JSON.stringify(bad.json));
  await post('/api/admin/release', {}, { session: s5 });
  delete process.env.PINATA_JWT; delete process.env.PINATA_UPLOAD_URL; delete process.env.PINATA_GATEWAY; pinata.close();

  // Public launches from /launch: no admin token, their own list, and they never take over the MF-7 coin.
  const before = (await pub()).coin;
  const ps = (await post('/api/launch/state', {}, { admin: false })).json;
  check('the public launcher shares the platform settings', ps.program === chain.PROGRAMS.devnet && ps.platformId === st.platformId && !JSON.stringify(ps).includes(String(rpc.address().port)));
  const vis = wallet();
  const pch = (await post('/api/launch/challenge', { wallet: vis.address }, { admin: false })).json;
  const prs = await post('/api/launch/reserve', { wallet: vis.address, nonce: pch.nonce, signature: vis.sign(pch.message) }, { admin: false });
  check('a visitor gets a launch session without the admin token', prs.status === 200 && !!prs.json.token);
  const psess = prs.json.token;
  check('a visitor session does not open admin calls', (await post('/api/admin/metadata', { logo, name: 'Sneaky', symbol: 'SNK' }, { admin: false, session: psess })).status === 401);
  check('a look-alike of the site coin is refused', (await post('/api/launch/metadata', { logo, name: 'MF-7 Two', symbol: 'MFX' }, { admin: false, session: psess })).status === 400);
  check('the site ticker is refused', (await post('/api/launch/metadata', { logo, name: 'Other', symbol: 'MF7' }, { admin: false, session: psess })).status === 400);
  const pm = await post('/api/launch/metadata', { logo, name: 'Visitor Coin', symbol: 'VIS' }, { admin: false, session: psess });
  check('a visitor coin gets metadata', pm.status === 201, JSON.stringify(pm.json));
  const pmeta = await (await fetch(base + '/metadata/' + pm.json.id + '.json')).json();
  check('a visitor coin does not point at this site', pmeta.symbol === 'VIS' && !pmeta.external_url);
  const pmint = wallet().address, psig = sigOf();
  txs[psig] = fakeTx(pmint, pm.json.uri, { payer: vis.address });
  const pl2 = await post('/api/launch/launched', { id: pm.json.id, mint: pmint, signature: psig }, { admin: false, session: psess });
  check('a visitor launch is confirmed', pl2.status === 200, JSON.stringify(pl2.json));
  const rec = await (await fetch(base + '/api/launch/recent')).json();
  check('it shows in recent launches', rec.rows.length === 1 && rec.rows[0].mint === pmint && rec.rows[0].symbol === 'VIS');
  check('a visitor launch does not take over the MF-7 coin', JSON.stringify((await pub()).coin) === JSON.stringify(before));
  check('admin does not list visitor coins', !(await post('/api/admin/state', {})).json.rows.some((r) => r.mint === pmint));
  check('the launch page is served', (await fetch(base + '/launch')).status === 200);

  // Leaderboard.
  const sc = async (body) => post('/api/scores', body, { admin: false });
  check('a good score is posted', (await sc({ game: 'snipe', name: 'neo', score: 1200 })).json.rank === 1);
  check('a higher score ranks first', (await sc({ game: 'snipe', name: 'trinity', score: 5000 })).json.rank === 1);
  check('an unknown game is refused', (await sc({ game: 'chess', name: 'neo', score: 1 })).status === 400);
  check('a bad handle is refused', (await sc({ game: 'snipe', name: 'n', score: 1 })).status === 400 && (await sc({ game: 'snipe', name: '<b>x</b>', score: 1 })).status === 400);
  check('an impossible score is refused', (await sc({ game: 'snipe', name: 'neo', score: 1e9 })).status === 400 && (await sc({ game: 'crack', name: 'neo', score: 5 })).status === 400);
  const board = await (await fetch(base + '/api/scores')).json();
  check('the board lists names in order', board.snipe.map((e) => e.name).join() === 'trinity,neo' && board.crack === undefined);

  // MF-7: logs open with the breach level and stay open; sealed logs never carry their text.
  const logs0 = await (await fetch(base + '/api/logs')).json();
  check('only the intro log is open at level 0', logs0.level === 0 && !!logs0.logs[0].text && logs0.logs.slice(1).every((l) => !l.open && l.text === undefined && !!l.need));
  process.env.BREACH_LEVEL = '3';
  const logs3 = await (await fetch(base + '/api/logs')).json();
  check('levels open up to the breach level', logs3.level === 3 && logs3.logs[3].text.includes('FIREWALL 3') && logs3.logs[4].text === undefined);
  check('only the next sealed log carries a partial', typeof logs3.logs[4].partial === 'string' && logs3.logs.slice(5).every((l) => l.partial === undefined) && !logs3.logs[4].partial.includes('Only the core is left'));
  delete process.env.BREACH_LEVEL;
  check('an open level stays open', (await (await fetch(base + '/api/logs')).json()).level === 3);
  const lvb = await (await fetch(base + '/api/live')).json();
  check('the live feed carries the breach', lvb.breach && lvb.breach.level === 3 && lvb.breach.next && lvb.breach.next.id === 4);
  const o1 = (await post('/api/operator', {}, { admin: false })).json.n, o2 = (await post('/api/operator', {}, { admin: false })).json.n;
  check('operator numbers count up', o1 >= 1 && o2 === o1 + 1);

  // Share pages and preview images.
  const sp = await fetch(base + '/s/snipe/12400/neo', { redirect: 'manual' }), sph = await sp.text();
  check('the share page carries the preview image', sp.status === 200 && sph.includes('/og/snipe/12400/neo.png') && sph.includes('12,400') && sph.includes('summary_large_image'));
  const img = await fetch(base + '/og/snipe/12400/neo.png');
  check('the share image is a PNG', img.status === 200 && img.headers.get('content-type') === 'image/png' && Buffer.from(await img.arrayBuffer()).subarray(1, 4).toString() === 'PNG');
  check('an out-of-range share is refused', (await fetch(base + '/og/hands/1240/neo.png')).status === 404 && (await fetch(base + '/s/chess/5/neo', { redirect: 'manual' })).status === 302);
  check('a bad name in a share becomes anon', (await (await fetch(base + '/s/snipe/500/a')).text()).includes('anon intercepted packets'));
  check('the site preview image is a PNG', (await fetch(base + '/og.png')).headers.get('content-type') === 'image/png');
  const home = await (await fetch(base + '/')).text();
  check('the home page has absolute, versioned preview tags', new RegExp('name="twitter:image" content="' + base + '/og\\.png\\?v=[0-9a-f]{8}"').test(home) && home.includes('name="twitter:title"') && !/%(ORIGIN|OGV|TITLE)%/.test(home));
  const ogr = await fetch(base + '/og.png?v=abc');
  check('the versioned preview image loads with its length', ogr.status === 200 && +ogr.headers.get('content-length') > 1000);
  check('robots.txt lets crawlers read the page', /Allow: \//.test(await (await fetch(base + '/robots.txt')).text()));
  const lv = await (await fetch(base + '/api/live')).json();
  check('the live feed answers', lv.ok === true || lv.coin === null);

  for (const p of ['/', '/admin', '/programs.js', '/miner-worker.js', '/degen.js', '/matrix.js', '/matrix.css', '/admin.js', '/favicon.svg', '/fonts/vt323.woff2', '/api/health']) check('serves ' + p, (await fetch(base + p)).status === 200);
  check('an unknown path is 404', (await fetch(base + '/server.js')).status === 404);
  // The bridge view: station.js plus a versioned, gzipped, cached three.js that the page points at.
  check('serves /station.js', (await fetch(base + '/station.js')).status === 200);
  const tm = /window\.MF_THREE = '([^']+)'/.exec(home);
  check('the home page names the three.js build', !!tm && /^\/vendor\/three-[\d.]+\.min\.js$/.test(tm[1]) && !home.includes('%THREE%'));
  if (tm) {
    const tr = await fetch(base + tm[1]), body = await tr.text();
    check('three.js is served, cached and compressed', tr.status === 200 && /immutable/.test(tr.headers.get('cache-control')) && tr.headers.get('content-encoding') === 'gzip' && body.includes('WebGLRenderer'));
  }
  check('another three.js version is 404', (await fetch(base + '/vendor/three-0.0.1.min.js')).status === 404);

  server.close(); rpc.close();
  console.log(failed ? failed + ' FAILED' : 'All tests passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
