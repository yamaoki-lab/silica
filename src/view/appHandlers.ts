import type { AppHandlers } from './app.ts';

export const defaultAppHandlers: AppHandlers = {
  open: null,
  shouldTerminateAfterLastWindowClosed: null,
  cleanup: null,
};

export function normalizeAppHandlers(value: unknown, applicationId: string): AppHandlers {
  if (value === null || typeof value !== 'object') return defaultAppHandlers;
  for (const name of Object.keys(value)) {
    if (!Object.hasOwn(defaultAppHandlers, name)) {
      console.warn(`アプリケーション ${applicationId} の起動関数が未知の項目を返しました: ${name}`);
    }
  }
  const handlers = value as Partial<AppHandlers>;
  return {
    open: handlers.open ?? null,
    shouldTerminateAfterLastWindowClosed: handlers.shouldTerminateAfterLastWindowClosed ?? null,
    cleanup: handlers.cleanup ?? null,
  };
}
