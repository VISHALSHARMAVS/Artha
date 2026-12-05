import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const tsxCli = require.resolve('tsx/cli');
const testFiles = readdirSync(path.join(packageRoot, 'tests'))
  .filter((file) => file.endsWith('.test.ts'))
  .sort()
  .map((file) => path.join('tests', file));

const result = spawnSync(
  process.execPath,
  [tsxCli, '--test', '--test-concurrency=1', ...testFiles],
  {
    cwd: packageRoot,
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  }
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
