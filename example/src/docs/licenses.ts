import { style } from '@react-spectrum/s2/style' with { type: 'macro' }

const base = new URL(import.meta.env.BASE_URL, location.href)

// Vite は公開ページ内のパッケージのライセンスをこのファイルに書き込む. 一覧へのリンクも同じ URL を持つ.
export const licenses = new URL('licenses.json', base)

export interface License {
  name: string
  // SPDX 式.
  identifier?: string | null
  text?: string | null
  site?: string
}

const listStyle = style({ font: 'body', height: 'full', boxSizing: 'border-box', overflow: 'auto', padding: 24 })
const titleStyle = style({ font: 'title', marginTop: 16, marginBottom: 8 })
const itemStyle = style({ font: 'body', color: 'accent-900', backgroundColor: 'transparent', borderStyle: 'none', padding: 0, cursor: 'pointer', textAlign: 'start' })
const noteStyle = style({ font: 'body-sm', marginStart: 8 })
const linkStyle = style({ color: 'accent-900' })
const textStyle = style({ font: 'code-sm', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })

export async function showLicenses(el: HTMLElement, open: (license: License) => void): Promise<void> {
  const groups = await Promise.all([
    group('JavaScript と CSS', async () => JSON.parse(await read(licenses)) as License[]),
    group('セッションの wasm', async () => sessionLicenses(await read(new URL('session-licenses.txt', base)))),
    group('ドキュメント生成器', async () => [
      { name: 'TypeDoc', identifier: 'Apache-2.0', site: 'https://typedoc.org/', text: await read(new URL('api/assets/LICENSE', base)) },
      // その検索機能は TypeDoc が書き出すスクリプトの一部である.
      { name: 'lunr', identifier: 'MIT', site: 'https://lunrjs.com/', text: await read(new URL('api/assets/LICENSE-lunr', base)) },
    ]),
  ])
  const list = add(el, 'div', listStyle)
  for (const { title, items } of groups) {
    add(list, 'h2', titleStyle, title)
    if (typeof items === 'string') add(list, 'p', noteStyle, items)
    else
      for (const license of items) {
        const row = add(list, 'div')
        add(row, 'button', itemStyle, license.name).addEventListener('click', () => open(license))
        add(row, 'span', noteStyle, license.identifier ?? '')
      }
  }
}

export function showLicense(el: HTMLElement, { identifier, site, text }: License): void {
  const page = add(el, 'div', listStyle)
  if (identifier) add(page, 'p', '', identifier)
  if (site !== undefined) {
    const link = add(page, 'a', linkStyle, site)
    link.href = site
    link.target = '_blank'
  }
  add(page, 'pre', textStyle, text || 'このパッケージにはライセンステキストが含まれていません.')
}

// 項目, または項目がない理由.
async function group(title: string, load: () => Promise<License[]>): Promise<{ title: string; items: License[] | string }> {
  return { title, items: await load().catch((error: Error) => error.message) }
}

// 各ライセンスは `=== alloc 1.99.0 (MIT OR Apache-2.0) ===` のような行で始まる.
export function sessionLicenses(file: string): License[] {
  const [, ...parts] = file.split(/^=== (\S+) \S+ \((.*)\) ===$/m)
  return Array.from({ length: parts.length / 3 }, (_, i) => ({ name: parts[i * 3]!, identifier: parts[i * 3 + 1]!, text: parts[i * 3 + 2]!.trim() }))
}

// すべてのファイルがそろうのは公開ページのみである. 開発サーバは欠落しているファイルに対して index.html を返す.
async function read(url: URL): Promise<string> {
  const response = await fetch(url)
  if (!response.ok || response.headers.get('Content-Type')?.startsWith('text/html')) throw new Error(`${url.pathname} が見つかりません. 公開ページにのみ含まれています.`)
  return response.text()
}

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const el = parent.ownerDocument.createElement(tag)
  el.className = className
  el.textContent = text
  parent.append(el)
  return el
}
