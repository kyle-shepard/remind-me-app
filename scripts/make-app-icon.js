// Generates build/icon.png (a 512x512 teal "pill" app icon) with no external
// dependencies. electron-builder auto-detects build/icon.png and converts it to
// the .ico used for the installer and the packaged .exe. Run via
// `npm run make-app-icon`.
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const S = 512;
const px = Buffer.alloc(S * S * 4, 0);

function set(x, y, r, g, b, a) {
  const i = (y * S + x) * 4;
  px[i] = r;
  px[i + 1] = g;
  px[i + 2] = b;
  px[i + 3] = a;
}

const cx = S / 2,
  cy = S / 2,
  R = S * 0.4; // filled teal disc
const stripe = S * 0.022; // half-thickness of the white "split"
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d <= R) {
      // Anti-alias the outer edge across ~1.5px.
      const edge = R - d;
      const a = edge < 1.5 ? Math.round(255 * (edge / 1.5)) : 255;
      set(x, y, 45, 212, 191, Math.max(0, Math.min(255, a)));
    }
  }
}
// White "split" stripe across the middle so it reads as a pill/capsule.
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d <= R - 1 && Math.abs(y - cy) < stripe) {
      set(x, y, 240, 250, 248, 255);
    }
  }
}

// --- minimal PNG encoder (RGBA, 8-bit) ---
const crcTable = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0; // filter: none
  px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
}
const idat = zlib.deflateSync(raw);

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type RGBA
const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const png = Buffer.concat([
  sig,
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log('Wrote build/icon.png (%d bytes, %dx%d)', png.length, S, S);
