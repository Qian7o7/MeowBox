import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapMultiPngInIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const entries = [];
  let offset = 6 + 16 * frames.length;
  for (const { size, buf } of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...frames.map((f) => f.buf)]);
}

function blend(rgba, idx, r, g, b, a) {
  const sa = Math.max(0, Math.min(1, a));
  const da = rgba[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * sa + rgba[idx] * da * (1 - sa)) / outA);
  rgba[idx + 1] = Math.round((g * sa + rgba[idx + 1] * da * (1 - sa)) / outA);
  rgba[idx + 2] = Math.round((b * sa + rgba[idx + 2] * da * (1 - sa)) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdfRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdfEllipse(px, py, cx, cy, rx, ry, rot = 0) {
  const dx = px - cx;
  const dy = py - cy;
  const ca = Math.cos(-rot);
  const sa = Math.sin(-rot);
  const lx = dx * ca - dy * sa;
  const ly = dx * sa + dy * ca;
  const qx = lx / rx;
  const qy = ly / ry;
  const len = Math.hypot(qx, qy);
  if (len === 0) return -Math.min(rx, ry);
  return (len - 1) * Math.min(rx, ry);
}

function fillTile(rgba, size, px, py, idx) {
  const cx = size / 2;
  const cy = size / 2;
  const d = sdfRoundRect(px, py, cx, cy, size * 0.455, size * 0.455, size * 0.22);
  if (d <= 0.8) {
    const cov = Math.max(0, Math.min(1, 0.8 - d));
    blend(rgba, idx, 11, 11, 14, cov);
    const rim = Math.abs(d + size * 0.008);
    if (rim < size * 0.008) {
      blend(rgba, idx, 255, 255, 255, (1 - rim / (size * 0.008)) * 0.14 * cov);
    }
  }
  return d;
}

// Option 2: Minimalist Single Cat Paw on Matte Pitch-Black Background
function renderSinglePaw(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;
      const dTile = fillTile(rgba, size, px, py, idx);
      if (dTile > 0.8) continue;
      const tileClip = Math.max(0, Math.min(1, 0.8 - dTile));

      // Paw silhouette (arm + rounded chunky palm + subtle toe bumps)
      const arm = sdfRoundRect(px, py, cx, cy + size * 0.34, size * 0.165, size * 0.22, size * 0.13);
      const palm = sdfEllipse(px, py, cx, cy + size * 0.11, size * 0.205, size * 0.165);
      const toeBump1 = sdfEllipse(px, py, cx - size * 0.145, cy - size * 0.01, size * 0.088, size * 0.095, -0.35);
      const toeBump2 = sdfEllipse(px, py, cx - size * 0.055, cy - size * 0.095, size * 0.086, size * 0.10, -0.1);
      const toeBump3 = sdfEllipse(px, py, cx + size * 0.055, cy - size * 0.095, size * 0.086, size * 0.10, 0.1);
      const toeBump4 = sdfEllipse(px, py, cx + size * 0.145, cy - size * 0.01, size * 0.088, size * 0.095, 0.35);

      const pawShape = smin(
        smin(arm, palm, size * 0.045),
        smin(smin(toeBump1, toeBump2, size * 0.025), smin(toeBump3, toeBump4, size * 0.025), size * 0.025),
        size * 0.04
      );

      const bottomFade = Math.max(0, Math.min(1, (cy + size * 0.43 - py) / (size * 0.09)));

      if (pawShape < 0.8) {
        const cov = Math.max(0, Math.min(1, 0.8 - pawShape)) * tileClip * bottomFade;
        blend(rgba, idx, 22, 22, 28, cov);
      }

      // Clean silver-white hairline contour on paw
      const strokeW = size * 0.015;
      const outline = Math.abs(pawShape) - strokeW / 2;
      if (outline < 0.8 && py < cy + size * 0.43) {
        const cov = Math.max(0, Math.min(1, 0.8 - outline)) * bottomFade * tileClip * 0.92;
        blend(rgba, idx, 226, 229, 242, cov);
      }

      // Geometric soft off-white / muted lavender toe beans (pads)
      const mainPad = smin(
        sdfEllipse(px, py, cx, cy + size * 0.115, size * 0.088, size * 0.068),
        Math.min(
          sdfEllipse(px, py, cx - size * 0.042, cy + size * 0.148, size * 0.056, size * 0.048),
          sdfEllipse(px, py, cx + size * 0.042, cy + size * 0.148, size * 0.056, size * 0.048)
        ),
        size * 0.028
      );
      const pad1 = sdfEllipse(px, py, cx - size * 0.14, cy + size * 0.0, size * 0.036, size * 0.048, -0.36);
      const pad2 = sdfEllipse(px, py, cx - size * 0.055, cy - size * 0.075, size * 0.037, size * 0.051, -0.1);
      const pad3 = sdfEllipse(px, py, cx + size * 0.055, cy - size * 0.075, size * 0.037, size * 0.051, 0.1);
      const pad4 = sdfEllipse(px, py, cx + size * 0.14, cy + size * 0.0, size * 0.036, size * 0.048, 0.36);
      const allPads = Math.min(mainPad, pad1, pad2, pad3, pad4);

      if (allPads < 0.8) {
        blend(rgba, idx, 232, 230, 246, Math.max(0, Math.min(1, 0.8 - allPads)) * tileClip * 0.94);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const outDir = path.resolve('build');
const assetsDir = path.resolve('src/assets');
const publicDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });
fs.mkdirSync(publicDir, { recursive: true });

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const frames = icoSizes.map((size) => ({ size, buf: renderSinglePaw(size) }));
const bySize = new Map(frames.map((f) => [f.size, f.buf]));

const ico = wrapMultiPngInIco(frames);

fs.writeFileSync(path.join(outDir, 'icon.png'), bySize.get(256));
fs.writeFileSync(path.join(outDir, 'tray-icon.png'), bySize.get(32));
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(assetsDir, 'app-icon.png'), bySize.get(128));
fs.writeFileSync(path.join(publicDir, 'icon.png'), bySize.get(256));

console.log(
  `[generate-placeholder-icon] Generated MeowBox Option 2 paw icon (${icoSizes.length} ICO sizes: ${icoSizes.join(', ')}) -> build/icon.ico, build/icon.png, build/tray-icon.png, src/assets/app-icon.png, public/icon.png`
);
