// Draws the Satu SEO icon (a white magnifier on a teal rounded square) as PNGs with no dependencies.
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const TEAL = [0x14, 0xb8, 0xa6];
const WHITE = [0xff, 0xff, 0xff];
const SAMPLES = 4; // supersampling per axis, for smooth edges

/** Coverage of the icon shapes at a point in a 1×1 unit square: 0 = background, 1 = teal, 2 = white. */
function shapeAt(x, y) {
  // Rounded square
  const r = 0.22;
  const dx = Math.max(r - x, 0, x - (1 - r));
  const dy = Math.max(r - y, 0, y - (1 - r));
  if (dx * dx + dy * dy > r * r) return 0;
  // Magnifier ring
  const cx = 0.43, cy = 0.43, outer = 0.23, inner = 0.145;
  const d = Math.hypot(x - cx, y - cy);
  if (d <= outer && d >= inner) return 2;
  // Handle: a thick segment from the ring towards the bottom-right
  const ax = 0.6, ay = 0.6, bx = 0.78, by = 0.78, w = 0.065;
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  if (Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))) <= w) return 2;
  return 1;
}

function render(size) {
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = [0]; // filter type: none
    for (let px = 0; px < size; px++) {
      let teal = 0, white = 0;
      for (let sy = 0; sy < SAMPLES; sy++)
        for (let sx = 0; sx < SAMPLES; sx++) {
          const s = shapeAt((px + (sx + 0.5) / SAMPLES) / size, (py + (sy + 0.5) / SAMPLES) / size);
          if (s === 1) teal++;
          else if (s === 2) white++;
        }
      const n = SAMPLES * SAMPLES;
      const alpha = (teal + white) / n;
      const mix = alpha ? white / (teal + white) : 0;
      const rgb = TEAL.map((c, i) => Math.round(c + (WHITE[i] - c) * mix));
      row.push(...rgb, Math.round(alpha * 255));
    }
    rows.push(Buffer.from(row));
  }
  return png(size, Buffer.concat(rows));
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(new URL(`../static/icons/icon-${size}.png`, import.meta.url), render(size));
}
console.log("Wrote icons 16, 32, 48, 128");
