// SHA-256 proof-of-work for the "mine a block" program. Plain JS, so it runs in a Web Worker and in the Node tests.
// Message in: { prefix, zeros }. Hashes prefix + nonce (decimal) until the hash starts with `zeros` hex zeros.
// Messages out: { type: 'tick', tries, rate, hex, best, bestNonce } a few times a second, then { type: 'found', nonce, hex, tries }.
(function () {
  'use strict';
  var K = new Uint32Array(64), H0 = new Uint32Array(8);
  (function () {
    // The constants are the fractional parts of the cube roots (K) and square roots (H0) of the first primes.
    var ps = [], c = 2;
    while (ps.length < 64) { var ok = true; for (var d = 2; d * d <= c; d++) if (c % d === 0) { ok = false; break; } if (ok) ps.push(c); c++; }
    for (var i = 0; i < 64; i++) { var f = Math.cbrt(ps[i]); K[i] = ((f - Math.floor(f)) * 4294967296) >>> 0; }
    for (i = 0; i < 8; i++) { f = Math.sqrt(ps[i]); H0[i] = ((f - Math.floor(f)) * 4294967296) >>> 0; }
  })();
  var W = new Uint32Array(64), buf = new Uint8Array(512), out = new Uint32Array(8);

  // Hashes buf[0..len) into out. Pads buf in place.
  function sha(len) {
    var nb = ((len + 8) >> 6) + 1, total = nb * 64, i;
    for (i = len; i < total; i++) buf[i] = 0;
    buf[len] = 0x80;
    var bits = len * 8;
    buf[total - 4] = bits >>> 24; buf[total - 3] = (bits >>> 16) & 255; buf[total - 2] = (bits >>> 8) & 255; buf[total - 1] = bits & 255;
    var h0 = H0[0], h1 = H0[1], h2 = H0[2], h3 = H0[3], h4 = H0[4], h5 = H0[5], h6 = H0[6], h7 = H0[7];
    for (var blk = 0; blk < nb; blk++) {
      var o = blk * 64;
      for (i = 0; i < 16; i++) W[i] = (buf[o + i * 4] << 24) | (buf[o + i * 4 + 1] << 16) | (buf[o + i * 4 + 2] << 8) | buf[o + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var x = W[i - 15], y = W[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    out[0] = h0; out[1] = h1; out[2] = h2; out[3] = h3; out[4] = h4; out[5] = h5; out[6] = h6; out[7] = h7;
  }
  function hex() { var s = ''; for (var i = 0; i < 8; i++) s += ('0000000' + out[i].toString(16)).slice(-8); return s; }
  function zerosOf() { var n = 0; for (var i = 0; i < 8; i++) { var w = out[i]; if (w === 0) { n += 8; continue; } return n + Math.clz32(w) / 4 | 0; } return n; }

  self.onmessage = function (e) {
    var prefix = new TextEncoder().encode(String(e.data.prefix)), zeros = Math.max(1, Math.min(8, e.data.zeros | 0));
    if (prefix.length > 400) prefix = prefix.subarray(0, 400);
    buf.set(prefix);
    var shift = 32 - 4 * zeros, nonce = 0, best = -1, bestHex = '', bestNonce = 0, t0 = Date.now(), last = t0, digits = [];
    for (;;) {
      // Write the nonce as decimal digits after the prefix.
      var n = nonce, k = 0;
      do { digits[k++] = 48 + (n % 10); n = Math.floor(n / 10); } while (n > 0);
      for (var i = 0; i < k; i++) buf[prefix.length + i] = digits[k - 1 - i];
      sha(prefix.length + k);
      if ((shift === 0 ? out[0] : out[0] >>> shift) === 0) { self.postMessage({ type: 'found', nonce: nonce, hex: hex(), tries: nonce + 1 }); return; }
      if ((nonce & 1023) === 0) {
        var z = zerosOf();
        if (z > best) { best = z; bestHex = hex(); bestNonce = nonce; }
        var now = Date.now();
        if (now - last > 200) { last = now; self.postMessage({ type: 'tick', tries: nonce + 1, rate: Math.round((nonce + 1) / ((now - t0) / 1000)), hex: hex(), best: bestHex, bestNonce: bestNonce }); }
      }
      nonce++;
    }
  };
})();
