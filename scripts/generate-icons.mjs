import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, '..', 'src', 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type None

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;

      // Rounded square mask
      const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
      const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
      const outside = dx * dx + dy * dy > radius * radius;

      if (outside) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Dark slate background (#0F172A) with cyan-teal/pink accent ring
      let r = 15;
      let g = 23;
      let b = 42;

      const cx = (x + 0.5) / size;
      const cy = (y + 0.5) / size;
      const dist = Math.hypot(cx - 0.5, cy - 0.5);

      // Draw sync ring + inner diamond (jewelry motif)
      if (dist >= 0.27 && dist <= 0.37) {
        if (cx < 0.5) {
          // TikTok cyan (#25F4EE)
          r = 37;
          g = 244;
          b = 238;
        } else {
          // TikTok rose (#FE2C55)
          r = 254;
          g = 44;
          b = 85;
        }
      } else if (Math.abs(cx - 0.5) + Math.abs(cy - 0.5) <= 0.16) {
        // White center gem
        r = 248;
        g = 250;
        b = 252;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function ensureIcons() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  for (const size of [16, 48, 128]) {
    const outPath = path.join(ICONS_DIR, `icon${size}.png`);
    if (!fs.existsSync(outPath)) {
      fs.writeFileSync(outPath, createIconPng(size));
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureIcons();
  console.log('Generated extension icons in src/icons/');
}
