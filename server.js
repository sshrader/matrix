'use strict';
// Matrix: a terminal front end at /, and a coin launcher (Raydium LaunchLab or pump.fun) behind /admin.
// Every launch call, and the private RPC proxy, need ADMIN_TOKEN. The admin signs everything in their own wallet.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const chain = require('./chain');
const live = require('./live');
const card = require('./card');
const lore = require('./lore');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
const META_DIR = path.join(DATA_DIR, 'meta');
const IMG_DIR = path.join(DATA_DIR, 'images');
fs.mkdirSync(META_DIR, { recursive: true }); fs.mkdirSync(IMG_DIR, { recursive: true });
const PUBLIC = path.join(__dirname, 'public');
const LAUNCH_JS = path.join(__dirname, 'dist', 'launch.js');

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{60,100}$/;
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const CHALLENGE_TTL = 5 * 60 * 1000;
const HOLD_TTL = 15 * 60 * 1000;
// Raydium's own platform config, used until PLATFORM_ID is set (create it on /admin).
const RAYDIUM_PLATFORM = { mainnet: '4Bu96XjU84XjPDSpveTVf6LYGCkfW5FK7SNkREWcEfV4', devnet: '2Jx4KTDrVSdWNazuGpcA8n3ZLTRGGBDxAWhuKe2Xcj2a' };
const RETRY_MS = Number(process.env.LAUNCH_RETRY_MS) || 1500;
const DEFAULT_FEE_WALLET = 'C8BdBLW1GdnCR86nSpcfRMbshvHqwKq9qSTTdSn71AeV';

const env = (k) => String(process.env[k] || '').trim();
const b58env = (k) => (B58_RE.test(env(k)) ? env(k) : '');
function pumpShare() {
  const wallet = env('PLATFORM_WALLET') || DEFAULT_FEE_WALLET, raw = env('PUMP_PLATFORM_BPS');
  if (!B58_RE.test(wallet)) return null;
  const bps = /^\d+$/.test(raw) ? Number(raw) : 100;
  return { wallet, bps: Math.max(1, Math.min(1000, bps)) };
}
// Read on each request, so settings can change in Railway without a code edit. Devnet unless CLUSTER=mainnet.
const cfg = () => ({
  cluster: env('CLUSTER') === 'mainnet' ? 'mainnet' : 'devnet',
  rpc: env('RPC_URL'),
  platformId: b58env('PLATFORM_ID'),
  tokenCa: b58env('TOKEN_CA'),
  tokenSymbol: env('TOKEN_SYMBOL').replace(/^\$/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 10),
  maxBuy: env('CLUSTER') === 'mainnet' ? 10 : 5,
  pump: pumpShare(),
});
const devnetRpc = () => (/^https?:\/\//.test(env('DEVNET_RPC_URL')) ? env('DEVNET_RPC_URL') : '');
const rpcUrl = (c) => (c.cluster === 'devnet' ? devnetRpc() || 'https://api.devnet.solana.com' : /^https?:\/\//.test(c.rpc) ? c.rpc : 'https://api.mainnet-beta.solana.com');
const platformFor = (c) => c.platformId || RAYDIUM_PLATFORM[c.cluster];
const venueOf = (r) => (r.venue === 'pump' ? 'pump' : 'launchlab');
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function b58decode(str) {
  const bytes = [];
  for (const ch of str) {
    const v = B58.indexOf(ch);
    if (v < 0) throw new Error('Invalid base58.');
    let carry = v;
    for (let j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
    while (carry > 0) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  for (const ch of str) { if (ch === '1') bytes.push(0); else break; }
  return Buffer.from(bytes.reverse());
}
function verifySignature(wallet, message, sigB64) {
  try {
    const pub = b58decode(wallet), sig = Buffer.from(String(sigB64), 'base64');
    if (pub.length !== 32 || sig.length !== 64) return false;
    const key = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI, pub]), format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.from(message, 'utf8'), key, sig);
  } catch (e) { return false; }
}

// ---- requests ----
const hits = new Map();
function limited(key, max, peek) {
  const now = Date.now(), recent = (hits.get(key) || []).filter((t) => now - t < 3600 * 1000);
  if (recent.length >= max || peek) { hits.set(key, recent); return recent.length >= max; }
  recent.push(now); hits.set(key, recent);
  return false;
}
// Railway puts the real client last in X-Forwarded-For; earlier entries can be forged.
function clientIp(req) {
  const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - 1] || req.socket.remoteAddress || 'unknown';
}
const BASE_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
function send(res, status, body, headers) {
  const isStr = typeof body === 'string';
  res.writeHead(status, Object.assign({ 'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8' }, BASE_HEADERS, headers || {}));
  res.end(isStr ? body : JSON.stringify(body));
}
function readBody(req, max) {
  const limit = max || 4096;
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Request is too large.'), { status: 413 })); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function jsonBody(req, res, max) {
  try { const j = JSON.parse(await readBody(req, max)); if (j && typeof j === 'object' && !Array.isArray(j)) return j; }
  catch (e) { if (e.status) { send(res, e.status, { error: e.message }); return undefined; } }
  send(res, 400, { error: 'Body must be a JSON object.' });
  return undefined;
}
function baseUrl(req) {
  if (env('PUBLIC_URL')) return env('PUBLIC_URL').replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  return proto + '://' + req.headers.host;
}

// ---- admin token ----
// Sent as X-Admin-Token. Compared as hashes in constant time. Twenty wrong tries in an hour lock that address out.
function adminOk(req) {
  const token = env('ADMIN_TOKEN');
  if (!token) return false;
  const a = crypto.createHash('sha256').update(String(req.headers['x-admin-token'] || '').trim()).digest();
  const b = crypto.createHash('sha256').update(token).digest();
  return crypto.timingSafeEqual(a, b);
}
function guardAdmin(req, res) {
  if (!env('ADMIN_TOKEN')) { send(res, 503, { error: 'The launcher is off. Set ADMIN_TOKEN on the server.' }); return false; }
  const key = 'adminfail:' + clientIp(req);
  if (limited(key, 20, true)) { send(res, 429, { error: 'Too many wrong tokens. Wait an hour.' }); return false; }
  if (!adminOk(req)) { limited(key, 20); send(res, 401, { error: 'Wrong admin token.' }); return false; }
  return true;
}

// ---- the launch book: listed coins and open launch sessions, one file per network ----
// Coins launched by visitors from /launch go in their own book, so they never take over the MF-7 story.
const bookFile = (c, pub) => path.join(DATA_DIR, (pub ? 'public-' : 'launches-') + c.cluster + '.json');
function loadBook(c, pub) {
  let d; try { d = JSON.parse(fs.readFileSync(bookFile(c, pub), 'utf8')); } catch (e) { d = {}; }
  d.launched = d.launched || {}; d.holds = d.holds || {};
  const now = Date.now();
  for (const k of Object.keys(d.holds)) if (d.holds[k].until < now) delete d.holds[k];
  return d;
}
function saveBook(c, d, pub) { const f = bookFile(c, pub); fs.writeFileSync(f + '.tmp', JSON.stringify(d)); fs.renameSync(f + '.tmp', f); }
const nextId = (d) => String(Object.keys(d.launched).reduce((m, k) => Math.max(m, Number(k) || 0), 0) + 1);
const newest = (d) => Object.values(d.launched).sort((x, y) => y.at - x.at)[0] || null;

// ---- live coin feed ----
async function rpc(method, params, tries = 3) {
  const url = rpcUrl(cfg());
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12000) });
      if (r.status === 429 || r.status >= 500) { last = new Error('RPC ' + r.status); await new Promise((ok) => setTimeout(ok, 500 * (i + 1))); continue; }
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || 'RPC error');
      return j.result;
    } catch (e) { last = e; await new Promise((ok) => setTimeout(ok, 500 * (i + 1))); }
  }
  throw last || new Error('RPC failed');
}
async function fetchJson(u) {
  const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(u.split('/')[2] + ' ' + r.status);
  return r.json();
}
// SOL in US dollars, from the first free source that answers. Cached for a minute.
let SOL_USD = { at: 0, v: null };
async function solUsd() {
  if (SOL_USD.v && Date.now() - SOL_USD.at < 60000) return SOL_USD.v;
  const tries = [
    async () => +(await fetchJson('https://api.coinbase.com/v2/prices/SOL-USD/spot')).data.amount,
    async () => +(await fetchJson('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd')).solana.usd,
    async () => +(await fetchJson('https://api.binance.us/api/v3/ticker/price?symbol=SOLUSDT')).price,
  ];
  for (const t of tries) { try { const v = await t(); if (v > 0) { SOL_USD = { at: Date.now(), v }; return v; } } catch (e) { /* next source */ } }
  SOL_USD.at = Date.now() - 45000;
  return SOL_USD.v;
}
const feed = live.makeFeed({ rpc, cluster: () => cfg().cluster, rpcUrl: () => rpcUrl(cfg()), solUsd, fetchJson });
// The coin the terminal shows: TOKEN_CA, else the newest coin launched from /admin.
function currentCoin() {
  const c = cfg(), top = newest(loadBook(c));
  if (c.tokenCa) { const rec = top && top.mint === c.tokenCa ? top : null; return { mint: c.tokenCa, symbol: c.tokenSymbol || (rec ? rec.symbol : ''), name: rec ? rec.name : '', dev: rec ? rec.wallet : '', venue: rec ? venueOf(rec) : null }; }
  return top ? { mint: top.mint, symbol: top.symbol, name: top.name, dev: top.wallet, venue: venueOf(top) } : null;
}
// ---- the MF-7 breach: story levels driven by the coin's real progress ----
// The highest level reached is saved per network and coin, so logs stay open if the price falls back.
const breachFile = (c) => path.join(DATA_DIR, 'breach-' + c.cluster + '.json');
function loadBreach(c, mint) {
  let b; try { b = JSON.parse(fs.readFileSync(breachFile(c), 'utf8')); } catch (e) { b = null; }
  return b && b.mint === mint ? b : { mint, level: 0, at: { 0: Date.now() } };
}
function saveBreach(c, b) { const f = breachFile(c); fs.writeFileSync(f + '.tmp', JSON.stringify(b)); fs.renameSync(f + '.tmp', f); }
// BREACH_LEVEL opens levels by hand (0 to 9), for previews or tests. It never closes a level.
const forcedLevel = () => { const n = parseInt(env('BREACH_LEVEL'), 10); return n >= 0 && n <= 9 ? n : 0; };
function breachLevel(snap) {
  const c = cfg();
  if (!snap || !snap.coin) return { level: Math.min(forcedLevel(), 0), at: { 0: Date.now() } };
  const b = loadBreach(c, snap.coin.mint), want = Math.max(lore.levelNow(snap), forcedLevel());
  if (want > b.level) {
    for (let i = b.level + 1; i <= want; i++) b.at[i] = Date.now();
    b.level = want; saveBreach(c, b);
    console.log('MF-7 breach level ' + want + ' reached for ' + snap.coin.mint);
  }
  return b;
}
const OP_FILE = path.join(DATA_DIR, 'operators.json');
const operatorCount = () => { try { return JSON.parse(fs.readFileSync(OP_FILE, 'utf8')).count || 0; } catch (e) { return 0; } };
// A new visitor's operator number. The browser keeps it, so a visitor counts once.
function newOperator(req, res) {
  if (limited('op:' + clientIp(req), 10)) return send(res, 200, { n: operatorCount() || 1 });
  const n = operatorCount() + 1;
  fs.writeFileSync(OP_FILE + '.tmp', JSON.stringify({ count: n })); fs.renameSync(OP_FILE + '.tmp', OP_FILE);
  send(res, 200, { n });
}
let LAST_SNAP = null;
async function liveSnap() {
  const snap = await feed.get(currentCoin());
  const b = breachLevel(snap);
  snap.breach = Object.assign(lore.breachOf(snap, b.level), { operators: operatorCount(), nodes: snap.holders ? snap.holders.count : null, nextPct: Math.round(lore.towardNext(b.level, snap) * 100) });
  LAST_SNAP = snap;
  return { snap, b };
}
async function liveApi(req, res) {
  if (limited('live:' + clientIp(req), 1500)) return send(res, 429, { error: 'Too many requests.' });
  try { send(res, 200, (await liveSnap()).snap); } catch (e) { console.error(e); send(res, 200, { ok: false, coin: null, breach: lore.breachOf(null, 0) }); }
}
async function logsApi(req, res) {
  if (limited('live:' + clientIp(req), 1500)) return send(res, 429, { error: 'Too many requests.' });
  let level = 0, at = null, tease = null;
  try { const r = await liveSnap(); level = r.b.level; at = r.b.at; tease = lore.teaser(level, r.snap); } catch (e) { console.error(e); }
  send(res, 200, { level, logs: lore.logsFor(level, at, tease) });
}

// ---- share pages and link-preview images ----
const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const SHARE = {
  snipe: { min: 1, max: 2000000, big: (v) => v.toLocaleString('en-US'), line: (n) => n + ' intercepted packets' },
  mine: { min: 3, max: 8, big: (v) => '0'.repeat(v) + '\u2026', line: (n) => n + ' computed a block' },
};
function shareOf(game, v, name) {
  const g = SHARE[game], n = Number(v);
  if (!g || !Number.isInteger(n) || n < g.min || n > g.max) return null;
  const who = /^[A-Za-z0-9_-]{2,12}$/.test(name || '') ? name : 'anon';
  return { game, v: n, who, big: g.big(n), line: g.line(who) };
}
const imgCache = new Map();
function cachedPng(key, make) {
  let b = imgCache.get(key);
  if (!b) { b = make(); imgCache.set(key, b); if (imgCache.size > 200) imgCache.delete(imgCache.keys().next().value); }
  return b;
}
function sendPng(res, buf) { res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' }); res.end(buf); }
const hostOf = (req) => baseUrl(req).replace(/^https?:\/\//, '');
function siteStatus(coin) {
  const br = LAST_SNAP && LAST_SNAP.breach && coin && LAST_SNAP.coin && LAST_SNAP.coin.mint === coin.mint ? LAST_SNAP.breach : null;
  return !br ? '' : br.stage === 'curve' ? Math.floor(br.cipher) + '% BROKEN' : br.stage === 'done' ? 'FULLY BREACHED' : 'CORE BREACHED';
}
function siteImage(req, res) {
  const coin = currentCoin(), host = hostOf(req), status = siteStatus(coin);
  sendPng(res, cachedPng('site|' + host + '|' + (coin ? coin.mint + coin.symbol : '') + '|' + status, () => card.siteCard({ host, symbol: coin && coin.symbol, mint: coin && coin.mint, status })));
}
function shareImage(req, res, m) {
  const s = shareOf(m[1], m[2], m[3]); if (!s) return send(res, 404, 'Not found');
  const coin = currentCoin(), host = hostOf(req);
  sendPng(res, cachedPng([s.game, s.v, s.who, host, coin ? coin.symbol : ''].join('|'), () => card.scoreCard({ host, symbol: coin && coin.symbol, big: s.big, line: s.line })));
}
// A page crawlers read for the preview; people are sent on to the terminal.
function sharePage(req, res, m) {
  const s = shareOf(m[1], m[2], m[3]); if (!s) { res.writeHead(302, { Location: '/' }); return res.end(); }
  const base = baseUrl(req), img = base + '/og/' + s.game + '/' + s.v + '/' + s.who + '.png', title = s.line + ': ' + s.big;
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title>'
    + '<meta property="og:type" content="website"><meta property="og:title" content="' + esc(title) + '"><meta property="og:description" content="MF-7 has been running since 1979. Join the botnet.">'
    + '<meta property="og:image" content="' + esc(img) + '"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    + '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + esc(title) + '"><meta name="twitter:image" content="' + esc(img) + '">'
    + '<meta http-equiv="refresh" content="0;url=/"><link rel="canonical" href="' + esc(base) + '/"></head><body style="background:#010d05;color:#7dffa6;font-family:monospace">'
    + '<a href="/" style="color:#7dffa6">Open the terminal</a></body></html>';
  res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' }, PAGE_HEADERS));
  res.end(html);
}

// Public: what the front end needs. The coin it shows is TOKEN_CA, else the newest coin launched from /admin.
function publicState(res) {
  const c = cfg(), top = newest(loadBook(c));
  const coin = c.tokenCa ? { mint: c.tokenCa, symbol: c.tokenSymbol || (top && top.mint === c.tokenCa ? top.symbol : '') } : top ? { mint: top.mint, symbol: top.symbol } : null;
  send(res, 200, { cluster: c.cluster, coin, venue: coin && top && top.mint === coin.mint ? venueOf(top) : null });
}

// Admin: settings the launch code needs, every listed coin, and open sessions.
function adminState(req, res) {
  if (!guardAdmin(req, res)) return;
  const c = cfg(), d = loadBook(c), now = Date.now();
  const rows = Object.keys(d.launched).sort((x, y) => d.launched[y].at - d.launched[x].at).map((k) => { const L = d.launched[k]; return { id: k, state: 'launched', venue: venueOf(L), shareBps: L.shareBps || 0, name: L.name, symbol: L.symbol, mint: L.mint, dev: L.wallet, at: L.at }; });
  const sessions = Object.keys(d.holds).map((k) => ({ id: k, state: 'held', dev: d.holds[k].wallet, holdSeconds: Math.max(0, Math.round((d.holds[k].until - now) / 1000)) }));
  send(res, 200, {
    cluster: c.cluster, maxBuy: c.maxBuy, program: chain.PROGRAMS[c.cluster], platformId: platformFor(c), ownPlatform: !!c.platformId,
    pump: c.pump, devnetProxy: c.cluster === 'devnet' && !!devnetRpc(), tokenCa: c.tokenCa || null, rows: sessions.concat(rows),
  });
}

// Step 1: the admin's wallet signs a free message and gets a launch session for one coin.
const challenges = new Map();
const challengeMessage = (wallet, nonce, expires) => 'MF-7 launch\nSign to prove you own this wallet. This sends no transaction and costs nothing.\nWallet: ' + wallet + '\nNonce: ' + nonce + '\nExpires: ' + new Date(expires).toISOString();
// Public launches (/launch): on unless PUBLIC_LAUNCH=off. No admin token, but sign-ins and uploads are rate limited per address.
const publicOn = () => env('PUBLIC_LAUNCH').toLowerCase() !== 'off';
function guardPublic(req, res, what, max) {
  if (!publicOn()) { send(res, 503, { error: 'Launching is turned off on this site.' }); return false; }
  if (what && limited(what + ':' + clientIp(req), max)) { send(res, 429, { error: 'Too many tries from this address. Wait an hour.' }); return false; }
  return true;
}
const gate = (req, res, pub, what, max) => (pub ? guardPublic(req, res, what, max) : guardAdmin(req, res));
function publicLaunchState(req, res) {
  if (!guardPublic(req, res)) return;
  const c = cfg();
  send(res, 200, { cluster: c.cluster, maxBuy: c.maxBuy, program: chain.PROGRAMS[c.cluster], platformId: platformFor(c), ownPlatform: !!c.platformId, pump: c.pump, devnetProxy: c.cluster === 'devnet' && !!devnetRpc(), rows: [] });
}
function publicRecent(req, res) {
  const c = cfg(), d = loadBook(c, true);
  const rows = Object.values(d.launched).sort((x, y) => y.at - x.at).slice(0, 12).map((L) => ({ name: L.name, symbol: L.symbol, mint: L.mint, venue: venueOf(L), img: L.img || '', at: L.at }));
  send(res, 200, { cluster: c.cluster, rows });
}
async function challenge(req, res, pub) {
  if (!gate(req, res, pub, 'signin', 40)) return;
  const body = await jsonBody(req, res); if (!body) return;
  if (typeof body.wallet !== 'string' || !B58_RE.test(body.wallet)) return send(res, 400, { error: 'Wallet address looks wrong.' });
  const now = Date.now();
  for (const [k, v] of challenges) if (v.expires < now) challenges.delete(k);
  const nonce = crypto.randomBytes(16).toString('hex'), expires = now + CHALLENGE_TTL;
  challenges.set(nonce, { wallet: body.wallet, expires });
  send(res, 200, { nonce, message: challengeMessage(body.wallet, nonce, expires) });
}
async function reserve(req, res, pub) {
  if (!gate(req, res, pub)) return;
  const c = cfg(), body = await jsonBody(req, res); if (!body) return;
  const { wallet, nonce } = body;
  if (typeof wallet !== 'string' || !B58_RE.test(wallet) || typeof nonce !== 'string') return send(res, 400, { error: 'Missing wallet or nonce.' });
  const ch = challenges.get(nonce); challenges.delete(nonce);
  if (!ch || ch.wallet !== wallet || ch.expires < Date.now()) return send(res, 401, { error: 'That sign-in expired. Press Launch again.' });
  if (!verifySignature(wallet, challengeMessage(wallet, nonce, ch.expires), body.signature)) return send(res, 401, { error: 'The signature did not match this wallet.' });
  const d = loadBook(c, pub);
  for (const k of Object.keys(d.holds)) if (d.holds[k].wallet === wallet || d.holds[k].until < Date.now()) delete d.holds[k];
  const token = crypto.randomBytes(24).toString('hex'), key = 'h' + crypto.randomBytes(6).toString('hex');
  d.holds[key] = { wallet, token, until: Date.now() + HOLD_TTL, pending: {} };
  saveBook(c, d, pub);
  send(res, 200, { token, expires: d.holds[key].until, cluster: c.cluster });
}
// The session token (from reserve) travels as X-Launch-Session next to the admin token.
function authHold(req, res, pub) {
  if (!gate(req, res, pub)) return null;
  const token = String(req.headers['x-launch-session'] || '').trim(), c = cfg(), d = loadBook(c, pub);
  const slot = token.length >= 32 ? Object.keys(d.holds).find((k) => d.holds[k].token === token && d.holds[k].until > Date.now()) : null;
  if (!slot) { send(res, 401, { error: 'The launch session expired. Press Launch again.' }); return null; }
  return { c, d, slot, hold: d.holds[slot], pub: !!pub };
}

function cleanTwitter(v) {
  const t = text(v, 120);
  if (!t) return '';
  const host = '^(?:https?:\\/\\/)?(?:www\\.|mobile\\.)?(?:x|twitter)\\.com\\/';
  let m = new RegExp(host + '@?([A-Za-z0-9_]{1,15})\\/?(?:[?#].*)?$', 'i').exec(t);
  if (m) return 'https://x.com/' + m[1];
  m = new RegExp(host + '([A-Za-z0-9_]{1,15})\\/status\\/(\\d{1,25})\\/?(?:[?#].*)?$', 'i').exec(t);
  if (m) return 'https://x.com/' + m[1] + '/status/' + m[2];
  m = new RegExp(host + 'i\\/communities\\/(\\d{1,25})\\/?(?:[?#].*)?$', 'i').exec(t);
  if (m) return 'https://x.com/i/communities/' + m[1];
  return /^@?[A-Za-z0-9_]{1,15}$/.test(t) ? 'https://x.com/' + t.replace(/^@/, '') : null;
}
function cleanWebsite(v) {
  const t = text(v, 120);
  if (!t) return '';
  let u;
  try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.') || /\s/.test(t)) return null;
  return u.href.length <= 150 ? u.href : null;
}

// Step 2: the coin's image and details, hosted here as its metadata.
// Pinata (IPFS). With PINATA_JWT set, the coin image and its metadata JSON are pinned as public IPFS files,
// so the on-chain link never depends on this server. Without it they are kept in DATA_DIR and served from here.
const pinataJwt = () => env('PINATA_JWT');
function ipfsBase() {
  const g = env('PINATA_GATEWAY').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(g) ? 'https://' + g + '/ipfs/' : 'https://ipfs.io/ipfs/';
}
async function pin(buf, name, type) {
  const fd = new FormData();
  fd.append('network', 'public'); // Pinata's default is private, which wallets and launchpads cannot read.
  fd.append('name', name);
  fd.append('file', new Blob([buf], { type }), name);
  let r, j = {};
  try {
    r = await fetch(env('PINATA_UPLOAD_URL') || 'https://uploads.pinata.cloud/v3/files', { method: 'POST', headers: { Authorization: 'Bearer ' + pinataJwt() }, body: fd, signal: AbortSignal.timeout(30000) });
    j = await r.json().catch(() => ({}));
  } catch (e) { throw new Error('Pinata did not answer (' + e.message + ').'); }
  if (r.status === 401 || r.status === 403) throw new Error('Pinata refused the key. Check PINATA_JWT and that it can write files.');
  const cid = j && j.data && j.data.cid;
  if (!r.ok || typeof cid !== 'string' || !/^[A-Za-z0-9]{40,100}$/.test(cid)) throw new Error('Pinata answered ' + r.status + ' without a file id.');
  return cid;
}

async function createMetadata(req, res, pub) {
  if (pub && !guardPublic(req, res, 'upload', 12)) return;
  const a = authHold(req, res, pub); if (!a) return;
  const input = await jsonBody(req, res, 1.8 * 1024 * 1024); if (!input) return;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(input.logo || ''));
  const logo = m ? Buffer.from(m[1], 'base64') : null;
  if (!logo) return send(res, 400, { error: 'Add a coin image first.' });
  if (logo.length < 100 || logo.length > 1.3 * 1024 * 1024 || logo.subarray(0, 4).toString('hex') !== '89504e47') return send(res, 400, { error: 'The coin image must be a PNG under 1 MB.' });
  const iw = logo.readUInt32BE(16), ih = logo.readUInt32BE(20);
  if (iw < 64 || ih < 64 || iw > 1024 || ih > 1024) return send(res, 400, { error: 'The coin image must be between 64 and 1024 px.' });
  const name = text(input.name, 32), symbol = text(input.symbol, 10), description = text(input.description, 500);
  if (!name) return send(res, 400, { error: 'Name is required.' });
  if (!/^[A-Za-z0-9$._-]{1,10}$/.test(symbol)) return send(res, 400, { error: 'Ticker must be 1 to 10 letters or digits.' });
  const twitter = cleanTwitter(input.twitter);
  if (twitter === null) return send(res, 400, { error: 'Twitter must be a handle like @yourcoin, or an x.com link.' });
  const website = cleanWebsite(input.website);
  if (website === null) return send(res, 400, { error: 'Website must be a link starting with https://.' });
  if (Object.keys(a.hold.pending || {}).length) return send(res, 409, { error: 'One coin per launch.' });
  if (a.pub) {
    if (BAD_NAME.test(name + ' ' + symbol + ' ' + description)) return send(res, 400, { error: 'Please choose different words for the name, ticker or description.' });
    // Visitors cannot launch look-alikes of this site's own coin.
    const own = [a.c.tokenSymbol, 'MF7', 'MF-7'].filter(Boolean).map((x) => x.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const flat = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (own.some((o) => flat(symbol) === o || flat(name).includes(o))) return send(res, 400, { error: 'That name or ticker belongs to this site\'s own coin. Choose your own.' });
  }
  const id = crypto.randomBytes(8).toString('hex'), base = baseUrl(req), ipfs = !!pinataJwt();
  fs.writeFileSync(path.join(IMG_DIR, id + '.png'), logo); // kept here too, for the admin preview
  // A visitor's coin does not point at this site, so nobody mistakes it for the site's own coin.
  const doc = a.pub ? { name, symbol, description, image: base + '/images/' + id + '.png' } : { name, symbol, description, image: base + '/images/' + id + '.png', external_url: base };
  if (twitter) doc.twitter = twitter;
  if (website) doc.website = website;
  let uri = base + '/metadata/' + id + '.json';
  if (ipfs) {
    try {
      doc.image = ipfsBase() + await pin(logo, symbol + '.png', 'image/png');
      const json = Buffer.from(JSON.stringify(doc, null, 2));
      uri = ipfsBase() + await pin(json, symbol + '.json', 'application/json');
    } catch (e) { return send(res, 502, { error: 'Could not store the coin on IPFS: ' + e.message }); }
  }
  fs.writeFileSync(path.join(META_DIR, id + '.json'), JSON.stringify(doc, null, 2));
  a.hold.pending = { [id]: { name, symbol, uri, img: '/images/' + id + '.png' } };
  a.hold.until = Date.now() + HOLD_TTL;
  saveBook(a.c, a.d, a.pub);
  send(res, 201, { id, uri, image: doc.image, ipfs });
}

// Reads a launch transaction from the chain: the configured node first, then the public one.
async function readTx(c, sig) {
  const urls = [rpcUrl(c)], pub = c.cluster === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com';
  if (!urls.includes(pub)) urls.push(pub);
  const host = (u) => { try { return new URL(u).host; } catch (e) { return 'rpc'; } };
  let tx = null, why = '';
  const until = Date.now() + 30000;
  for (let i = 0; i < 8 && !tx && Date.now() < until; i++) {
    for (const u of urls) {
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [sig, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }] }), signal: AbortSignal.timeout(8000) });
        const j = await r.json();
        if (j.error) why = host(u) + ' said: ' + String(j.error.message || 'error').slice(0, 100);
        else if (!j.result) why = host(u) + ' has no record of this transaction yet';
        else { tx = j.result; break; }
      } catch (e) { why = host(u) + ' did not answer'; }
    }
    if (!tx) await new Promise((ok) => setTimeout(ok, RETRY_MS));
  }
  if (tx && tx.meta && tx.meta.err) return { error: 'That transaction failed on ' + c.cluster + ', so there is nothing to list.' };
  if (!tx) return { error: 'Could not find that launch on ' + c.cluster + ' (' + why + '). If it just went through, try again in a few seconds.' };
  const msg = tx.transaction && tx.transaction.message;
  let keys = ((msg && msg.accountKeys) || []).slice();
  if (tx.meta && tx.meta.loadedAddresses) keys = keys.concat(tx.meta.loadedAddresses.writable || [], tx.meta.loadedAddresses.readonly || []);
  return { msg, keys, signers: keys.slice(0, (msg && msg.header && msg.header.numRequiredSignatures) || 1) };
}
const PUMP_CREATE = Buffer.from([214, 144, 76, 236, 95, 139, 49, 180]);
const PUMP_SPLIT = Buffer.from([111, 251, 49, 6, 78, 78, 106, 18]);
async function verifyLaunch(c, sig, mint) {
  const t = await readTx(c, sig);
  if (t.error) return t;
  const { msg, keys, signers } = t;
  const dataOf = (program) => (msg.instructions || []).filter((ix) => keys[ix.programIdIndex] === program).map((ix) => { try { return chain.b58decode(ix.data); } catch (e) { return Buffer.alloc(0); } });
  const program = chain.PROGRAMS[c.cluster];
  if (signers.includes(mint) && keys.includes(program) && keys.includes(chain.poolFor(mint, program))) return { venue: 'launchlab', wallet: signers[0], keys, data: dataOf(program) };
  const created = dataOf(chain.PUMP).filter((d) => d.subarray(0, 8).equals(PUMP_CREATE));
  if (signers.includes(mint) && created.length && keys.includes(chain.curveFor(mint))) return { venue: 'pump', wallet: signers[0], keys, data: created, feeData: dataOf(chain.PUMP_FEES) };
  return { error: 'That transaction is not a LaunchLab or pump.fun launch for this coin.' };
}
// True when a transaction set exactly this fee split: the launcher keeps the rest, the platform wallet gets its share.
function hasShare(vr, share) {
  const one = (address, bps) => { const b = Buffer.alloc(34); chain.b58decode(address).copy(b); b.writeUInt16LE(bps, 32); return b; };
  const want = Buffer.concat([PUMP_SPLIT, Buffer.from([2, 0, 0, 0]), one(vr.wallet, 10000 - share.bps), one(share.wallet, share.bps)]);
  return (vr.feeData || []).some((d) => d.equals(want));
}
async function verifySplit(c, sig, mint, wallet, share) {
  const t = await readTx(c, sig);
  if (t.error) return false;
  const feeData = (t.msg.instructions || []).filter((ix) => t.keys[ix.programIdIndex] === chain.PUMP_FEES && t.keys[(ix.accounts || [])[4]] === mint)
    .map((ix) => { try { return chain.b58decode(ix.data); } catch (e) { return Buffer.alloc(0); } });
  return t.signers[0] === wallet && hasShare({ wallet, feeData }, share);
}

// Step 3: after the launch lands, the server reads it from the chain and lists the coin.
async function launched(req, res, pub) {
  const a = authHold(req, res, pub); if (!a) return;
  const b = await jsonBody(req, res, 2000); if (!b) return;
  const mint = text(b.mint, 60), sig = text(b.signature, 120), id = text(b.id, 20);
  if (!B58_RE.test(mint) || b58decode(mint).length !== 32) return send(res, 400, { error: 'That is not a valid coin address.' });
  if (!SIG_RE.test(sig)) return send(res, 400, { error: 'That is not a valid transaction signature.' });
  const p = a.hold.pending && Object.prototype.hasOwnProperty.call(a.hold.pending, id) ? a.hold.pending[id] : null;
  if (!p) return send(res, 400, { error: 'That coin is not part of this launch.' });
  if (Object.values(a.d.launched).some((l) => l.mint === mint)) return send(res, 409, { error: 'That coin is already listed.' });
  const vr = await verifyLaunch(a.c, sig, mint);
  if (vr.error) return send(res, 422, { error: vr.error });
  if (vr.wallet !== a.hold.wallet) return send(res, 422, { error: 'That transaction is not a launch by the signed-in wallet.' });
  let shareBps = 0;
  if (vr.venue === 'launchlab') {
    if (!vr.keys.includes(platformFor(a.c))) return send(res, 422, { error: 'That coin was not launched on the configured platform.' });
  } else if (a.c.pump && a.c.pump.wallet !== vr.wallet) {
    const splitSig = text(b.splitSignature, 120);
    const ok = hasShare(vr, a.c.pump) || (SIG_RE.test(splitSig) && await verifySplit(a.c, splitSig, mint, vr.wallet, a.c.pump));
    if (!ok) return send(res, 422, { error: 'That launch did not include the platform creator fee share.' });
    shareBps = a.c.pump.bps;
  }
  if (!vr.data.some((x) => x.includes(Buffer.from(p.uri, 'utf8')))) return send(res, 422, { error: 'That launch used different coin details.' });
  const d = loadBook(a.c, a.pub), hold = d.holds[a.slot];
  if (Object.values(d.launched).some((l) => l.mint === mint)) return send(res, 409, { error: 'That coin is already listed.' });
  if (!hold || !hold.pending || !hold.pending[id]) return send(res, 409, { error: 'That coin was already handled.' });
  d.launched[nextId(d)] = { venue: vr.venue, shareBps, mint, signature: sig, wallet: a.hold.wallet, name: p.name, symbol: p.symbol, uri: p.uri, img: p.img, at: Date.now() };
  delete d.holds[a.slot];
  saveBook(a.c, d, a.pub);
  send(res, 200, { ok: true });
}
async function releaseHold(req, res, pub) {
  const a = authHold(req, res, pub); if (!a) return;
  delete a.d.holds[a.slot]; saveBook(a.c, a.d, a.pub);
  send(res, 200, { ok: true });
}
// List a coin that is already on the chain, when the automatic listing did not go through.
async function adminAttach(req, res) {
  if (!guardAdmin(req, res)) return;
  const b = await jsonBody(req, res, 2000); if (!b) return;
  const c = cfg(), d = loadBook(c), mint = text(b.mint, 60), sig = text(b.signature, 120);
  if (!B58_RE.test(mint) || b58decode(mint).length !== 32) return send(res, 400, { error: 'That is not a valid coin address.' });
  if (!SIG_RE.test(sig)) return send(res, 400, { error: 'That is not a valid transaction signature.' });
  if (Object.values(d.launched).some((l) => l.mint === mint)) return send(res, 409, { error: 'That coin is already listed.' });
  const name = text(b.name, 32), symbol = text(b.symbol, 10);
  if (!name || !/^[A-Za-z0-9$._-]{1,10}$/.test(symbol)) return send(res, 400, { error: 'Add the coin name and ticker.' });
  const vr = await verifyLaunch(c, sig, mint);
  if (vr.error) return send(res, 422, { error: vr.error });
  d.launched[nextId(d)] = { venue: vr.venue, shareBps: vr.venue === 'pump' && c.pump && hasShare(vr, c.pump) ? c.pump.bps : 0, mint, signature: sig, wallet: vr.wallet, name, symbol, uri: '', img: '', at: Date.now() };
  saveBook(c, d);
  send(res, 200, { ok: true });
}
// Take a coin off the list (the coin stays on-chain), or clear an open session.
async function adminRemove(req, res) {
  if (!guardAdmin(req, res)) return;
  const b = await jsonBody(req, res, 500); if (!b) return;
  const c = cfg(), d = loadBook(c), id = text(String(b.id == null ? '' : b.id), 40);
  if (!id || (!d.launched[id] && !d.holds[id])) return send(res, 404, { error: 'No such entry.' });
  delete d.launched[id]; delete d.holds[id]; saveBook(c, d);
  send(res, 200, { ok: true });
}

// Forwards one JSON-RPC call to the private RPC, so its address stays private. Open to the admin, and to visitors while
// public launches are on (their wallets need it to launch), limited per address and to the calls a launch makes.
const RPC_METHODS = new Set(['getLatestBlockhash', 'getBlockHeight', 'getAccountInfo', 'getMultipleAccounts', 'getBalance', 'getSlot',
  'simulateTransaction', 'sendTransaction', 'getSignatureStatuses', 'getTransaction', 'getGenesisHash', 'getFeeForMessage', 
  'getMinimumBalanceForRentExemption', 'getRecentPrioritizationFees', 'getTokenAccountBalance', 'getTokenAccountsByOwner', 'getEpochInfo', 'getVersion']);
async function rpcProxy(req, res, cluster) {
  if (!adminOk(req)) {
    if (!publicOn()) { if (!guardAdmin(req, res)) return; }
    else if (limited('rpc:' + clientIp(req), 3000)) return send(res, 429, { error: 'Too many requests. Try again later.' });
  }
  const c = cfg(), target = c.cluster !== cluster ? '' : cluster === 'devnet' ? devnetRpc() : /^https?:\/\//.test(c.rpc) ? c.rpc : '';
  if (!target) return send(res, 404, { error: 'No private RPC is set up here for ' + cluster + '.' });
  let body;
  try { body = JSON.parse(await readBody(req, 200 * 1024)); } catch (e) { return send(res, e.status || 400, { error: e.status ? e.message : 'Body must be JSON.' }); }
  if (!body || Array.isArray(body) || typeof body !== 'object' || !RPC_METHODS.has(body.method)) return send(res, 400, { error: 'That call is not allowed.' });
  try {
    const r = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: body.id == null ? 1 : body.id, method: body.method, params: Array.isArray(body.params) ? body.params : [] }), signal: AbortSignal.timeout(20000) });
    const out = await r.text();
    res.writeHead(r.status === 429 ? 429 : 200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, BASE_HEADERS));
    res.end(out);
  } catch (e) { send(res, 502, { error: 'The RPC did not answer.' }); }
}

// ---- public leaderboard for the dock games. Scores come from the browser, so this is for fun, not proof. ----
const SCORE_FILE = path.join(DATA_DIR, 'scores.json');
const GAMES = { snipe: 2000000 }; // highest believable score for each
const BAD_NAME = /nigg|fag|hitler|nazi|rape|kike|chink|cunt/i;
function loadScores() { try { return JSON.parse(fs.readFileSync(SCORE_FILE, 'utf8')); } catch (e) { return {}; } }
function scoresApi(req, res) {
  const s = loadScores(), out = {};
  for (const g of Object.keys(GAMES)) out[g] = (s[g] || []).slice(0, 10).map((e) => ({ name: e.name, score: e.score, at: e.at }));
  send(res, 200, out);
}
async function postScore(req, res) {
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { error: 'Send JSON.' });
  if (limited('score:' + clientIp(req), 40)) return send(res, 429, { error: 'Too many scores this hour. Try again later.' });
  const b = await jsonBody(req, res, 500); if (!b) return;
  if (!Object.prototype.hasOwnProperty.call(GAMES, b.game)) return send(res, 400, { error: 'Unknown game.' });
  const name = text(b.name, 12);
  if (!/^[A-Za-z0-9_-]{2,12}$/.test(name)) return send(res, 400, { error: 'Handle: 2 to 12 letters, digits, - or _.' });
  if (BAD_NAME.test(name)) return send(res, 400, { error: 'Pick another handle.' });
  const score = Math.round(Number(b.score));
  if (!Number.isFinite(score) || score < 0 || score > GAMES[b.game]) return send(res, 400, { error: 'That score is out of range.' });
  const s = loadScores(), entry = { name, score, at: Date.now() };
  s[b.game] = (s[b.game] || []).concat(entry).sort((x, y) => y.score - x.score || x.at - y.at).slice(0, 50);
  fs.writeFileSync(SCORE_FILE + '.tmp', JSON.stringify(s)); fs.renameSync(SCORE_FILE + '.tmp', SCORE_FILE);
  send(res, 200, { rank: s[b.game].indexOf(entry) + 1 || null });
}

// ---- files ----
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/admin': ['admin.html', 'text/html; charset=utf-8'],
  '/launch': ['launch.html', 'text/html; charset=utf-8'],
  '/matrix.css': ['matrix.css', 'text/css; charset=utf-8'],
  '/matrix.js': ['matrix.js', 'application/javascript; charset=utf-8'],
  '/admin.js': ['admin.js', 'application/javascript; charset=utf-8'],
  '/programs.js': ['programs.js', 'application/javascript; charset=utf-8'],
  '/degen.js': ['degen.js', 'application/javascript; charset=utf-8'],
  '/station.js': ['station.js', 'application/javascript; charset=utf-8'],
  '/miner-worker.js': ['miner-worker.js', 'application/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/fonts/vt323.woff2': ['fonts/vt323.woff2', 'font/woff2'],
  '/fonts/plex-mono-400.woff2': ['fonts/plex-mono-400.woff2', 'font/woff2'],
  '/fonts/plex-mono-500.woff2': ['fonts/plex-mono-500.woff2', 'font/woff2'],
};
// three.js for the bridge view, served from the installed package: versioned URL, cached for a week, gzipped once.
const THREE_DIR = path.join(__dirname, 'node_modules', 'three'), THREE_VER = JSON.parse(fs.readFileSync(path.join(THREE_DIR, 'package.json'), 'utf8')).version, THREE_URL = '/vendor/three-' + THREE_VER + '.min.js';
let threeJs = null;
function serveThree(req, res) {
  if (!threeJs) { const raw = fs.readFileSync(path.join(THREE_DIR, 'build', 'three.min.js')); threeJs = { raw, gz: require('zlib').gzipSync(raw, { level: 9 }) }; }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, Object.assign({ 'Content-Type': 'application/javascript; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=604800, immutable', Vary: 'Accept-Encoding' }, gz ? { 'Content-Encoding': 'gzip' } : {}));
  res.end(gz ? threeJs.gz : threeJs.raw);
}
const PAGE_HEADERS = { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
function serveFile(res, file, type, extra) {
  let data;
  try { data = fs.readFileSync(file); } catch (e) { return send(res, 404, 'Not found'); }
  res.writeHead(200, Object.assign({ 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' }, extra || {}));
  res.end(data);
}

const ROUTES = {
  'POST /api/operator': newOperator,
  'GET /api/scores': scoresApi,
  'POST /api/scores': postScore,
  'POST /api/admin/state': adminState,
  'POST /api/admin/challenge': (q, r) => challenge(q, r, false),
  'POST /api/admin/reserve': (q, r) => reserve(q, r, false),
  'POST /api/admin/metadata': (q, r) => createMetadata(q, r, false),
  'POST /api/admin/launched': (q, r) => launched(q, r, false),
  'POST /api/admin/release': (q, r) => releaseHold(q, r, false),
  'POST /api/launch/state': publicLaunchState,
  'POST /api/launch/challenge': (q, r) => challenge(q, r, true),
  'POST /api/launch/reserve': (q, r) => reserve(q, r, true),
  'POST /api/launch/metadata': (q, r) => createMetadata(q, r, true),
  'POST /api/launch/launched': (q, r) => launched(q, r, true),
  'POST /api/launch/release': (q, r) => releaseHold(q, r, true),
  'POST /api/admin/attach': adminAttach,
  'POST /api/admin/remove': adminRemove,
};
const server = http.createServer(async (req, res) => {
  try {
    const p = new URL(req.url, 'http://x').pathname, route = ROUTES[req.method + ' ' + p];
    if (route) return await route(req, res);
    { const m = /^\/api\/rpc\/(mainnet|devnet)$/.exec(p); if (m && req.method === 'POST') return await rpcProxy(req, res, m[1]); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (p === '/api/state') return publicState(res);
    if (p === '/api/launch/recent') return publicRecent(req, res);
    if (p === '/api/live') return await liveApi(req, res);
    if (p === '/api/logs') return await logsApi(req, res);
    if (p === '/og.png') return siteImage(req, res);
    { const sm = /^\/og\/([a-z]+)\/(\d{1,7})\/([A-Za-z0-9_-]{1,12})\.png$/.exec(p); if (sm) return shareImage(req, res, sm); }
    { const sm = /^\/s\/([a-z]+)\/(\d{1,7})\/([A-Za-z0-9_-]{1,12})$/.exec(p); if (sm) return sharePage(req, res, sm); }
    if (p === '/api/health') return send(res, 200, { ok: true });
    if (p === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n'); }
    if (p === THREE_URL) return serveThree(req, res);
    if (p === '/launch.js') {
      if (!fs.existsSync(LAUNCH_JS)) return send(res, 404, 'Not built yet. Run npm run build.');
      return serveFile(res, LAUNCH_JS, 'application/javascript; charset=utf-8');
    }
    let m = /^\/metadata\/([a-f0-9]{16})\.json$/.exec(p);
    if (m) return serveFile(res, path.join(META_DIR, m[1] + '.json'), 'application/json; charset=utf-8', { 'Access-Control-Allow-Origin': '*' });
    m = /^\/images\/([a-f0-9]{16})\.png$/.exec(p);
    if (m) return serveFile(res, path.join(IMG_DIR, m[1] + '.png'), 'image/png', { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' });
    if (p === '/' || p === '/index.html') {
      let html; try { html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'); } catch (e) { return send(res, 404, 'Not found'); }
      const coin = currentCoin();
      const ogv = crypto.createHash('sha1').update((coin ? coin.mint + coin.symbol : '') + '|' + siteStatus(coin)).digest('hex').slice(0, 8);
      html = html.split('%OGV%').join(ogv).split('%THREE%').join(THREE_URL).split('%ORIGIN%').join(esc(baseUrl(req))).split('%TITLE%').join(esc(coin && coin.symbol ? 'MF-7 breach console · $' + coin.symbol : 'MF-7 breach console'));
      res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' }, PAGE_HEADERS));
      return res.end(html);
    }
    const s = STATIC[p];
    if (s) return serveFile(res, path.join(PUBLIC, s[0]), s[1], s[1].startsWith('text/html') ? Object.assign({}, PAGE_HEADERS, p === '/admin' ? { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } : {}) : null);
    return send(res, 404, 'Not found');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error.' });
  }
});

if (require.main === module) server.listen(PORT, '0.0.0.0', () => console.log('Matrix listening on ' + PORT + ', data in ' + DATA_DIR + (env('ADMIN_TOKEN') ? '' : ' (ADMIN_TOKEN not set: /admin is off)')));
module.exports = server;
