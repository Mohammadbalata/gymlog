// Generates the PWA / iOS icons as PNGs with zero dependencies.
// Draws a green dumbbell on the dark app background. Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x10, 0x14, 0x18];
const FG = [0x22, 0xc5, 0x5e];

// Shapes in normalized 0..1 coordinates: [x0, y0, x1, y1, radius]
const SHAPES = [
  [0.27, 0.465, 0.73, 0.535, 0.01], // bar
  [0.22, 0.31, 0.31, 0.69, 0.035], // inner plates
  [0.69, 0.31, 0.78, 0.69, 0.035],
  [0.14, 0.38, 0.22, 0.62, 0.03], // outer plates
  [0.78, 0.38, 0.86, 0.62, 0.03],
];

function inRoundRect(x, y, [x0, y0, x1, y1, r]) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size) {
  const SS = 4; // supersampling for anti-aliasing
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const nx = (x + (sx + 0.5) / SS) / size;
          const ny = (y + (sy + 0.5) / SS) / size;
          if (SHAPES.some((s) => inRoundRect(nx, ny, s))) hits++;
        }
      const a = hits / (SS * SS);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(BG[i] * (1 - a) + FG[i] * a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
const out = {
  'icon-192.png': 192,
  'icon-512.png': 512,
  'icon-512-maskable.png': 512,
  'apple-touch-icon.png': 180,
};
for (const [name, size] of Object.entries(out)) {
  writeFileSync(`public/icons/${name}`, png(size));
  console.log('wrote', name);
}

const rects = SHAPES.map(
  ([x0, y0, x1, y1, r]) =>
    `<rect x="${x0 * 64}" y="${y0 * 64}" width="${(x1 - x0) * 64}" height="${(y1 - y0) * 64}" rx="${r * 64}"/>`,
).join('');
writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#101418"/><g fill="#22C55E">${rects}</g></svg>\n`,
);
console.log('wrote favicon.svg');
