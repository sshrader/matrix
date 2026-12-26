'use strict';
// A fake Solana RPC for tests: one pump.fun coin about 40% up its bonding curve, with trades.
const crypto = require('crypto');
const chain = require('../chain.js');
const key = () => chain.b58encode(crypto.randomBytes(32));
function makeChain(opts = {}) {
  const mint = key(), dev = key(), sold = opts.sold || 0.4;
  const vTok = BigInt(Math.round((1073000000 - sold * 793100000) * 1e6)), rTok = BigInt(Math.round(793100000 * (1 - sold) * 1e6));
  const vSol = BigInt(Math.round(30 * 1073000000 / Number(vTok / 1000000n) * 1e9)), rSol = vSol - 30000000000n;
  const curve = Buffer.alloc(81); curve.writeBigUInt64LE(vTok, 8); curve.writeBigUInt64LE(vSol, 16); curve.writeBigUInt64LE(rTok, 24); curve.writeBigUInt64LE(rSol, 32); curve.writeBigUInt64LE(1000000000000000n, 40); curve[48] = 0; chain.b58decode(dev).copy(curve, 49);
  const curveAddr = chain.curveFor(mint), vault = chain.curveVaultFor(mint);
  const holders = [[vault, curveAddr, 600000000], [key(), dev, 20000000], [key(), key(), 15000000], [key(), key(), 9000000]];
  const txs = {}, sigs = [];
  function addTrade(side, sol, who, opts = {}) {
    const sig = chain.b58encode(crypto.randomBytes(64)), signer = who || key(), toks = Math.round(sol * 2e6 * 1e6), lam = Math.round(sol * 1e9);
    const pre = side === 'buy' ? [] : [{ mint, owner: signer, uiTokenAmount: { amount: String(toks), decimals: 6 } }];
    const post = side === 'buy' ? [{ mint, owner: signer, uiTokenAmount: { amount: String(toks), decimals: 6 } }] : [{ mint, owner: signer, uiTokenAmount: { amount: '0', decimals: 6 } }];
    const dl = opts.transfer ? 0 : side === 'buy' ? -lam : lam;
    txs[sig] = { blockTime: Math.floor(Date.now() / 1000), transaction: { message: { accountKeys: [{ pubkey: signer }] } }, meta: { err: null, fee: 5000, preBalances: [50e9], postBalances: [50e9 + dl - 5000], preTokenBalances: pre, postTokenBalances: post } };
    sigs.unshift({ signature: sig, err: null, slot: 1000 + sigs.length });
    return sig;
  }
  async function rpc(method, params) {
    switch (method) {
      case 'getAccountInfo':
        if (params[0] === curveAddr) return { value: { data: [curve.toString('base64'), 'base64'] } };
        if (params[0] === mint) return { value: { data: { parsed: { info: { mintAuthority: null, freezeAuthority: null, supply: '1000000000000000', decimals: 6 } } } } };
        return { value: null };
      case 'getTokenSupply': return { value: { amount: '1000000000000000', decimals: 6, uiAmountString: '1000000000' } };
      case 'getTokenLargestAccounts': return { value: holders.map((h) => ({ address: h[0], amount: String(h[2] * 1e6) })) };
      case 'getMultipleAccounts': return { value: params[0].map((a) => { const h = holders.find((x) => x[0] === a); return { data: { parsed: { info: { owner: h ? h[1] : key() } } } }; }) };
      case 'getTokenAccountsByOwner': return { value: params[0] === dev ? [{ account: { data: { parsed: { info: { tokenAmount: { amount: String(20000000e6) } } } } } }] : [] };
      case 'getSignaturesForAddress': return sigs.slice(0, params[1] && params[1].limit || 40);
      case 'getTransaction': return txs[params[0]] || null;
      default: return null;
    }
  }
  return { mint, dev, rpc, addTrade };
}
module.exports = { makeChain };
