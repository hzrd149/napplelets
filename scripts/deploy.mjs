import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const dryRun = args[0] === '--dry-run';
if (dryRun) args.shift();
if (args[0] === '--') args.shift();

const name = args[0] && !args[0].startsWith('-') ? args.shift() : undefined;
if (name) {
  const packagePath = new URL(`../napplets/${name}/package.json`, import.meta.url);
  if (!/^[a-z0-9-]+$/.test(name) || !existsSync(packagePath)) {
    console.error(`Unknown napplet "${name}". Use a folder name from napplets/.`);
    process.exit(1);
  }
  if ((args[0] && !args[0].startsWith('-')) || args.includes('--name') || args.includes('--root')) {
    console.error('Use one folder name with pnpm deploy <name>, or select targets with CLI flags.');
    process.exit(1);
  }
}

function runPnpm(args) {
  const result = spawnSync('pnpm', args, { cwd: root, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: pnpm deploy [napplet-folder] [options]\n       pnpm deploy:dry [napplet-folder] [options]\n',
  );
} else {
  runPnpm(name ? ['exec', 'turbo', 'run', 'build', `--filter=./napplets/${name}`] : ['build']);
}

const target = name ? ['--name', name] : [];
runPnpm([
  'exec',
  'napplet',
  'deploy',
  '--all',
  '--skip-unchanged',
  '--no-zapstore',
  ...(dryRun ? ['--dry-run'] : []),
  ...target,
  ...args,
]);
