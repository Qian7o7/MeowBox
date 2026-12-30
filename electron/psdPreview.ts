import { nativeImage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Extracts and caches a JPEG preview for a Photoshop (.psd) file.
 * 1. Fast path: embedded Image Resource 1036 (JPEG thumbnail).
 * 2. Fallback: decodes composite 8-bit RGB image data (Raw or PackBits RLE),
 *    handling SAI2/CSP PSDs that omit resource 1036.
 */
export async function ensurePsdPreview(
  psdPath: string,
  cacheDir: string
): Promise<string | null> {
  try {
    const stat = await fs.promises.stat(psdPath);
    const key = crypto
      .createHash('sha1')
      .update(`${path.resolve(psdPath).toLowerCase()}|${stat.mtimeMs}|${stat.size}`)
      .digest('hex');
    const outPath = path.join(cacheDir, `psd_${key}.jpg`);
    if (fs.existsSync(outPath)) return outPath;

    const fd = await fs.promises.open(psdPath, 'r');
    try {
      const header = Buffer.alloc(26);
      const hRead = await fd.read(header, 0, 26, 0);
      if (hRead.bytesRead < 26 || header.toString('ascii', 0, 4) !== '8BPS') {
        return null;
      }

      const channels = header.readUInt16BE(12);
      const height = header.readUInt32BE(14);
      const width = header.readUInt32BE(18);
      const depth = header.readUInt16BE(22);
      const colorMode = header.readUInt16BE(24);

      let offset = 26;

      // Color Mode Data length
      const lenBuf = Buffer.alloc(4);
      await fd.read(lenBuf, 0, 4, offset);
      const colorDataLen = lenBuf.readUInt32BE(0);
      offset += 4 + colorDataLen;

      // Image Resources length
      await fd.read(lenBuf, 0, 4, offset);
      const resLen = lenBuf.readUInt32BE(0);
      offset += 4;
      const resEnd = offset + resLen;

      // Fast path: scan 8BIM blocks for resource 1036 (JPEG thumbnail)
      const safeResLen = Math.min(resLen, 32 * 1024 * 1024);
      if (safeResLen > 12) {
        const resBuf = Buffer.alloc(safeResLen);
        await fd.read(resBuf, 0, safeResLen, offset);
        let p = 0;
        while (p + 12 <= resBuf.length) {
          if (resBuf.toString('ascii', p, p + 4) !== '8BIM') break;
          p += 4;
          const resId = resBuf.readUInt16BE(p);
          p += 2;
          const nameLen = resBuf[p];
          // Pascal string padded to even length including length byte
          p += 1 + nameLen;
          if ((1 + nameLen) % 2 !== 0) p += 1;
          if (p + 4 > resBuf.length) break;
          const blockSize = resBuf.readUInt32BE(p);
          p += 4;
          if (p + blockSize > resBuf.length) break;

          if (resId === 1036 && blockSize > 28) {
            // Thumbnail resource header is 28 bytes followed by raw JPEG bytes
            const jpgBuf = resBuf.subarray(p + 28, p + blockSize);
            if (jpgBuf.length > 4 && jpgBuf[0] === 0xff && jpgBuf[1] === 0xd8) {
              await fs.promises.mkdir(cacheDir, { recursive: true });
              await fs.promises.writeFile(outPath, jpgBuf);
              return outPath;
            }
          }

          p += blockSize + (blockSize % 2);
        }
      }

      // Fallback: decode composite 8-bit RGB image data (guard against huge files)
      if (
        depth !== 8 ||
        colorMode !== 3 ||
        channels < 3 ||
        width <= 0 ||
        height <= 0 ||
        width * height > 24_000_000
      ) {
        return null;
      }

      offset = resEnd;
      // Layer & Mask Info length
      await fd.read(lenBuf, 0, 4, offset);
      const layerMaskLen = lenBuf.readUInt32BE(0);
      offset += 4 + layerMaskLen;

      if (offset + 2 >= stat.size) return null;
      const compBuf = Buffer.alloc(2);
      await fd.read(compBuf, 0, 2, offset);
      const compression = compBuf.readUInt16BE(0);
      offset += 2;

      const planePixels = width * height;
      const maxRead = Math.min(stat.size - offset, 64 * 1024 * 1024);
      if (maxRead <= 0) return null;

      let rgbPlanes: Uint8Array[] = [];

      if (compression === 0) {
        // Raw uncompressed planar data
        const needed = planePixels * 3;
        if (offset + needed > stat.size) return null;
        for (let c = 0; c < 3; c++) {
          const plane = Buffer.alloc(planePixels);
          await fd.read(plane, 0, planePixels, offset + c * planePixels);
          rgbPlanes.push(plane);
        }
      } else if (compression === 1) {
        // PackBits RLE planar data
        const rleCountBytes = channels * height * 2;
        if (offset + rleCountBytes > stat.size) return null;
        const countsBuf = Buffer.alloc(rleCountBytes);
        await fd.read(countsBuf, 0, rleCountBytes, offset);
        offset += rleCountBytes;

        const dataBuf = Buffer.alloc(maxRead - rleCountBytes);
        await fd.read(dataBuf, 0, dataBuf.length, offset);

        let srcPos = 0;
        for (let c = 0; c < 3; c++) {
          const plane = new Uint8Array(planePixels);
          let dstPos = 0;
          for (let row = 0; row < height; row++) {
            const byteCount = countsBuf.readUInt16BE((c * height + row) * 2);
            const rowEnd = Math.min(dataBuf.length, srcPos + byteCount);
            const dstRowEnd = (row + 1) * width;
            while (srcPos < rowEnd && dstPos < dstRowEnd) {
              let n = dataBuf.readInt8(srcPos++);
              if (n >= 0) {
                const count = n + 1;
                for (let k = 0; k < count && srcPos < rowEnd && dstPos < dstRowEnd; k++) {
                  plane[dstPos++] = dataBuf[srcPos++];
                }
              } else if (n !== -128) {
                const count = -n + 1;
                if (srcPos < rowEnd) {
                  const val = dataBuf[srcPos++];
                  for (let k = 0; k < count && dstPos < dstRowEnd; k++) {
                    plane[dstPos++] = val;
                  }
                }
              }
            }
            srcPos = rowEnd;
            dstPos = dstRowEnd;
          }
          rgbPlanes.push(plane);
        }
      } else {
        return null;
      }

      // Downsample cleanly to <= 760px wide while building BGRA buffer for Electron nativeImage
      const scale = Math.min(1, 760 / Math.max(width, height));
      const outW = Math.max(1, Math.round(width * scale));
      const outH = Math.max(1, Math.round(height * scale));
      const bgra = Buffer.alloc(outW * outH * 4);

      const rPlane = rgbPlanes[0];
      const gPlane = rgbPlanes[1];
      const bPlane = rgbPlanes[2];

      for (let y = 0; y < outH; y++) {
        const sy = Math.min(height - 1, Math.floor(y / scale));
        for (let x = 0; x < outW; x++) {
          const sx = Math.min(width - 1, Math.floor(x / scale));
          const si = sy * width + sx;
          const di = (y * outW + x) * 4;
          bgra[di] = bPlane[si];
          bgra[di + 1] = gPlane[si];
          bgra[di + 2] = rPlane[si];
          bgra[di + 3] = 255;
        }
      }

      const img = nativeImage.createFromBitmap(bgra, { width: outW, height: outH });
      if (img.isEmpty()) return null;
      const jpg = img.toJPEG(86);
      await fs.promises.mkdir(cacheDir, { recursive: true });
      await fs.promises.writeFile(outPath, jpg);
      return outPath;
    } finally {
      await fd.close();
    }
  } catch {
    return null;
  }
}
