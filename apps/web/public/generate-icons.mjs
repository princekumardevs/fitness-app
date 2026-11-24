/**
 * generate-icons.mjs
 * Generates PNG icons for the fitness app without external dependencies.
 * Renders a monochrome V-taper (inverted trapezoid) on a #0A0A0A rounded square.
 *
 * Uses only Node.js built-ins + zlib (stdlib) to write valid PNG files.
 */
import { createWriteStream } from 'fs';
import { createDeflate } from 'zlib';
import { Writable } from 'stream';

// ─── Minimal PNG encoder ────────────────────────────────────────────────────

function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u32be(n) {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32BE(n, 0);
  return b;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const dataBytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const crc = crc32(Buffer.concat([typeBytes, dataBytes]));
  return Buffer.concat([u32be(dataBytes.length), typeBytes, dataBytes, u32be(crc)]);
}

async function deflateBuffer(buf) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const d = createDeflate({ level: 6 });
    d.on('data', c => chunks.push(c));
    d.on('end', () => resolve(Buffer.concat(chunks)));
    d.on('error', reject);
    d.end(buf);
  });
}

async function encodePNG(pixels, w, h) {
  // pixels is Uint8Array of RGBA, row-major
  // Build raw scanlines (filter byte 0 = None, then RGBA)
  const rawRows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.allocUnsafe(1 + w * 4);
    row[0] = 0; // filter: None
    for (let x = 0; x < w; x++) {
      const src = (y * w + x) * 4;
      row[1 + x * 4] = pixels[src];
      row[1 + x * 4 + 1] = pixels[src + 1];
      row[1 + x * 4 + 2] = pixels[src + 2];
      row[1 + x * 4 + 3] = pixels[src + 3];
    }
    rawRows.push(row);
  }
  const raw = Buffer.concat(rawRows);
  const deflated = await deflateBuffer(raw);

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), // PNG signature
    chunk('IHDR', ihdr),
    chunk('IDAT', deflated),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ─── Rasterizer ────────────────────────────────────────────────────────────

/**
 * Signed distance from point (px,py) to filled rounded-rect [0..w]x[0..h], radius r.
 * Negative = inside.
 */
function sdRoundedRect(px, py, w, h, r) {
  const qx = Math.abs(px - w / 2) - w / 2 + r;
  const qy = Math.abs(py - h / 2) - h / 2 + r;
  return Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) - r;
}

/**
 * Signed distance from point P to line segment AB.
 */
function sdSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  const ex = px - (ax + t * dx), ey = py - (ay + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

/**
 * Signed distance from point to closed polygon outline with given half-width.
 * Returns true if pixel should be colored (stroke).
 */
function strokeTrapezoid(px, py, pts, hw) {
  const n = pts.length;
  let minDist = Infinity;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    minDist = Math.min(minDist, sdSegment(px, py, a[0], a[1], b[0], b[1]));
  }
  return minDist <= hw;
}

/**
 * Render an icon at [size x size] pixels.
 * @param {number} size  - output size in pixels
 * @param {boolean} maskable - if true, use 80% safe zone (mark inside 40% padding each side)
 */
function renderIcon(size, maskable = false) {
  const pixels = new Uint8Array(size * size * 4);

  // Background: #0A0A0A
  const bgR = 0x0A, bgG = 0x0A, bgB = 0x0A;
  // Stroke: #FFFFFF
  const fgR = 0xFF, fgG = 0xFF, fgB = 0xFF;

  // Corner radius proportional: ~22% of size (like rx="14" on 64px = 21.9%)
  const r = size * 0.218;
  // Stroke half-width: ~2px at 64px → ~3.1% of size
  const hw = size * 0.038;

  // Trapezoid vertices (inverted trapezoid = wide top, narrow bottom)
  // At 512px reference: top-left (80,128), top-right (432,128), bottom-right (304,400), bottom-left (208,400)
  // = x: 15.6%..84.4%, y: 25%..78.1%
  // Safe-zone inset for maskable: mark must be inside 80% (10% margin each side)
  const inset = maskable ? 0.1 : 0.0;
  const scale = 1 - inset * 2;
  const ox = size * inset;
  const oy = size * inset;
  const s = size * scale;

  const pts = [
    [ox + s * (80 / 512), oy + s * (128 / 512)],   // top-left
    [ox + s * (432 / 512), oy + s * (128 / 512)],  // top-right
    [ox + s * (304 / 512), oy + s * (400 / 512)],  // bottom-right
    [ox + s * (208 / 512), oy + s * (400 / 512)],  // bottom-left
  ];

  // Supersampling: 4x4 grid per pixel
  const SS = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgCov = 0, fgCov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          const sdBg = sdRoundedRect(px, py, size, size, r);
          if (sdBg <= 0) {
            bgCov++;
            if (strokeTrapezoid(px, py, pts, hw)) fgCov++;
          }
        }
      }
      const total = SS * SS;
      const alpha = bgCov / total;
      const fgAlpha = fgCov / total;

      const idx = (y * size + x) * 4;
      // Blend: fg over bg over transparent
      const a = Math.round(alpha * 255);
      const finalR = Math.round((fgAlpha * fgR + (alpha - fgAlpha) * bgR) / Math.max(alpha, 1e-6));
      const finalG = Math.round((fgAlpha * fgG + (alpha - fgAlpha) * bgG) / Math.max(alpha, 1e-6));
      const finalB = Math.round((fgAlpha * fgB + (alpha - fgAlpha) * bgB) / Math.max(alpha, 1e-6));

      pixels[idx] = finalR;
      pixels[idx + 1] = finalG;
      pixels[idx + 2] = finalB;
      pixels[idx + 3] = a;
    }
  }
  return pixels;
}

// ─── Main ───────────────────────────────────────────────────────────────────

const BASE = 'd:/Projects/fitness-app/apps/web/public';

const icons = [
  { file: 'pwa-192.png', size: 192, maskable: false },
  { file: 'pwa-512.png', size: 512, maskable: false },
  { file: 'pwa-512-maskable.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
  { file: 'favicon-32.png', size: 32, maskable: false },
  { file: 'favicon-16.png', size: 16, maskable: false },
];

for (const { file, size, maskable } of icons) {
  const pixels = renderIcon(size, maskable);
  const png = await encodePNG(pixels, size, size);
  const path = `${BASE}/${file}`;
  await new Promise((resolve, reject) => {
    const ws = createWriteStream(path);
    ws.on('finish', resolve);
    ws.on('error', reject);
    ws.end(png);
  });
  console.log(`✓ ${file} (${size}×${size}${maskable ? ' maskable' : ''})`);
}

console.log('\nAll icons generated!');
