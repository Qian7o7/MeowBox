import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function scanPngEnd(buf: Buffer, start: number): number {
  let pos = start + 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    if (len > buf.length - pos - 12) return -1;
    pos += 12 + len;
    if (type === 'IEND') return pos;
  }
  return -1;
}

function scanJpegEnd(buf: Buffer, start: number): number {
  // Check third byte is valid JPEG marker prefix (FF E0..FF or DB/C0/C4)
  if (start + 4 >= buf.length) return -1;
  const b3 = buf[start + 3];
  const valid =
    (b3 >= 0xe0 && b3 <= 0xef) || b3 === 0xdb || b3 === 0xc0 || b3 === 0xc2 || b3 === 0xc4;
  if (!valid) return -1;

  let pos = start + 2;
  while (pos + 4 <= buf.length) {
    if (buf[pos] !== 0xff) return -1;
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) return -1;
    const marker = buf[pos++];
    if (marker === 0xd9) return pos; // EOI
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xda) {
      // Entropy-coded scan data: search for unescaped FF D9
      while (pos + 1 < buf.length) {
        if (buf[pos] === 0xff && buf[pos + 1] === 0xd9) {
          return pos + 2;
        }
        pos++;
      }
      return -1;
    }
    if (pos + 2 > buf.length) return -1;
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) return -1;
    pos += segLen;
  }
  return -1;
}

/**
 * Extracts embedded PNG, JPEG, and WebP image streams from a PureRef (.pur) board file.
 * Deduplicates identical streams by SHA-1 hash and saves them into outDir.
 */
export async function extractImagesFromPur(
  purPath: string,
  outDir: string,
  basePrefix: string
): Promise<string[]> {
  await fs.promises.mkdir(outDir, { recursive: true });
  const buf = await fs.promises.readFile(purPath);
  const seenHashes = new Set<string>();
  const savedPaths: string[] = [];

  const saveStream = async (slice: Buffer, ext: string) => {
    if (slice.length < 256) return; // skip tiny header/noise fragments
    const hash = crypto.createHash('sha1').update(slice).digest('hex');
    if (seenHashes.has(hash)) return;
    seenHashes.add(hash);

    const safePrefix = basePrefix.replace(/[\\/:*?"<>|]/g, '_').slice(0, 32) || 'pur';
    const fileName = `${safePrefix}_${String(savedPaths.length + 1).padStart(3, '0')}_${hash.slice(0, 6)}.${ext}`;
    const fullPath = path.join(outDir, fileName);
    await fs.promises.writeFile(fullPath, slice);
    savedPaths.push(fullPath);
  };

  let i = 0;
  while (i < buf.length - 12) {
    // PNG
    if (buf[i] === 0x89 && buf[i + 1] === 0x50 && buf.subarray(i, i + 8).equals(PNG_SIG)) {
      const end = scanPngEnd(buf, i);
      if (end > i) {
        await saveStream(buf.subarray(i, end), 'png');
        i = end;
        continue;
      }
    }

    // JPEG
    if (buf[i] === 0xff && buf[i + 1] === 0xd8 && buf[i + 2] === 0xff) {
      const end = scanJpegEnd(buf, i);
      if (end > i) {
        await saveStream(buf.subarray(i, end), 'jpg');
        i = end;
        continue;
      }
    }

    // WebP
    if (
      buf[i] === 0x52 &&
      buf[i + 1] === 0x49 &&
      buf[i + 2] === 0x46 &&
      buf[i + 3] === 0x46 &&
      i + 12 <= buf.length &&
      buf.toString('ascii', i + 8, i + 12) === 'WEBP'
    ) {
      const riffLen = buf.readUInt32LE(i + 4);
      const end = i + 8 + riffLen;
      if (riffLen > 64 && end <= buf.length) {
        await saveStream(buf.subarray(i, end), 'webp');
        i = end;
        continue;
      }
    }

    i++;
  }

  return savedPaths;
}
