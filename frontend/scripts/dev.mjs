import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const backendDir = fileURLToPath(new URL('../../backend/', import.meta.url));
const frontendDir = fileURLToPath(new URL('../', import.meta.url));
const python = process.env.AURA_PYTHON;
const backendPort = process.env.AURA_DEV_API_PORT || '8001';
const backendOrigin = `http://127.0.0.1:${backendPort}`;

let backend;
let frontend;
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  backend?.kill();
  frontend?.kill();
}

function watch(child, name) {
  child.once('error', (error) => {
    console.error(`Could not start ${name}: ${error.message}`);
    stop(1);
  });
  child.once('exit', (code) => {
    if (!stopping && code !== 0) {
      console.error(`${name} exited. For backend setup, see the local development instructions in README.md.`);
    }
    stop(code ?? 1);
  });
}

async function backendIsReady() {
  try {
    const response = await fetch(`${backendOrigin}/api/v1/openapi.json`, { signal: AbortSignal.timeout(1000) });
    if (!response.ok) return false;
    const schema = await response.json();
    return Boolean(schema.paths?.['/api/v1/auth/login']?.post);
  } catch {
    return false;
  }
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));

let ready = await backendIsReady();
if (!stopping && !ready) {
  const uvicornArgs = ['app.main:app', '--host', '127.0.0.1', '--port', backendPort, '--reload', '--reload-dir', 'app'];
  backend = spawn(python || 'uvicorn', python ? ['-m', 'uvicorn', ...uvicornArgs] : uvicornArgs, {
    cwd: backendDir,
    stdio: 'inherit',
  });
  watch(backend, 'FastAPI');

  const deadline = Date.now() + 30000;
  while (!stopping && !ready && Date.now() < deadline) {
    await delay(250);
    ready = await backendIsReady();
  }
}

if (!stopping && ready) {
  frontend = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', ...process.argv.slice(2)], {
    cwd: frontendDir,
    stdio: 'inherit',
  });
  watch(frontend, 'Vite');
} else if (!stopping) {
  console.error(`FastAPI did not become ready on port ${backendPort}.`);
  stop(1);
}
