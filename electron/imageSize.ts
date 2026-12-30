import fs from 'node:fs';

const HEADER_BYTES = 65536;

export async function readImageDimensionsFast(
  filePath: string
): Promise<{ width: number; height: number }> {
  let handle: fs.promises.FileHandle | null = null;
  try {
    handle = await fs.promises.open(filePath, 'r');
    const buf = Buffer.alloc(HEADER_BYTES);
    const { bytesRead } = await handle.read(buf, 0, HEADER_BYTES, 0);
    if (bytesRead < 16) return { width: 0, height: 0 };
    const view = buf.subarray(0, bytesRead);

    // PSD: '8BPS', version@4, height@14 (BE), width@18 (BE)
    if (
      bytesRead >= 26 &&
      view[0] === 0x38 &&
      view[1] === 0x42 &&
      view[2] === 0x50 &&
      view[3] === 0x53
    ) {
      const height = view.readUInt32BE(14);
      const width = view.readUInt32BE(18);
      if (width > 0 && height > 0) return { width, height };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16 height@20 (BE)
    if (
      bytesRead >= 24 &&
      view[0] === 0x89 &&
      view[1] === 0x50 &&
      view[2] === 0x4e &&
      view[3] === 0x47
    ) {
      return {
        width: view.readUInt32BE(16),
        height: view.readUInt32BE(20),
      };
    }

    // GIF: GIF87a / GIF89a, width@6 height@8 (LE)
    if (
      bytesRead >= 10 &&
      view[0] === 0x47 &&
      view[1] === 0x49 &&
      view[2] === 0x46 &&
      view[3] === 0x38
    ) {
      return {
        width: view.readUInt16LE(6),
        height: view.readUInt16LE(8),
      };
    }

    // BMP: 'BM', width@18 height@22 (Int32LE)
    if (bytesRead >= 26 && view[0] === 0x42 && view[1] === 0x4d) {
      return {
        width: Math.abs(view.readInt32LE(18)),
        height: Math.abs(view.readInt32LE(22)),
      };
    }

    // WebP: RIFF....WEBP
    if (
      bytesRead >= 30 &&
      view.toString('ascii', 0, 4) === 'RIFF' &&
      view.toString('ascii', 8, 12) === 'WEBP'
    ) {
      const chunk = view.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && bytesRead >= 30) {
        const w = 1 + (view[24] | (view[25] << 8) | (view[26] << 16));
        const h = 1 + (view[27] | (view[28] << 8) | (view[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8L' && bytesRead >= 25 && view[20] === 0x2f) {
        const b1 = view[21];
        const b2 = view[22];
        const b3 = view[23];
        const b4 = view[24];
        const w = 1 + (((b2 & 0x3f) << 8) | b1);
        const h = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
        return { width: w, height: h };
      }
      if (
        chunk === 'VP8 ' &&
        bytesRead >= 30 &&
        view[23] === 0x9d &&
        view[24] === 0x01 &&
        view[25] === 0x2a
      ) {
        const w = view.readUInt16LE(26) & 0x3fff;
        const h = view.readUInt16LE(28) & 0x3fff;
        return { width: w, height: h };
      }
      return { width: 0, height: 0 };
    }

    // JPEG: scan SOF markers
    if (bytesRead >= 4 && view[0] === 0xff && view[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < bytesRead) {
        if (view[offset] !== 0xff) {
          offset++;
          continue;
        }
        // Skip fill 0xFF bytes
        while (offset < bytesRead && view[offset] === 0xff) offset++;
        if (offset >= bytesRead) break;
        const marker = view[offset];
        offset++;

        // Standalone markers without length
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
          continue;
        }
        if (offset + 2 > bytesRead) break;
        const segLen = view.readUInt16BE(offset);
        if (segLen < 2) break;

        // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
        if (
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc
        ) {
          if (offset + 7 <= bytesRead) {
            const height = view.readUInt16BE(offset + 3);
            const width = view.readUInt16BE(offset + 5);
            return { width, height };
          }
          break;
        }

        offset += segLen;
      }
    }

    return { width: 0, height: 0 };
  } catch {
    return { width: 0, height: 0 };
  } finally {
    if (handle) {
      try {
        await handle.close();
      } catch {
        // ignore close error
      }
    }
  }
}
