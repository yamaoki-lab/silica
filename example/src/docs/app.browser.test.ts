import { mount } from 'silica'
import { beforeAll, expect, test, vi } from 'vitest'
import start from './app.ts'
import { sessionLicenses } from './licenses.ts'
import { showPage } from './page.ts'

// TypeDoc の新しいバージョンが気付かれないままウインドウを壊してしまわないよう, docs/api が生成したページを表示する.
const root = new URL('/api/', location.href)

const windowOf = (title: string) => windowsOf(title)[0]
const windowsOf = (title: string) =>
  [...document.querySelectorAll('span')].filter((span) => span.textContent === title).map((span) => span.parentElement!.parentElement!.parentElement!)

// 各ページは shadow root 内にある.
const pageIn = (el: Element | undefined) => [...(el?.querySelectorAll('div') ?? [])].find((div) => div.shadowRoot)?.shadowRoot?.querySelector<HTMLElement>('.page') ?? undefined

async function pageOf(title: string): Promise<HTMLElement> {
  return vi.waitFor(() => pageIn(windowOf(title)) ?? expect.fail(`${title} が表示されていません`))
}

async function follow(title: string, link: string) {
  const page = await pageOf(title)
  const found = [...page.querySelectorAll('a')].find((a) => a.textContent === link)
  expect(found, `${link} in ${title}`).toBeDefined()
  found!.click()
}

const isFront = (title: string) => windowOf(title)!.contains(document.elementFromPoint(...centerOf(windowOf(title)!)))
function centerOf(el: Element): [number, number] {
  const { left, top, width, height } = el.getBoundingClientRect()
  return [left + width / 2, top + height / 2]
}

beforeAll(async () => {
  const el = document.createElement('div')
  el.style.cssText = 'width: 1280px; height: 720px;'
  document.body.append(el)
  await mount(el, { apps: [{ app: { id: 'yamaoki.test.docs', name: 'Docs', load: async () => ({ default: start }) }, autostart: true }] })
})

test('最初に README とモジュールの一覧が開き, README のタイトルは 1 つである', async () => {
  const readme = await pageOf('silica')
  await pageOf('API')
  expect([...readme.querySelectorAll('h1')].filter((h1) => h1.checkVisibility())).toHaveLength(1)
})

test('リンクはそのページを専用のウインドウで開き, 同じページは 2 度開かれない', async () => {
  await follow('API', 'silica/vite')
  await pageOf('silica/vite')
  await follow('API', 'silica')
  await vi.waitFor(() => expect(windowsOf('silica')).toHaveLength(2))
  await follow('API', 'silica/vite')
  expect(windowsOf('silica/vite')).toHaveLength(1)
  await expect.poll(() => isFront('silica/vite')).toBe(true)
})

test('ページが閉じられたウインドウは再び開く', async () => {
  windowOf('silica/vite')!.querySelector('button')!.click()
  await expect.poll(() => windowOf('silica/vite')).toBeUndefined()
  await follow('API', 'silica/vite')
  await pageOf('silica/vite')
})

test('ライセンスは一覧で開き, 各ライセンスは専用のウインドウを持つ', async () => {
  await follow('silica', 'ライセンス')
  const button = await vi.waitFor(() => [...(windowOf('ライセンス')?.querySelectorAll('button') ?? [])].find((el) => el.textContent === 'TypeDoc') ?? expect.fail('no TypeDoc'))
  button.click()
  await vi.waitFor(() => expect(windowOf('TypeDoc')?.querySelector('pre')?.textContent).toContain('Apache License'))
})

test('セッションのライセンスはパッケージごとに分割される', () => {
  const file = 'Third-party licenses\n\n=== alloc 1.99.0 (MIT OR Apache-2.0) ===\n\nMIT License\n=== not a package ===\n\n=== prost-types 0.14.1 (Apache-2.0) ===\n\nApache License\n'
  expect(sessionLicenses(file)).toEqual([
    { name: 'alloc', identifier: 'MIT OR Apache-2.0', text: 'MIT License\n=== not a package ===' },
    { name: 'prost-types', identifier: 'Apache-2.0', text: 'Apache License' },
  ])
})

test('生成されたすべてのページが表示でき, その中のすべてのリンクが実在するページと要素につながる', async () => {
  const shown = new Map<string, ShadowRoot>()
  const links: { from: string; url: URL }[] = [{ from: '', url: new URL('index.html', root) }, { from: '', url: new URL('modules.html', root) }]
  for (const { from, url } of links) {
    if (shown.has(url.pathname)) continue
    const el = document.createElement('div')
    document.body.append(el)
    await showPage(el, url, root).catch((error: unknown) => expect.fail(`${from} からリンクされている ${url.pathname}: ${String(error)}`))
    const page = pageIn(el)!
    shown.set(url.pathname, page.getRootNode() as ShadowRoot)
    for (const a of page.querySelectorAll('a')) if (a.href.startsWith(root.href)) links.push({ from: url.pathname, url: new URL(a.href) })
    el.remove()
  }
  const broken = links.filter(({ url }) => url.hash !== '' && shown.get(url.pathname)!.getElementById(decodeURIComponent(url.hash.slice(1))) === null)
  expect(broken.map(({ from, url }) => `${from} -> ${url.pathname}${url.hash}`)).toEqual([])
  expect([...shown.keys()]).toContain('/api/interfaces/silica.AppContext.html')
})
