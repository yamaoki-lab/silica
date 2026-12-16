// session.wasm 用にビルドされたライブラリから配布用のライセンス通知を生成する.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Rust を更新した際は, rustLibraries() 内の標準ライブラリのライセンスを再度確認し, この値も変更する.
const reviewedRust = '1.99.0';
const rustLicense = 'MIT OR Apache-2.0';
const registryLicenses = new Map([
  ['MIT', [['LICENSE-MIT', 'LICENSE', 'LICENSE.md', 'LICENSE.txt']]],
  ['Apache-2.0', [['LICENSE-APACHE', 'LICENSE', 'LICENSE.md', 'LICENSE.txt']]],
  [rustLicense, [['LICENSE-MIT'], ['LICENSE-APACHE']]],
  ['Apache-2.0 OR MIT', [['LICENSE-MIT'], ['LICENSE-APACHE']]],
]);

type Library = {
  name: string;
  version: string;
  license: string;
  // crates.io から取得した crate のみが対象. Rust 標準ライブラリにはパッケージ URL がない.
  purl?: string;
  notices: string[];
};
type CargoPackage = {
  id: string;
  name: string;
  version: string;
  license: string | null;
  license_file: string | null;
  manifest_path: string;
};

function readNotice(directory: string, name: string): string {
  const path = join(directory, name);
  const notice = readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trimEnd();
  if (!notice.trim()) throw new Error(`ライセンステキストが空です: ${path}`);
  return notice;
}

export function checkWasmLicenseToolchain(root: string): void {
  const channel = /^\s*channel\s*=\s*"([^"]+)"/m.exec(
    readFileSync(join(root, 'rust-toolchain.toml'), 'utf8'),
  )?.[1];
  if (channel !== reviewedRust) {
    throw new Error(`Rust を ${reviewedRust} から ${channel} に変更する前に, Rust のライセンス通知を確認してください`);
  }
  const active = execFileSync('rustc', ['--version'], { cwd: root, encoding: 'utf8' }).split(' ')[1];
  if (active !== reviewedRust) throw new Error(`パッケージングには Rust ${reviewedRust} が必要ですが, ${active} が見つかりました`);
}

function rustLibraries(root: string): Library[] {
  const sysroot = execFileSync('rustc', ['--print', 'sysroot'], { cwd: root, encoding: 'utf8' }).trim();
  const sources = join(sysroot, 'lib/rustlib/src/rust/library');
  if (!existsSync(sources)) {
    execFileSync('rustup', ['component', 'add', 'rust-src'], { cwd: root, stdio: 'inherit' });
  }
  const licenses = join(sysroot, 'share/doc/rust/licenses');
  // ツールチェーン同梱の COPYRIGHT-library.html 内の通知にこれらの著作権者が記載されている.
  const rustNotices = [
    readNotice(licenses, 'MIT.txt').replace(
      'Copyright (c) <year> <copyright holders>',
      'Copyright: The Rust Project Developers (see https://thanks.rust-lang.org)',
    ),
    readNotice(licenses, 'Apache-2.0.txt'),
  ];
  // COPYRIGHT-library.html には LLVM と musl のコードを含む compiler_builtins についての記載がないため, 独自のライセンスファイルを読み込む.
  const compilerBuiltins = join(sources, 'compiler-builtins');
  return [
    {
      name: 'core',
      version: reviewedRust,
      license: `(${rustLicense}) AND Unicode-3.0`,
      notices: [...rustNotices, readNotice(licenses, 'Unicode-3.0.txt')],
    },
    { name: 'alloc', version: reviewedRust, license: rustLicense, notices: rustNotices },
    {
      name: 'compiler_builtins',
      version: '0.1.160',
      license: 'MIT AND Apache-2.0 WITH LLVM-exception AND (MIT OR Apache-2.0)',
      notices: [readNotice(compilerBuiltins, 'LICENSE.txt'), readNotice(compilerBuiltins, 'libm/LICENSE.txt')],
    },
  ];
}

function cargoLibrary(pkg: CargoPackage): Library {
  const label = `${pkg.name}@${pkg.version}`;
  const license = pkg.license;
  const candidates = license && registryLicenses.get(license);
  if (!license || !candidates) throw new Error(`${label} に未承認のライセンスが使用されています: ${license ?? '(SPDX 式がありません)'}`);
  const directory = dirname(pkg.manifest_path);
  const names = readdirSync(directory).sort();
  const files = new Set(
    candidates.map((choices) => {
      const file = choices.find((name) => names.includes(name));
      if (!file) throw new Error(`${label} のライセンステキストが見つかりません (${choices.join(', ')})`);
      return file;
    }),
  );
  if (pkg.license_file) files.add(pkg.license_file);
  for (const name of names) {
    if (/^(?:COPYRIGHT|NOTICE)(?:\..+)?$/i.test(name)) files.add(name);
  }
  const notices = [...files].map((file) => readNotice(directory, file));
  return { name: pkg.name, version: pkg.version, license, purl: `pkg:cargo/${pkg.name}@${pkg.version}`, notices };
}

export function writeWasmLicenses(root: string, target: string, libraryIds: Set<string>): void {
  const { packages }: { packages: CargoPackage[] } = JSON.parse(
    execFileSync('cargo', ['metadata', '--locked', '--format-version', '1', '--filter-platform', target], {
      cwd: root,
      encoding: 'utf8',
    }),
  );
  const packagesById = new Map(packages.map((pkg) => [pkg.id, pkg]));
  const libraries = [...libraryIds].map((id) => {
    const pkg = packagesById.get(id);
    if (!pkg) throw new Error(`Cargo メタデータにビルド済みの Wasm ライブラリが見つかりません: ${id}`);
    return cargoLibrary(pkg);
  });
  libraries.push(...rustLibraries(root));
  libraries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0)
    || (left.version < right.version ? -1 : left.version > right.version ? 1 : 0));

  const bom = {
    $schema: 'http://cyclonedx.org/schema/bom-1.6.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: { component: { type: 'file', name: 'session.wasm' } },
    components: libraries.map(({ name, version, license, purl }) => ({
      type: 'library',
      name,
      version,
      licenses: [{ expression: license }],
      purl,
    })),
  };
  const spectrumNotice = 'Silica modifies the font declarations of @react-spectrum/s2 (Apache-2.0) during the Vite build.';
  const notice = [
    'Third-party licenses for session.wasm',
    spectrumNotice,
    ...libraries.map(({ name, version, license, notices }) =>
      [`=== ${name} ${version} (${license}) ===`, ...notices].join('\n\n')),
  ].join('\n\n');
  writeFileSync(join(root, 'bom.cdx.json'), `${JSON.stringify(bom, null, 2)}\n`);
  writeFileSync(join(root, 'THIRD_PARTY_LICENSES'), `${notice}\n`);
}
