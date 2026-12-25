// The scripted "breach". Everything here is made up: random addresses, random keys, a toy curve over F_97.
// No network call is made except /api/state, which says which coin to show at the end.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var narrow = window.matchMedia && window.matchMedia('(max-width: 860px)').matches;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var running = false, skip = false, skipped = false, coin = null, cluster = 'devnet', venue = null, started = Date.now();

  /* ---------- helpers ---------- */
  var HEX = '0123456789abcdef', B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s[rnd(s.length)]; return o; }
  function hex(n) { return pick(HEX, n); }
  function addr() { return pick(B58, 44); }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, skip ? 0 : calm ? Math.min(ms, 120) : ms); }); }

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
  // Typed out a few characters per frame, the way a terminal draws a fast stream.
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
  // A progress bar redrawn in place. Lurches, as real ones do.
  function bar(label, ms, cls) {
    var p = add(cls), w = narrow ? 14 : 28, t0 = performance.now();
    return new Promise(function (ok) {
      (function tick(now) {
        var f = skip || calm ? 1 : Math.min(1, (now - t0) / ms);
        var shown = f < 1 ? Math.min(f, Math.pow(f, 1.4) + Math.sin(f * 17) * 0.02) : 1;
        var n = Math.round(shown * w);
        p.textContent = pad(label, narrow ? 0 : 30) + (narrow ? '\n' : '') + '[' + Array(n + 1).join('#') + Array(w - n + 1).join('.') + '] ' + pad(Math.round(shown * 100) + '%', 4);
        log.scrollTop = log.scrollHeight;
        if (f < 1) requestAnimationFrame(tick); else ok(p);
      })(t0);
    });
  }
  function link(state, txt) { var l = $('link'); l.className = 'link ' + state; $('linktxt').textContent = txt; }
  function flicker() { if (calm) return; var c = $('crt'); c.classList.remove('flick'); void c.offsetWidth; c.classList.add('flick'); }

  /* ---------- the curve: y^2 = x^3 + 7 over F_97 ---------- */
  var P = 97, pts = [];
  for (var x = 0; x < P; x++) for (var y = 0; y < P; y++) if ((y * y) % P === (x * x * x + 7) % P) pts.push([x, y]);
  function inv(a) { a = ((a % P) + P) % P; var r = 1, e = P - 2; while (e) { if (e & 1) r = (r * a) % P; a = (a * a) % P; e >>= 1; } return r; }
  function addPt(a, b) {
    if (!a) return b; if (!b) return a;
    if (a[0] === b[0] && (a[1] + b[1]) % P === 0) return null;
    var l = a[0] === b[0] ? (3 * a[0] * a[0] * inv(2 * a[1])) % P : (((b[1] - a[1]) % P + P) * inv(b[0] - a[0])) % P;
    var x3 = ((l * l - a[0] - b[0]) % P + 2 * P) % P;
    return [x3, ((l * (a[0] - x3) - a[1]) % P + 2 * P) % P];
  }
  var G = pts[7], cur = null, k = 0, trail = [], curveOn = false;
  var cv = $('curve'), cx = cv.getContext('2d');
  function drawCurve() {
    var W = cv.width, m = 14, s = (W - 2 * m) / (P - 1);
    var X = function (v) { return m + v * s; }, Y = function (v) { return W - m - v * s; };
    cx.fillStyle = '#010d05'; cx.fillRect(0, 0, W, W);
    cx.strokeStyle = '#0c2f19'; cx.lineWidth = 1;
    for (var g = 0; g <= P; g += 16) { cx.beginPath(); cx.moveTo(X(g), m); cx.lineTo(X(g), W - m); cx.moveTo(m, Y(g)); cx.lineTo(W - m, Y(g)); cx.stroke(); }
    cx.fillStyle = '#2f8a52';
    pts.forEach(function (p) { cx.fillRect(X(p[0]) - 1.5, Y(p[1]) - 1.5, 3, 3); });
    if (trail.length > 1) {
      for (var i = 1; i < trail.length; i++) {
        var a = trail[i - 1], b = trail[i], f = i / trail.length;
        cx.strokeStyle = 'rgba(125,255,166,' + (0.08 + f * 0.6) + ')'; cx.lineWidth = 1 + f;
        cx.beginPath(); cx.moveTo(X(a[0]), Y(a[1])); cx.lineTo(X(b[0]), Y(b[1])); cx.stroke();
      }
    }
    if (cur) {
      cx.shadowColor = '#7dffa6'; cx.shadowBlur = 14; cx.fillStyle = '#d4ffe0';
      cx.fillRect(X(cur[0]) - 4, Y(cur[1]) - 4, 8, 8); cx.shadowBlur = 0;
    }
    cx.fillStyle = '#ffb347'; cx.fillRect(X(G[0]) - 3, Y(G[1]) - 3, 6, 6);
  }
  function stepCurve() {
    cur = addPt(cur, G); k++;
    if (!cur) { trail = []; $('pt').textContent = 'P = O (wrapped)'; }
    else { trail.push(cur); if (trail.length > 14) trail.shift(); $('pt').textContent = 'P = (' + cur[0] + ', ' + cur[1] + ')'; }
    $('kval').textContent = 'k = ' + k;
    drawCurve();
  }

  /* ---------- the qubit register ---------- */
  var qv = $('qubits'), qx = qv.getContext('2d'), QC = 48, QR = 12, cells = [], allocated = 0, qTarget = 0, qMode = 'idle';
  for (var i = 0; i < QC * QR; i++) cells.push(Math.random());
  function drawQubits() {
    var cw = qv.width / QC, ch = qv.height / QR, on = Math.round(QC * QR * allocated / 1440);
    qx.fillStyle = '#010d05'; qx.fillRect(0, 0, qv.width, qv.height);
    for (var i = 0; i < cells.length; i++) {
      var c = i % QC, r = Math.floor(i / QC), lit = i < on;
      if (lit && !calm && qMode !== 'idle') cells[i] = Math.max(0, Math.min(1, cells[i] + (Math.random() - 0.5) * (qMode === 'hot' ? 0.6 : 0.25)));
      var v = lit ? 0.25 + cells[i] * 0.75 : 0.08;
      qx.fillStyle = lit ? 'rgba(125,255,166,' + v + ')' : 'rgba(47,138,82,' + v + ')';
      qx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
    }
  }

  /* ---------- the key ---------- */
  var keyEl = $('key'), keyChars = [], keyTrue = '', locked = 0;
  function newKey() {
    keyTrue = hex(64); locked = 0; keyEl.textContent = ''; keyChars = [];
    for (var i = 0; i < 64; i++) { var s = document.createElement('span'); s.textContent = '·'; keyEl.appendChild(s); keyChars.push(s); }
    $('kbits').textContent = '0 / 256 bits';
  }
  var keySpin = false;
  function drawKey() {
    if (!keySpin) return;
    for (var i = locked; i < 64; i++) { keyChars[i].className = 'spin'; keyChars[i].textContent = HEX[rnd(16)]; }
  }
  function lockKey(n) {
    for (; locked < Math.min(64, n); locked++) { keyChars[locked].className = 'lock'; keyChars[locked].textContent = keyTrue[locked]; }
    $('kbits').textContent = (locked * 4) + ' / 256 bits';
  }

  /* ---------- one animation loop for all three instruments ---------- */
  var last = 0, curveEvery = 260;
  function frame(now) {
    if (now - last > 70) {
      last = now;
      if (qTarget > allocated) { allocated = Math.min(qTarget, allocated + Math.max(4, (qTarget - allocated) * 0.08)); $('qalloc').textContent = Math.round(allocated).toLocaleString() + ' / 1,440 allocated'; }
      drawQubits(); drawKey();
      if (qMode !== 'idle') $('coh').textContent = 'fidelity ' + (99.2 + Math.random() * 0.7).toFixed(2) + '%';
    }
    if (curveOn && now - (frame.c || 0) > curveEvery) { frame.c = now; stepCurve(); }
    var s = Math.floor((Date.now() - started) / 1000);
    $('clock').textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (n) { return n < 10 ? '0' + n : n; }).join(':');
    requestAnimationFrame(frame);
  }

  /* ---------- the run ---------- */
  function reset() {
    $('grant').hidden = true; trail = []; cur = null; k = 0; curveOn = false; allocated = 0; qTarget = 0; qMode = 'idle';
    $('kval').textContent = 'k = 0'; $('pt').textContent = 'P = O'; $('qalloc').textContent = '0 / 1,440 allocated'; $('coh').textContent = 'fidelity –';
    newKey(); keySpin = false; drawCurve(); drawQubits(); link('', 'offline');
  }
  async function run() {
    if (running) return; running = true; skip = false; skipped = false; reset();
    var target = addr(), relay = '203.0.113.' + (10 + rnd(240)), port = 4000 + rnd(900);
    $('target').textContent = 'target ' + target.slice(0, 4) + '…' + target.slice(-4);

    await type('MF/OS 9.4.1 (tty3)  build 2612.24', 'h');
    await type('cold boot: memory 65536K ok, 4 cores, 1 tube', 'd');
    await type('loading modules: qnet  surface_code  shor_kit  ecdlp  lattice_probe', 'd');
    await wait(300); gap();

    await type('$ uplink --relay ' + relay + ':' + port + ' --stealth');
    link('up', 'dialing'); await wait(500);
    await type('resolving relay chain: 3 hops', 'ok');
    await type('tls 1.3 handshake, x25519 + ml-kem-768', 'ok');
    await type('session downgraded to classical x25519 (relay misconfigured)', 'w');
    link('up', 'linked');
    await type('mainframe banner: LEDGER CORE // AUTHORIZED OPERATORS ONLY', 'd');
    await wait(400); gap();

    await type('$ enum --signature-schemes');
    await wait(300);
    var c1 = narrow ? 10 : 22, c2 = narrow ? 10 : 14, c3 = narrow ? 0 : 12;
    out(pad('scheme', c1) + pad('curve', c2) + (narrow ? '' : pad('keys seen', c3)) + 'status', 'd');
    var rows = [['ecdsa', 'secp256k1', 'r'], ['eddsa', 'ed25519', 'r'], ['ecdsa', 'p-256', 'r'], ['ml-dsa-65', 'lattice', ''], ['slh-dsa', 'hash', '']];
    for (var r = 0; r < rows.length; r++) {
      var bad = rows[r][2] === 'r';
      out(pad(rows[r][0], c1) + pad(rows[r][1], c2) + (narrow ? '' : pad((40000 + rnd(900000)).toLocaleString(), c3)) + (bad ? 'exposed' : narrow ? 'pq, skip' : 'post-quantum, skip'), bad ? 'tbl' : 'd');
      await wait(160);
    }
    await type('3 elliptic curve schemes accept a short discrete log attack', 'w');
    await type('picking target with exposed public key: ' + target, 'h');
    await wait(400); gap();

    await type('$ qalloc --logical 1440 --code surface --distance 27');
    qMode = 'warm'; qTarget = 1440;
    await bar('allocating logical qubits', 3800);
    await type('physical qubits bound: 487,296 across 6 cryostats', 'ok');
    await bar('magic state distillation', 2600);
    await type('error rate per round 1.1e-15, within budget', 'ok');
    await wait(300); gap();

    await type('$ shor --ecdlp --curve secp256k1 --pubkey ' + target.slice(0, 12) + '…');
    curveOn = true; curveEvery = 240; qMode = 'hot'; link('hot', 'exploit running');
    await type('building controlled point addition circuit: 2^20 Toffoli per add', 'd');
    for (var q = 1; q <= 4; q++) {
      await bar('quantum fourier transform ' + q + '/4', 1700 + rnd(900));
      if (q === 2) { await type('phase estimate drifted 0.003 rad, re-running window', 'w'); flicker(); }
    }
    curveEvery = 90;
    await type('measured period r, continued fractions converge', 'ok');
    gap();

    await type('$ recover --priv --verify');
    keySpin = true;
    for (var b = 8; b <= 64; b += 8) {
      await wait(650 + rnd(500));
      lockKey(b);
      out('  bits ' + pad((b - 8) * 4 + '-' + (b * 4 - 1), 9) + keyTrue.slice(b - 8, b), 'd');
      if (b === 40) { await type('  checksum mismatch on word 5, recomputing', 'r'); flicker(); await wait(500); }
    }
    keySpin = false; curveOn = false; qMode = 'warm';
    await type('derived public key matches target', 'ok');
    await type('test signature over 32 zero bytes: valid', 'ok');
    await wait(500); flicker(); link('up', 'root');
    out('ACCESS GRANTED', 'big');
    await wait(900);
    if (!skipped && window.MF_APPS) window.MF_APPS.badge('breach');
    running = false;
    if (window.MF_APPS && window.MF_APPS.isOpen()) out('payload staged. press ' + $('payload').textContent + ' in the dock, or type ca.', 'h');
    else grant();
  }

  function grant() {
    if (window.MF_APPS) window.MF_APPS.close();
    $('grant').hidden = false;
    $('grantbig').textContent = 'Access granted';
    $('grantsub').textContent = 'Root shell open on mf-7. Payload staged.';
    showCoin();
    $('close').hidden = false;
    var b = coin ? $('copy') : $('close'); setTimeout(function () { b.focus(); }, 50);
  }
  function showCoin() {
    var box = $('ca');
    if (!coin) { box.hidden = true; return; }
    box.hidden = false;
    $('sym').textContent = coin.symbol ? '$' + coin.symbol : 'Contract address';
    $('catext').textContent = coin.mint;
    var t = $('trade');
    t.href = cluster !== 'mainnet' ? 'https://explorer.solana.com/address/' + coin.mint + '?cluster=devnet' : venue === 'pump' ? 'https://pump.fun/coin/' + coin.mint : 'https://dexscreener.com/solana/' + coin.mint;
    t.textContent = cluster !== 'mainnet' ? 'Open on Explorer (devnet)' : venue === 'pump' ? 'Open on pump.fun' : 'Open chart';
    t.hidden = false;
  }
  function copyCa(btn) {
    if (!coin) return;
    var done = function (ok) { btn.textContent = ok ? 'Copied' : 'Select and copy'; setTimeout(function () { btn.textContent = 'Copy CA'; }, 1800); };
    try { navigator.clipboard.writeText(coin.mint).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  }
  $('copy').addEventListener('click', function () { copyCa(this); });
  $('again').addEventListener('click', function () { $('grant').hidden = true; out(''); run(); });
  $('close').addEventListener('click', function () { $('grant').hidden = true; $('cmd').focus(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (!$('grant').hidden) { $('grant').hidden = true; $('cmd').focus(); } else if (running) { skip = true; skipped = true; } }
  });

  /* ---------- live trade tape: real buys and sells print in the log once the breach is done ---------- */
  var tapeOn = true, tapeSince = Date.now(), tapeSeen = {};
  function hookTape() {
    if (!window.MF_LIVE) return;
    window.MF_LIVE.on(function (d) {
      if (!d || !d.trades) return;
      var fresh = d.trades.filter(function (t) { return !tapeSeen[t.sig] && t.at >= tapeSince - 60000; }).reverse();
      d.trades.forEach(function (t) { tapeSeen[t.sig] = 1; });
      if (!tapeOn || running || (window.MF_APPS && window.MF_APPS.isOpen()) || !$('grant').hidden) return;
      fresh.slice(-6).forEach(function (t) {
        var tag = t.dev ? '  DEV' : t.sol >= 5 ? '  \u25C6 whale' : '';
        out('>> intercepted  ' + pad(t.side === 'buy' ? 'BUY' : 'SELL', 5) + pad(window.MF_LIVE.fmt.solAmt(t.sol) + ' SOL', 12) + t.wallet + tag, t.dev ? 'r' : t.side === 'buy' ? 'h' : 'w');
      });
    });
  }
  window.addEventListener('load', hookTape);

  /* ---------- commands ---------- */
  var history = [], hi = 0;
  var COMMANDS = {
    help: function () {
      out('commands:', 'h');
      [['run', 'run the breach again'], ['ca', 'print the contract address'], ['whoami', 'who you are on this box'], ['ls', 'list files'],
       ['status', 'link and register status'], ['about', 'what this page is'], ['clear', 'clear the screen']].forEach(function (c) { out('  ' + pad(c[0], 10) + c[1], 'd'); });
      out('programs:', 'h');
      out('coin:', 'h');
      [['price', 'price, market cap and bonding curve'], ['scan', 'safety scan of the coin'], ['tape on|off', 'print live buys and sells here']].forEach(function (c) { out('  ' + pad(c[0], 12) + c[1], 'd'); });
      [['live', 'the live coin view'], ['hands', 'diamond hands'], ['crack', 'crack a wallet\'s password'], ['mine', 'mine a block with real SHA-256'], ['snipe', 'snipe the mempool (arcade)'], ['curve', 'curve lab'], ['keyspace', 'how big 2^256 is'], ['scores', 'leaderboards and badges']].forEach(function (c) { out('  ' + pad(c[0], 10) + c[1], 'd'); });
      out('Esc skips the animation or closes a program.', 'd');
    },
    run: function () { if (running) out('already running. Esc to skip.', 'w'); else run(); },
    hack: function () { COMMANDS.run(); },
    ca: function () {
      if (!coin) { out('no payload staged yet.', 'w'); return; }
      out((coin.symbol ? '$' + coin.symbol + '  ' : '') + coin.mint, 'h');
    },
    whoami: function () { out('root'); },
    ls: function () { out('drwx------  ledger/\n-rw-------  keys.enc\n-rw-r--r--  README\n-rwxr-xr-x  shor_kit', 'd'); },
    cat: function (a) {
      if (/readme/i.test(a)) COMMANDS.about();
      else if (/keys/i.test(a)) out('keys.enc: ' + hex(48) + '…', 'd');
      else out('cat: ' + (a || '') + ': no such file', 'r');
    },
    status: function () {
      out('link: ' + $('linktxt').textContent + '   qubits: ' + Math.round(allocated) + '/1440   key bits: ' + locked * 4 + '/256', 'd');
    },
    about: function () {
      out('README', 'h');
      out('MF/OS is a fictional system and this is a scripted animation.', 'd');
    },
    scan: function () {
      var d = window.MF_LIVE && window.MF_LIVE.data();
      if (!d || !d.coin) { out('no coin to scan yet.', 'w'); return; }
      if (!d.safety) { out('chain not read yet. try again in a few seconds.', 'w'); return; }
      var s = d.safety, rows = [
        ['mint authority', s.mintRevoked == null ? null : s.mintRevoked ? ['revoked', 'ok'] : ['ACTIVE', 'r']],
        ['freeze authority', s.freezeRevoked == null ? null : s.freezeRevoked ? ['revoked', 'ok'] : ['ACTIVE', 'r']],
        ['dev wallet holds', s.devPct == null ? null : [s.devPct.toFixed(2) + '%', s.devPct > 10 ? 'r' : s.devPct > 5 ? 'w' : 'ok']],
        ['top 10 wallets hold', s.top10Pct == null ? null : [s.top10Pct.toFixed(1) + '%', s.top10Pct > 40 ? 'r' : s.top10Pct > 25 ? 'w' : 'ok']]
      ];
      out('$ scan ' + d.coin.mint, 'h');
      rows.forEach(function (r, i) { setTimeout(function () { var v = r[1]; out('  ' + pad(r[0], 22) + (v ? v[0] : 'not available'), v ? (v[1] === 'ok' ? 'ok' : v[1]) : 'd'); }, 260 * (i + 1)); });
      if (window.MF_APPS) setTimeout(function () { window.MF_APPS.badge('scanner'); }, 1300);
    },
    price: function () {
      var d = window.MF_LIVE && window.MF_LIVE.data(), f = window.MF_LIVE && window.MF_LIVE.fmt;
      if (!d || !d.coin) { out('no coin yet.', 'w'); return; }
      out((d.coin.symbol ? '$' + d.coin.symbol + '  ' : '') + f.priceOf(d) + '   mc ' + f.mcapOf(d), 'h');
      if (d.curve) out('  curve ' + f.bar(d.curve.progress, narrow ? 14 : 24) + ' ' + d.curve.progress.toFixed(1) + '%' + (d.curve.complete ? '  graduated' : ''), 'd');
    },
    tape: function (a) {
      tapeOn = !/off/i.test(a || '');
      out('trade tape ' + (tapeOn ? 'on. new buys and sells print here.' : 'off.'), 'd');
    },
    sudo: function () { out('already root.', 'd'); },
    clear: function () { log.textContent = ''; },
    apps: function () { COMMANDS.help(); },
    exit: function () { out('connection held open.', 'd'); },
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
  // Clicking anywhere on the terminal focuses the prompt, as on a real tty.
  log.addEventListener('mouseup', function () { if (!window.getSelection().toString()) $('cmd').focus(); });

  fetch('/api/state').then(function (r) { return r.json(); }).then(function (j) {
    cluster = j.cluster; venue = j.venue;
    if (j.coin && j.coin.mint) {
      coin = j.coin;
      var pb = $('payload'); pb.textContent = coin.symbol ? '$' + coin.symbol : 'payload'; pb.hidden = false;
      pb.addEventListener('click', grant);
    }
  }).catch(function () {});

  reset();
  requestAnimationFrame(frame);
  run();
})();
