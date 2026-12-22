// リリースのタグを検証し, 見出しを除いたリリースノートを書き出す (.github/workflows/release.yml で使用).
// プレリリースかどうかを出力する.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [tag, output] = process.argv.slice(2);
if (!tag || !output) throw new Error('使い方: node scripts/check-release.ts <tag> <notes output>');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
if (tag !== `v${version}`) throw new Error(`タグ ${tag} が package.json のバージョン (${version}) と一致しません`);

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const { status } = spawnSync('git', ['merge-base', '--is-ancestor', commit, 'refs/remotes/origin/main'], { stdio: 'inherit' });
if (status === 1) throw new Error(`タグ ${tag} のコミット (${commit}) が main 上にありません`);
// 履歴が取得されていない場合, ステータスは 128 になる.
if (status !== 0) throw new Error(`タグ ${tag} が main 上にあるか確認できませんでした`);

const path = `docs/releases/${tag}.md`;
if (!existsSync(path)) throw new Error(`リリースノートがありません: ${path}`);
// リリースのページにはすでにタイトルとしてタグが表示されている.
const notes = readFileSync(path, 'utf8').replace(/^# .*\n+/, '');
if (!notes.trim()) throw new Error(`リリースノートに見出し以外の本文がありません: ${path}`);

writeFileSync(output, notes);
console.log(version.includes('-'));
