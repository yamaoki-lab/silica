import { expect, test } from 'vitest';
import { localizedName } from './localizedName.ts';

test('名前は言語に従い, 英語にフォールバックする', () => {
  const name = { ja: 'ドキュメント', en: 'Documentation' };
  expect(localizedName(name, 'ja-JP')).toBe('ドキュメント');
  expect(localizedName(name, 'fr-FR')).toBe('Documentation');
  expect(localizedName({ ja: 'ドキュメント' }, 'fr-FR')).toBe('ドキュメント');
  expect(localizedName('Docs', 'ja-JP')).toBe('Docs');
});
