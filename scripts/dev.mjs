import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';

const VITE_PORT = 5173;
const VITE_URL = `http://localhost:${VITE_PORT}`;

function run(cmd, args, opts = {}) {
  return spawn(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...opts,
  });
}

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

async function main() {
  // 1. Build Electron main/preload first
  const buildProc = run('node', ['scripts/build-electron.mjs']);
  await new Promise((resolve, reject) => {
    buildProc.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`build-electron exited with code ${code}`));
    });
  });

  // 2. Start Vite dev server
  const viteProc = run('npx', ['vite', '--port', String(VITE_PORT)]);

  const cleanup = () => {
    if (!viteProc.killed) viteProc.kill();
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  await waitForServer(VITE_URL);
  console.log(`[dev] Vite ready at ${VITE_URL}, launching Electron...`);

  // 3. Launch Electron pointing to dev server
  const electronBin = path.resolve(
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'electron.cmd' : 'electron'
  );
  const electronProc = run(electronBin, ['.'], {
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: VITE_URL,
    },
  });

  electronProc.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[dev] Error:', err);
  process.exit(1);
});
