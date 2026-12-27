// The MF-7 breach console. The opening run puts the visitor's node into the botnet, then shows the real breach state:
// the cipher is the coin's bonding curve, packets are real buys, traces are real sells. The story itself is fiction.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var narrow = window.matchMedia && window.matchMedia('(max-width: 860px)').matches;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var running = false, skip = false, skipped = false, started = Date.now();
  var D = null, op = 0, coin = null; // latest /api/live, this visitor's operator number, the coin

  /* ---------- helpers ---------- */
  var HEX = '0123456789abcdef', B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s[rnd(s.length)]; return o; }
  function hex(n) { return pick(HEX, n); }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function fmt(n) { return Number(n).toLocaleString(); }
  function short(a) { return a ? a.slice(0, 4) + '…' + a.slice(-4) : ''; }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, skip ? 0 : calm ? Math.min(ms, 120) : ms); }); }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('mf:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mf:' + k, JSON.stringify(v)); } catch (e) { /* convenience only */ } }
  };

  /* ---------- the log ---------- */
  var log = $('log');
  function nearBottom() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
  function add(cls) {
    var stick = nearBottom(), p = document.createElement('p');
    if (cls) p.className = cls;
    log.appendChild(p);
    while (log.childNodes.length > 600) log.removeChild(log.firstChild);
    if (stick) log.scrollTop = log.scrollHeight;
    return p;
  }
  function out(t, cls) { var p = add(cls); p.textContent = t; log.scrollTop = log.scrollHeight; return p; }
  function type(t, cls, cps) {
    var p = add(cls);
    if (skip || calm) { p.textContent = t; return Promise.resolve(p); }
    var i = 0, step = Math.max(1, Math.round((cps || 90) / 60));
    p.classList.add('cur');
    return new Promise(function (ok) {
      (function tick() {
        i = Math.min(t.length, i + step); p.textContent = t.slice(0, i); log.scrollTop = log.scrollHeight;
        if (i < t.length && !skip) requestAnimationFrame(tick); else { p.textContent = t; p.classList.remove('cur'); ok(p); }
      })();
    });
  }
  function gap() { add('gap'); }
  function bar(label, ms, cls) {
    var p = add(cls), w = narrow ? 14 : 28, t0 = performance.now();
    return new Promise(function (ok) {
      (function tick(now) {
        var f = skip || calm ? 1 : Math.max(0, Math.min(1, (now - t0) / ms));
        var shown = f < 1 ? Math.min(f, Math.pow(f, 1.4) + Math.sin(f * 17) * 0.02) : 1, n = Math.round(shown * w);
        p.textContent = pad(label, narrow ? 0 : 30) + (narrow ? '\n' : '') + '[' + Array(n + 1).join('#') + Array(w - n + 1).join('.') + '] ' + pad(Math.round(shown * 100) + '%', 4);
        log.scrollTop = log.scrollHeight;
        if (f < 1) requestAnimationFrame(tick); else ok(p);
      })(t0);
    });
  }
  function link(state, txt) { var l = $('link'); l.className = 'link ' + state; $('linktxt').textContent = txt; }
  function flicker() { if (calm) return; var c = $('crt'); c.classList.remove('flick'); void c.offsetWidth; c.classList.add('flick'); }

  /* ---------- instrument 1: the cipher. Broken blocks are the bonding curve's progress. ---------- */
  var cv = $('cipher'), cx = cv.getContext('2d'), COLS = 28, ROWS = 14, CELLS = COLS * ROWS;
  var order = [], glyph = [], cipherShown = 0, cipherTarget = 0;
  (function () {
    // A fixed scatter, so the same blocks break in the same order on every visit.
    var seed = 7; var r = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < CELLS; i++) { order.push(i); glyph.push(HEX[Math.floor(r() * 16)]); }
    for (i = CELLS - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
  })();
  var rank = []; order.forEach(function (c, i) { rank[c] = i; });
  var noise = []; for (var n0 = 0; n0 < CELLS; n0++) noise.push(B58[rnd(58)]);
  function drawCipher() {
    var W = cv.width, H = cv.height, cw = W / COLS, ch = H / ROWS, broken = Math.round(CELLS * cipherShown / 100);
    cx.fillStyle = '#010d05'; cx.fillRect(0, 0, W, H);
    cx.font = Math.round(ch * 0.95) + 'px VT323, monospace'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (var i = 0; i < CELLS; i++) {
      var x = (i % COLS) * cw + cw / 2, y = Math.floor(i / COLS) * ch + ch / 2;
      if (rank[i] < broken) { cx.fillStyle = rank[i] > broken - 6 ? '#d4ffe0' : '#7dffa6'; cx.fillText(glyph[i], x, y); }
      else { if (!calm && Math.random() < 0.06) noise[i] = B58[rnd(58)]; cx.fillStyle = '#154a2a'; cx.fillText(noise[i], x, y); }
    }
    $('ciphpct').textContent = cipherShown.toFixed(1) + '% broken';
  }

  /* ---------- instrument 2: the firewalls ---------- */
  var NAMES = ['msg from op-0', 'Firewall 1: perimeter', 'Firewall 2: personnel', 'Firewall 3: power', 'Firewall 4: projects', 'The core', 'Vault 1', 'Vault 2', 'Vault 3', 'Vault 4'];
  function drawWalls(b) {
    var ol = $('fw'); ol.textContent = '';
    var level = b ? b.level : 0, names = (b && b.names) || NAMES;
    for (var i = 1; i < names.length; i++) {
      var li = document.createElement('li'), st = i <= level ? 'down' : i === level + 1 && b && b.stage !== 'idle' ? 'active' : 'sealed';
      li.className = st;
      var a = document.createElement('span'); a.textContent = names[i]; li.appendChild(a);
      var s = document.createElement('span'); s.className = 'st';
      s.textContent = st === 'down' ? 'breached' : st === 'active' ? (b.next && b.next.need ? 'at ' + b.next.need : 'active') : 'sealed';
      li.appendChild(s); ol.appendChild(li);
    }
    $('ciphnext').textContent = !b || b.stage === 'idle' ? 'breach not open' : b.stage === 'curve' ? 'firewall ' + Math.min(4, level + 1) + ' next' : b.stage === 'done' ? 'fully breached' : 'core breached';
  }

  /* ---------- instrument 3: the botnet. Real trades travel as packets. ---------- */
  var bv = $('botnet'), bx = bv.getContext('2d'), dots = [], pulses = [], mine = null, packetTimes = [];
  function layDots(n) {
    var want = Math.min(260, Math.max(0, n)), seed = 11;
    var r = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    dots = [];
    for (var i = 0; i < want; i++) { var a = r() * Math.PI * 2, d = 0.25 + Math.sqrt(r()) * 0.75; dots.push({ x: 0.5 + Math.cos(a) * d * 0.47, y: 0.5 + Math.sin(a) * d * 0.44 }); }
  }
  function pulse(kind, t) {
    // The bridge view (station.js) turns these into swarms and packets.
    try { document.dispatchEvent(new CustomEvent('mf:wire', { detail: { kind: kind, t: t || null } })); } catch (e) { /* old browser: 2D map only */ }
    var from = kind === 'mine' && mine ? mine : dots.length ? dots[rnd(dots.length)] : { x: Math.random(), y: Math.random() };
    pulses.push({ from: from, kind: kind, t: 0 });
    if (kind !== 'mine') packetTimes.push(Date.now());
  }
  function drawBotnet(dt) {
    var W = bv.width, H = bv.height;
    bx.fillStyle = '#010d05'; bx.fillRect(0, 0, W, H);
    bx.fillStyle = '#2f8a52';
    dots.forEach(function (d) { bx.fillRect(d.x * W - 1.5, d.y * H - 1.5, 3, 3); });
    if (mine) { bx.fillStyle = '#ffb347'; bx.fillRect(mine.x * W - 3, mine.y * H - 3, 6, 6); }
    pulses = pulses.filter(function (p) { p.t += dt / 900; return p.t < 1; });
    pulses.forEach(function (p) {
      var f = p.kind === 'sell' ? 1 - p.t : p.t, x = (p.from.x + (0.5 - p.from.x) * f) * W, y = (p.from.y + (0.5 - p.from.y) * f) * H;
      bx.strokeStyle = p.kind === 'sell' ? 'rgba(255,179,71,.35)' : 'rgba(125,255,166,.3)';
      bx.beginPath(); bx.moveTo(p.from.x * W, p.from.y * H); bx.lineTo(W / 2, H / 2); bx.stroke();
      bx.fillStyle = p.kind === 'sell' ? '#ffb347' : p.kind === 'whale' ? '#ffffff' : '#d4ffe0';
      var s = p.kind === 'whale' ? 6 : 4; bx.fillRect(x - s / 2, y - s / 2, s, s);
    });
    // MF-7 itself, in the middle.
    bx.fillStyle = '#010d05'; bx.fillRect(W / 2 - 26, H / 2 - 11, 52, 22);
    bx.strokeStyle = '#7dffa6'; bx.strokeRect(W / 2 - 26.5, H / 2 - 11.5, 53, 23);
    bx.fillStyle = '#d4ffe0'; bx.font = '20px VT323, monospace'; bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.fillText('MF-7', W / 2, H / 2 + 1);
    var now = Date.now(); packetTimes = packetTimes.filter(function (t) { return now - t < 60000; });
    $('pkts').textContent = packetTimes.length + ' packet' + (packetTimes.length === 1 ? '' : 's') + ' / min';
  }
  // Dots are holders when the RPC can count them; otherwise the wallets seen trading plus this site's operators.
  var walletsSeen = {};
  function drawNodes(b, trades) {
    (trades || []).forEach(function (t) { walletsSeen[t.wallet] = 1; });
    var n = b && b.nodes != null ? b.nodes : null, o = b ? b.operators : 0, w = Object.keys(walletsSeen).length;
    $('nodes').textContent = n != null ? fmt(n) + ' nodes' : w ? fmt(w) + ' wallets on the wire' : o ? fmt(o) + ' operators' : '– nodes';
    layDots(n != null ? n : w + (o || 0));
  }

  function setCipher(v, idle) {
    cipherTarget = v;
    var st = { pct: v, idle: !!idle }; window.MF_VIEW_STATE = st;
    try { document.dispatchEvent(new CustomEvent('mf:cipher', { detail: st })); } catch (e) { /* no bridge view */ }
  }

  /* ---------- one loop for all three ---------- */
  var last = 0, lastT = performance.now();
  function frame(now) {
    var dt = now - lastT; lastT = now;
    if (cipherShown !== cipherTarget) { var d = cipherTarget - cipherShown; cipherShown = Math.abs(d) < 0.05 ? cipherTarget : cipherShown + d * Math.min(1, dt / 500); }
    if (now - last > 70) { last = now; drawCipher(); }
    if (bv.offsetParent) drawBotnet(dt);
    var s = Math.floor((Date.now() - started) / 1000);
    $('clock').textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (n) { return n < 10 ? '0' + n : n; }).join(':');
    requestAnimationFrame(frame);
  }

  /* ---------- data ---------- */
  var firstData = fetch('/api/live').then(function (r) { return r.json(); }).catch(function () { return null; });
  function operatorNumber() {
    var n = store.get('op', 0);
    if (n) return Promise.resolve(n);
    return fetch('/api/operator', { method: 'POST' }).then(function (r) { return r.json(); }).then(function (j) { store.set('op', j.n); return j.n; }).catch(function () { return 0; });
  }
  function stageLine(b) {
    if (!b || b.stage === 'idle') return 'The breach has not started. op-0 has not opened the botnet yet.';
    if (b.stage === 'curve') return 'MF-7 is ' + b.cipher.toFixed(1) + '% broken. ' + (b.next ? b.next.name.replace(/:.*/, '') + ' falls at ' + b.next.need.replace(' decrypted', '') + '. ' : '') + 'Every buy adds compute.';
    if (b.stage === 'vault') return 'The core is breached. ' + (b.next ? b.next.name + ' opens at ' + b.next.need + '.' : '');
    return 'MF-7 is fully breached. Chapter 2 is sealed.';
  }
  function apply(d) {
    D = d; feedRain(d);
    if (d && d.coin) {
      coin = d.coin;
      var pb = $('payload'); pb.textContent = coin.symbol ? '$' + coin.symbol : 'payload'; pb.hidden = false;
    }
    var b = d && d.breach;
    if (!running) setCipher(b ? b.cipher : 0, !b || b.stage === 'idle');
    drawWalls(b); drawNodes(b, d && d.trades);
  }

  /* ---------- falling characters, cut from the coin's real transaction signatures and wallets ---------- */
  var rainPool = '';
  function feedRain(d) {
    var t = (d && d.trades) || [], s = t.map(function (x) { return x.sig + x.wallet.replace('…', ''); }).join('');
    if (d && d.coin) s += d.coin.mint;
    if (s.length > 40) rainPool = s;
  }
  function rain(ms) {
    var c = $('rain');
    if (calm || !ms) return Promise.resolve();
    c.hidden = false; c.classList.remove('fade');
    var dpr = window.devicePixelRatio || 1, W = c.clientWidth || window.innerWidth, H = c.clientHeight || window.innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    var size = W < 600 ? 15 : 19, cols = Math.ceil(W / size), rows = Math.ceil(H / size), heads = [], pool = rainPool || B58, k = rnd(pool.length);
    // Drops sit on a grid and start near the top, so the screen fills within half a second.
    for (var i = 0; i < cols; i++) heads.push({ row: -rnd(Math.ceil(rows * 0.35)), every: 22 + rnd(40), acc: 0 });
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    var t0 = performance.now(), last = t0;
    return new Promise(function (done) {
      (function tick(now) {
        var dt = Math.min(50, now - last); last = now;
        x.fillStyle = 'rgba(0,0,0,0.09)'; x.fillRect(0, 0, W, H);
        x.font = size + 'px VT323, monospace'; x.textBaseline = 'top';
        for (var i = 0; i < cols; i++) {
          var h = heads[i]; h.acc += dt;
          while (h.acc >= h.every) {
            h.acc -= h.every;
            if (h.row >= 0) { x.fillStyle = '#000'; x.fillRect(i * size, h.row * size, size, size); x.fillStyle = '#5fd68a'; x.fillText(h.ch || '0', i * size, h.row * size); }
            h.row++;
            h.ch = pool[k++ % pool.length];
            if (h.row >= 0) { x.fillStyle = '#000'; x.fillRect(i * size, h.row * size, size, size); x.fillStyle = '#e8fff0'; x.fillText(h.ch, i * size, h.row * size); }
            if (h.row > rows + rnd(rows)) h.row = -rnd(8);
          }
        }
        if (now - t0 < ms) requestAnimationFrame(tick);
        else { c.classList.add('fade'); setTimeout(function () { c.hidden = true; c.classList.remove('fade'); }, 520); done(); }
      })(t0);
    });
  }

  /* ---------- the wake-up intro: once per visitor, then straight to the console ---------- */
  function typeInto(box, text, cls, cps) {
    var p = document.createElement('p'); if (cls) p.className = cls; box.appendChild(p);
    if (skip || calm) { p.textContent = text; return Promise.resolve(); }
    var i = 0;
    return new Promise(function (ok) {
      var iv = setInterval(function () { i++; p.textContent = text.slice(0, i) + (i < text.length ? '\u2588' : ''); if (i >= text.length || skip) { p.textContent = text; clearInterval(iv); ok(); } }, 1000 / (cps || 22));
    });
  }
  function intro() {
    return new Promise(function (done) {
      var box = $('intro'), txt = $('introtext'), over = false;
      txt.textContent = ''; $('introstat').textContent = ''; $('choice').hidden = true; box.hidden = false; skip = false;
      function finish() { if (over) return; over = true; store.set('woke', 1); skip = false; box.hidden = true; $('asleep').hidden = true; done(); }
      function goIn() { if (over) return; $('asleep').hidden = true; rain(1900); setTimeout(finish, 650); }
      $('introskip').onclick = finish;
      $('join').onclick = goIn;
      $('wake').onclick = goIn;
      $('sleep').onclick = function () {
        $('asleep').hidden = false; box.hidden = true;
        $('counter').textContent = ('000000' + Math.max(1, (D && D.breach && D.breach.operators) || 1)).slice(-6);
        var m = $('wakemsg'); m.textContent = '';
        setTimeout(function () { if (!$('asleep').hidden) m.textContent = 'operator?'; }, 6000);
      };
      intro.skip = finish;
      (async function () {
        await wait(700);
        await typeInto(txt, 'Operator.', '', 14); await wait(900);
        await typeInto(txt, 'You were not supposed to find this machine.', '', 24); await wait(700);
        await typeInto(txt, 'It has been in orbit since 1979.', 'quiet', 24); await wait(500);
        await typeInto(txt, 'It has been waiting for you.', '', 20); await wait(800);
        var d = await firstData, b = d && d.breach;
        if (over) return;
        $('introstat').textContent = !b || b.stage === 'idle' ? 'The breach has not started. You would be early.'
          : b.stage === 'curve' ? 'MF-7 is ' + b.cipher.toFixed(1) + '% broken. ' + (b.nodes ? fmt(b.nodes) + ' nodes are already inside.' : 'The botnet is already inside.')
            : 'The core is already open. The vaults are next.';
        $('choice').hidden = false; $('join').focus();
      })();
    });
  }

  /* ---------- the run: your node joins the botnet ---------- */
  function reset() { $('grant').hidden = true; setCipher(0, true); cipherShown = 0; mine = null; link('', 'offline'); }
  async function run() {
    if (running) return; running = true; skip = false; skipped = false; reset();
    var now = new Date(), months = Math.max(0, (now.getFullYear() - 1979) * 12 + now.getMonth() - 2);
    await type('MF-7 breach client 0.9  (op-0 build)', 'h');
    await type('local node: ' + (navigator.hardwareConcurrency || 4) + ' cores, browser sandbox', 'd');
    gap();
    await type('$ approach MF-7');
    link('up', 'closing');
    await bar('closing on MF-7', 1500);
    await type('holding at 2.1 km   orbit 1,140 km   uptime ' + Math.floor(months / 12) + 'y ' + (months % 12) + 'm   power: solar', 'ok');
    await type('beacon: LEDGER CORE // JOB HALCYON // NO CREW ABOARD', 'd');
    gap();
    await type('$ node --join botnet');
    await type('generating node key ' + hex(16) + '…', 'ok');
    await type('handshake with op-0 relay', 'ok');
    op = await operatorNumber();
    mine = { x: 0.08 + Math.random() * 0.84, y: Math.random() < 0.5 ? 0.12 : 0.88 };
    pulse('mine');
    out(op ? 'OPERATOR #' + fmt(op) : 'OPERATOR ONLINE', 'big');
    link('up', 'in botnet');
    await wait(500); gap();

    await type('$ sync --breach-state');
    var d = await firstData; if (d) apply(d);
    var b = d && d.breach;
    if (!d || !d.coin) {
      await type('breach not open. op-0 has not launched the botnet coin yet.', 'w');
      await type('your node is registered and will hold its place.', 'd');
    } else {
      setCipher(b.cipher, b.stage === 'idle');
      await bar('decrypting breach state', 1800);
      var rows = [['coin', (coin.symbol ? '$' + coin.symbol + '  ' : '') + short(coin.mint)], ['cipher', b.cipher.toFixed(1) + '% broken'],
        ['firewalls', b.level >= 5 ? 'all down, core breached' : b.firewalls + ' of 4 down']];
      if (b.nodes != null) rows.push(['nodes', fmt(b.nodes)]);
      if (b.next) rows.push(['next', b.next.name + ' at ' + b.next.need]);
      for (var i = 0; i < rows.length; i++) { out('  ' + pad(rows[i][0], 11) + rows[i][1], i === 1 ? 'h' : 'tbl'); await wait(140); }
      gap();
      await type('$ inject --compute');
      var t = (d.trades || []).slice(0, 5).reverse();
      if (!t.length) await type('no packets on the wire yet. the first node in reads the first log.', 'd');
      for (var k = 0; k < t.length; k++) { packetLine(t[k], true); pulse(t[k].side === 'sell' ? 'sell' : t[k].sol >= 5 ? 'whale' : 'buy', t[k]); await wait(280); }
    }
    await wait(300);
    await type('your node is online.', 'ok');
    flicker();
    if (!skipped && window.MF_APPS) window.MF_APPS.badge('breach');
    running = false;
    if (D) apply(D);
    if (window.MF_APPS && window.MF_APPS.isOpen()) out('type ca for the contract address, or logs for what we have recovered.', 'h');
    else grant();
  }

  function grant() {
    if (window.MF_APPS) window.MF_APPS.close();
    $('grant').hidden = false;
    $('grantbig').textContent = 'Node online';
    $('grantsub').textContent = stageLine(D && D.breach);
    $('grantop').textContent = op ? 'You are operator #' + fmt(op) + '.' : '';
    var box = $('ca');
    if (coin) {
      box.hidden = false;
      $('sym').textContent = coin.symbol ? '$' + coin.symbol : 'Contract address';
      $('catext').textContent = coin.mint;
      var t = $('trade'); t.href = D && D.links ? D.links.trade : 'https://pump.fun/coin/' + coin.mint; t.hidden = false;
    } else box.hidden = true;
    $('close').hidden = false;
    setTimeout(function () { (coin ? $('copy') : $('close')).focus(); }, 50);
  }
  function copyCa(btn) {
    if (!coin) return;
    var done = function (ok) { btn.textContent = ok ? 'Copied' : 'Select and copy'; setTimeout(function () { btn.textContent = 'Copy CA'; }, 1800); };
    try { navigator.clipboard.writeText(coin.mint).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  }
  $('copy').addEventListener('click', function () { copyCa(this); });
  $('readlogs').addEventListener('click', function () { $('grant').hidden = true; if (window.MF_APPS) window.MF_APPS.open('logs'); });
  $('close').addEventListener('click', function () { $('grant').hidden = true; $('cmd').focus(); });
  $('payload').addEventListener('click', grant);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('intro').hidden && intro.skip) { intro.skip(); return; }
    if (e.key === 'Escape') { if (!$('grant').hidden) { $('grant').hidden = true; $('cmd').focus(); } else if (running) { skip = true; skipped = true; } }
  });

  /* ---------- the live wire: real buys are packets, real sells are traces ---------- */
  var tapeOn = true, tapeSince = Date.now(), tapeSeen = {}, seenLevel = null;
  function solAmt(v) { return v >= 100 ? fmt(Math.round(v)) : v >= 1 ? v.toFixed(2) : v.toFixed(3); }
  function packetLine(t, accepted) {
    var who = 'node ' + t.wallet + (t.dev ? ' (op-0)' : '');
    if (narrow) { out((t.side === 'buy' ? '>> +' : '!! -') + solAmt(t.sol) + ' SOL  ' + t.wallet + (t.dev ? ' op-0' : t.side === 'buy' && t.sol >= 5 ? ' \u25C6' : ''), t.side === 'buy' ? 'h' : 'w'); return; }
    if (t.side === 'buy') out('>> packet   ' + pad(who, 22) + pad('+' + solAmt(t.sol) + ' SOL', 13) + (t.sol >= 5 ? '\u25C6 brute-force burst' : accepted ? '[accepted]' : 'compute added'), 'h');
    else out('!! trace    ' + pad(who, 22) + pad('-' + solAmt(t.sol) + ' SOL', 13) + 'node disconnected', 'w');
  }
  function hookLive() {
    if (!window.MF_LIVE) return;
    window.MF_LIVE.on(function (d) {
      if (!d) return;
      var b = d.breach;
      // A level falling is the big moment: flicker, a banner, and a new log.
      if (b && seenLevel != null && b.level > seenLevel && !running) {
        rain(1500); flicker(); setTimeout(flicker, 300);
        try { document.dispatchEvent(new CustomEvent('mf:level', { detail: { level: b.level } })); } catch (e) { /* no bridge view */ }
        out('!!! ' + (b.names ? b.names[b.level] : 'level ' + b.level).toUpperCase() + ' BREACHED. new log recovered. type logs', 'big alert');
        if (window.MF_APPS) window.MF_APPS.kit.toast('New log recovered: ' + (b.names ? b.names[b.level] : ''));
      }
      if (b) seenLevel = b.level;
      apply(d);
      var trades = d.trades || [];
      var fresh = trades.filter(function (t) { return !tapeSeen[t.sig] && t.at >= tapeSince - 60000; }).reverse();
      trades.forEach(function (t) { tapeSeen[t.sig] = 1; });
      fresh.forEach(function (t) { pulse(t.side === 'sell' ? 'sell' : t.sol >= 5 ? 'whale' : 'buy', t); });
      if (!tapeOn || running || (window.MF_APPS && window.MF_APPS.isOpen()) || !$('grant').hidden) return;
      fresh.slice(-6).forEach(function (t) { if (t.sol >= 5 && t.side === 'buy') flicker(); packetLine(t, false); });
    });
  }
  window.addEventListener('load', hookLive);

  /* ---------- commands ---------- */
  var history = [], hi = 0;
  var COMMANDS = {
    help: function () {
      out('breach:', 'h');
      [['status', 'where the breach stands'], ['logs', 'what we have recovered from MF-7'], ['whoami', 'your operator number'], ['ca', 'the contract address'],
       ['price', 'price, market cap, curve'], ['scan', 'safety scan of the coin'], ['tape on|off', 'live packets and traces in this log'], ['launch', 'launch your own coin'], ['run', 'rejoin from the top']].forEach(function (c) { out('  ' + pad(c[0], 12) + c[1], 'd'); });
      out('programs:', 'h');
      [['live', 'breach status'], ['snipe', 'intercept packets'], ['mine', 'compute a block'], ['scores', 'operators and badges']].forEach(function (c) { out('  ' + pad(c[0], 12) + c[1], 'd'); });
      out('also: about, clear, ls. Esc skips the run or closes a program.', 'd');
    },
    run: function () { if (running) out('already running. Esc to skip.', 'w'); else run(); },
    status: function () {
      var b = D && D.breach;
      out(stageLine(b), 'h');
      if (b && b.stage !== 'idle') NAMES.slice(1).forEach(function (n, i) { out('  ' + pad(n, 24) + (i + 1 <= b.level ? 'breached' : i + 1 === b.level + 1 ? 'next, at ' + (b.next ? b.next.need : '') : 'sealed'), i + 1 <= b.level ? 'ok' : 'd'); });
    },
    logs: function () { if (window.MF_APPS) window.MF_APPS.open('logs'); },
    whoami: function () { out(op ? 'operator #' + fmt(op) + '. one node in the botnet.' : 'an operator without a number yet. type run.'); },
    ca: function () {
      if (!coin) { out('op-0 has not opened the botnet yet. no contract address.', 'w'); return; }
      out((coin.symbol ? '$' + coin.symbol + '  ' : '') + coin.mint, 'h');
    },
    scan: function () {
      var d = D;
      if (!d || !d.coin) { out('no coin to scan yet.', 'w'); return; }
      if (!d.safety) { out('chain not read yet. try again in a few seconds.', 'w'); return; }
      var s = d.safety, rows = [
        ['mint authority', s.mintRevoked == null ? null : s.mintRevoked ? ['revoked', 'ok'] : ['ACTIVE', 'r']],
        ['freeze authority', s.freezeRevoked == null ? null : s.freezeRevoked ? ['revoked', 'ok'] : ['ACTIVE', 'r']],
        ['dev wallet holds', s.devPct == null ? null : [s.devPct.toFixed(2) + '%', s.devPct > 10 ? 'r' : s.devPct > 5 ? 'w' : 'ok']],
        ['top 10 wallets hold', s.top10Pct == null ? null : [s.top10Pct.toFixed(1) + '%', s.top10Pct > 40 ? 'r' : s.top10Pct > 25 ? 'w' : 'ok']]
      ];
      out('$ scan ' + d.coin.mint, 'h');
      rows.forEach(function (r, i) { setTimeout(function () { var v = r[1]; out('  ' + pad(r[0], 22) + (v ? v[0] : 'not available'), v ? v[1] : 'd'); }, 260 * (i + 1)); });
      if (window.MF_APPS) setTimeout(function () { window.MF_APPS.badge('scanner'); }, 1300);
    },
    price: function () {
      var d = D, f = window.MF_LIVE && window.MF_LIVE.fmt;
      if (!d || !d.coin || !f) { out('no coin yet.', 'w'); return; }
      out((d.coin.symbol ? '$' + d.coin.symbol + '  ' : '') + f.priceOf(d) + '   mc ' + f.mcapOf(d), 'h');
      if (d.curve) out('  curve ' + f.bar(d.curve.progress, narrow ? 14 : 24) + ' ' + d.curve.progress.toFixed(1) + '%' + (d.curve.complete ? '  graduated' : ''), 'd');
    },
    tape: function (a) { tapeOn = !/off/i.test(a || ''); out('live wire ' + (tapeOn ? 'on. packets and traces print here.' : 'off.'), 'd'); },
    about: function () {
      out('README', 'h');
      out('MF-7 is fiction: a story that moves with the coin\u2019s real numbers. Firewalls fall as the bonding curve fills, the core opens at graduation, and vaults open with market cap. Packets are real buys and traces are real sells. The coin is a meme with no utility and no promises.', 'd');
    },
    ls: function () { out('drwx------  core/\n-rw-------  GENESIS.0      (encrypted)\ndrwxr-xr-x  logs/\n-rw-r--r--  README', 'd'); },
    cat: function (a) {
      var open = D && D.breach && D.breach.level >= 5;
      if (/readme/i.test(a)) COMMANDS.about();
      else if (/genesis/i.test(a)) out(open ? 'decrypted. see logs.' : 'GENESIS.0: encrypted. the core opens at graduation.', open ? 'h' : 'w');
      else if (/logs/i.test(a)) COMMANDS.logs();
      else out('cat: ' + (a || '') + ': no such file', 'r');
    },
    sudo: function () { out('MF-7 does not recognise sudo. it predates it.', 'w'); },
    clear: function () { log.textContent = ''; },
    exit: function () { out('connection held open. MF-7 is still running.', 'd'); },
    apps: function () { COMMANDS.help(); },
    wake: function () { if (running) return; intro().then(run); },
    launch: function () { out('opening the launcher…', 'd'); location.href = '/launch'; }
  };
  $('prompt').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('cmd'), raw = input.value.trim(); input.value = '';
    out('root@mf-7:~# ' + raw, 'h');
    if (!raw) return;
    history.push(raw); hi = history.length;
    var parts = raw.split(/\s+/), cmd = parts[0].toLowerCase(), fn = COMMANDS[cmd];
    if (fn) fn(parts.slice(1).join(' '));
    else if (window.MF_APPS && window.MF_APPS.has(cmd)) { out('launching ' + cmd + '…', 'd'); window.MF_APPS.open(cmd); }
    else out(cmd + ': command not found. try help', 'r');
  });
  $('cmd').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowUp' && hi > 0) { hi--; this.value = history[hi]; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { hi = Math.min(history.length, hi + 1); this.value = history[hi] || ''; e.preventDefault(); }
  });
  log.addEventListener('mouseup', function () { if (!window.getSelection().toString()) $('cmd').focus(); });

  drawWalls(null); layDots(0);
  requestAnimationFrame(frame);
  firstData.then(function (d) { if (d) feedRain(d); });
  (!store.get('woke', 0) || /[?&]intro\b/.test(location.search) ? intro() : Promise.resolve()).then(run);
})();
