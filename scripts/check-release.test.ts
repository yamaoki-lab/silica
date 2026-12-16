import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished, test } from 'vitest';

const script = fileURLToPath(new URL('./check-release.ts', import.meta.url));

type Release = { version?: string; tag?: string; notes?: string | null; onMain?: boolean };

// リリースコミットを 1 つ持つ小さなリポジトリでスクリプトを実行する.
function check({ version = '0.1.0', tag = `v${version}`, notes = '# Title\n\nBody\n', onMain = true }: Release = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'silica-release-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.test', ...args], { cwd });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ version }));
  mkdirSync(join(cwd, 'docs/releases'), { recursive: true });
  if (notes !== null) writeFileSync(join(cwd, `docs/releases/${tag}.md`), notes);
  git('add', '.');
  git('commit', '-q', '-m', 'release');
  if (onMain) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, tag, 'notes.md'], { cwd, encoding: 'utf8' });
  return { status, stdout: stdout.trim(), stderr, notes: () => readFileSync(join(cwd, 'notes.md'), 'utf8') };
}

test('ノートから最初の見出しのみを削除する', () => {
  const result = check({ notes: '# v0.1.0\n\nFirst release.\n\n## Known issues\n\n- None\n' });
  expect(result.stderr).toBe('');
  expect(result.stdout).toBe('false');
  expect(result.notes()).toBe('First release.\n\n## Known issues\n\n- None\n');
});

test('見出しで始まらないノートはそのまま残す', () => {
  expect(check({ notes: 'Body\n\n# Details\n' }).notes()).toBe('Body\n\n# Details\n');
});

test('プレリリースであることを報告する', () => {
  expect(check({ version: '0.2.0-rc.1' }).stdout).toBe('true');
});

test.each([
  ['package.json と一致しないタグ', { tag: 'v0.2.0' }, '一致しません'],
  ['main 上にないコミット', { onMain: false }, 'main 上にありません'],
  ['存在しないノート', { notes: null }, 'リリースノートがありません'],
  ['見出しのみのノート', { notes: '# v0.1.0\n\n' }, '見出し以外の本文がありません'],
  ['空のノート', { notes: '\n' }, '見出し以外の本文がありません'],
])('%s を拒否する', (_, options, message) => {
  const result = check(options);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(message);
});
