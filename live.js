'use strict';
// Live numbers for the coin the terminal shows: bonding curve, price, market cap, holders, safety, and recent buys and sells.
// One shared feed for every visitor. It polls only while someone has looked in the last 90 seconds, so idle sites cost no RPC credits.
const chain = require('./chain');

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const TRADE_EVERY = 6000, CHAIN_EVERY = 60000, MARKET_EVERY = 20000, IDLE = 90000;
const short = (a) => (a ? a.slice(0, 4) + '…' + a.slice(-4) : '');

// Parses one transaction into a trade by its signer, or null if the signer's balance of the coin did not change.
function parseTrade(tx, mint, sig) {
  if (!tx || !tx.meta || tx.meta.err || !tx.transaction) return null;
  const keys = tx.transaction.message.accountKeys || [];
  const signer = keys[0] && (keys[0].pubkey || keys[0]);
  if (!signer) return null;
  const sumFor = (list, m) => (list || []).filter((b) => b.mint === m && b.owner === signer).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const decOf = (list) => { const b = (list || []).find((x) => x.mint === mint); return b ? b.uiTokenAmount.decimals : 6; };
  const dTok = sumFor(tx.meta.postTokenBalances, mint) - sumFor(tx.meta.preTokenBalances, mint);
  if (dTok === 0n) return null;
  // SOL the signer paid or got: native SOL (fee added back) plus any wrapped SOL they hold.
  const lamports = (tx.meta.postBalances[0] - tx.meta.preBalances[0]) + (tx.meta.fee || 0);
  const wsol = Number(sumFor(tx.meta.postTokenBalances, SOL_MINT) - sumFor(tx.meta.preTokenBalances, SOL_MINT));
  const sol = (lamports + wsol) / 1e9;
  const side = dTok > 0n ? 'buy' : 'sell';
  // A transfer, airdrop or claim moves tokens without SOL going the other way. Those are not trades.
  if ((side === 'buy' && sol > -0.0005) || (side === 'sell' && sol < 0.0005)) return null;
  const dec = decOf(tx.meta.postTokenBalances.length ? tx.meta.postTokenBalances : tx.meta.preTokenBalances);
  return { sig, side, sol: Math.abs(sol), tokens: Math.abs(Number(dTok)) / 10 ** dec, wallet: signer, at: tx.blockTime ? tx.blockTime * 1000 : Date.now() };
}

function makeFeed({ rpc, cluster, rpcUrl, solUsd, fetchJson }) {
  let F = null;
  function reset(coin) { F = { mint: coin.mint, coin, venue: null, program: null, dev: coin.dev || null, chain: null, market: null, trades: [], seen: new Set(), at: { trade: 0, chain: 0, market: 0 }, busy: {}, lastView: 0, primed: false }; }

  // Which launchpad the coin lives on, when the launch book does not say.
  async function venueOf() {
    if (F.venue) return F.venue;
    const cur = await rpc('getAccountInfo', [chain.curveFor(F.mint), { encoding: 'base64' }]).catch(() => null);
    if (cur && cur.value) {
      F.venue = 'pump'; F.program = chain.PUMP;
      const d = Buffer.from(cur.value.data[0], 'base64');
      if (!F.dev && d.length >= 81) F.dev = chain.b58encode(d.subarray(49, 81));
      return F.venue;
    }
    const prog = chain.PROGRAMS[cluster()];
    const pool = await rpc('getAccountInfo', [chain.poolFor(F.mint, prog), { encoding: 'base64' }]).catch(() => null);
    if (pool && pool.value) {
      F.venue = 'launchlab'; F.program = prog;
      const p = chain.readPool(pool.value.data[0]);
      if (!F.dev && p) F.dev = p.creator;
      return F.venue;
    }
    F.venue = 'other';
    return F.venue;
  }

  async function pollChain() {
    await venueOf();
    if (F.venue === 'other') { F.chain = { authority: null }; const mi = await rpc('getAccountInfo', [F.mint, { encoding: 'jsonParsed' }]).catch(() => null); const info = mi && mi.value && mi.value.data && mi.value.data.parsed && mi.value.data.parsed.info; if (info) F.chain = { authority: { mint: info.mintAuthority || null, freeze: info.freezeAuthority || null }, supply: Number(info.supply) / 10 ** info.decimals }; return; }
    F.chain = await chain.coinChain(rpc, F.mint, F.dev, rpcUrl(), F.program);
  }
  // Price, market cap and volume from DexScreener once the coin has a pair there. On devnet there is none.
  async function pollMarket() {
    if (cluster() !== 'mainnet') { F.market = null; return; }
    const pairs = await fetchJson('https://api.dexscreener.com/tokens/v1/solana/' + F.mint).catch(() => null);
    const best = Array.isArray(pairs) ? pairs.filter((p) => p && p.baseToken && p.baseToken.address === F.mint).sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0))[0] : null;
    F.market = best ? { priceUsd: +best.priceUsd || null, priceSol: +best.priceNative || null, mcapUsd: best.marketCap || best.fdv || null, liquidityUsd: best.liquidity ? best.liquidity.usd : null, volume24hUsd: best.volume ? best.volume.h24 : null, change24h: best.priceChange ? best.priceChange.h24 : null, url: best.url, dex: best.dexId } : null;
  }
  async function pollTrades() {
    const sigs = await rpc('getSignaturesForAddress', [F.mint, { limit: F.primed ? 25 : 40 }]);
    if (!Array.isArray(sigs)) return;
    const fresh = sigs.filter((s) => !s.err && !F.seen.has(s.signature)).slice(0, F.primed ? 10 : 20);
    sigs.forEach((s) => F.seen.add(s.signature));
    if (F.seen.size > 3000) F.seen = new Set(sigs.map((s) => s.signature));
    const found = [];
    for (const s of fresh) {
      const tx = await rpc('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]).catch(() => null);
      const t = parseTrade(tx, F.mint, s.signature);
      if (t) found.push(t);
    }
    F.primed = true;
    if (found.length) F.trades = found.concat(F.trades).sort((a, b) => b.at - a.at).slice(0, 40);
  }
  function kick(name, every, fn) {
    if (F.busy[name] || Date.now() - F.at[name] < every) return null;
    F.busy[name] = true;
    const f = F;
    return fn().catch((e) => { if (process.env.NODE_ENV !== 'test') console.error('live ' + name + ':', e.message); })
      .finally(() => { f.busy[name] = false; f.at[name] = Date.now(); });
  }

  function snapshot(sol) {
    const c = F.chain || {}, pool = c.pool || null, m = F.market;
    const priceSol = (m && m.priceSol) || (pool && pool.priceSol) || null;
    const priceUsd = (m && m.priceUsd) || (priceSol && sol ? priceSol * sol : null);
    const supply = c.supply || null;
    const mcapUsd = (m && m.mcapUsd) || (priceUsd && supply ? priceUsd * supply : null);
    const dev = F.dev;
    const venue = F.venue === 'other' && m ? 'dex' : F.venue;
    const trade = cluster() !== 'mainnet' ? 'https://explorer.solana.com/address/' + F.mint + '?cluster=devnet'
      : pool && !pool.complete ? (venue === 'pump' ? 'https://pump.fun/coin/' + F.mint : 'https://raydium.io/launchpad/token/?mint=' + F.mint)
        : 'https://jup.ag/swap/SOL-' + F.mint;
    return {
      ok: true, cluster: cluster(), coin: { mint: F.mint, symbol: F.coin.symbol || '', name: F.coin.name || '' }, venue,
      links: { trade, chart: m && m.url ? m.url : 'https://dexscreener.com/solana/' + F.mint, gmgn: 'https://gmgn.ai/sol/token/' + F.mint },
      price: { usd: priceUsd, sol: priceSol }, mcapUsd, mcapSol: pool && pool.marketCapSol != null ? pool.marketCapSol : null, liquidityUsd: m ? m.liquidityUsd : null, volume24hUsd: m ? m.volume24hUsd : null, change24h: m ? m.change24h : null,
      curve: pool ? { progress: pool.progress, raisedSol: pool.raisedSol, targetSol: pool.targetSol, complete: !!pool.complete, venue: F.venue } : null,
      holders: c.holderCount != null ? { count: c.holderCount, capped: !!c.holderCountCapped } : null,
      safety: F.chain ? {
        mintRevoked: c.authority ? !c.authority.mint : null, freezeRevoked: c.authority ? !c.authority.freeze : null,
        devPct: c.devHoldPct != null ? c.devHoldPct : null, top10Pct: c.top10Pct != null ? c.top10Pct : null,
        launchHeldPct: c.launch ? c.launch.heldPct : null, launchWallets: c.launch ? c.launch.wallets : null,
      } : null,
      trades: F.trades.slice(0, 30).map((t) => ({ sig: t.sig, side: t.side, sol: t.sol, tokens: t.tokens, wallet: short(t.wallet), dev: !!dev && t.wallet === dev, at: t.at })),
      at: Date.now(),
    };
  }

  // Returns the latest numbers, starting fresh polls in the background. The first call waits up to 8 s so the page has something to show.
  async function get(coin) {
    if (!coin || !coin.mint) return { ok: true, coin: null };
    if (!F || F.mint !== coin.mint) reset(coin);
    if (coin.symbol) F.coin.symbol = coin.symbol;
    const idle = Date.now() - F.lastView > IDLE;
    F.lastView = Date.now();
    const jobs = [kick('chain', CHAIN_EVERY, pollChain), kick('market', MARKET_EVERY, pollMarket), kick('trade', idle ? 0 : TRADE_EVERY, pollTrades)].filter(Boolean);
    if (!F.chain && jobs.length) await Promise.race([Promise.allSettled(jobs), new Promise((ok) => setTimeout(ok, 8000))]);
    return snapshot(await solUsd().catch(() => null));
  }
  return { get, parseTrade };
}

module.exports = { makeFeed, parseTrade };
