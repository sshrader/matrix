// The dock programs: crack a firewall, compute a block, intercept packets, curve lab, keyspace, operators.
// Everything is local and made up except the SHA-256 in the miner and the curve arithmetic, which are real.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(label, cls, fn) { var b = el('button', cls || '', label); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pick(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s[rnd(s.length)]; return o; }
  var B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', HEX = '0123456789abcdef';
  function fmt(n, d) { return Number(n).toLocaleString(undefined, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('mf:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mf:' + k, JSON.stringify(v)); } catch (e) { /* storage is a convenience */ } }
  };
  // A canvas drawn at the screen's pixel density, sized by CSS width.
  function hiDpi(cv, w, h) { var r = window.devicePixelRatio || 1; cv.width = Math.round(w * r); cv.height = Math.round(h * r); var x = cv.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); return x; }

  /* ---------- toasts and badges ---------- */
  function toast(t) { var d = el('div', 'toast', t); $('toasts').appendChild(d); setTimeout(function () { d.remove(); }, 4200); }
  var BADGES = [
    ['breach', 'Joined the botnet', 'Watch your node join, start to finish'],
    ['crack', 'Firewall cracked', 'Crack any firewall'],
    ['crack9', 'Deep crack', 'Crack a hard firewall'],
    ['oneshot', 'Lucky guess', 'Crack a firewall on the first try'],
    ['miner', 'Block computed', 'Compute a block'],
    ['miner6', 'Serious hashpower', 'Compute a block at difficulty 6 or more'],
    ['chain', 'Chain of five', 'Compute five blocks on your node\'s chain'],
    ['sniper', 'Packet sniffer', 'Score 25,000 intercepting packets'],
    ['dlog', 'Discrete log', 'Find k in curve lab without brute force'],
    ['vast', 'Too big to guess', 'Max out the attacker in keyspace'],
    ['hands10', 'Ghost in the wire', 'Disconnect at 10x or more holding the connection'],
    ['rugged', 'Traced', 'Get traced while holding the connection'],
    ['scanner', 'Did your research', 'Run the safety scan on the coin'],
    ['reader', 'Read the logs', 'Open every log recovered so far']
  ];
  function badge(id) {
    var got = store.get('badges', {});
    if (got[id]) return;
    got[id] = Date.now(); store.set('badges', got);
    var b = BADGES.filter(function (x) { return x[0] === id; })[0];
    if (b) toast('Badge unlocked: ' + b[1]);
  }

  /* ---------- scores ---------- */
  function scoreForm(box, game, points) {
    var f = el('form', 'scoreform'), inp = el('input'), msg = el('span', 'd');
    inp.type = 'text'; inp.maxLength = 12; inp.placeholder = 'handle'; inp.value = store.get('handle', ''); inp.setAttribute('aria-label', 'Your handle');
    var go = btn('Post score'); go.type = 'submit';
    f.appendChild(inp); f.appendChild(go); f.appendChild(msg);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = inp.value.trim();
      if (!/^[A-Za-z0-9_-]{2,12}$/.test(name)) { msg.textContent = 'Handle: 2 to 12 letters, digits, - or _.'; return; }
      go.disabled = true; msg.textContent = 'Posting…';
      fetch('/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: game, name: name, score: points }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (r) {
          if (!r.ok) { go.disabled = false; msg.textContent = r.j.error || 'Could not post.'; return; }
          store.set('handle', name); inp.disabled = true;
          msg.textContent = r.j.rank ? 'Posted. You are #' + r.j.rank + ' on the board.' : 'Posted. Not in the top 50 yet.';
        }, function () { go.disabled = false; msg.textContent = 'The server did not answer.'; });
    });
    box.appendChild(f);
    return f;
  }

  // Share buttons for a result: a link whose preview image shows the score.
  function shareRow(box, game, value, text) {
    var row = el('div', 'row share');
    var who = function () {
      var f = box.querySelector('.scoreform input'), v = f && f.value.trim();
      return /^[A-Za-z0-9_-]{2,12}$/.test(v || '') ? v : store.get('handle', '') || 'anon';
    };
    var url = function () { return location.origin + '/s/' + game + '/' + Math.round(value) + '/' + encodeURIComponent(who()); };
    var sym = function () { var d = window.MF_LIVE && window.MF_LIVE.data(); return d && d.coin && d.coin.symbol ? ' $' + d.coin.symbol : ' on MF-7'; };
    row.appendChild(btn('Share on X', 'sm', function () { window.open('https://x.com/intent/post?text=' + encodeURIComponent(text + sym()) + '&url=' + encodeURIComponent(url()), '_blank', 'noopener'); }));
    var cp = btn('Copy link', 'ghost sm', function () { try { navigator.clipboard.writeText(url()).then(function () { cp.textContent = 'Copied'; }); } catch (e) { cp.textContent = url(); } });
    row.appendChild(cp);
    box.appendChild(row);
  }

  /* ---------- window manager ---------- */
  var APPS = {}, current = null, cleanup = null;
  function open(name) {
    var a = APPS[name];
    if (!a) return false;
    close();
    $('wintitle').textContent = a.title; $('winsub').textContent = a.sub;
    var body = $('winbody'); body.textContent = ''; body.className = 'winbody app-' + name; body.scrollTop = 0;
    // On a phone the window is fixed to the screen, just under the dock, so the dock stays usable.
    if (window.matchMedia('(max-width: 860px)').matches) { window.scrollTo(0, 0); document.documentElement.style.setProperty('--wintop', document.querySelector('.dock').getBoundingClientRect().bottom + 'px'); }
    $('win').hidden = false; current = name; markDock();
    cleanup = a.run(body) || null;
    return true;
  }
  function close() {
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
    cleanup = null; current = null; $('win').hidden = true; $('winbody').textContent = ''; markDock();
  }
  function markDock() { [].forEach.call(document.querySelectorAll('.dock [data-app]'), function (b) { var on = b.dataset.app === current; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
  [].forEach.call(document.querySelectorAll('.dock [data-app]'), function (b) { b.addEventListener('click', function () { if (current === b.dataset.app) close(); else open(b.dataset.app); }); });
  $('winclose').addEventListener('click', function () { close(); $('cmd').focus(); });
  // Esc closes a program before the terminal sees it.
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && current) { e.stopPropagation(); close(); $('cmd').focus(); } }, true);

  /* =====================================================================
     crack a firewall: a memory-dump password hack
     ===================================================================== */
  var WORDS = ('BLOCK CHAIN TOKEN NONCE ASSET MINER STAKE SHARD PROOF VAULT WHALE ORDER CURVE PRIME FIELD CACHE NODES RELAY QUBIT PHASE SPEND TRADE SWAPS BURNS MINTS FORKS PAIRS LOGIC CRYPT ' +
    'BITCOIN LEDGERS WALLETS ORACLES SATOSHI MINTING STAKING HASHING SIGNERS BRIDGES ROLLUPS FAUCETS MEMPOOL GENESIS ADDRESS PRIVATE QUANTUM LATTICE ENTROPY CIPHERS KEYPAIR SHARDED BLOCKED ' +
    'SIGNATURE BLOCKHASH VALIDATOR LIQUIDITY MULTISIGS EXCHANGES ALGORITHM CHECKSUMS CONSENSUS RECOVERED ENCRYPTED DECRYPTED CUSTODIAN TIMESTAMP KEYSTORES COLDSTORE BACKDOORS MAINFRAME EXPLOITED INJECTION PROTOCOLS OVERFLOWS').split(' ');
  var LEVELS = { easy: { len: 5, words: 13, base: 1000, label: 'easy' }, medium: { len: 7, words: 12, base: 2500, label: 'medium' }, hard: { len: 9, words: 11, base: 5000, label: 'hard' } };
  var JUNK = '!@#$%^&*-_=+|\\;:\'",./?~`', PAIRS = ['()', '[]', '{}', '<>'], ROWS = 16, COLS = 12, TOTAL = ROWS * COLS * 2;
  function likeness(a, b) { var n = 0; for (var i = 0; i < a.length; i++) if (a[i] === b[i]) n++; return n; }

  APPS.crack = {
    title: 'crack a firewall', sub: 'One of MF-7\'s firewall nodes. Find its password in the memory dump. Wrong guesses show how many letters are in the right place.',
    run: function (body) {
      var level = store.get('crackLevel', 'easy'), timers = [], P = null;
      var wrap = el('div', 'ck');
      var head = el('div', 'ck-head'), seg = el('div', 'seg');
      Object.keys(LEVELS).forEach(function (k) { var b = btn(LEVELS[k].label, 'ghost sm', function () { level = k; store.set('crackLevel', k); build(); }); b.dataset.k = k; seg.appendChild(b); });
      seg.appendChild(btn('New node', 'ghost sm', function () { build(); }));
      head.appendChild(seg);
      var info = el('div', 'ck-info'); head.appendChild(info);
      var grid = el('div', 'ck-grid'), dump = el('div', 'dump'), side = el('div', 'ck-side'), log = el('div', 'cklog');
      var form = el('form', 'ck-form'), inp = el('input'); inp.type = 'text'; inp.placeholder = 'or type a word'; inp.setAttribute('aria-label', 'Type a password guess'); inp.autocomplete = 'off'; inp.spellcheck = false;
      form.appendChild(inp); form.appendChild(btn('Try', 'sm')); form.lastChild.type = 'submit';
      side.appendChild(log); side.appendChild(form);
      grid.appendChild(dump); grid.appendChild(side);
      wrap.appendChild(head); wrap.appendChild(grid); body.appendChild(wrap);
      var result = el('div', 'ck-result'); result.hidden = true; wrap.appendChild(result);

      function say(t, cls) { var p = el('p', cls || '', t); log.appendChild(p); while (log.childNodes.length > 60) log.removeChild(log.firstChild); log.scrollTop = log.scrollHeight; }
      function drawInfo() {
        info.textContent = '';
        info.appendChild(el('p', 'h', 'MF-7 firewall node, lock v3.2'));
        info.appendChild(el('p', null, 'Node  ' + P.target));
        info.appendChild(el('p', null, 'Data  ' + fmt(P.balance, 0) + ' MB of HALCYON records'));
        var t = el('p', null, 'Attempts left  '), boxes = el('span', 'tries');
        boxes.textContent = Array(P.tries + 1).join('\u25A0 ') + Array(5 - P.tries).join('\u25A1 ');
        t.appendChild(boxes); info.appendChild(t);
        [].forEach.call(seg.children, function (b) { if (b.dataset.k) b.classList.toggle('on', b.dataset.k === level); });
      }

      function build() {
        timers.forEach(clearTimeout); timers = [];
        var L = LEVELS[level], pool = shuffle(WORDS.filter(function (w) { return w.length === L.len; }));
        var pw = pool.pop();
        pool.sort(function (x, y) { return likeness(y, pw) - likeness(x, pw); });
        var words = [pw].concat(pool.slice(0, 5), shuffle(pool.slice(5)).slice(0, L.words - 6));
        var chars = [], toks = [], tokens = [];
        for (var i = 0; i < TOTAL; i++) { chars.push(JUNK[rnd(JUNK.length)]); toks.push(-1); }
        var free = function (s, n) { for (var j = Math.max(0, s - 1); j <= Math.min(TOTAL - 1, s + n); j++) if (toks[j] !== -1) return false; return true; };
        words.forEach(function (w) {
          for (var tries = 0; tries < 400; tries++) {
            var s = rnd(TOTAL - w.length);
            if (!free(s, w.length)) continue;
            var id = tokens.length; tokens.push({ type: 'word', word: w, start: s, len: w.length });
            for (var j = 0; j < w.length; j++) { chars[s + j] = w[j]; toks[s + j] = id; }
            return;
          }
        });
        // Bracket pairs on one row: each removes a wrong word or gives the attempts back.
        for (var b = 0, tries2 = 0; b < 5 && tries2 < 300; tries2++) {
          var n = 2 + rnd(4), r = rnd(ROWS * 2), c = rnd(COLS - n + 1), s2 = r * COLS + c, ok = true;
          for (var j2 = s2; j2 < s2 + n; j2++) if (toks[j2] !== -1) ok = false;
          if (!ok) continue;
          var pr = PAIRS[rnd(4)], id2 = tokens.length; tokens.push({ type: 'br', start: s2, len: n });
          chars[s2] = pr[0]; chars[s2 + n - 1] = pr[1];
          for (j2 = s2; j2 < s2 + n; j2++) toks[j2] = id2;
          b++;
        }
        P = { pw: pw, chars: chars, toks: toks, tokens: tokens, tries: 4, guesses: 0, locked: false, done: false, t0: Date.now(),
          target: pick(B58, 44), balance: 800 + Math.random() * 9000, spans: [] };
        render(); log.textContent = ''; result.hidden = true; grid.hidden = false;
        say('> connected to ' + P.target.slice(0, 6) + '…' + P.target.slice(-4), 'd');
        say('> ' + words.length + ' candidate passwords in memory', 'd');
        drawInfo(); inp.value = '';
      }
      function render() {
        dump.textContent = ''; P.spans = [];
        var base = 0xF4A0 + rnd(0x400) * 4;
        for (var col = 0; col < 2; col++) {
          var cdiv = el('div', 'col');
          for (var row = 0; row < ROWS; row++) {
            var ri = col * ROWS + row, line = el('div');
            line.appendChild(el('span', 'ad', '0x' + (base + ri * COLS).toString(16).toUpperCase()));
            for (var k = 0; k < COLS; k++) {
              var i = ri * COLS + k, s = el('span', 'c', P.chars[i]); s.dataset.i = i;
              P.spans[i] = s; line.appendChild(s);
            }
            cdiv.appendChild(line);
          }
          dump.appendChild(cdiv);
        }
      }
      var lit = [];
      function hover(i) {
        lit.forEach(function (s) { s.classList.remove('hl'); }); lit = [];
        if (i == null || !P || P.locked || P.done) return;
        var t = P.toks[i];
        if (t >= 0) { var tk = P.tokens[t]; for (var j = tk.start; j < tk.start + tk.len; j++) lit.push(P.spans[j]); }
        else lit.push(P.spans[i]);
        lit.forEach(function (s) { s.classList.add('hl'); });
      }
      dump.addEventListener('mouseover', function (e) { var s = e.target.closest('.c'); hover(s ? +s.dataset.i : null); });
      dump.addEventListener('mouseleave', function () { hover(null); });
      dump.addEventListener('click', function (e) {
        var s = e.target.closest('.c'); if (!s || !P || P.locked || P.done) return;
        var t = P.toks[+s.dataset.i];
        if (t < 0) { say('> ' + s.textContent, 'd'); say('> Error', 'd'); return; }
        var tk = P.tokens[t];
        if (tk.type === 'word') guess(tk.word); else bracket(tk, t);
      });
      form.addEventListener('submit', function (e) {
        e.preventDefault(); if (!P || P.locked || P.done) return;
        var w = inp.value.trim().toUpperCase(); inp.value = '';
        if (!w) return;
        var exists = P.tokens.some(function (t) { return t.type === 'word' && t.word === w; });
        if (!exists) { say('> ' + w, 'd'); say('> No such entry in memory', 'w'); return; }
        guess(w);
      });
      function guess(w) {
        P.guesses++;
        say('> ' + w, 'h');
        if (w === P.pw) { win(); return; }
        P.tries--;
        say('> Entry denied', 'r'); say('> Likeness = ' + likeness(w, P.pw) + ' of ' + w.length);
        drawInfo();
        if (P.tries <= 0) lock();
      }
      function bracket(tk, id) {
        var s = '';
        for (var j = tk.start; j < tk.start + tk.len; j++) { s += P.chars[j]; P.toks[j] = -1; }
        say('> ' + s, 'h');
        var duds = P.tokens.filter(function (t) { return t.type === 'word' && t.word !== P.pw; });
        if (duds.length && (P.tries === 4 || Math.random() < 0.75)) {
          var d = duds[rnd(duds.length)]; d.type = 'dud';
          for (j = d.start; j < d.start + d.len; j++) { P.chars[j] = '.'; P.spans[j].textContent = '.'; P.spans[j].classList.add('dud'); P.toks[j] = -1; }
          say('> Dud removed', 'ok');
        } else { P.tries = 4; say('> Attempts reset', 'ok'); drawInfo(); }
        hover(null);
      }
      function lock() {
        P.locked = true; hover(null);
        say('> TERMINAL LOCKED', 'r');
        var n = 8;
        (function tick() {
          if (n === 0) { build(); return; }
          say('> New node in ' + n, 'd'); n--;
          timers.push(setTimeout(tick, 1000));
        })();
      }
      function win() {
        P.done = true; hover(null);
        var secs = (Date.now() - P.t0) / 1000, L = LEVELS[level];
        var points = Math.round(L.base + P.tries * 300 + Math.max(0, 600 - secs) * 5);
        say('> Password accepted', 'ok');
        badge('crack'); if (level === 'hard') badge('crack9'); if (P.guesses === 1) badge('oneshot');
        result.textContent = ''; result.hidden = false;
        result.appendChild(el('p', 'big', 'Firewall open'));
        var bal = el('p', 'h'), mine = el('p', 'd');
        result.appendChild(bal); result.appendChild(mine);
        var total = P.balance, t0 = performance.now();
        (function drain(now) {
          var f = calm ? 1 : Math.min(1, (now - t0) / 1600), left = total * (1 - f);
          bal.textContent = 'Left on the node ' + fmt(left, 0) + ' MB';
          mine.textContent = 'Pulled to your node ' + fmt(total - left, 0) + ' MB';
          if (f < 1) requestAnimationFrame(drain);
        })(t0);
        result.appendChild(el('p', null, 'Cracked in ' + secs.toFixed(1) + ' s with ' + P.guesses + ' guess' + (P.guesses === 1 ? '' : 'es') + ' on ' + L.label + '. Score ' + fmt(points) + '.'));
        scoreForm(result, 'crack', points);
        shareRow(result, 'crack', points, 'Cracked a ' + L.label + ' MF-7 firewall in ' + secs.toFixed(1) + ' s. Score ' + fmt(points));
        result.appendChild(btn('Next node', 'ghost', build));
      }
      build();
      return function () { timers.forEach(clearTimeout); };
    }
  };

  /* =====================================================================
     mine a block: real SHA-256 proof-of-work, chained in this browser
     ===================================================================== */
  var GENESIS = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
  function sha256Hex(s) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  function zeroSpan(parent, hex) {
    var m = /^0*/.exec(hex)[0];
    parent.textContent = '';
    parent.appendChild(el('b', 'z', m)); parent.appendChild(document.createTextNode(hex.slice(m.length)));
  }
  APPS.mine = {
    title: 'compute a block', sub: 'Real SHA-256 proof-of-work, running in your browser. Each block your node computes links to the last.',
    run: function (body) {
      var chain = store.get('chain', []), worker = null, mining = false, t0 = 0, zeros = store.get('mineZeros', 5);
      var tip = function () { return chain.length ? chain[chain.length - 1] : { height: 875000, hash: GENESIS }; };
      var wrap = el('div', 'mn');
      var left = el('div', 'mn-head'), right = el('div', 'mn-live');
      var tbl = el('dl', 'kv');
      function row(k, node) { tbl.appendChild(el('dt', null, k)); var dd = el('dd'); dd.appendChild(node); tbl.appendChild(dd); return dd; }
      var hHeight = el('span'), hPrev = el('span', 'mono'), hRoot = el('span', 'mono'), hTime = el('span'), hNonce = el('span', 'h');
      var msg = el('input'); msg.type = 'text'; msg.maxLength = 64; msg.value = store.get('mineMsg', 'gm from the mainframe'); msg.setAttribute('aria-label', 'Message in your block');
      var diff = el('input'); diff.type = 'range'; diff.min = 3; diff.max = 7; diff.value = zeros; diff.setAttribute('aria-label', 'Difficulty');
      var diffTxt = el('span', 'd');
      row('Height', hHeight); row('Previous', hPrev); row('Your message', msg); row('Merkle root', hRoot); row('Time', hTime);
      var dwrap = el('span', 'diff'); dwrap.appendChild(diff); dwrap.appendChild(diffTxt); row('Difficulty', dwrap); row('Nonce', hNonce);
      left.appendChild(tbl);
      var go = btn('Start mining', '', toggle); left.appendChild(go);
      var stats = el('div', 'mn-stats'), sRate = el('span'), sTries = el('span'), sEta = el('span');
      [sRate, sTries, sEta].forEach(function (s) { stats.appendChild(s); });
      var stream = el('div', 'stream'), best = el('p', 'best');
      right.appendChild(stats); right.appendChild(el('p', 'd', 'Hashes as they go by')); right.appendChild(stream); right.appendChild(el('p', 'd', 'Closest so far')); right.appendChild(best);
      var chainBox = el('div', 'chainbox');
      wrap.appendChild(left); wrap.appendChild(right);
      body.appendChild(wrap); body.appendChild(el('h3', null, 'Your node\'s chain')); body.appendChild(chainBox);

      var header = null;
      function drawDiff() { var z = +diff.value; diffTxt.textContent = z + ' leading zeros · about ' + fmt(Math.pow(16, z)) + ' hashes'; }
      function refreshHeader() {
        var t = tip();
        header = { height: t.height + 1, prev: t.hash, time: Math.floor(Date.now() / 1000), zeros: +diff.value, msg: msg.value.trim() || 'gm' };
        hHeight.textContent = '#' + fmt(header.height); hPrev.textContent = header.prev; hTime.textContent = new Date(header.time * 1000).toLocaleTimeString(); hNonce.textContent = '–';
        return sha256Hex(header.msg).then(function (r) { header.root = r || pick(HEX, 64); hRoot.textContent = header.root; });
      }
      function prefix() { return [header.height, header.prev, header.root, header.time, header.zeros, ''].join('|'); }
      function drawChain() {
        chainBox.textContent = '';
        if (!chain.length) { chainBox.appendChild(el('p', 'd', 'No blocks yet. Start mining to find your first one.')); return; }
        chain.slice(-8).forEach(function (b, i, arr) {
          var c = el('div', 'blk');
          c.appendChild(el('b', null, '#' + fmt(b.height)));
          var h = el('span', 'mono'); zeroSpan(h, b.hash.slice(0, 24) + '…'); c.appendChild(h);
          c.appendChild(el('span', 'd', '"' + b.msg + '"'));
          c.appendChild(el('span', 'd', 'nonce ' + fmt(b.nonce) + ' · ' + fmt(b.tries) + ' hashes'));
          chainBox.appendChild(c);
          if (i < arr.length - 1) chainBox.appendChild(el('span', 'arrow', '\u2192'));
        });
        var reset = btn('Start a new chain', 'ghost sm', function () { if (mining) return; chain = []; store.set('chain', chain); drawChain(); refreshHeader(); });
        chainBox.appendChild(reset);
      }
      function toggle() { if (mining) stop('Stopped.'); else start(); }
      function start() {
        if (typeof Worker === 'undefined') { sEta.textContent = 'This browser cannot run a worker.'; return; }
        store.set('mineMsg', msg.value); store.set('mineZeros', +diff.value);
        refreshHeader().then(function () {
          mining = true; go.textContent = 'Stop'; msg.disabled = diff.disabled = true; t0 = Date.now();
          stream.textContent = ''; best.textContent = '';
          worker = new Worker('/miner-worker.js');
          worker.onmessage = function (e) {
            var m = e.data;
            if (m.type === 'tick') {
              sRate.textContent = fmt(m.rate) + ' H/s'; sTries.textContent = fmt(m.tries) + ' hashes';
              var left = Math.max(0, Math.pow(16, header.zeros) - m.tries) / Math.max(1, m.rate);
              sEta.textContent = left > 1 ? 'about ' + (left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s') + ' to go, on average' : 'any moment';
              var line = el('div'); line.textContent = m.hex; stream.insertBefore(line, stream.firstChild);
              while (stream.childNodes.length > 10) stream.removeChild(stream.lastChild);
              zeroSpan(best, m.best);
              hNonce.textContent = fmt(m.tries);
            } else if (m.type === 'found') found(m);
          };
          worker.postMessage({ prefix: prefix(), zeros: header.zeros });
        });
      }
      function stop(text) {
        if (worker) worker.terminate(); worker = null; mining = false;
        go.textContent = 'Start mining'; msg.disabled = diff.disabled = false;
        if (text) sEta.textContent = text;
      }
      function found(m) {
        stop('');
        var secs = (Date.now() - t0) / 1000;
        hNonce.textContent = fmt(m.nonce);
        zeroSpan(best, m.hex);
        sEta.textContent = 'Block found in ' + secs.toFixed(1) + ' s. Checking it with the browser\u2019s own SHA-256…';
        sha256Hex(prefix() + m.nonce).then(function (check) {
          var ok = !check || check === m.hex;
          sEta.textContent = ok ? 'Block found in ' + secs.toFixed(1) + ' s' + (check ? ' and verified by the browser\u2019s own SHA-256.' : '.') : 'The browser\u2019s SHA-256 disagrees. Block not added.';
          if (!ok) return;
          chain.push({ height: header.height, hash: m.hex, prev: header.prev, nonce: m.nonce, tries: m.tries, msg: header.msg, zeros: header.zeros, at: Date.now() });
          if (chain.length > 50) chain = chain.slice(-50);
          store.set('chain', chain);
          badge('miner'); if (header.zeros >= 6) badge('miner6'); if (chain.length >= 5) badge('chain');
          drawChain(); refreshHeader();
          var sh = el('div'); chainBox.appendChild(sh); shareRow(sh, 'mine', header.zeros, 'My node computed block #' + fmt(header.height) + ' with ' + header.zeros + ' leading zeros for the MF-7 botnet');
        });
      }
      diff.addEventListener('input', drawDiff);
      drawDiff(); refreshHeader(); drawChain();
      return function () { stop(); };
    }
  };

  /* =====================================================================
     snipe the mempool: an arcade game
     ===================================================================== */
  APPS.snipe = {
    title: 'intercept packets', sub: 'Grab the big packets before they reach the MF-7 core. Skip the red trace packets. 45 seconds.',
    run: function (body) {
      var hud = el('div', 'sn-hud'), hScore = el('span'), hCombo = el('span'), hTime = el('span'), hBlock = el('span');
      [hScore, hCombo, hTime, hBlock].forEach(function (s) { hud.appendChild(s); });
      var stage = el('div', 'sn-stage'), cv = el('canvas'), over = el('div', 'sn-over');
      stage.appendChild(cv); stage.appendChild(over);
      body.appendChild(hud); body.appendChild(stage);
      var W = 0, H = 0, cx = null, raf = 0, G = null, LANES = 7, DUR = 45, BLOCK = 9;
      function size() { W = stage.clientWidth; H = Math.max(300, Math.min(480, Math.round(W * 0.55))); cv.style.height = H + 'px'; cx = hiDpi(cv, W, H); }
      size();
      var onResize = function () { size(); if (!G || !G.on) draw(); };
      window.addEventListener('resize', onResize);
      function intro(title, lines, label) {
        over.textContent = ''; over.hidden = false;
        over.appendChild(el('p', 'big', title));
        lines.forEach(function (l) { over.appendChild(el('p', null, l)); });
        over.appendChild(btn(label, '', start));
      }
      function start() {
        over.hidden = true;
        G = { on: true, t: 0, last: performance.now(), score: 0, combo: 1, txs: [], pops: [], spawn: 0, sealed: 0, flash: 0, red: 0, whales: 0 };
        raf = requestAnimationFrame(loop);
      }
      function spawn() {
        var r = Math.random(), kind = r < 0.09 ? 'whale' : r < 0.22 ? 'honey' : 'tx';
        var amt = kind === 'tx' ? 0.2 + Math.random() * 30 : 400 + Math.random() * 4600;
        var lane = rnd(LANES), label = fmt(amt, kind === 'tx' ? 2 : 0) + ' SOL';
        cx.font = '500 13px "Plex Mono", monospace';
        var w = cx.measureText(label).width + 24 + (kind === 'tx' ? 0 : 16);
        if (G.txs.some(function (t) { return t.lane === lane && t.x < w + 20; })) return;
        G.txs.push({ lane: lane, x: -w, w: w, amt: amt, kind: kind, label: label, v: 0.6 + Math.random() * 0.6 });
      }
      function loop(now) {
        var dt = Math.min(0.05, (now - G.last) / 1000); G.last = now; G.t += dt;
        var speed = 70 + G.t * 3.2;
        G.spawn -= dt; if (G.spawn <= 0) { spawn(); G.spawn = Math.max(0.16, 0.5 - G.t * 0.007); }
        var edge = W - 70;
        for (var i = G.txs.length - 1; i >= 0; i--) {
          var t = G.txs[i]; t.x += speed * t.v * dt;
          if (t.x + t.w > edge) { if (t.kind === 'whale') { G.combo = 1; pop(edge - 40, laneY(t.lane), 'confirmed', '#ffb347'); } G.txs.splice(i, 1); }
        }
        if (Math.floor(G.t / BLOCK) > G.sealed) { G.sealed++; G.flash = 1; }
        G.flash = Math.max(0, G.flash - dt * 2.5); G.red = Math.max(0, G.red - dt * 3);
        G.pops = G.pops.filter(function (p) { p.t += dt; return p.t < 0.9; });
        draw();
        if (G.t >= DUR) return end();
        raf = requestAnimationFrame(loop);
      }
      var laneH = function () { return (H - 20) / LANES; }, laneY = function (l) { return 10 + l * laneH() + laneH() / 2; };
      function pop(x, y, text, color) { G.pops.push({ x: x, y: y, text: text, color: color, t: 0 }); }
      function draw() {
        cx.fillStyle = '#010d05'; cx.fillRect(0, 0, W, H);
        if (G && G.red) { cx.fillStyle = 'rgba(255,90,71,' + G.red * 0.18 + ')'; cx.fillRect(0, 0, W, H); }
        cx.strokeStyle = '#0c2f19'; cx.lineWidth = 1;
        for (var l = 1; l < LANES; l++) { var y = 10 + l * laneH(); cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W - 70, y); cx.stroke(); }
        // The next block, on the right.
        var bx = W - 64;
        cx.fillStyle = G && G.flash ? 'rgba(125,255,166,' + (0.15 + G.flash * 0.5) + ')' : 'rgba(125,255,166,.06)';
        cx.fillRect(bx, 10, 56, H - 20);
        cx.strokeStyle = '#2f8a52'; cx.strokeRect(bx + 0.5, 10.5, 55, H - 21);
        cx.save(); cx.translate(bx + 33, H / 2); cx.rotate(-Math.PI / 2); cx.fillStyle = '#2f8a52'; cx.font = '20px VT323, monospace'; cx.textAlign = 'center';
        cx.fillText('MF-7 core', 0, 0); cx.restore();
        if (!G) return;
        cx.font = '500 13px "Plex Mono", monospace'; cx.textBaseline = 'middle';
        G.txs.forEach(function (t) {
          var y = laneY(t.lane), h = Math.min(30, laneH() - 8);
          var col = t.kind === 'whale' ? '#d4ffe0' : t.kind === 'honey' ? '#ff5a47' : '#2f8a52';
          if (t.kind === 'whale') { cx.shadowColor = '#7dffa6'; cx.shadowBlur = 14; }
          cx.strokeStyle = col; cx.lineWidth = t.kind === 'tx' ? 1 : 2;
          cx.fillStyle = t.kind === 'whale' ? 'rgba(125,255,166,.16)' : t.kind === 'honey' ? 'rgba(255,90,71,.1)' : 'rgba(47,138,82,.08)';
          cx.fillRect(t.x, y - h / 2, t.w, h); cx.strokeRect(t.x + 0.5, y - h / 2 + 0.5, t.w - 1, h - 1);
          cx.shadowBlur = 0; cx.fillStyle = col;
          cx.fillText((t.kind === 'whale' ? '\u25C6 ' : t.kind === 'honey' ? '\u2715 ' : '') + t.label, t.x + 12, y + 1);
        });
        cx.font = '24px VT323, monospace'; cx.textAlign = 'center';
        G.pops.forEach(function (p) { cx.globalAlpha = 1 - p.t / 0.9; cx.fillStyle = p.color; cx.fillText(p.text, p.x, p.y - p.t * 40); });
        cx.globalAlpha = 1; cx.textAlign = 'left';
        hScore.textContent = 'score ' + fmt(G.score);
        hCombo.textContent = 'combo x' + G.combo;
        hTime.textContent = Math.max(0, Math.ceil(DUR - G.t)) + ' s';
        hBlock.textContent = G.whales + ' big packets';
      }
      cv.addEventListener('pointerdown', function (e) {
        if (!G || !G.on) return;
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        for (var i = G.txs.length - 1; i >= 0; i--) {
          var t = G.txs[i], ty = laneY(t.lane), h = Math.min(30, laneH() - 8) + 10;
          if (x >= t.x - 4 && x <= t.x + t.w + 4 && Math.abs(y - ty) <= h / 2) {
            G.txs.splice(i, 1);
            if (t.kind === 'honey') { G.score = Math.max(0, G.score - 1500); G.combo = 1; G.red = 1; pop(x, ty, '-1,500 traced', '#ff5a47'); }
            else {
              var gain = Math.round(t.amt * G.combo * (t.kind === 'whale' ? 1 : 2));
              G.score += gain;
              if (t.kind === 'whale') { G.whales++; G.combo = Math.min(8, G.combo + 1); }
              pop(x, ty, '+' + fmt(gain), t.kind === 'whale' ? '#d4ffe0' : '#7dffa6');
            }
            return;
          }
        }
      });
      function end() {
        G.on = false; draw();
        if (G.score >= 25000) badge('sniper');
        var best = store.get('snipeBest', 0);
        if (G.score > best) store.set('snipeBest', G.score);
        intro('Window closed', ['Score ' + fmt(G.score) + ', ' + G.whales + ' big packets intercepted.' + (G.score > best ? ' New personal best.' : ' Your best is ' + fmt(best) + '.')], 'Play again');
        scoreForm(over, 'snipe', G.score);
        if (G.score > 0) shareRow(over, 'snipe', G.score, 'Intercepted ' + G.whales + ' big packets on the way to MF-7. Score ' + fmt(G.score));
      }
      draw();
      intro('Wire open', ['\u25C6 Big packets score their size times your combo. Each one raises the combo, up to x8.', 'Small packets score a little. Red \u2715 trace packets cost 1,500 and reset the combo.', 'A big packet that reaches the core resets the combo too.'], 'Start');
      return function () { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
    }
  };

  /* =====================================================================
     curve lab: real arithmetic on y^2 = x^3 + 7 over a small field
     ===================================================================== */
  function Field(p) {
    var pts = [];
    for (var x = 0; x < p; x++) for (var y = 0; y < p; y++) if ((y * y) % p === (x * x * x + 7) % p) pts.push([x, y]);
    var md = function (a) { return ((a % p) + p) % p; };
    var inv = function (a) { a = md(a); var r = 1, e = p - 2; while (e) { if (e & 1) r = (r * a) % p; a = (a * a) % p; e >>= 1; } return r; };
    // Returns the sum and the working, so the page can show the arithmetic.
    function add(P, Q) {
      if (!P) return { R: Q }; if (!Q) return { R: P };
      if (P[0] === Q[0] && md(P[1] + Q[1]) === 0) return { R: null, vertical: true };
      var l, how;
      if (P[0] === Q[0]) { l = md(3 * P[0] * P[0] * inv(2 * P[1])); how = '\u03BB = 3x\u00B2 / 2y = 3\u00B7' + P[0] + '\u00B2 / 2\u00B7' + P[1] + ' = ' + l + '  (mod ' + p + ')'; }
      else { l = md((Q[1] - P[1]) * inv(Q[0] - P[0])); how = '\u03BB = (y\u2082 \u2212 y\u2081) / (x\u2082 \u2212 x\u2081) = (' + Q[1] + ' \u2212 ' + P[1] + ') / (' + Q[0] + ' \u2212 ' + P[0] + ') = ' + l + '  (mod ' + p + ')'; }
      var x3 = md(l * l - P[0] - Q[0]), y3 = md(l * (P[0] - x3) - P[1]);
      return { R: [x3, y3], l: l, how: how, x3: 'x\u2083 = \u03BB\u00B2 \u2212 x\u2081 \u2212 x\u2082 = ' + x3, y3: 'y\u2083 = \u03BB(x\u2081 \u2212 x\u2083) \u2212 y\u2081 = ' + y3 };
    }
    function mul(k, G) { var R = null; for (var i = 0; i < k; i++) R = add(R, G).R; return R; }
    function order(G) { var R = G, n = 1; while (R) { R = add(R, G).R; n++; } return n; }
    return { p: p, pts: pts, add: add, mul: mul, order: order, md: md };
  }
  var same = function (a, b) { return !a && !b || (a && b && a[0] === b[0] && a[1] === b[1]); };
  var ps = function (P) { return P ? '(' + P[0] + ', ' + P[1] + ')' : 'O (the point at infinity)'; };

  APPS.curve = {
    title: 'curve lab', sub: 'y\u00B2 = x\u00B3 + 7, the curve Bitcoin uses, over a field small enough to see. The arithmetic is real.',
    run: function (body) {
      var F = Field(97), mode = 'add', sel = [], G = null, n = 0, k = 1, secret = 0, Q = null, guessPt = null, brute = 0, timer = 0, cheated = false;
      var wrap = el('div', 'cl'), stage = el('div', 'cl-stage'), cv = el('canvas'), side = el('div', 'cl-side');
      stage.appendChild(cv); wrap.appendChild(stage); wrap.appendChild(side); body.appendChild(wrap);
      var tabs = el('div', 'seg'), fsel = el('div', 'seg'), panel = el('div'), calc = el('pre', 'calc');
      [['add', 'Add points'], ['mul', 'Multiply'], ['dlog', 'Find k']].forEach(function (m) { var b = btn(m[1], 'ghost sm', function () { setMode(m[0]); }); b.dataset.m = m[0]; tabs.appendChild(b); });
      [31, 97, 211].forEach(function (p) { var b = btn('p = ' + p, 'ghost sm', function () { F = Field(p); setMode(mode); }); b.dataset.p = p; fsel.appendChild(b); });
      side.appendChild(tabs); side.appendChild(fsel); side.appendChild(panel); side.appendChild(calc);
      var S = 0, cx = null, M = 16;
      function size() { S = Math.min(stage.clientWidth, 560); cv.style.width = cv.style.height = S + 'px'; cx = hiDpi(cv, S, S); }
      var X = function (v) { return M + v * (S - 2 * M) / (F.p - 1); }, Y = function (v) { return S - M - v * (S - 2 * M) / (F.p - 1); };
      function dot(P, r, fill, stroke) { if (!P) return; cx.beginPath(); cx.arc(X(P[0]), Y(P[1]), r, 0, 7); if (fill) { cx.fillStyle = fill; cx.fill(); } if (stroke) { cx.strokeStyle = stroke; cx.lineWidth = 2; cx.stroke(); } }
      function label(P, t, c) { if (!P) return; cx.fillStyle = c; cx.font = '20px VT323, monospace'; cx.fillText(t, X(P[0]) + 8, Y(P[1]) - 8); }
      function biggest() { var best = null, bo = 0; F.pts.forEach(function (P) { var o = F.order(P); if (o > bo) { bo = o; best = P; } }); return { G: best, n: bo }; }

      function draw() {
        var r = F.p > 150 ? 2.2 : F.p > 60 ? 3 : 5;
        cx.fillStyle = '#010d05'; cx.fillRect(0, 0, S, S);
        cx.strokeStyle = '#0c2f19'; cx.lineWidth = 1;
        var step = F.p > 150 ? 20 : F.p > 60 ? 10 : 5;
        for (var g = 0; g < F.p; g += step) { cx.beginPath(); cx.moveTo(X(g), M); cx.lineTo(X(g), S - M); cx.moveTo(M, Y(g)); cx.lineTo(S - M, Y(g)); cx.stroke(); }
        F.pts.forEach(function (P) { dot(P, r, '#2f8a52'); });
        if (mode === 'add' && sel.length === 2) {
          var res = F.add(sel[0], sel[1]);
          if (res.l != null) {
            // The line through P and Q, wrapped mod p, meets the curve again at -R. R is its mirror.
            cx.fillStyle = 'rgba(255,179,71,.6)';
            for (var x = 0; x < F.p; x++) { var y = F.md(res.l * (x - sel[0][0]) + sel[0][1]); cx.beginPath(); cx.arc(X(x), Y(y), Math.max(1.6, r * 0.55), 0, 7); cx.fill(); }
            var neg = [res.R[0], F.md(-res.R[1])];
            dot(neg, r + 3, null, '#ffb347'); label(neg, '\u2212R', '#ffb347');
            cx.setLineDash([4, 4]); cx.strokeStyle = '#7dffa6'; cx.beginPath(); cx.moveTo(X(neg[0]), Y(neg[1])); cx.lineTo(X(res.R[0]), Y(res.R[1])); cx.stroke(); cx.setLineDash([]);
            dot(res.R, r + 3, '#d4ffe0'); label(res.R, 'R = P + Q', '#d4ffe0');
          }
        }
        if (mode === 'add') sel.forEach(function (P, i) { dot(P, r + 3, null, '#ffb347'); label(P, i ? 'Q' : 'P', '#ffb347'); });
        if (mode === 'mul' && G) {
          var R = null, prev = null;
          cx.lineWidth = 1;
          for (var i = 1; i <= k; i++) {
            R = F.add(R, G).R;
            if (prev && R) { cx.strokeStyle = 'rgba(125,255,166,' + (0.1 + 0.6 * i / k) + ')'; cx.beginPath(); cx.moveTo(X(prev[0]), Y(prev[1])); cx.lineTo(X(R[0]), Y(R[1])); cx.stroke(); }
            prev = R;
          }
          dot(G, r + 3, null, '#ffb347'); label(G, 'G', '#ffb347');
          if (R) { dot(R, r + 3, '#d4ffe0'); label(R, k + 'G', '#d4ffe0'); }
        }
        if (mode === 'dlog' && G) {
          dot(G, r + 3, null, '#ffb347'); label(G, 'G', '#ffb347');
          dot(Q, r + 4, null, '#ff5a47'); label(Q, 'Q', '#ff5a47');
          if (guessPt) { dot(guessPt, r + 3, '#d4ffe0'); }
        }
      }
      function setMode(m) {
        mode = m; sel = []; clearInterval(timer); timer = 0; guessPt = null; panel.textContent = ''; calc.textContent = '';
        [].forEach.call(tabs.children, function (b) { b.classList.toggle('on', b.dataset.m === m); });
        [].forEach.call(fsel.children, function (b) { b.classList.toggle('on', +b.dataset.p === F.p); });
        var big = biggest(); G = big.G; n = big.n;
        panel.appendChild(el('p', 'd', F.pts.length + 1 + ' points on this curve, counting the point at infinity.'));
        if (m === 'add') {
          panel.appendChild(el('p', null, 'Click two points, P and Q. The amber dots are the straight line through them, wrapped around mod ' + F.p + '. It meets the curve once more at \u2212R; flip that over to get P + Q. Click the same point twice to double it.'));
        } else if (m === 'mul') {
          k = Math.min(k, n - 1) || 1;
          panel.appendChild(el('p', null, 'kG means G added to itself k times. That is how a public key comes from a private key k. Going forward is easy. Going back is the hard part.'));
          var sl = el('input'); sl.type = 'range'; sl.min = 1; sl.max = n - 1; sl.value = k; sl.setAttribute('aria-label', 'k');
          var play = btn('Play', 'ghost sm');
          panel.appendChild(sl); panel.appendChild(play);
          var show = function () { var R = F.mul(k, G); calc.textContent = 'G = ' + ps(G) + '\norder of G: n = ' + n + '\n\nk = ' + k + '\nkG = ' + ps(R); draw(); };
          sl.addEventListener('input', function () { k = +sl.value; show(); });
          play.addEventListener('click', function () {
            if (timer) { clearInterval(timer); timer = 0; play.textContent = 'Play'; return; }
            play.textContent = 'Pause';
            timer = setInterval(function () { k = k % (n - 1) + 1; sl.value = k; show(); }, calm ? 400 : 120);
          });
          show(); return;
        } else {
          newSecret();
          panel.appendChild(el('p', null, 'Someone picked a secret k and published Q = kG. Find k. This is the discrete log problem, and it is what keeps a private key private.'));
          var f = el('form', 'row'), gi = el('input'); gi.type = 'number'; gi.min = 1; gi.max = n - 1; gi.placeholder = 'your guess for k'; gi.setAttribute('aria-label', 'Your guess for k');
          f.appendChild(gi); var tb = btn('Check', 'sm'); tb.type = 'submit'; f.appendChild(tb); panel.appendChild(f);
          var row2 = el('div', 'row'); row2.appendChild(btn('Brute force it', 'ghost sm', bruteForce)); row2.appendChild(btn('New secret', 'ghost sm', function () { newSecret(); draw(); })); panel.appendChild(row2);
          f.addEventListener('submit', function (e) {
            e.preventDefault(); var g = Math.round(+gi.value);
            if (!(g >= 1 && g < n)) { calc.textContent = 'k is between 1 and ' + (n - 1) + '.'; return; }
            guessPt = F.mul(g, G);
            if (same(guessPt, Q)) { calc.textContent = g + 'G = ' + ps(guessPt) + ' = Q\n\nFound it. k = ' + g + '.'; if (!cheated) badge('dlog'); }
            else calc.textContent = g + 'G = ' + ps(guessPt) + '\nQ  = ' + ps(Q) + '\n\nNot it. Try the Multiply tab to get a feel for where kG lands.';
            draw();
          });
        }
        draw();
      }
      function newSecret() { clearInterval(timer); timer = 0; secret = 2 + rnd(n - 3); Q = F.mul(secret, G); guessPt = null; cheated = false; calc.textContent = 'G = ' + ps(G) + '\nQ = ' + ps(Q) + '\nk is between 1 and ' + (n - 1) + '.'; }
      function bruteForce() {
        if (timer) return;
        cheated = true; brute = 0; var R = null;
        timer = setInterval(function () {
          brute++; R = F.add(R, G).R; guessPt = R; draw();
          calc.textContent = 'trying k = ' + brute + '   ' + ps(R);
          if (same(R, Q)) {
            clearInterval(timer); timer = 0;
            calc.textContent = 'k = ' + brute + ' after ' + brute + ' tries.\n\nOn secp256k1 the same search has about 1.16 \u00D7 10\u2077\u2077 values of k. At a trillion tries a second that is about 10\u2075\u2074 times the age of the universe.';
          }
        }, calm ? 60 : 30);
      }
      cv.addEventListener('pointerdown', function (e) {
        if (mode !== 'add' && mode !== 'mul') return;
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 18 * 18;
        F.pts.forEach(function (P) { var dx = X(P[0]) - x, dy = Y(P[1]) - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = P; } });
        if (!best) return;
        if (mode === 'mul') { G = best; n = F.order(G); k = Math.min(k, n - 1) || 1; var keep = k; setModeKeep(keep); return; }
        if (sel.length === 2) sel = [];
        sel.push(best);
        if (sel.length === 2) {
          var res = F.add(sel[0], sel[1]);
          calc.textContent = 'P = ' + ps(sel[0]) + '\nQ = ' + ps(sel[1]) + '\n\n' + (res.vertical ? 'P and Q are mirror images, so the line is vertical.\nP + Q = O, the point at infinity.' : res.how + '\n' + res.x3 + '\n' + res.y3 + '\n\nP + Q = ' + ps(res.R));
        } else calc.textContent = 'P = ' + ps(best) + '\nNow pick Q.';
        draw();
      });
      // Multiply mode with a chosen G: rebuild the panel but keep that G.
      function setModeKeep(keep) { var g = G, nn = n; setMode('mul'); G = g; n = nn; k = Math.min(keep, n - 1) || 1; var sl = panel.querySelector('input[type=range]'); sl.max = n - 1; sl.value = k; sl.dispatchEvent(new Event('input')); }
      size(); setMode('add');
      var onResize = function () { size(); draw(); };
      window.addEventListener('resize', onResize);
      return function () { clearInterval(timer); window.removeEventListener('resize', onResize); };
    }
  };

  /* =====================================================================
     keyspace: how big 2^256 is
     ===================================================================== */
  var TWO256 = '115792089237316195423570985008687907853269984665640564039457584007913129639936';
  function sci(log10) { var e = Math.floor(log10), m = Math.pow(10, log10 - e); if (m >= 9.995) { m = 1; e++; } return m.toFixed(2) + ' \u00D7 10' + String(e).split('').map(function (d) { return d === '-' ? '\u207B' : '\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079'[+d]; }).join(''); }
  APPS.keyspace = {
    title: 'keyspace', sub: 'A private key is one number out of 2\u00B2\u2075\u2076. Here is how long guessing would take.',
    run: function (body) {
      var big = el('p', 'ks-big'); body.appendChild(el('p', 'd', 'Every possible private key, counted:')); body.appendChild(big);
      var groups = TWO256.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      var i = 0, typer = 0;
      (function type() { i = calm ? groups.length : Math.min(groups.length, i + 3); big.textContent = groups.slice(0, i); if (i < groups.length) typer = setTimeout(type, 16); })();
      var ctl = el('div', 'ks-ctl'), sl = el('input'); sl.type = 'range'; sl.min = 3; sl.max = 30; sl.step = 1; sl.value = 12; sl.setAttribute('aria-label', 'Guesses per second');
      var rateTxt = el('p', 'h'), presets = el('div', 'seg');
      [['a laptop', 7], ['a warehouse of GPUs', 12], ['a billion warehouses', 21], ['every atom on Earth, guessing', 30]].forEach(function (p) { presets.appendChild(btn(p[0], 'ghost sm', function () { sl.value = p[1]; upd(); })); });
      var grover = el('label', 'check'), gbox = el('input'); gbox.type = 'checkbox'; grover.appendChild(gbox); grover.appendChild(document.createTextNode(' Use a quantum computer running Grover\u2019s search'));
      ctl.appendChild(el('p', 'd', 'Guesses per second')); ctl.appendChild(sl); ctl.appendChild(rateTxt); ctl.appendChild(presets); ctl.appendChild(grover);
      body.appendChild(ctl);
      var outA = el('p', 'ks-out'), outB = el('p', 'd'), outC = el('p', 'd');
      body.appendChild(outA); body.appendChild(outB); body.appendChild(outC);
      var tick = el('div', 'ks-tick'), counter = el('p', 'd');
      body.appendChild(el('h3', null, 'Guessing in this tab')); body.appendChild(tick); body.appendChild(counter);
      var guessed = 0, iv = 0;
      function upd() {
        var x = +sl.value, logOps = gbox.checked ? 38.53 : 76.76; // half of 2^256, or the square root of it
        var logYears = logOps - x - 7.499, logAges = logYears - 10.14;
        rateTxt.textContent = sci(x) + ' guesses a second';
        outA.textContent = logYears < 0 ? 'Under a year.' : 'About ' + sci(logYears) + ' years to find one key, on average.';
        outB.textContent = logAges > 0 ? 'That is ' + sci(logAges) + ' times the age of the universe.' : 'That is shorter than the age of the universe.';
        outC.textContent = gbox.checked ? 'Grover\u2019s search turns 2\u00B2\u2075\u2076 guesses into about 2\u00B9\u00B2\u2078 steps, and those steps cannot be split across machines as easily. Still far too slow. The attack people worry about is Shor\u2019s algorithm, which skips guessing and uses the curve\u2019s structure instead.' : 'Guessing is hopeless. The attacks that matter use structure, which is what the breach on the home screen pretends to do.';
        if (x >= 30) badge('vast');
      }
      sl.addEventListener('input', upd); gbox.addEventListener('change', upd);
      iv = setInterval(function () {
        var line = el('div'); line.textContent = pick(HEX, 64); tick.insertBefore(line, tick.firstChild);
        while (tick.childNodes.length > 6) tick.removeChild(tick.lastChild);
        guessed += 12;
        var frac = Math.log10(guessed) - 77.06;
        counter.textContent = fmt(guessed) + ' random keys drawn here so far. Share of all keys: ' + sci(frac) + '.';
      }, calm ? 1000 : 80);
      upd();
      return function () { clearTimeout(typer); clearInterval(iv); };
    }
  };

  /* =====================================================================
     scores: the shared board and your badges
     ===================================================================== */
  APPS.scores = {
    title: 'operators', sub: 'The top ten operators in each program, and the badges you have on this device.',
    run: function (body) {
      var boards = el('div', 'sc'), mk = function (game, title) { var b = el('div', 'board'); b.appendChild(el('h3', null, title)); var ol = el('ol'); ol.appendChild(el('li', 'd', 'Loading…')); b.appendChild(ol); boards.appendChild(b); return ol; };
      var handsOl = mk('hands', 'hold the connection'), crackOl = mk('crack', 'crack a firewall'), snipeOl = mk('snipe', 'intercept packets');
      body.appendChild(boards);
      fetch('/api/scores').then(function (r) { return r.json(); }).then(function (j) {
        [[handsOl, j.hands, true], [crackOl, j.crack], [snipeOl, j.snipe]].forEach(function (x) {
          var ol = x[0], list = x[1] || []; ol.textContent = '';
          if (!list.length) { ol.appendChild(el('li', 'd', 'No scores yet. Be the first.')); return; }
          list.forEach(function (s) { var li = el('li'); li.appendChild(el('span', null, s.name)); li.appendChild(el('b', null, x[2] ? (s.score / 100).toFixed(2) + 'x' : fmt(s.score))); ol.appendChild(li); });
        });
      }, function () { handsOl.textContent = crackOl.textContent = snipeOl.textContent = ''; handsOl.appendChild(el('li', 'd', 'The board did not load.')); });
      var got = store.get('badges', {}), grid = el('div', 'badges');
      body.appendChild(el('h3', null, 'Badges, ' + Object.keys(got).length + ' of ' + BADGES.length));
      BADGES.forEach(function (b) { var c = el('div', 'bdg' + (got[b[0]] ? ' got' : '')); c.appendChild(el('b', null, b[1])); c.appendChild(el('span', null, b[2])); grid.appendChild(c); });
      body.appendChild(grid);
    }
  };

  window.MF_APPS = {
    open: open, close: close, isOpen: function () { return !!current; }, current: function () { return current; }, badge: badge,
    has: function (n) { return Object.prototype.hasOwnProperty.call(APPS, n); }, register: function (n, a) { APPS[n] = a; },
    kit: { el: el, btn: btn, rnd: rnd, pick: pick, fmt: fmt, store: store, hiDpi: hiDpi, scoreForm: scoreForm, shareRow: shareRow, toast: toast, calm: calm, B58: B58 }
  };
})();
