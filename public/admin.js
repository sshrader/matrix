// /admin: launch a coin from your own wallet (Raydium LaunchLab or pump.fun), list and remove coins, claim fees.
// The launch itself is built, checked, dry run and sent by /launch.js (window.MatrixLaunch); this page drives it.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // The same launcher runs on /admin and, for visitors, on /launch (body data-mode="public": no admin token, its own API).
  var PUB = document.body.getAttribute('data-mode') === 'public', API = PUB ? '/api/launch' : '/api/admin';
  function on(id, ev, fn) { var e = $(id); if (e) e.addEventListener(ev, fn); }
  var token = '', st = null, pubkey = null, running = false, logo = null, venue = 'launchlab';
  var NOCODE = 'The launch code is missing. The server needs npm run build.';
  var NAMES = { launchlab: 'Raydium LaunchLab', pump: 'pump.fun' };
  function short(a) { return a ? a.slice(0, 4) + '…' + a.slice(-4) : ''; }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function say(id, t, cls) { var m = $(id); m.textContent = t || ''; m.className = 'msg' + (cls ? ' ' + cls : ''); }
  function phantom() { var p = window.phantom && window.phantom.solana; return p && p.isPhantom ? p : window.solana && window.solana.isPhantom ? window.solana : null; }

  function post(path, body, session, wait) {
    var ac = new AbortController(), tm = setTimeout(function () { ac.abort(); }, wait || 60000);
    var h = { 'Content-Type': 'application/json' };
    if (!PUB) h['X-Admin-Token'] = token;
    if (session) h['X-Launch-Session'] = session;
    return fetch(path, { method: 'POST', signal: ac.signal, headers: h, body: JSON.stringify(body || {}) }).then(function (r) {
      clearTimeout(tm);
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, json: j }; });
    }, function () { clearTimeout(tm); return { ok: false, status: 0, json: { error: 'The server did not answer.' } }; });
  }
  // A step log: step('Label') returns done(state, detail, href).
  function stepper(box) {
    var list = [];
    function draw() {
      box.textContent = '';
      list.forEach(function (s) {
        var d = el('div', s.st === 'run' ? '' : s.st, s.t + (s.d ? ': ' + s.d : s.st === 'run' ? '…' : ''));
        if (s.href && /^https:\/\//.test(s.href)) { var a = el('a', null, 'view'); a.href = s.href; a.target = '_blank'; a.rel = 'noopener'; d.appendChild(a); }
        box.appendChild(d);
      });
    }
    return function (t) { var s = { t: t, d: '', st: 'run' }; list.push(s); draw(); return function (stt, d, href) { s.st = stt; s.d = d || ''; s.href = href || ''; draw(); }; };
  }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function copy(b, t) { try { navigator.clipboard.writeText(t).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Select and copy'; }); } catch (e) { b.textContent = 'Select and copy'; } }

  /* ---------- sign in ---------- */
  function load() {
    return post(API + '/state').then(function (r) {
      if (r.status === 401) { say('msg', 'Wrong admin token.', 'err'); return false; }
      if (!r.ok) { say('msg', r.json.error || 'Failed (' + r.status + ').', 'err'); return false; }
      st = r.json; window.MATRIX_DEVNET_PROXY = !!st.devnetProxy; if (!PUB) window.MATRIX_ADMIN_TOKEN = token;
      draw(); return true;
    });
  }
  on('tokform', 'submit', function (e) {
    e.preventDefault();
    token = $('tok').value.trim();
    if (!token) { say('msg', 'Enter the admin token.', 'err'); return; }
    load().then(function (ok) { if (ok) { $('signin').hidden = true; $('tools').hidden = false; $('nm').focus(); } });
  });

  function draw() {
    var main = st.cluster === 'mainnet';
    $('net').textContent = main ? 'Solana mainnet' : 'Solana devnet'; $('net').className = main ? 'h' : '';
    $('air').hidden = main;
    $('buyhint').textContent = '0 to ' + st.maxBuy + ' SOL';
    if ($('afterhint')) $('afterhint').textContent = main ? 'Opens a new tab when the coin is live' : 'Mainnet only: GMGN and Padre do not list devnet coins';
    if (PUB) { drawVenue(); recent(); return; }
    $('platid').textContent = st.ownPlatform ? st.platformId : 'not set, using Raydium\'s platform';
    drawVenue();
    var launched = st.rows.filter(function (r) { return r.state === 'launched'; });
    $('showing').textContent = st.tokenCa ? st.tokenCa + ' (TOKEN_CA)' : launched.length ? '$' + launched[0].symbol + ' ' + launched[0].mint : 'nothing yet';
    var box = $('list'); box.textContent = '';
    if (!st.rows.length) box.appendChild(el('p', 'd', 'No coins launched yet.'));
    st.rows.forEach(function (b) {
      var row = el('div', 'item'), title = b.state === 'launched' ? '$' + b.symbol + '  ' + b.name + '  (' + NAMES[b.venue] + ')' : 'Open launch session, ' + Math.ceil(b.holdSeconds / 60) + ' min left';
      row.appendChild(el('span', b.state === 'launched' ? 'h' : 'd', title));
      var label = b.state === 'launched' ? 'Remove from list' : 'Clear session', btn = el('button', 'warn sm', label); btn.type = 'button';
      btn.addEventListener('click', function () {
        if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Press again to confirm'; setTimeout(function () { btn.dataset.sure = ''; btn.textContent = label; }, 4000); return; }
        btn.disabled = true;
        post('/api/admin/remove', { id: b.id }).then(function (r) { if (r.ok) load(); else { btn.disabled = false; btn.textContent = r.json.error || 'Failed'; } });
      });
      row.appendChild(btn);
      var meta = el('div', 'meta');
      if (b.mint) { var a = el('a', null, b.mint); a.href = main ? 'https://solscan.io/token/' + b.mint : 'https://explorer.solana.com/address/' + b.mint + '?cluster=devnet'; a.target = '_blank'; a.rel = 'noopener'; meta.appendChild(a); meta.appendChild(document.createTextNode('  ')); row.appendChild(openIn(b.mint, b.venue, false)); }
      meta.appendChild(document.createTextNode((b.dev ? 'wallet ' + short(b.dev) : '') + (b.at ? '  ' + new Date(b.at).toLocaleString() : '')));
      row.appendChild(meta); box.appendChild(row);
    });
  }

  /* ---------- recent launches (public page) ---------- */
  function recent() {
    var box = $('recent'); if (!box) return;
    fetch('/api/launch/recent').then(function (r) { return r.json(); }).then(function (j) {
      box.textContent = '';
      if (!j.rows || !j.rows.length) { box.appendChild(el('p', 'd', 'No coins launched here yet. Yours could be first.')); return; }
      j.rows.forEach(function (b) {
        var row = el('div', 'item');
        if (b.img) { var t = el('span', 'thumb sm'); t.style.backgroundImage = 'url(' + b.img + ')'; row.appendChild(t); }
        row.appendChild(el('span', 'h', '$' + b.symbol + '  ' + b.name));
        row.appendChild(openIn(b.mint, b.venue, false));
        var meta = el('div', 'meta', b.mint + '  ' + new Date(b.at).toLocaleString()); row.appendChild(meta);
        box.appendChild(row);
      });
    }).catch(function () {});
  }

  /* ---------- wallet ---------- */
  function connect() {
    var p = phantom();
    if (!p) { say('msg', 'Phantom was not found in this browser.', 'err'); alert('Phantom was not found in this browser.'); return Promise.resolve(); }
    return p.connect().then(function (r) { pubkey = r.publicKey.toString(); $('wbtn').textContent = short(pubkey); }).catch(function () {});
  }
  $('wbtn').addEventListener('click', connect);

  /* ---------- the launch form ---------- */
  function feeText(v) {
    if (PUB) return v === 'pump' ? (st.pump ? 'This site gets ' + st.pump.bps / 100 + '% of your coin\'s creator fees, written into the launch. You keep the other ' + (100 - st.pump.bps / 100) + '%.' : '')
      : 'Trading fees follow ' + (st.ownPlatform ? 'this site\'s LaunchLab platform, which takes its platform fee. You earn the creator fee.' : 'Raydium\'s own platform. You earn the creator fee.');
    if (v === 'pump') return st.pump ? 'The platform wallet ' + short(st.pump.wallet) + ' gets ' + st.pump.bps / 100 + '% of this coin\'s creator fees, set inside the launch. Your own wallet\'s launches keep all of them if it is the platform wallet.' : '';
    return 'Trading fees follow ' + (st.ownPlatform ? 'your platform account.' : 'Raydium\'s own platform. Create your own under Fees to earn the platform fee.');
  }
  function drawVenue() {
    var off = !st.pump; if (off && venue === 'pump') venue = 'launchlab';
    [].forEach.call(document.querySelectorAll('.venue'), function (b) {
      var on = b.dataset.v === venue; b.className = 'venue' + (on ? ' on' : ''); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = running || (b.dataset.v === 'pump' && off);
    });
    $('pumpnote').textContent = off ? (PUB ? 'Not available here' : 'Set PLATFORM_WALLET to turn on') : 'Bonding curve on pump.fun';
    $('vfee').textContent = feeText(venue);
  }
  [].forEach.call(document.querySelectorAll('.venue'), function (b) { b.addEventListener('click', function () { if (running) return; venue = b.dataset.v; $('review').hidden = true; drawVenue(); }); });

  function squareTo(im, px) { var c = document.createElement('canvas'); c.width = c.height = px; var x = c.getContext('2d'), s = Math.min(im.width, im.height); x.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, px, px); return c.toDataURL('image/png'); }
  $('img').addEventListener('change', function () {
    var f = this.files && this.files[0]; logo = null; $('thumb').style.backgroundImage = '';
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { say('msg', 'That image is over 8 MB.', 'err'); this.value = ''; return; }
    var u = URL.createObjectURL(f), im = new Image();
    im.onload = function () {
      URL.revokeObjectURL(u);
      if (im.width < 64 || im.height < 64) { alert('That image is too small (64 px at least).'); return; }
      var d = null; [512, 384, 256].some(function (px) { d = squareTo(im, px); return d.length < 1.4 * 1024 * 1024; });
      logo = d; $('thumb').style.backgroundImage = 'url(' + d + ')';
    };
    im.onerror = function () { URL.revokeObjectURL(u); alert('That file could not be read as an image.'); };
    im.src = u;
  });
  ['nm', 'tk', 'buy', 'ds', 'tw', 'ws'].forEach(function (id) { $(id).addEventListener('input', function () { $('review').hidden = true; }); });
  function sym() { return $('tk').value.trim().toUpperCase().replace(/^\$/, ''); }
  function buy() { var v = $('buy').value.trim().replace(',', '.') || '0'; return /^\./.test(v) ? '0' + v : v; }
  function check() {
    if (!$('nm').value.trim()) return 'Add a coin name.';
    if (!/^[A-Za-z0-9._-]{1,10}$/.test(sym())) return 'The ticker needs 1 to 10 letters or digits.';
    if (!/^\d{1,2}(\.\d{1,3})?$/.test(buy()) || +buy() > st.maxBuy) return 'The first buy must be from 0 to ' + st.maxBuy + ' SOL.';
    if (!logo) return 'Choose an image.';
    return '';
  }
  var revMsg = el('p', 'msg'); $('rev').parentNode.after(revMsg);
  $('rev').addEventListener('click', function () {
    var e = check(); revMsg.textContent = e; revMsg.className = 'msg' + (e ? ' err' : '');
    if (e) return;
    $('rvtext').textContent = $('nm').value.trim() + ' ($' + sym() + ') on ' + NAMES[venue] + ', ' + (st.cluster === 'mainnet' ? 'Solana MAINNET with real SOL' : 'Solana devnet with test SOL') + '. First buy ' + buy() + ' SOL plus network fees and rent.';
    $('rvnote').textContent = venue === 'pump' ? 'The first pump.fun launch from a wallet asks you to approve a one-time lookup table. Then you approve the launch. Nothing is sent before you approve.' : 'Your wallet asks you to approve the launch. Nothing is sent before that.';
    $('review').hidden = false;
  });
  $('edit').addEventListener('click', function () { $('review').hidden = true; });

  on('air', 'click', async function () {
    if (!window.MatrixLaunch) { alert(NOCODE); return; }
    if (!pubkey) await connect(); if (!pubkey) return;
    var s = stepper($('log'))('Faucet');
    try { await window.MatrixLaunch.airdrop(pubkey, 1); s('ok', '1 devnet SOL requested'); } catch (e) { s('err', 'The faucet did not answer. Try https://faucet.solana.com'); }
  });

  // "Open in" menu for a launched coin: the launchpad, GMGN, DexScreener and Solscan. Devnet coins only exist on Explorer.
  function openIn(mint, where, open) {
    var main = st.cluster === 'mainnet', d = el('details', 'openin'), list = el('div', 'openlist');
    if (open) d.open = true;
    d.appendChild(el('summary', null, 'Open in…'));
    var links = main ? [
      [where === 'pump' ? 'pump.fun' : 'Raydium', (where === 'pump' ? 'https://pump.fun/coin/' : 'https://raydium.io/launchpad/token/?mint=') + mint],
      ['GMGN', 'https://gmgn.ai/sol/token/' + mint],
      ['Padre', 'https://trade.padre.gg/trade/solana/' + mint],
      ['DexScreener', 'https://dexscreener.com/solana/' + mint],
      ['Solscan', 'https://solscan.io/token/' + mint]
    ] : [['Explorer (devnet)', 'https://explorer.solana.com/address/' + mint + '?cluster=devnet']];
    links.forEach(function (l) { var a = el('a', null, l[0]); a.href = l[1]; a.target = '_blank'; a.rel = 'noopener'; list.appendChild(a); });
    if (!main) list.appendChild(el('span', 'd', 'GMGN and DexScreener only list mainnet coins.'));
    d.appendChild(list);
    return d;
  }

  // "After launch": a trading site to open the new coin on. The tab opens on the Launch click (browsers allow that), and is
  // pointed at the coin once it exists.
  var SITES = { gmgn: { name: 'GMGN', url: 'https://gmgn.ai/sol/token/' }, padre: { name: 'Padre', url: 'https://trade.padre.gg/trade/solana/' } };
  function waitingTab(symbol, site) {
    var w = null; try { w = window.open('about:blank', '_blank'); } catch (e) { /* blocked */ }
    if (w) { try { w.document.title = 'Waiting for $' + symbol; w.document.body.style.cssText = 'font:16px monospace;padding:24px;background:#010d05;color:#7dffa6'; w.document.body.textContent = 'Waiting for $' + symbol + ' to launch. Approve it in your wallet; this tab then opens ' + SITES[site].name + '.'; } catch (e2) { /* cross-origin */ } }
    return w;
  }

  function resultBox(r, session, step, where, tab, site) {
    var box = el('div', 'result');
    if (!r.ok && !r.unknown) { box.classList.add('bad'); box.textContent = '$' + r.symbol + ' did not launch: ' + r.error; if (tab) { try { tab.close(); } catch (e) { /* gone */ } } return box; }
    var M = r.mint, main = st.cluster === 'mainnet';
    box.appendChild(el('p', 'h', r.ok ? '$' + r.symbol + ' is live.' : '$' + r.symbol + ' is not confirmed yet. Check Explorer before launching it again.'));
    box.appendChild(el('code', null, M));
    var acts = el('div', 'row'); box.appendChild(acts);
    var cp = el('button', 'ghost sm', 'Copy mint'); cp.type = 'button'; cp.onclick = function () { copy(cp, M); }; acts.appendChild(cp);
    acts.appendChild(openIn(M, where, true));
    var note = !r.ok ? r.error : r.splitError ? 'The coin was created, but its fee split did not go through: ' + r.splitError + ' Press Add fee split, then it is listed.' : r.buyError ? 'The coin was created but the first buy did not go through: ' + r.buyError : !r.atomic ? 'The launch and first buy were separate transactions, so someone could have bought in between.' : '';
    if (note) box.appendChild(el('p', 'd', note));
    var status = el('p', 'd', 'Listing it…'); box.appendChild(status);
    var retry = el('button', 'sm', 'Try listing again'); retry.type = 'button'; retry.hidden = true; acts.appendChild(retry);
    async function list() {
      retry.disabled = true;
      var s = step('List $' + r.symbol), res = await post(API + '/launched', { id: r.id, mint: M, signature: r.signature, splitSignature: r.splitSignature || '' }, session);
      if (res.ok) {
        s('ok', PUB ? 'confirmed on chain' : 'listed. The terminal now shows this coin');
        status.textContent = PUB ? 'Confirmed and added to recent launches. Share the mint address with your community.' : 'Listed. The terminal now ends on this coin unless TOKEN_CA is set.';
        retry.hidden = true; load();
      }
      else { s('warn', res.json.error || 'could not confirm'); status.textContent = res.json.error || 'Could not list it yet.'; retry.hidden = false; retry.disabled = false; }
    }
    retry.onclick = list;
    if (r.ok && r.splitError) {
      status.textContent = 'Not listed until the fee split is added.';
      var fix = el('button', 'sm', 'Add fee split'); fix.type = 'button'; acts.appendChild(fix);
      fix.onclick = async function () {
        fix.disabled = true;
        try { r.splitSignature = await window.MatrixLaunch.addPumpSplit({ cluster: st.cluster, wallet: phantom(), user: pubkey, platform: st.pump, mint: M }, step); fix.remove(); list(); } catch (e) { console.error(e); fix.disabled = false; }
      };
    } else if (r.signature) list();
    if (site && SITES[site]) {
      var to = SITES[site], gu = to.url + M, opened = false;
      try { if (tab && !tab.closed) { try { tab.opener = null; } catch (e7) { /* fine */ } tab.location.href = gu; opened = true; } } catch (e5) { /* blocked */ }
      var ga = el('a', 'sm golink', opened ? to.name + ' opened in a new tab. Open it again' : 'Open on ' + to.name); ga.href = gu; ga.target = '_blank'; ga.rel = 'noopener'; acts.appendChild(ga);
      if (!opened) box.appendChild(el('p', 'd', 'Your browser did not open ' + to.name + ' by itself (pop-ups are often blocked). Press the button, and allow pop-ups for this site.'));
    }
    return box;
  }

  $('go').addEventListener('click', async function () {
    if (running) return;
    var bad = check(); if (bad) { revMsg.textContent = bad; revMsg.className = 'msg err'; $('review').hidden = true; return; }
    if (!window.MatrixLaunch) { alert(NOCODE); return; }
    $('results').textContent = '';
    var step = stepper($('log')), session = null, sent = false, where = venue;
    var site = $('after') && st.cluster === 'mainnet' && SITES[$('after').value] ? $('after').value : '';
    var tab = site ? waitingTab(sym(), site) : null;
    running = true; $('go').disabled = $('rev').disabled = true; drawVenue();
    try {
      if (!pubkey) { await connect(); if (!pubkey) return; }
      var p = phantom(), s1 = step('Sign in with wallet');
      var ch = await post(API + '/challenge', { wallet: pubkey });
      if (!ch.ok) { s1('err', ch.json.error || 'server replied ' + ch.status); return; }
      var signed;
      try { signed = await p.signMessage(new TextEncoder().encode(ch.json.message), 'utf8'); } catch (e) { s1('err', 'The signature request was declined.'); return; }
      var rs = await post(API + '/reserve', { wallet: pubkey, nonce: ch.json.nonce, signature: b64(signed.signature || signed) });
      if (!rs.ok) { s1('err', rs.json.error || 'server replied ' + rs.status); return; }
      session = rs.json.token; s1('ok', short(pubkey));
      var s2 = step('Details for $' + sym());
      var md = await post(API + '/metadata', { logo: logo, name: $('nm').value.trim(), symbol: sym(), description: $('ds').value.trim(), twitter: $('tw').value.trim(), website: $('ws').value.trim() }, session);
      if (!md.ok) { s2('err', md.json.error || 'server replied ' + md.status); return; }
      s2('ok', md.json.ipfs ? 'image and metadata pinned to IPFS' : 'image and metadata saved on this server');
      var coins = [{ id: md.json.id, name: $('nm').value.trim(), symbol: sym(), uri: md.json.uri, buySol: +buy() }];
      var results = await window.MatrixLaunch.launchBatch({ venue: where, platform: st.pump, cluster: st.cluster, wallet: p, user: pubkey, programId: st.program, platformId: st.platformId, coins: coins }, step);
      sent = results.some(function (r) { return r.ok || r.unknown; });
      results.forEach(function (r) { $('results').appendChild(resultBox(r, session, step, where, tab, site)); tab = null; });
      $('review').hidden = true;
    } catch (e) { console.error(e); step('Stopped')('err', (e && e.message) || 'The launch stopped.'); }
    finally {
      if (session && !sent) post(API + '/release', {}, session);
      if (tab) { try { tab.close(); } catch (e) { /* gone */ } }
      running = false; $('go').disabled = $('rev').disabled = false; drawVenue();
    }
  });

  /* ---------- list an existing coin ---------- */
  on('attach', 'click', function () {
    var b = this; say('amsg', '');
    b.disabled = true;
    post('/api/admin/attach', { name: $('aname').value.trim(), symbol: $('asym').value.trim().toUpperCase().replace(/^\$/, ''), mint: $('amint').value.trim(), signature: $('asig').value.trim() }).then(function (r) {
      b.disabled = false;
      if (r.ok) { say('amsg', 'Listed.', 'ok'); load(); } else say('amsg', r.json.error || 'Failed (' + r.status + ').', 'err');
    });
  });

  /* ---------- fees ---------- */
  var feeBusy = false;
  function feeRow(text, label, on, run) {
    var row = el('div', 'item'); row.appendChild(el('span', null, text));
    var b = el('button', 'sm', label); b.type = 'button'; b.disabled = !on; row.appendChild(b); $('feelist').appendChild(row);
    b.addEventListener('click', async function () {
      if (feeBusy) return; b.disabled = true;
      try { await run(stepper($('feelog'))); } catch (e) { console.error(e); }
      checkFees();
    });
  }
  async function checkFees() {
    if (feeBusy) return;
    if (!window.MatrixLaunch) { $('feelog').textContent = NOCODE; return; }
    if (!pubkey) await connect(); if (!pubkey) return;
    feeBusy = true; $('feechk').disabled = true; $('feelist').textContent = '';
    var L = window.MatrixLaunch, d = stepper($('feelog'))('Reading fees for ' + short(pubkey)), failed = 0;
    var wallet = function () { return { cluster: st.cluster, programId: st.program, wallet: phantom(), user: pubkey }; };
    try { var n = await L.creatorFees(st.cluster, st.program, pubkey); feeRow('LaunchLab creator vault: ' + n.toFixed(6) + ' SOL', 'Claim', n > 0, function (s) { return L.claimCreatorFees(wallet(), s); }); } catch (e) { console.error(e); failed++; }
    try { var p = await L.pumpCreatorFees(st.cluster, pubkey); feeRow('pump.fun creator vault: ' + p.toFixed(6) + ' SOL', 'Claim', p > 0, function (s) { return L.claimPumpCreatorFees(wallet(), s); }); } catch (e) { console.error(e); failed++; }
    var split = st.rows.filter(function (r) { return r.venue === 'pump' && r.shareBps > 0; });
    for (var i = 0; i < split.length; i++) {
      await (async function (r) {
        try {
          var w = await L.pumpCoinFees(st.cluster, r.mint);
          feeRow('$' + r.symbol + ' split vault: ' + w.toFixed(6) + ' SOL (' + (10000 - r.shareBps) / 100 + '% to the dev)', 'Pay out', w > 0, function (s) { return L.payOutPumpFees(Object.assign(wallet(), { mint: r.mint }), s); });
        } catch (e) { console.error(e); failed++; }
      })(split[i]);
    }
    d(failed ? 'warn' : 'ok', failed ? 'some fees could not be read. Try again.' : 'done');
    feeBusy = false; $('feechk').disabled = false;
  }
  on('feechk', 'click', checkFees);

  async function withWallet(fn) {
    var log = stepper(($('plog').textContent = '', $('plog')));
    if (!window.MatrixLaunch) { log('Launch code')('err', 'missing. The server needs npm run build.'); return; }
    if (!pubkey) await connect(); if (!pubkey) return;
    $('mkplat').disabled = $('claimplat').disabled = true;
    try { await fn(phantom(), pubkey, log); } catch (e) { console.error(e); log('Stopped')('err', (e && e.message) || String(e)); }
    $('mkplat').disabled = $('claimplat').disabled = false;
  }
  on('mkplat', 'click', function () {
    withWallet(async function (p, user, log) {
      var id = await window.MatrixLaunch.createPlatform({ cluster: st.cluster, programId: st.program, wallet: p, user: user, web: location.origin, img: location.origin + '/favicon.svg', feeBps: Math.round(parseFloat($('pfee').value) * 100), creatorFeeBps: Math.round(parseFloat($('cfee').value) * 100) }, log);
      log('Platform address')('ok', id + '  (set PLATFORM_ID to this)');
    });
  });
  on('claimplat', 'click', function () {
    withWallet(async function (p, user, log) {
      if (!st.ownPlatform) { log('Platform')('err', 'PLATFORM_ID is not set'); return; }
      var n = await window.MatrixLaunch.platformFees(st.cluster, st.program, st.platformId);
      if (!(n > 0)) { log('Platform fees')('ok', 'nothing to claim'); return; }
      log('Waiting')('ok', n.toFixed(6) + ' SOL');
      await window.MatrixLaunch.claimPlatformFees({ cluster: st.cluster, programId: st.program, platformId: st.platformId, wallet: p, user: user }, log);
    });
  });
  if (PUB) load().then(function (ok) { if (ok) { $('tools').hidden = false; } });
})();
