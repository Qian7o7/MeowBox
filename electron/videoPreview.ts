import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

let cachedFfmpegBin: string | null | undefined;
const thumbInFlight = new Map<string, Promise<string | null>>();
const videoInFlight = new Map<string, Promise<string | null>>();

function sha1Hex(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 20);
}

function runCommand(
  cmd: string,
  args: string[],
  timeoutMs: number
): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        resolve({ ok: !err, stdout: typeof stdout === 'string' ? stdout : '' });
      }
    );
  });
}

function findFfmpegInWinget(): string | null {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const pkgsDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(pkgsDir)) return null;
  try {
    const entries = fs.readdirSync(pkgsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.toLowerCase().includes('ffmpeg')) continue;
      const pkgRoot = path.join(pkgsDir, entry.name);
      // Direct bin\ffmpeg.exe
      const direct = path.join(pkgRoot, 'bin', 'ffmpeg.exe');
      if (fs.existsSync(direct)) return direct;
      // One level nested (e.g. Gyan.FFmpeg.../ffmpeg-9.1-full_build/bin/ffmpeg.exe)
      const subEntries = fs.readdirSync(pkgRoot, { withFileTypes: true });
      for (const sub of subEntries) {
        if (!sub.isDirectory()) continue;
        const nested = path.join(pkgRoot, sub.name, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(nested)) return nested;
      }
    }
  } catch {
    // ignore scan errors
  }
  return null;
}

export async function resolveFfmpegBin(): Promise<string | null> {
  if (cachedFfmpegBin !== undefined) return cachedFfmpegBin;

  // 1. Try PATH directly
  const pathCheck = await runCommand('ffmpeg', ['-version'], 5000);
  if (pathCheck.ok) {
    cachedFfmpegBin = 'ffmpeg';
    return cachedFfmpegBin;
  }

  // 2. Try common Windows install locations (for Explorer launches without fresh PATH)
  if (process.platform === 'win32') {
    const candidates = [
      findFfmpegInWinget(),
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      path.join(process.env.USERPROFILE || '', 'scoop', 'shims', 'ffmpeg.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
    ];
    for (const cand of candidates) {
      if (cand && fs.existsSync(cand)) {
        cachedFfmpegBin = cand;
        return cachedFfmpegBin;
      }
    }
  }

  cachedFfmpegBin = null;
  return null;
}

async function fileHasContent(filePath: string): Promise<boolean> {
  try {
    const st = await fs.promises.stat(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

export async function ensureVideoThumb(
  videoPath: string,
  thumbsDir: string
): Promise<string | null> {
  if (!videoPath || !fs.existsSync(videoPath)) return null;
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(videoPath);
  } catch {
    return null;
  }

  const key = sha1Hex(`${videoPath}|${stat.mtimeMs}|${stat.size}`);
  const outPath = path.join(thumbsDir, `vthumb_${key}.jpg`);
  if (await fileHasContent(outPath)) {
    return outPath;
  }

  const existing = thumbInFlight.get(outPath);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      const ffmpeg = await resolveFfmpegBin();
      if (!ffmpeg) return null;
      await fs.promises.mkdir(thumbsDir, { recursive: true });
      const tmpPath = `${outPath}.${crypto.randomBytes(3).toString('hex')}.tmp.jpg`;

      const runExtract = async (seekSec: string) =>
        runCommand(
          ffmpeg,
          [
            '-y',
            '-ss',
            seekSec,
            '-i',
            videoPath,
            '-frames:v',
            '1',
            '-vf',
            "scale='trunc(min(480,iw)/2)*2':-2",
            '-q:v',
            '4',
            tmpPath,
          ],
          15000
        );

      await runExtract('0.5');
      if (!(await fileHasContent(tmpPath))) {
        await runExtract('0');
      }

      if (await fileHasContent(tmpPath)) {
        await fs.promises.rename(tmpPath, outPath);
        return outPath;
      }

      try {
        if (fs.existsSync(tmpPath)) await fs.promises.unlink(tmpPath);
      } catch {
        // ignore cleanup error
      }
      return null;
    } catch {
      return null;
    } finally {
      thumbInFlight.delete(outPath);
    }
  })();

  thumbInFlight.set(outPath, task);
  return task;
}

export async function ensurePlayableVideo(
  videoPath: string,
  videoCacheDir: string
): Promise<string | null> {
  if (!videoPath || !fs.existsSync(videoPath)) return null;
  if (path.extname(videoPath).toLowerCase() === '.webm') {
    return videoPath;
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(videoPath);
  } catch {
    return null;
  }

  await fs.promises.mkdir(videoCacheDir, { recursive: true });
  const key = sha1Hex(`${videoPath}|${stat.mtimeMs}|${stat.size}`);
  const outPath = path.join(videoCacheDir, `vplay_${key}.webm`);
  if (await fileHasContent(outPath)) {
    return outPath;
  }

  const existing = videoInFlight.get(outPath);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const tmpPath = `${outPath}.${crypto.randomBytes(3).toString('hex')}.tmp.webm`;
    try {
      const ffmpeg = await resolveFfmpegBin();
      if (!ffmpeg) return null;

      const res = await runCommand(
        ffmpeg,
        [
          '-y',
          '-i',
          videoPath,
          '-vf',
          "scale='trunc(min(1280,iw)/2)*2':-2",
          '-c:v',
          'libvpx',
          '-deadline',
          'realtime',
          '-cpu-used',
          '6',
          '-crf',
          '22',
          '-b:v',
          '2500k',
          '-pix_fmt',
          'yuv420p',
          '-g',
          '30',
          '-c:a',
          'libopus',
          '-b:a',
          '96k',
          '-f',
          'webm',
          tmpPath,
        ],
        180000
      );

      if (res.ok && (await fileHasContent(tmpPath))) {
        await fs.promises.rename(tmpPath, outPath);
        return outPath;
      }

      try {
        if (fs.existsSync(tmpPath)) await fs.promises.unlink(tmpPath);
      } catch {
        // ignore cleanup error
      }
      return null;
    } catch {
      try {
        if (fs.existsSync(tmpPath)) await fs.promises.unlink(tmpPath);
      } catch {
        // ignore cleanup error
      }
      return null;
    } finally {
      videoInFlight.delete(outPath);
    }
  })();

  videoInFlight.set(outPath, task);
  return task;
}
