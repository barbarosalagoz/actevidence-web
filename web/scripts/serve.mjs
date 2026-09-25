// Serves dist/client exactly as Cloudflare would (_headers, trailing slashes, 404 page).
import { spawn } from 'node:child_process';

const port = process.env.PORT ?? '4321';
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const child = spawn(
  'npx',
  ['wrangler', 'dev', '--port', port, '--ip', '127.0.0.1', '--show-interactive-dev-session=false'],
  {
    stdio: 'inherit',
    env,
  },
);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
