// The live coin (ticker, bonding curve, safety scan, trade tape) and the diamond hands game.
// The coin numbers are real, read by the server from the chain and DexScreener. Diamond hands is a game with made-up prices.
(function () {
  'use strict';
  var A = window.MF_APPS; if (!A) return;
  var K = A.kit, el = K.el, btn = K.btn, rnd = K.rnd, fmt = K.fmt, store = K.store;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- number formats traders expect ---------- */
  var SUB = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
  // $0.0000421 is written $0.0\u2084421: the small digit counts the zeros.
  function usdPrice(v) {
    if (v == null || !isFinite(v)) return '–';
    if (v >= 1) return '$' + fmt(v, 2);
    if (v >= 0.01) return '$' + v.toFixed(4);
    var s = v.toFixed(20).slice(2), z = /^0*/.exec(s)[0].length;
    if (z < 3) return '$' + v.toFixed(6);
    return '$0.0' + String(z).split('').map(function (d) { return SUB[+d]; }).join('') + s.slice(z, z + 4);
  }
  function usdBig(v) {
    if (v == null || !isFinite(v)) return '–';
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + fmt(v, 0);
  }
  // Same idea in SOL, for when no dollar price is available (devnet, or before the coin has a pair).
  function solPrice(v) {
    if (v == null || !isFinite(v)) return '–';
    if (v >= 0.01) return v.toPrecision(4) + ' SOL';
    var s = v.toFixed(20).slice(2), z = /^0*/.exec(s)[0].length;
    return '0.0' + String(z).split('').map(function (d) { return SUB[+d]; }).join('') + s.slice(z, z + 4) + ' SOL';
  }
  function priceOf(d) { return d.price && d.price.usd ? usdPrice(d.price.usd) : d.price && d.price.sol ? solPrice(d.price.sol) : '–'; }
  function mcapOf(d) { return d.mcapUsd ? usdBig(d.mcapUsd) : d.mcapSol ? fmt(d.mcapSol, 1) + ' SOL' : '–'; }
  var narrow = function () { return window.matchMedia('(max-width: 860px)').matches; };
  function solAmt(v) { return v >= 100 ? fmt(v, 0) : v >= 1 ? v.toFixed(2) : v.toFixed(3); }
  function bar(pct, w) { var n = Math.round(Math.max(0, Math.min(100, pct)) / 100 * w); return '[' + Array(n + 1).join('\u2588') + Array(w - n + 1).join('\u2591') + ']'; }
  function ago(t) { var s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : Math.floor(s / 3600) + 'h'; }
  function txUrl(d, sig) { return 'https://solscan.io/tx/' + sig + (d.cluster === 'mainnet' ? '' : '?cluster=devnet'); }
  var GRAD = { pump: 'PumpSwap', launchlab: 'Raydium' };

  /* ---------- one shared poller for /api/live ---------- */
  var L = { data: null, subs: [], timer: 0, fast: 0 };
  function poll() {
    clearTimeout(L.timer);
    if (document.hidden) { L.timer = setTimeout(poll, 15000); return; }
    fetch('/api/live').then(function (r) { return r.json(); }).then(function (j) {
      L.data = j;
      L.subs.slice().forEach(function (f) { try { f(j); } catch (e) { console.error(e); } });
    }).catch(function () {}).then(function () { L.timer = setTimeout(poll, L.fast > 0 ? 5000 : 12000); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  window.MF_LIVE = {
    data: function () { return L.data; },
    on: function (f) { L.subs.push(f); if (L.data) f(L.data); return function () { L.subs = L.subs.filter(function (x) { return x !== f; }); }; },
    fast: function (on) { L.fast += on ? 1 : -1; if (on) poll(); },
    fmt: { usdPrice: usdPrice, usdBig: usdBig, solAmt: solAmt, bar: bar, priceOf: priceOf, mcapOf: mcapOf }
  };

  /* ---------- status bar ticker and dock button ---------- */
  var tick = $('tick'), logsBtn = $('logsbtn');
  window.MF_LIVE.on(function (d) {
    var b = d && d.breach;
    // A dot on logs when a level has opened since this visitor last read them.
    if (b) logsBtn.classList.toggle('new', b.level > store.get('logsRead', 0));
    if (!d || !d.coin) { tick.textContent = 'MF-7  breach not open'; tick.className = 'tick'; tick.hidden = false; return; }
    var sym = d.coin.symbol ? '$' + d.coin.symbol : 'coin';
    var parts = [b ? (b.stage === 'curve' ? 'MF-7 ' + b.cipher.toFixed(1) + '% broken' : b.stage === 'done' ? 'MF-7 breached' : 'MF-7 core open') : 'MF-7', sym];
    if (d.price && (d.price.usd || d.price.sol)) parts.push(priceOf(d));
    if (d.mcapUsd || d.mcapSol) parts.push('mc ' + mcapOf(d));
    tick.textContent = parts.join('  ');
    tick.className = 'tick' + (d.change24h > 0 ? ' up' : d.change24h < 0 ? ' down' : '');
    tick.hidden = false;
  });
  tick.addEventListener('click', function () { A.open('live'); });
  poll();

  /* =====================================================================
     $COIN live: the real numbers
     ===================================================================== */
  A.register('live', {
    title: 'breach status', sub: 'The breach runs on the coin\'s real numbers, read from the Solana chain and DexScreener every few seconds.',
    run: function (body) {
      var wrap = el('div', 'lv'), scanned = false, seen = {}, first = true;
      var bline = el('p', 'lv-breach'); wrap.appendChild(bline);
      var top = el('div', 'lv-top'), price = el('p', 'lv-price'), chg = el('span', 'lv-chg'), stats = el('div', 'lv-stats');
      var pr = el('div'); pr.appendChild(price); pr.appendChild(chg); top.appendChild(pr); top.appendChild(stats);
      var acts = el('div', 'row lv-acts');
      var curve = el('div', 'lv-curve'), scan = el('div', 'lv-scan'), tape = el('div', 'lv-tape');
      wrap.appendChild(top); wrap.appendChild(acts);
      wrap.appendChild(el('h3', null, 'Cipher (the bonding curve)')); wrap.appendChild(curve);
      var cols = el('div', 'lv-cols'), c1 = el('div'), c2 = el('div');
      c1.appendChild(el('h3', null, 'Safety scan')); c1.appendChild(scan);
      c2.appendChild(el('h3', null, 'Packets and traces (buys and sells)')); c2.appendChild(tape);
      cols.appendChild(c1); cols.appendChild(c2); wrap.appendChild(cols);
      body.appendChild(wrap);
      price.textContent = 'Reading the chain…';

      function stat(k, v) { var d = el('div'); d.appendChild(el('span', 'd', k)); d.appendChild(el('b', null, v)); stats.appendChild(d); }
      function drawActs(d) {
        acts.textContent = '';
        var buy = el('a', 'abtn', d.cluster !== 'mainnet' ? 'Open on Explorer' : d.curve && !d.curve.complete ? (d.venue === 'pump' ? 'Buy on pump.fun' : 'Buy on Raydium') : 'Buy on Jupiter');
        buy.href = d.links.trade; buy.target = '_blank'; buy.rel = 'noopener'; acts.appendChild(buy);
        if (d.cluster === 'mainnet') { var ch = el('a', 'abtn ghost', 'Chart'); ch.href = d.links.chart; ch.target = '_blank'; ch.rel = 'noopener'; acts.appendChild(ch); }
        var cp = btn('Copy CA', 'ghost sm', function () { try { navigator.clipboard.writeText(d.coin.mint).then(function () { cp.textContent = 'Copied'; }); } catch (e) { cp.textContent = d.coin.mint; } });
        acts.appendChild(cp);
        acts.appendChild(el('code', 'd', d.coin.mint));
      }
      // The scan types itself out once, then its values update in place.
      var SCAN = [
        ['mint', 'mint authority', function (s) { return s.mintRevoked == null ? null : s.mintRevoked ? ['revoked', 'ok'] : ['ACTIVE: more can be minted', 'bad']; }],
        ['freeze', 'freeze authority', function (s) { return s.freezeRevoked == null ? null : s.freezeRevoked ? ['revoked', 'ok'] : ['ACTIVE: wallets can be frozen', 'bad']; }],
        ['dev', 'dev wallet holds', function (s) { return s.devPct == null ? null : [s.devPct.toFixed(2) + '%', s.devPct > 10 ? 'bad' : s.devPct > 5 ? 'warn' : 'ok']; }],
        ['top', 'top 10 wallets hold', function (s) { return s.top10Pct == null ? null : [s.top10Pct.toFixed(1) + '%', s.top10Pct > 40 ? 'bad' : s.top10Pct > 25 ? 'warn' : 'ok']; }],
        ['snipe', 'bought in launch block', function (s) { return s.launchWallets == null ? null : [s.launchWallets + ' wallet' + (s.launchWallets === 1 ? '' : 's') + ', ' + (s.launchHeldPct || 0).toFixed(1) + '% held', (s.launchHeldPct || 0) > 10 ? 'bad' : (s.launchHeldPct || 0) > 4 ? 'warn' : 'ok']; }]
      ];
      var scanRows = {};
      function drawScan(s) {
        if (!s) { if (!scan.childNodes.length) scan.appendChild(el('p', 'd', 'Waiting for the chain…')); return; }
        if (!scanned) {
          scanned = true; scan.textContent = '';
          SCAN.forEach(function (row, i) {
            var r = el('p', 'scanrow'); r.appendChild(el('span', 'k', row[1] + ' ')); var dots = el('span', 'dots'); r.appendChild(dots); var v = el('span', 'v'); r.appendChild(v);
            scanRows[row[0]] = { v: v, dots: dots, fn: row[2] };
            scan.appendChild(r);
            setTimeout(function () { r.classList.add('on'); fill(row[0], s); }, K.calm ? 0 : 350 * i + 200);
          });
          setTimeout(function () { A.badge('scanner'); }, 2000);
          return;
        }
        SCAN.forEach(function (row) { if (scanRows[row[0]].v.textContent) fill(row[0], s); });
      }
      function fill(key, s) {
        var r = scanRows[key], out = r.fn(s);
        r.dots.textContent = ' ' + Array(Math.max(2, 26 - key.length)).join('.') + ' ';
        r.v.textContent = out ? out[0] : 'not available';
        r.v.className = 'v ' + (out ? out[1] : 'na');
      }
      function drawCurve(d) {
        curve.textContent = '';
        var c = d.curve;
        if (!c) { curve.appendChild(el('p', 'd', d.venue === 'dex' ? 'This coin trades on a DEX pool, not a bonding curve.' : 'No bonding curve found for this coin yet.')); return; }
        var b = el('p', 'lv-bar'); b.textContent = bar(c.progress, narrow() ? 14 : 32) + ' ' + c.progress.toFixed(1) + '%'; curve.appendChild(b);
        var br = d.breach;
        curve.appendChild(el('p', 'd', c.complete ? 'Cipher broken. The coin graduated and trades on ' + (GRAD[c.venue] || 'a DEX') + '. ' + (br && br.next ? br.next.name + ' opens at ' + br.next.need + '.' : '')
          : solAmt(c.raisedSol) + ' of ' + solAmt(c.targetSol) + ' SOL raised. ' + (br && br.next ? br.next.name + ' falls at ' + br.next.need + '. ' : '') + 'The core opens at 100%, when the coin graduates to ' + (GRAD[c.venue] || 'a DEX') + '.'));
      }
      function drawTape(d) {
        var list = d.trades || [];
        if (!list.length) { tape.textContent = ''; tape.appendChild(el('p', 'd', 'No packets on the wire yet. Buys and sells appear here as they land.')); return; }
        tape.textContent = '';
        list.forEach(function (t) {
          var row = el('a', 'trade ' + t.side + (seen[t.sig] || first ? '' : ' new'));
          row.href = txUrl(d, t.sig); row.target = '_blank'; row.rel = 'noopener';
          row.appendChild(el('span', 'side', t.side === 'buy' ? 'BUY' : 'SELL'));
          row.appendChild(el('span', 'amt', solAmt(t.sol) + ' SOL'));
          row.appendChild(el('span', 'who', t.wallet + (t.dev ? ' DEV' : t.sol >= 5 ? ' \u25C6' : '')));
          row.appendChild(el('span', 'when', ago(t.at)));
          tape.appendChild(row); seen[t.sig] = 1;
        });
        first = false;
      }
      var off = window.MF_LIVE.on(function (d) {
        var b = d && d.breach;
        bline.textContent = !b || b.stage === 'idle' ? 'Breach not open' : b.stage === 'curve' ? 'MF-7 ' + b.cipher.toFixed(1) + '% broken' + (b.next ? '  \u00B7  next: ' + b.next.name + ' at ' + b.next.need : '') : b.stage === 'done' ? 'MF-7 fully breached' : 'Core breached' + (b.next ? '  \u00B7  next: ' + b.next.name + ' at ' + b.next.need : '');
        if (!d || !d.coin) { price.textContent = 'op-0 has not launched the coin yet.'; return; }
        price.textContent = (d.coin.symbol ? '$' + d.coin.symbol + '  ' : '') + priceOf(d);
        chg.textContent = d.change24h != null ? (d.change24h > 0 ? '+' : '') + d.change24h.toFixed(1) + '% 24h' : '';
        chg.className = 'lv-chg ' + (d.change24h > 0 ? 'up' : d.change24h < 0 ? 'down' : '');
        stats.textContent = '';
        stat('market cap', mcapOf(d));
        if (d.liquidityUsd != null) stat('liquidity', usdBig(d.liquidityUsd));
        if (d.volume24hUsd != null) stat('volume 24h', usdBig(d.volume24hUsd));
        if (d.holders) stat('holders', fmt(d.holders.count) + (d.holders.capped ? '+' : ''));
        if (d.price && d.price.sol && d.price.usd) stat('price in SOL', solPrice(d.price.sol));
        drawActs(d); drawCurve(d); drawScan(d.safety); drawTape(d);
      });
      window.MF_LIVE.fast(true);
      return function () { off(); window.MF_LIVE.fast(false); };
    }
  });

  /* =====================================================================
     logs: what the botnet has recovered. The server only sends a log's text once its level is open.
     ===================================================================== */
  A.register('logs', {
    title: 'logs', sub: 'Files recovered from MF-7. A new one opens each time the botnet breaks through a level.',
    run: function (body) {
      var list = el('div', 'logs'); body.appendChild(list); list.appendChild(el('p', 'd', 'Decrypting…'));
      var GLYPHS = '\u2591\u2592\u2593\u2588' + K.B58;
      function scramble(lines) { var o = []; for (var i = 0; i < lines; i++) o.push(K.pick(GLYPHS, 20 + rnd(34))); return o.join('\n'); }
      fetch('/api/logs').then(function (r) { return r.json(); }).then(function (j) {
        list.textContent = '';
        var read = store.get('logsRead', 0);
        // The next sealed log first, as a teaser; then open logs, newest first; the rest of the sealed ones as one line each.
        var open = j.logs.filter(function (L) { return L.open; }).reverse(), sealed = j.logs.filter(function (L) { return !L.open; });
        var ordered = (sealed.length ? [sealed[0]] : []).concat(open);
        ordered.forEach(function (L) {
          var box = el('article', 'logent' + (L.open ? ' open' : ' sealed') + (L.open && L.id > read ? ' fresh' : ''));
          var head = el('header'); head.appendChild(el('b', null, L.name));
          head.appendChild(el('span', 'd', L.open ? (L.at && L.id > 0 ? 'recovered ' + new Date(L.at).toLocaleDateString() : 'open') : 'sealed. opens at ' + L.need));
          box.appendChild(head);
          var pre = el('pre');
          if (L.open) {
            // New logs type themselves out once.
            if (L.id > read && !K.calm) { var i = 0, t = L.text; (function tick() { i = Math.min(t.length, i + 4); pre.textContent = t.slice(0, i); if (i < t.length) setTimeout(tick, 12); })(); }
            else pre.textContent = L.text;
          } else pre.textContent = scramble(4);
          box.appendChild(pre); list.appendChild(box);
        });
        if (sealed.length > 1) {
          var rest = el('div', 'logrest'); rest.appendChild(el('p', 'd', 'Still sealed:'));
          sealed.slice(1).forEach(function (L) { var r = el('p', 'd'); r.appendChild(el('span', null, L.name)); r.appendChild(el('span', null, 'opens at ' + L.need)); rest.appendChild(r); });
          list.appendChild(rest);
        }
        store.set('logsRead', j.level); $('logsbtn').classList.remove('new');
        if (j.level >= 1) A.badge('reader');
        list.appendChild(el('p', 'fic', 'MF-7, HALCYON and op-0 are fiction. The coin is a meme with no utility.'));
      }, function () { list.textContent = ''; list.appendChild(el('p', 'w', 'The logs did not load. Try again in a moment.')); });
    }
  });

  /* =====================================================================
     diamond hands: hold to stay in, let go to sell, before the rug
     ===================================================================== */
  var CHAT = {
    calm: ['lfg', 'node online', 'we are so early', 'pulling HALCYON records', 'who else is in', 'stay quiet', 'not disconnecting', 'gm operators', 'this firewall is soft', 'quiet before the run', 'packets flowing'],
    pump: ['WE ARE DEEP', 'keep pulling', 'core is close', 'paper hands ngmi', 'holding till the vault', 'this is the one', 'so much data', 'cant stop wont stop', 'up only'],
    scare: ['TRACE INCOMING??', 'sysadmin awake?', 'disconnect now', 'who tripped the alarm', 'im out', 'its over', 'dont panic', 'just a ping', 'false alarm', 'they see us', 'MF-7 is scanning'],
    rug: ['TRACED', 'node burned', 'connection severed', 'gg', 'knew it', 'f']
  };
  A.register('hands', {
    title: 'hold the connection', sub: 'Press and hold to stay connected to MF-7. The longer you stay, the more data you pull. Let go to bank it. If the trace finds you first, you lose it all.',
    run: function (body) {
      var hud = el('div', 'dh-hud'), mult = el('span', 'dh-mult', '1.00x'), status = el('span', 'dh-status', 'Press and hold to connect');
      hud.appendChild(mult); hud.appendChild(status);
      var main = el('div', 'dh-main'), stage = el('div', 'dh-stage'), cv = el('canvas'), chat = el('div', 'dh-chat');
      stage.appendChild(cv); main.appendChild(stage); main.appendChild(chat);
      var res = el('div', 'dh-res'); res.hidden = true; stage.appendChild(res);
      var hold = btn('CONNECT', 'dh-hold'); hold.setAttribute('aria-label', 'Hold to stay connected. Release to disconnect and bank your data.');
      var hist = el('div', 'dh-hist');
      body.appendChild(hud); body.appendChild(main); body.appendChild(hold); body.appendChild(el('p', 'd', 'Mouse, touch, or hold the space bar. Your last rounds:')); body.appendChild(hist);

      var Wd = 0, Ht = 0, cx = null, raf = 0, R = null, history = store.get('handsHist', []);
      function size() { Wd = stage.clientWidth; Ht = Math.max(260, Math.min(420, Math.round(Wd * 0.5))); cv.style.height = Ht + 'px'; cx = K.hiDpi(cv, Wd, Ht); draw(); }
      function wallet() { return K.pick(K.B58, 4) + '\u2026' + K.pick(K.B58, 3); }
      function say(kind, txt) {
        var p = el('p', 'msg ' + kind); p.appendChild(el('span', 'w', wallet())); p.appendChild(document.createTextNode(' ' + (txt || CHAT[kind][rnd(CHAT[kind].length)])));
        chat.appendChild(p); while (chat.childNodes.length > 40) chat.removeChild(chat.firstChild); chat.scrollTop = chat.scrollHeight;
      }
      function drawHist() {
        hist.textContent = '';
        history.slice(-12).forEach(function (h) { hist.appendChild(el('span', h.rug ? 'rug' : 'won', h.rug ? 'rug ' + h.at.toFixed(2) + 'x' : 'sold ' + h.sold.toFixed(2) + 'x')); });
        if (!history.length) hist.appendChild(el('span', 'd', 'none yet'));
      }

      function start() {
        if (R && R.on) return;
        res.hidden = true;
        // The rug point: a 3% house edge, like a crash game. Half of rounds rug before 1.94x; 1 in 10 makes it past 9.7x.
        var crash = Math.max(1.01, 0.97 / (1 - Math.random()));
        R = { on: true, holding: true, t: 0, last: performance.now(), crash: crash, trend: 1, shown: 1, candles: [], cur: null, scare: null, nextScare: 2 + Math.random() * 4, chatAt: 0, rugT: 0, peak: 1 };
        hold.classList.add('down'); hold.textContent = 'CONNECTED';
        status.textContent = 'You are in. Do not let go.'; status.className = 'dh-status';
        say('calm', 'connected');
        cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
      }
      function release() {
        if (!R || !R.on || !R.holding) return;
        R.holding = false;
        if (R.rugT) return; // already rugged
        finish(false);
      }
      function finish(rugged) {
        R.on = false; hold.classList.remove('down'); hold.textContent = 'CONNECT';
        var sold = rugged ? 0 : R.shown;
        history.push({ rug: rugged, at: R.crash, sold: sold }); if (history.length > 30) history = history.slice(-30); store.set('handsHist', history);
        drawHist();
        res.textContent = ''; res.hidden = false;
        if (rugged) {
          status.textContent = 'Traced at ' + R.crash.toFixed(2) + 'x. Your node burned.'; status.className = 'dh-status bad';
          res.appendChild(el('p', 'big', 'Traced'));
          res.appendChild(el('p', null, 'MF-7 traced you at ' + R.crash.toFixed(2) + 'x while you were still connected. Everything you pulled is gone. Peak was ' + R.peak.toFixed(2) + 'x.'));
          A.badge('rugged');
        } else {
          var score = Math.round(sold * 100), best = store.get('handsBest', 0);
          status.textContent = 'Banked ' + sold.toFixed(2) + 'x'; status.className = 'dh-status ok';
          res.appendChild(el('p', 'big', 'Banked ' + sold.toFixed(2) + 'x'));
          res.appendChild(el('p', null, (R.crash > sold * 1.5 ? 'The trace did not come until ' + R.crash.toFixed(2) + 'x. Paper hands?' : 'The trace came at ' + R.crash.toFixed(2) + 'x. Clean exit.') + (score > best ? ' New personal best.' : ' Your best is ' + (best / 100).toFixed(2) + 'x.')));
          if (score > best) store.set('handsBest', score);
          if (sold >= 10) A.badge('hands10');
          K.scoreForm(res, 'hands', score);
          K.shareRow(res, 'hands', score, 'Held the connection to MF-7 for ' + sold.toFixed(2) + 'x');
        }
        res.appendChild(btn('Connect again', 'ghost', function () { res.hidden = true; status.textContent = 'Press and hold to connect'; status.className = 'dh-status'; mult.textContent = '1.00x'; R = null; draw(); }));
      }

      function loop(now) {
        var dt = Math.min(0.05, (now - R.last) / 1000); R.last = now; R.t += dt;
        if (!R.rugT) {
          R.trend = Math.exp(0.12 * R.t);
          // Scares: a sharp drop that recovers, to shake out weak hands.
          if (!R.scare && R.t > R.nextScare) { R.scare = { t0: R.t, len: 0.7 + Math.random() * 1.1, depth: 0.22 + Math.random() * 0.35 }; say('scare'); say('scare'); }
          var w = 1;
          if (R.scare) {
            var f = (R.t - R.scare.t0) / R.scare.len;
            if (f >= 1) { R.scare = null; R.nextScare = R.t + 2.5 + Math.random() * 5; say('pump'); }
            else w = 1 - R.scare.depth * Math.sin(Math.PI * Math.min(1, f * 1.4)) * (f < 0.7 ? 1 : (1 - f) / 0.3);
          }
          R.shown = Math.max(0.05, R.trend * w * (1 + (Math.random() - 0.5) * 0.03));
          R.peak = Math.max(R.peak, R.shown);
          if (R.trend >= R.crash) { R.rugT = R.t; say('rug'); say('rug'); }
          if (R.t - R.chatAt > 0.9 + Math.random()) { R.chatAt = R.t; say(R.shown > 3 ? 'pump' : 'calm'); }
        } else {
          var g = Math.min(1, (R.t - R.rugT) / 0.45);
          R.shown = R.crash * (1 - g) + 0.02 * g;
          if (g >= 1) { finish(true); draw(); return; }
        }
        // Candles of 0.3 s each.
        if (!R.cur || R.t - R.cur.t0 >= 0.3) { R.cur = { t0: R.t, o: R.cur ? R.cur.c : 1, h: R.shown, l: R.shown, c: R.shown }; R.candles.push(R.cur); if (R.candles.length > 120) R.candles.shift(); }
        R.cur.h = Math.max(R.cur.h, R.shown); R.cur.l = Math.min(R.cur.l, R.shown); R.cur.c = R.shown;
        mult.textContent = R.shown.toFixed(2) + 'x';
        mult.className = 'dh-mult' + (R.rugT ? ' bad' : R.scare ? ' warn' : '');
        draw();
        if (R.on) raf = requestAnimationFrame(loop);
      }
      function draw() {
        if (!cx) return;
        cx.fillStyle = '#010d05'; cx.fillRect(0, 0, Wd, Ht);
        var cs = R ? R.candles : [], top = 2;
        cs.forEach(function (c) { top = Math.max(top, c.h * 1.25); });
        var lo = 0.02, Y = function (v) { var a = Math.log(lo), b = Math.log(top); return Ht - 14 - (Math.log(Math.max(lo, v)) - a) / (b - a) * (Ht - 28); };
        cx.font = '18px VT323, monospace'; cx.textBaseline = 'middle';
        [0.1, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].forEach(function (g) {
          if (g > top) return;
          var y = Y(g); cx.strokeStyle = g === 1 ? '#2f8a52' : '#0c2f19'; cx.setLineDash(g === 1 ? [4, 4] : []); cx.beginPath(); cx.moveTo(0, y); cx.lineTo(Wd - 46, y); cx.stroke(); cx.setLineDash([]);
          cx.fillStyle = g === 1 ? '#2f8a52' : '#154a2a'; cx.fillText(g + 'x', Wd - 40, y);
        });
        var cw = Math.max(3, Math.min(10, (Wd - 60) / Math.max(40, cs.length)));
        cs.forEach(function (c, i) {
          var x = 8 + i * cw, up = c.c >= c.o, col = up ? '#7dffa6' : '#ff5a47';
          cx.strokeStyle = col; cx.fillStyle = col;
          cx.beginPath(); cx.moveTo(x + cw / 2, Y(c.h)); cx.lineTo(x + cw / 2, Y(c.l)); cx.stroke();
          var y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c));
          cx.fillRect(x + 1, y1, Math.max(1, cw - 2), Math.max(1, y2 - y1));
        });
        if (!R) { cx.fillStyle = '#2f8a52'; cx.font = Math.min(28, Math.round(Wd / 19)) + 'px VT323, monospace'; cx.textAlign = 'center'; cx.fillText('the signal starts when you press CONNECT', Wd / 2, Ht / 2); cx.textAlign = 'left'; }
      }

      // Holding: mouse, touch, or the space bar. Losing focus counts as letting go.
      var onDown = function (e) { e.preventDefault(); if (!R || !R.on) start(); };
      hold.addEventListener('pointerdown', onDown);
      hold.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      var up = function () { release(); };
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('blur', up);
      var kd = function (e) { if (e.code === 'Space' && !e.repeat && document.activeElement && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); if (!R || !R.on) start(); } };
      var ku = function (e) { if (e.code === 'Space') { e.preventDefault(); release(); } };
      window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
      var onResize = function () { size(); };
      window.addEventListener('resize', onResize);
      size(); drawHist(); say('calm'); say('calm');
      return function () {
        cancelAnimationFrame(raf);
        window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up);
        window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('resize', onResize);
      };
    }
  });
})();
