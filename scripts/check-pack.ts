import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const archive = process.argv[2];
if (!archive) throw new Error('使い方: pnpm check:pack <tarball>');

const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trimEnd().split('\n');
const isTestPath = (path: string) => path.split(/[\\/]/).some((part) => part === 'testdata' || part.includes('.test.'));
const errors = entries.filter(isTestPath).map((path) => `tarball 内にテストのパスが含まれています: ${path}`);
for (const name of ['bom.cdx.json', 'THIRD_PARTY_LICENSES']) {
  if (!entries.includes(`package/${name}`)) errors.push(`tarball に ${name} が含まれていません`);
}

// ビルド出力も確認する: pack の除外設定によって不要な型宣言も隠れてしまうためである.
const dist = fileURLToPath(new URL('../dist', import.meta.url));
for (const path of readdirSync(dist, { encoding: 'utf8', recursive: true })) {
  if (isTestPath(path)) errors.push(`dist 内にテストのパスが含まれています: ${path}`);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
