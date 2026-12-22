import { loadedParts } from './shared.ts';

export function addLater(): void {
  loadedParts.push('later');
}
