import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = resolve(root, '.qa-dist');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
const tsc = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
const compile = spawnSync(tsc, [
  '--target', 'ES2020', '--module', 'commonjs', '--moduleResolution', 'node',
  '--outDir', output, '--rootDir', resolve(root, 'src'), '--skipLibCheck',
  resolve(root, 'src/game/cardTypes.ts'), resolve(root, 'src/game/normalizeAnswer.ts'),
  resolve(root, 'src/game/score.ts'), resolve(root, 'src/game/gameEngine.ts'), resolve(root, 'src/game/roundAccounting.ts'),
  resolve(root, 'src/game/cardImport.ts'), resolve(root, 'src/game/cardArchive.ts'), resolve(root, 'src/game/catalogIndex.ts'), resolve(root, 'src/db/pendingWriteBarrier.ts'), resolve(root, 'src/game/sessionValidation.ts'), resolve(root, 'src/game/roundPersistence.ts'), resolve(root, 'src/updates/updateManifest.ts'), resolve(root, 'src/backup/mergePolicy.ts'), resolve(root, 'src/backup/backupValidation.ts'), resolve(root, 'src/backup/backupRestore.ts')
], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (compile.status !== 0) process.exit(compile.status ?? 1);
writeFileSync(resolve(output, 'package.json'), '{"type":"commonjs"}');
const run = spawnSync(process.execPath, ['--test', resolve(root, 'tests/core.test.cjs')], { cwd: root, stdio: 'inherit' });
process.exit(run.status ?? 1);
