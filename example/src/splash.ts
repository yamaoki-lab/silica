import { color } from '@react-spectrum/s2/style' with { type: 'macro' }
import type { Splash } from 'silica'
import { version } from 'silica/package.json'
import icon from '../icon.svg?raw'
import styles from './splash.css?inline'

// このマクロはビルド時に S2 の色を値に変換するため, スプラッシュ画面のために S2 から何も読み込まれない.
const colors = `:host {
  --text: ${color('gray-800')};
  --background: ${color('gray-75')};
  --track: ${color('gray-300')};
  --fill: ${color('accent-900')};
}`

export default class extends HTMLElement implements Splash {
  #root = this.attachShadow({ mode: 'open' })

  constructor() {
    super()
    this.#root.innerHTML = `<style>${colors}${styles}</style>
<main>${icon}<div class="bar" role="progressbar" aria-label="読み込み中"><i></i></div></main>
<footer>v${version}</footer>`
  }

  progress(fraction?: number) {
    // 割合が不明な間はバーを現在の位置にとどめておく.
    if (fraction === undefined) return
    this.style.setProperty('--value', String(fraction))
    this.#root.querySelector('.bar')?.setAttribute('aria-valuenow', String(Math.round(fraction * 100)))
  }

  finish() {
    // S2 でダイアログを閉じる際の時間と, S2 のデフォルトのイージング.
    const timing = { duration: 130, easing: 'cubic-bezier(0.45, 0, 0.4, 1)', fill: 'forwards' } as const
    this.animate({ opacity: 0, scale: 1.04 }, timing).onfinish = () => this.remove()
  }
}
