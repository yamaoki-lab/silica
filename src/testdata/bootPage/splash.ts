/// <reference types="vite/client" />
// `fail` を持たないスプラッシュ画面. 伝えられた内容を自身の属性に書き込む.
import type { Splash } from '../../boot/splash.ts';
import styles from './splash.css?inline';

export default class extends HTMLElement implements Splash {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${styles}</style><p>Splash</p>`;
  }
  progress(fraction: number | undefined) {
    this.dataset.position = String(fraction);
  }
  finish() {
    this.remove();
  }
}
