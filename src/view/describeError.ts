// アプリケーションを起動できなかったときにユーザが伝えるためのテキスト.

// silica() が書き込む.
declare const __SILICA_VERSION__: string | undefined;

export function describeError(applicationId: string, error: unknown): string {
  const lines = [applicationId];
  // 原因の連鎖には循環が含まれる場合がある.
  for (let depth = 0; error !== undefined && depth < 8; depth++) {
    lines.push(String(error));
    error = error instanceof Error ? error.cause : undefined;
  }
  if (typeof __SILICA_VERSION__ === 'string') lines.push(`silica ${__SILICA_VERSION__}`);
  return lines.join('\n');
}
