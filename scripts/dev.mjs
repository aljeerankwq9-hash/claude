// يشغل الموقع والسيرفر مع بعض محلياً: npm run dev ثم http://localhost:8788
import { spawn, spawnSync } from 'node:child_process';

const b = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit' });
if (b.status) process.exit(b.status);
const kids = [
  spawn('npx', ['vite', 'build', '--watch', '--logLevel', 'warn'], { stdio: 'inherit' }),
  spawn('npx', ['wrangler', 'pages', 'dev', '-c', 'wrangler.jsonc', '-c', 'worker/wrangler.jsonc', '--port', process.env.PORT || '8788'], { stdio: 'inherit' }),
];
const stop = () => { kids.forEach((k) => k.kill('SIGTERM')); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
