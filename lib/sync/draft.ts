/**
 * Determines whether a remote problem-text update should overwrite the local
 * problem text box without interrupting active user typing.
 */
export function canApplyRemoteProblemText(params: {
  isFocused: boolean;
  lastTypedAt: number;
  now: number;
  activeTypingWindowMs?: number;
}): boolean {
  const { isFocused, lastTypedAt, now, activeTypingWindowMs = 2000 } = params;
  if (!isFocused) return true;
  return now - lastTypedAt >= activeTypingWindowMs;
}
