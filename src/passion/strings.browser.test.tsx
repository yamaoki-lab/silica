import { Provider } from '@react-spectrum/s2';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { usePassionStrings } from './strings.ts';

function Close() {
  return <>{usePassionStrings().format('close')}</>;
}

function closeIn(locale: string): string {
  const el = document.createElement('div');
  const root = createRoot(el);
  flushSync(() =>
    root.render(
      <Provider locale={locale}>
        <Close />
      </Provider>,
    ),
  );
  const text = el.textContent;
  root.unmount();
  return text;
}

test('テキストが S2 Provider のロケールに従う', () => {
  expect(closeIn('en-US')).toBe('Close');
  expect(closeIn('ja-JP')).toBe('閉じる');
  expect(closeIn('ja')).toBe('閉じる');
});

test('辞書にない言語は en-US にフォールバックする', () => {
  expect(closeIn('fr-FR')).toBe('Close');
});
