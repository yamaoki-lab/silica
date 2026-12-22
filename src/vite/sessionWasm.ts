// src/session/wasm.ts が読み込むセッションの wasm. src/vite と dist/vite のどちらから見ても同じ場所にある.
import { fileURLToPath } from 'node:url';

export const sessionWasmPath = fileURLToPath(new URL('../../src/session/session.wasm', import.meta.url));
