'use strict';
// Link-preview and share images (1200 x 630 PNG) in the terminal's look, drawn in plain JS with a VT323 glyph atlas.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { encodePng } = require('./png');

const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'vt323-atlas.json'), 'utf8'));
const FONTS = {};
for (const k of Object.keys(RAW)) { const f = RAW[k]; FONTS[k] = { W: f.W, H: f.H, glyphs: f.glyphs, alpha: zlib.gunzipSync(Buffer.from(f.data, 'base64')) }; }
const W = 1200, H = 630;
const COLORS = { hot: [212, 255, 224], ph: [125, 255, 166], dim: [47, 138, 82], faint: [21, 74, 42], amber: [255, 179, 71] };

// size: 40, 80 (40 doubled), 112 or 224 (112 doubled). The doubled sizes keep the pixel look.
function fontFor(size) { return size >= 224 ? [FONTS[112], 2] : size >= 112 ? [FONTS[112], 1] : size >= 80 ? [FONTS[40], 2] : [FONTS[40], 1]; }
function glyph(f, ch) { return f.glyphs[ch.codePointAt(0)] || f.glyphs[63]; }
function measure(text, size) { const [f, s] = fontFor(size); let w = 0; for (const ch of text) w += glyph(f, ch)[1] * s; return w; }
// Largest of the given sizes that fits in maxW.
function fit(text, sizes, maxW) { for (const s of sizes) if (measure(text, s) <= maxW) return s; return sizes[sizes.length - 1]; }

function stamp(mask, text, x, y, size) {
  const [f, s] = fontFor(size);
  let cx = Math.round(x);
  for (const ch of text) {
    const [gx, gw] = glyph(f, ch);
    for (let yy = 0; yy < f.H * s; yy++) {
      const py = y + yy; if (py < 0 || py >= H) continue;
      const row = ((yy / s) | 0) * f.W + gx;
      for (let xx = 0; xx < gw * s; xx++) {
        const px = cx + xx; if (px < 0 || px >= W) continue;
        const a = f.alpha[row + ((xx / s) | 0)];
        if (a > mask[py * W + px]) mask[py * W + px] = a;
      }
    }
    cx += gw * s;
  }
}
// Box blur, three passes, for the phosphor glow.
function blur(src, r) {
  let a = Float32Array.from(src), b = new Float32Array(W * H);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) { let acc = 0; const o = y * W; for (let x = -r; x < W; x++) { if (x + r < W) acc += a[o + x + r]; if (x - r - 1 >= 0) acc -= a[o + x - r - 1]; if (x >= 0) b[o + x] = acc / (2 * r + 1); } }
    for (let x = 0; x < W; x++) { let acc = 0; for (let y = -r; y < H; y++) { if (y + r < H) acc += b[(y + r) * W + x]; if (y - r - 1 >= 0) acc -= b[(y - r - 1) * W + x]; if (y >= 0) a[y * W + x] = acc / (2 * r + 1); } }
  }
  return a;
}

// lines: [{ text, size, color, x, y, align }]. y is the top of the line.
function render(lines) {
  const rgb = Buffer.alloc(W * H * 3);
  // The tube: a dark green centre fading to black at the edges.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - W / 2) / (W * 0.6), dy = (y - H * 0.45) / (H * 0.62), d = Math.min(1, Math.sqrt(dx * dx + dy * dy));
    const i = (y * W + x) * 3, k = 1 - d * d;
    rgb[i] = 1 + 2 * k; rgb[i + 1] = 9 + 14 * k; rgb[i + 2] = 4 + 7 * k;
  }
  const glow = new Uint8Array(W * H), masks = [];
  for (const l of lines) {
    const m = new Uint8Array(W * H), x = l.align === 'center' ? (W - measure(l.text, l.size)) / 2 : l.align === 'right' ? W - l.x - measure(l.text, l.size) : l.x;
    stamp(m, l.text, x, l.y, l.size);
    if (l.color !== 'faint' && l.color !== 'dim') for (let i = 0; i < m.length; i++) if (m[i] > glow[i]) glow[i] = m[i];
    masks.push([m, COLORS[l.color] || COLORS.ph]);
  }
  const g = blur(glow, 9);
  for (let i = 0; i < W * H; i++) {
    const a = Math.min(1, g[i] / 255 * 1.6) * 0.55; if (a <= 0.004) continue;
    const o = i * 3; rgb[o] += (125 - rgb[o]) * a; rgb[o + 1] += (255 - rgb[o + 1]) * a; rgb[o + 2] += (166 - rgb[o + 2]) * a;
  }
  for (const [m, c] of masks) for (let i = 0; i < W * H; i++) {
    const a = m[i] / 255; if (!a) continue;
    const o = i * 3; rgb[o] += (c[0] - rgb[o]) * a; rgb[o + 1] += (c[1] - rgb[o + 1]) * a; rgb[o + 2] += (c[2] - rgb[o + 2]) * a;
  }
  // Frame, then scanlines.
  for (let x = 40; x < W - 40; x++) for (const y of [96, H - 96]) { const o = (y * W + x) * 3; rgb[o] = 21; rgb[o + 1] = 74; rgb[o + 2] = 42; }
  for (let y = 2; y < H; y += 3) for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; rgb[o] = rgb[o] * 0.72; rgb[o + 1] = rgb[o + 1] * 0.72; rgb[o + 2] = rgb[o + 2] * 0.72; }
  return encodePng(rgb, W, H);
}

// The site's default preview, and one per shared score.
function chrome(host, symbol) {
  return [
    { text: 'mf-7.ledger.core  breach console', size: 40, color: 'ph', x: 48, y: 38 },
    { text: host, size: 40, color: 'dim', x: 48, y: H - 76 },
    { text: symbol ? '$' + symbol : '', size: 40, color: 'hot', x: 48, y: H - 76, align: 'right' },
  ];
}
function siteCard({ host, symbol, mint, status }) {
  const l = chrome(host, '');
  l.push({ text: 'MF-7', size: 224, color: 'hot', y: 118, align: 'center' });
  const sub = status || 'JOIN THE BOTNET';
  l.push({ text: sub, size: fit(sub, [112, 80], W - 120), color: 'ph', y: 330, align: 'center' });
  if (symbol) l.push({ text: '$' + symbol, size: 40, color: 'hot', y: H - 76, x: 48, align: 'right' });
  return render(l);
}
function scoreCard({ host, symbol, big, line }) {
  const l = chrome(host, symbol);
  l.push({ text: big, size: fit(big, [224, 112, 80], W - 120), color: 'hot', y: 140, align: 'center' });
  l.push({ text: line, size: fit(line, [80, 40], W - 120), color: 'ph', y: 400, align: 'center' });
  return render(l);
}
module.exports = { siteCard, scoreCard, measure };
