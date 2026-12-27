// The bridge view: the operators' ship holding 2.1 km off MF-7, a ledger machine in orbit since 1979.
// Real sells launch paper-tape trace swarms from the station; real buys fire packets from the ship that break them apart.
// The core's lit rings are the cipher (the bonding curve). Events arrive from matrix.js as mf:wire, mf:cipher and mf:level.
(function () {
  'use strict';
  var view = document.getElementById('view'), stage = document.getElementById('viewgl');
  if (!view || !stage) return;
  function webgl() { try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (e) { return false; } }
  if (!webgl()) return;
  var s = document.createElement('script');
  s.src = window.MF_THREE || '/vendor/three.min.js';
  s.onload = function () { try { start(window.THREE); } catch (e) { console.error(e); off(); } };
  s.onerror = off;
  document.head.appendChild(s);
  function off() { document.body.classList.remove('v3d'); }

  function start(T) {
    var mq = function (q) { return window.matchMedia && window.matchMedia(q).matches; };
    var calm = mq('(prefers-reduced-motion: reduce)');
    var lite = mq('(max-width: 860px)') || (navigator.hardwareConcurrency || 4) <= 4;
    var Q = lite ? { pr: 1, cards: 14, stars: 700, swarms: 4, seg: 14, tents: 5 } : { pr: Math.min(1.5, window.devicePixelRatio || 1), cards: 22, stars: 1400, swarms: 8, seg: 20, tents: 6 };
    var W = stage.clientWidth || 600, H = stage.clientHeight || 300;
    var renderer = new T.WebGLRenderer({ antialias: !lite, powerPreference: 'low-power' });
    renderer.setPixelRatio(Q.pr); renderer.setSize(W, H);
    var cvs = renderer.domElement; cvs.setAttribute('role', 'img'); stage.appendChild(cvs);
    document.body.classList.add('v3d');
    cvs.addEventListener('webglcontextlost', function (e) { e.preventDefault(); off(); stage.textContent = ''; });

    var scene = new T.Scene(), BG = new T.Color('#000403'), RED = new T.Color('#3a0806');
    scene.background = BG.clone();
    var cam = new T.PerspectiveCamera(55, W / H, 0.05, 400); scene.add(cam);
    function solid(c) { return new T.MeshBasicMaterial({ color: c }); }
    function wire(c) { return new T.MeshBasicMaterial({ color: c, wireframe: true }); }

    /* ---------- space: stars and the planet ---------- */
    var sp = [];
    for (var i = 0; i < Q.stars; i++) { var v = new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); sp.push(v.x * 180, v.y * 180, v.z * 180); }
    var sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    scene.add(new T.Points(sg, new T.PointsMaterial({ color: '#bfffd2', size: 0.6 })));
    var earth = new T.Group(); earth.position.set(0, -62, -70); scene.add(earth);
    earth.add(new T.Mesh(new T.SphereGeometry(48, 40, 28), solid('#021208')));
    earth.add(new T.Mesh(new T.SphereGeometry(48.1, 36, 18), new T.MeshBasicMaterial({ color: '#1e6b3e', wireframe: true, transparent: true, opacity: 0.55 })));
    earth.add(new T.Mesh(new T.SphereGeometry(49.2, 48, 32), new T.MeshBasicMaterial({ color: '#2f8a52', transparent: true, opacity: 0.12, side: T.BackSide })));

    /* ---------- MF-7: a core-memory stack inside a ring of modules, on solar wings ---------- */
    var station = new T.Group(); station.position.set(0.6, 0.6, -18); scene.add(station);
    var PL = 4, N = 9, S = 1.4, total = PL * N * N, rings = [], rank = [], order = [];
    for (i = 0; i < total; i++) order.push(i);
    var seed = 5; var r5 = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (i = total - 1; i > 0; i--) { var j = Math.floor(r5() * (i + 1)), tt = order[i]; order[i] = order[j]; order[j] = tt; }
    order.forEach(function (v, k) { rank[v] = k; });
    var rg = new T.TorusGeometry(0.055, 0.016, 6, 12), M = new T.Matrix4(), QT = new T.Quaternion(), E = new T.Euler(), SC = new T.Vector3(1, 1, 1), PV = new T.Vector3();
    var DIM = new T.Color('#123d22'), LIT = new T.Color('#7dffa6'), HOT = new T.Color('#e8fff0');
    var stack = new T.Group(); station.add(stack);
    for (var p = 0; p < PL; p++) {
      var pl = new T.Group(); pl.position.y = -0.6 + p * 0.4; stack.add(pl);
      pl.add(new T.Mesh(new T.BoxGeometry(S + 0.1, 0.04, S + 0.1), wire('#2f8a52')));
      var im = new T.InstancedMesh(rg, new T.MeshBasicMaterial({ color: '#fff' }), N * N);
      for (var a = 0; a < N; a++) for (var b = 0; b < N; b++) {
        E.set(Math.PI / 2, 0, ((a + b) % 2 ? 1 : -1) * Math.PI / 4); QT.setFromEuler(E);
        PV.set(-S / 2 + (a + .5) * S / N, 0, -S / 2 + (b + .5) * S / N); M.compose(PV, QT, SC);
        im.setMatrixAt(a * N + b, M); im.setColorAt(a * N + b, DIM);
      }
      pl.add(im); rings.push(im);
    }
    stack.add(new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 6, 10, 6, true), wire('#2f8a52')));
    var hab = new T.Group(); station.add(hab);
    var tor = new T.Mesh(new T.TorusGeometry(2.6, 0.08, 8, 64), solid('#1e6b3e')); tor.rotation.x = Math.PI / 2; hab.add(tor);
    var lamps = [];
    for (var m = 0; m < 10; m++) {
      var an = m / 10 * Math.PI * 2, mg = new T.Group(); mg.position.set(Math.cos(an) * 2.6, 0, Math.sin(an) * 2.6); mg.lookAt(0, 0, 0); hab.add(mg);
      mg.add(new T.Mesh(new T.BoxGeometry(0.6, 0.55, 0.4), solid('#06160c')));
      mg.add(new T.Mesh(new T.BoxGeometry(0.62, 0.57, 0.42), wire('#2f8a52')));
      var lamp = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 0.08), solid('#ffb347')); lamp.position.set(0, 0.32, 0); mg.add(lamp); lamps.push(lamp);
    }
    [-1, 1].forEach(function (sd) {
      for (var k = 0; k < 2; k++) {
        var pan = new T.Group(); pan.position.set(0, sd * 3.1, k ? 1.5 : -1.5);
        pan.add(new T.Mesh(new T.BoxGeometry(1.8, 0.02, 1.0), solid('#0a2a16')));
        var pw = new T.Mesh(new T.PlaneGeometry(1.8, 1.0, 6, 3), wire('#3fbf72')); pw.rotation.x = -Math.PI / 2; pw.position.y = 0.015; pan.add(pw);
        station.add(pan);
      }
    });

    /* ---------- the bridge: window struts and a dashboard of three consoles ---------- */
    var cock = new T.Group(); cam.add(cock);
    var frameM = solid('#0a1a10'), edgeM = solid('#1e6b3e'), screens = [];
    function strut(x1, y1, x2, y2, z, w) {
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
      var bm = new T.Mesh(new T.BoxGeometry(len, w, 0.05), frameM); bm.position.set((x1 + x2) / 2, (y1 + y2) / 2, z); bm.rotation.z = Math.atan2(dy, dx); cock.add(bm);
      var ed = new T.Mesh(new T.BoxGeometry(len, 0.008, 0.051), edgeM); ed.position.copy(bm.position); ed.rotation.z = bm.rotation.z; cock.add(ed);
    }
    function screen(x, w, h, kind, y) {
      var c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
      // Consoles are drawn over the dashboard they sit in, so the slab never hides them.
      var tx = new T.CanvasTexture(c), mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tx, depthTest: false }));
      mesh.renderOrder = 3; mesh.position.set(x, y, -0.86); mesh.rotation.x = -0.35; cock.add(mesh);
      screens.push({ c: c, x: c.getContext('2d'), tx: tx, kind: kind });
    }
    function buildCockpit() {
      while (cock.children.length) { var o = cock.children.pop(); if (o.geometry) o.geometry.dispose(); }
      screens.forEach(function (sc) { sc.tx.dispose(); }); screens = [];
      var aspect = W / H, hw = 1.45 * aspect * 0.55, hh = 0.62;
      // Visible half-height and half-width of the glass where the consoles sit (z = -0.86, 55 degree lens).
      var vh = 0.86 * Math.tan(55 / 2 * Math.PI / 180), vw = vh * aspect;
      strut(-hw, hh, hw, hh, -1, 0.18);
      strut(-hw, hh, -hw * 1.25, -0.1, -1, 0.2); strut(hw, hh, hw * 1.25, -0.1, -1, 0.2);
      if (aspect > 1.2) { strut(-0.35, hh, -0.55, -0.25, -1, 0.06); strut(0.35, hh, 0.55, -0.25, -1, 0.06); }
      var dash = new T.Mesh(new T.BoxGeometry(hw * 3, 0.5, 0.6), frameM); dash.position.set(0, -0.6, -1.05); dash.rotation.x = -0.35; cock.add(dash);
      var de = new T.Mesh(new T.BoxGeometry(hw * 3, 0.006, 0.006), new T.MeshBasicMaterial({ color: '#3fbf72', depthTest: false })); de.renderOrder = 2; de.position.set(0, -vh * 0.66, -0.9); cock.add(de);
      var sw = Math.min(0.42, vw * 0.6), gapx = Math.min(0.58, vw * 0.66), sh = Math.min(0.13, sw * 0.42), y = -vh + sh * 0.78;
      screen(-gapx, sw * 0.92, sh, 'tape', y); screen(0, sw, sh, 'cipher', y); screen(gapx, sw * 0.92, sh, 'threat', y);
    }
    buildCockpit();

    /* ---------- paper-tape swarms ---------- */
    function tex(w, h, draw) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return new T.CanvasTexture(c); }
    var cardTex = tex(128, 64, function (x) {
      x.fillStyle = '#e9d6a8'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#c94a3a'; x.fillRect(0, 0, 128, 5); x.fillStyle = '#2a1a0a';
      for (var c = 0; c < 20; c++) for (var r = 0; r < 7; r++) if (Math.random() < 0.28) x.fillRect(6 + c * 6, 10 + r * 7, 3, 5);
    });
    var tapeTex = tex(32, 256, function (x) {
      x.fillStyle = '#e6d2a0'; x.fillRect(0, 0, 32, 256); x.fillStyle = '#2a1a0a';
      for (var r = 0; r < 32; r++) {
        x.beginPath(); x.arc(16, r * 8 + 4, 1.4, 0, 7); x.fill();
        for (var c = 0; c < 5; c++) if (Math.random() < 0.45) { x.beginPath(); x.arc(c < 2 ? 4 + c * 5 : 20 + (c - 2) * 4, r * 8 + 4, 1.8, 0, 7); x.fill(); }
      }
      x.fillStyle = '#c94a3a'; x.fillRect(0, 0, 2, 256); x.fillRect(30, 0, 2, 256);
    });
    tapeTex.wrapT = T.RepeatWrapping;
    var cardMat = new T.MeshBasicMaterial({ map: cardTex, side: T.DoubleSide, transparent: true }), cardGeo = new T.PlaneGeometry(0.2, 0.1);
    var tapeMat = new T.MeshBasicMaterial({ map: tapeTex, side: T.DoubleSide }), shredGeo = new T.PlaneGeometry(0.09, 0.18);
    var headGeo = new T.SphereGeometry(0.2, 14, 10), headWire = new T.SphereGeometry(0.215, 8, 6), eyeGeo = new T.SphereGeometry(0.07, 10, 10), pktGeo = new T.BoxGeometry(0.08, 0.08, 0.08);
    var headMat = solid('#120c05'), headWireMat = wire('#7a4a1a'), eyeMat = solid('#ffb347');
    var SEG = Q.seg;
    function ribbonGeo() {
      var g = new T.BufferGeometry(), pos = new Float32Array((SEG + 1) * 6), uv = new Float32Array((SEG + 1) * 4), idx = [];
      for (var j = 0; j <= SEG; j++) { uv[j * 4] = 0; uv[j * 4 + 1] = j / SEG * 4; uv[j * 4 + 2] = 1; uv[j * 4 + 3] = j / SEG * 4; if (j < SEG) { var a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx); return g;
    }

    var swarms = [], packets = [], debris = [], red = 0, flash = 0, glow = 0, t = 0, shake = 0;
    var cipher = 0, shownC = 0, idle = true, tmp = new T.Vector3(), camW = new T.Vector3();
    var feed = [], packetTimes = [];
    function logl(s, c) { feed.push([s, c]); if (feed.length > 6) feed.shift(); dirty = true; }

    function spawn() {
      if (swarms.length >= Q.swarms) { var old = swarms[0]; old.born = t; old.hp = Math.min(5, old.hp + 1); return; }
      var g = new T.Group();
      g.add(new T.Mesh(headGeo, headMat)); g.add(new T.Mesh(headWire, headWireMat));
      var eye = new T.Mesh(eyeGeo, eyeMat); eye.position.z = 0.19; g.add(eye);
      g.position.copy(station.position).add(new T.Vector3((Math.random() - .5) * 3, (Math.random() - .5) * 2, 1)); scene.add(g);
      var cards = [];
      for (var i = 0; i < Q.cards; i++) { var cm = new T.Mesh(cardGeo, cardMat.clone()); scene.add(cm); cards.push({ m: cm, r: 0.3 + Math.random() * 0.3, sp: 1.4 + Math.random() * 1.8, ph: Math.random() * 6.28, tilt: (Math.random() - .5) * 1.4 }); }
      var tents = [];
      for (var k = 0; k < Q.tents; k++) {
        var tm = new T.Mesh(ribbonGeo(), tapeMat); tm.frustumCulled = false; scene.add(tm);
        tents.push({ m: tm, ang: k / Q.tents * Math.PI * 2, len: 1.4 + Math.random() * 0.6, ph: Math.random() * 6.28, reach: 0, off: new T.Vector3((Math.random() - .5) * 1.2, (Math.random() - .5) * 0.7, 0) });
      }
      var spread = W / H < 1.2 ? 2.4 : 4.5;
      swarms.push({ g: g, eye: eye, cards: cards, tents: tents, hp: 3, hover: new T.Vector3((Math.random() - .5) * spread, -0.2 + Math.random() * 1.6, -6.5 - Math.random() * 3), arrived: 0, phase: Math.random() * 6, born: t, leaving: false });
    }
    function kill(sw) {
      scene.remove(sw.g); sw.cards.forEach(function (c) { scene.remove(c.m); c.m.material.dispose(); });
      sw.tents.forEach(function (tn) { scene.remove(tn.m); tn.m.geometry.dispose(); });
      swarms.splice(swarms.indexOf(sw), 1);
    }
    var A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), P = new T.Vector3(), Wd = new T.Vector3();
    function drawTent(sw, tn) {
      var pos = tn.m.geometry.attributes.position.array, hp = sw.g.position, free = 1 - tn.reach;
      A.set(hp.x + Math.cos(tn.ang) * 0.14, hp.y - 0.1, hp.z + Math.sin(tn.ang) * 0.14);
      var sway = Math.sin(t * 1.6 + tn.ph) * 0.5, swz = Math.cos(t * 1.3 + tn.ph) * 0.4;
      var ex = hp.x + Math.cos(tn.ang) * 0.5 + sway * 0.5, ey = hp.y - tn.len, ez = hp.z + Math.sin(tn.ang) * 0.5 + swz * 0.5;
      var tx = camW.x + tn.off.x * 0.8, ty = camW.y - 0.1 + tn.off.y, tz = camW.z - 2.6;
      C.set(ex + (tx - ex) * tn.reach * 0.55, ey + (ty - ey) * tn.reach * 0.55, ez + (tz - ez) * tn.reach * 0.55);
      B.set(A.x + Math.cos(tn.ang) * 0.5 * free, A.y - 0.4 * free, A.z + Math.sin(tn.ang) * 0.5 * free + 0.4 * tn.reach);
      for (var j = 0; j <= SEG; j++) {
        var q = j / SEG, u = 1 - q;
        P.set(u * u * A.x + 2 * u * q * B.x + q * q * C.x, u * u * A.y + 2 * u * q * B.y + q * q * C.y, u * u * A.z + 2 * u * q * B.z + q * q * C.z);
        var wig = Math.sin(t * 4 + q * 9 + tn.ph) * 0.14 * q; P.x += Math.cos(tn.ang + 1.57) * wig; P.y += Math.sin(t * 3 + q * 7 + tn.ph) * 0.06 * q;
        var tw = tn.ang + 1.57 + q * 2.4 + Math.sin(t + tn.ph) * 0.6; Wd.set(Math.cos(tw) * 0.045, 0, Math.sin(tw) * 0.045);
        var o = j * 6; pos[o] = P.x - Wd.x; pos[o + 1] = P.y; pos[o + 2] = P.z - Wd.z; pos[o + 3] = P.x + Wd.x; pos[o + 4] = P.y; pos[o + 5] = P.z + Wd.z;
      }
      tn.m.geometry.attributes.position.needsUpdate = true;
    }
    function shed(sw, nc, nt) {
      for (var k = 0; k < nc && sw.cards.length; k++) {
        var c = sw.cards.splice(Math.floor(Math.random() * sw.cards.length), 1)[0];
        c.v = new T.Vector3((Math.random() - .5) * 2, (Math.random() - .5) * 2, (Math.random() - .5) * 2); c.life = 2.5; debris.push(c);
      }
      for (k = 0; k < nt && sw.tents.length; k++) {
        var tn = sw.tents.splice(Math.floor(Math.random() * sw.tents.length), 1)[0]; scene.remove(tn.m); tn.m.geometry.dispose();
        for (var q = 0; q < 4; q++) {
          var sh = new T.Mesh(shredGeo, tapeMat); sh.position.copy(sw.g.position); sh.position.y -= 0.3 + q * 0.2;
          debris.push({ m: sh, v: new T.Vector3((Math.random() - .5) * 1.5, (Math.random() - .5) * 1.5, (Math.random() - .5) * 1.5), life: 2.5 }); scene.add(sh);
        }
      }
    }
    function fire(n, hot) {
      for (var i = 0; i < n; i++) {
        var pk = new T.Mesh(pktGeo, solid(hot ? '#ffffff' : '#c8ffd9'));
        pk.position.copy(camW).add(new T.Vector3(i % 2 ? 0.5 : -0.5, -0.45, -1.3));
        pk.userData = { dir: new T.Vector3((Math.random() - .5) * 0.4, 0.15, -1).normalize(), delay: i * 0.09, life: 4 };
        scene.add(pk); packets.push(pk);
      }
    }

    /* ---------- events from the console ---------- */
    function short(w) { return w ? String(w).replace('…', '..') : '….'; }
    function amt(v) { return v == null ? '' : v >= 100 ? Math.round(v) : v >= 1 ? v.toFixed(2) : v.toFixed(3); }
    document.addEventListener('mf:wire', function (e) {
      var d = e.detail || {}, tr = d.t || {};
      if (d.kind === 'mine') { logl('-- node linked', '#ffb347'); glow = 1; settle(20); return; }
      packetTimes.push(Date.now());
      if (d.kind === 'sell') {
        var big = (tr.sol || 0) >= 5, n = big ? 3 : 1;
        for (var i = 0; i < n; i++) spawn();
        if (big) red = 1;
        logl('!! ' + short(tr.wallet) + ' -' + amt(tr.sol), '#ffb347');
      } else {
        var whale = d.kind === 'whale';
        fire(whale ? 10 : Math.min(8, 3 + Math.round(tr.sol || 0)), whale);
        logl('>> ' + short(tr.wallet) + ' +' + amt(tr.sol), whale ? '#ffffff' : '#7dffa6');
      }
      settle(70);
    });
    document.addEventListener('mf:cipher', function (e) { var d = e.detail || {}; cipher = Math.max(0, Math.min(100, +d.pct || 0)); idle = !!d.idle; dirty = true; settle(60); });
    document.addEventListener('mf:level', function () { flash = 1.4; shake = 1; settle(60); });

    /* ---------- drawing ---------- */
    function paint() {
      var n = Math.round(total * shownC / 100);
      for (var p = 0; p < PL; p++) {
        for (var id = 0; id < N * N; id++) { var gi = p * N * N + id, on = rank[gi] < n; rings[p].setColorAt(id, on ? (flash > 0 || glow > 0.3 || rank[gi] > n - 6 ? HOT : LIT) : DIM); }
        rings[p].instanceColor.needsUpdate = true;
      }
    }
    var dirty = true;
    function drawScreens() {
      screens.forEach(function (sc) {
        var x = sc.x, W2 = sc.c.width, H2 = sc.c.height;
        x.fillStyle = red > 0.05 ? '#1a0503' : '#010d05'; x.fillRect(0, 0, W2, H2); x.font = '15px VT323, monospace'; x.textBaseline = 'top';
        if (sc.kind === 'tape') {
          if (!feed.length) { x.fillStyle = '#2f8a52'; x.fillText(idle ? 'NO CARRIER' : 'WIRE QUIET', 8, 6); }
          feed.forEach(function (l, i) { x.fillStyle = l[1]; x.fillText(l[0], 8, 6 + i * 19); });
        } else if (sc.kind === 'cipher') {
          x.fillStyle = '#7dffa6'; x.fillText(idle ? 'MF-7  BREACH NOT OPEN' : 'MF-7 CIPHER', 8, 6);
          x.font = '34px VT323, monospace'; x.fillStyle = '#e8fff0'; x.fillText(shownC.toFixed(1) + '%', 8, 26);
          x.fillStyle = '#123d22'; x.fillRect(8, 80, W2 - 16, 14); x.fillStyle = '#7dffa6'; x.fillRect(8, 80, (W2 - 16) * shownC / 100, 14);
        } else {
          x.fillStyle = swarms.length ? '#ff5a47' : '#7dffa6'; x.fillText(swarms.length ? 'TRACE SWARMS' : 'SECTOR CLEAR', 8, 6);
          x.font = '38px VT323, monospace'; x.fillText(String(swarms.length), 8, 28);
          var cx = W2 * 0.72, cy = H2 * 0.58; x.strokeStyle = '#1e6b3e';
          for (var k = 1; k < 3; k++) { x.beginPath(); x.arc(cx, cy, k * 18, 0, 7); x.stroke(); }
          var sweep = t * 2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(sweep) * 36, cy + Math.sin(sweep) * 36); x.stroke();
          swarms.forEach(function (sw) { x.fillStyle = '#ff5a47'; x.fillRect(cx + sw.g.position.x * 6, cy + (sw.g.position.z + 8) * 4, 4, 4); });
        }
        sc.tx.needsUpdate = true;
      });
      var now = Date.now(); packetTimes = packetTimes.filter(function (x) { return now - x < 60000; });
      hud();
    }
    var hudEls = { pct: document.getElementById('vpct'), warn: document.getElementById('vwarn'), rate: document.getElementById('vrate') };
    var lastLabel = '';
    function hud() {
      if (hudEls.pct) hudEls.pct.textContent = idle ? 'breach not open' : 'cipher ' + shownC.toFixed(1) + '%';
      if (hudEls.warn) { hudEls.warn.hidden = !swarms.length; hudEls.warn.textContent = swarms.length === 1 ? 'trace swarm inbound' : swarms.length + ' trace swarms inbound'; }
      if (hudEls.rate) hudEls.rate.textContent = packetTimes.length + ' on the wire / min';
      var label = 'Bridge view of MF-7 in orbit. Cipher ' + Math.round(shownC) + ' percent broken. ' + (swarms.length ? swarms.length + (swarms.length === 1 ? ' trace swarm' : ' trace swarms') + ' near the ship.' : 'No trace swarms nearby.');
      if (label !== lastLabel) { cvs.setAttribute('aria-label', label); lastLabel = label; }
    }

    function step(dt) {
      t += dt;
      var sh = (flash > 0 ? flash * 0.012 : 0) + (red > 0 ? red * 0.006 : 0) + shake * 0.01;
      cam.position.set(Math.sin(t * 0.5) * 0.05 + (Math.random() - .5) * sh, Math.sin(t * 0.7) * 0.03 + (Math.random() - .5) * sh, 0);
      cam.rotation.set(Math.sin(t * 0.3) * 0.01, Math.sin(t * 0.2) * 0.02, Math.sin(t * 0.25) * 0.01); camW.copy(cam.position);
      shake = Math.max(0, shake - dt * 1.5);
      stack.rotation.y += dt * (flash > 0 ? 1.2 : idle ? 0.08 : 0.3); hab.rotation.y -= dt * 0.12;
      station.rotation.z = Math.sin(t * 0.15) * 0.08; earth.rotation.y += dt * 0.01;
      lamps.forEach(function (l, i) { l.visible = idle ? i % 5 === 0 : Math.sin(t * 2 + i * 1.7) > -0.2; });
      if (red > 0) { scene.background.copy(BG).lerp(RED, red * 0.9); red = Math.max(0, red - dt * 0.25); } else scene.background.copy(BG);
      if (shownC !== cipher) { shownC += (cipher - shownC) * Math.min(1, dt * 2); if (Math.abs(cipher - shownC) < 0.05) shownC = cipher; paint(); dirty = true; }
      if (flash > 0) { flash -= dt; paint(); if (flash <= 0) paint(); }
      if (glow > 0) { glow = Math.max(0, glow - dt * 1.5); paint(); }

      for (var si = swarms.length - 1; si >= 0; si--) {
        var sw = swarms[si];
        // A swarm that has hunted for 90 seconds pulls back to the station and folds away.
        if (!sw.leaving && t - sw.born > 90) { sw.leaving = true; sw.hover.copy(station.position); }
        var y0 = sw.hover.y + (sw.leaving ? 0 : Math.sin(t * 1.4 + sw.phase) * 0.15);
        tmp.set(sw.hover.x, y0, sw.hover.z).sub(sw.g.position); var d = tmp.length();
        if (sw.leaving && d < 1.2) { kill(sw); dirty = true; continue; }
        if (d > 0.1) sw.g.position.addScaledVector(tmp.normalize(), Math.min(d, (sw.arrived && !sw.leaving ? 0.6 : 2.6) * dt));
        if (d < 1.5 && !sw.leaving) sw.arrived = 1;
        sw.g.lookAt(camW);
        sw.tents.forEach(function (tn, i) { var want = sw.arrived && !sw.leaving ? (0.55 + 0.45 * Math.max(0, Math.sin(t * 0.8 + i * 1.3 + sw.phase))) : 0; tn.reach += (want - tn.reach) * Math.min(1, dt * 1.5); drawTent(sw, tn); });
        sw.eye.scale.setScalar(1 + (sw.arrived ? 0.4 : 0) + Math.sin(t * 8) * 0.08);
        sw.cards.forEach(function (c) { var a = c.ph + t * c.sp; c.m.position.set(sw.g.position.x + Math.cos(a) * c.r, sw.g.position.y + 0.05 + Math.sin(a * 1.3 + c.tilt) * 0.18, sw.g.position.z + Math.sin(a) * c.r); c.m.rotation.set(a * 0.7 + c.tilt, -a, 0.4); });
      }

      packets = packets.filter(function (pk) {
        var u = pk.userData; if (u.delay > 0) { u.delay -= dt; pk.visible = false; return true; }
        pk.visible = true;
        var best = null, bd = 1e9;
        swarms.forEach(function (sw) { if (sw.leaving) return; var q = sw.g.position.distanceToSquared(pk.position); if (q < bd) { bd = q; best = sw; } });
        // With nothing to hunt, packets carry their compute to the core.
        var goal = best ? best.g.position : station.position;
        tmp.copy(goal).sub(pk.position).normalize(); u.dir.lerp(tmp, Math.min(1, dt * 3)).normalize();
        pk.position.addScaledVector(u.dir, 9 * dt); pk.rotation.x += dt * 8; u.life -= dt;
        if (best && best.g.position.distanceTo(pk.position) < 0.55) {
          scene.remove(pk); pk.material.dispose(); best.hp--;
          if (best.hp <= 0) { shed(best, 99, 99); kill(best); dirty = true; } else shed(best, Math.ceil(Q.cards / 3), 2);
          return false;
        }
        if (!best && pk.position.distanceTo(station.position) < 1.2) { scene.remove(pk); pk.material.dispose(); glow = Math.min(1, glow + 0.35); return false; }
        if (u.life <= 0) { scene.remove(pk); pk.material.dispose(); return false; }
        return true;
      });
      debris = debris.filter(function (c) {
        c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 3; c.m.rotation.y += dt * 2; c.life -= dt;
        if (c.m.material !== tapeMat) c.m.material.opacity = Math.max(0, c.life / 2.5);
        if (c.life <= 0) { scene.remove(c.m); if (c.m.material !== tapeMat) c.m.material.dispose(); return false; }
        return true;
      });
    }

    /* ---------- the loop: runs only while the view can be seen ---------- */
    var seen = true, last = performance.now(), tick = 0, raf = 0, settleLeft = 0;
    function covered() { var w = document.getElementById('win'), i = document.getElementById('intro'); return (w && !w.hidden) || (i && !i.hidden); }
    function live() { return seen && !document.hidden && !covered(); }
    function loop(now) {
      raf = 0;
      var dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
      if (!live()) return;
      step(dt);
      tick += dt; if (tick > 0.2 || dirty) { tick = 0; dirty = false; drawScreens(); }
      renderer.render(scene, cam);
      raf = requestAnimationFrame(loop);
    }
    function wake() { if (calm) { settle(0); return; } if (!raf && live()) { last = performance.now(); raf = requestAnimationFrame(loop); } }
    // Reduced motion: no constant movement. Each event plays out in a few quick, still frames.
    function settle(n) {
      if (!calm) { wake(); return; }
      settleLeft = Math.max(settleLeft, n);
      for (var i = 0; i < settleLeft; i++) step(0.03);
      settleLeft = 0; drawScreens(); renderer.render(scene, cam);
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; wake(); }).observe(view);
    document.addEventListener('visibilitychange', wake);
    if ('MutationObserver' in window) {
      var mo = new MutationObserver(wake);
      ['win', 'intro'].forEach(function (id) { var n = document.getElementById(id); if (n) mo.observe(n, { attributes: true, attributeFilter: ['hidden'] }); });
    }
    function resize() {
      var w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); buildCockpit(); dirty = true;
      if (calm || !raf) settle(1);
    }
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);

    paint();
    if (calm) settle(120); else wake();
    // matrix.js may have sent the breach state before three.js finished loading.
    if (window.MF_VIEW_STATE) document.dispatchEvent(new CustomEvent('mf:cipher', { detail: window.MF_VIEW_STATE }));
    window.MF_VIEW = { swarms: function () { return swarms.length; }, packets: function () { return packets.length; }, cipher: function () { return shownC; } };
  }
})();
