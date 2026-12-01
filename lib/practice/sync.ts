/**
 * Pure state-restoration helpers for syncing PracticeScreen state across devices
 * without losing in-progress unsent local drafts.
 */

export interface PracticeItemLike {
  id: number;
}

export interface PracticeRunLike {
  item: PracticeItemLike;
  attempt: string;
  photo: unknown;
  checkedPhoto: unknown;
  busy: boolean;
}

export interface PracticeStateLike<
  TRun extends PracticeRunLike = PracticeRunLike,
  TPool extends PracticeItemLike = PracticeItemLike,
> {
  skill: string;
  startScore: number | null;
  pool: TPool[];
  current: TRun | null;
  done: unknown[];
  weak: unknown[];
}

export function nextPracticeItemId<T extends PracticeStateLike>(state: T | null | undefined): number {
  if (!state) return 0;
  return Math.max(0, ...state.pool.map(p => p.id + 1), state.current ? state.current.item.id + 1 : 0);
}

export function resolveDeferredPracticeSync<T extends PracticeStateLike>(params: {
  syncVersion?: number;
  lastAppliedVersion: number;
  fetching: boolean;
  local?: T | null;
  remote?: T | null;
}): { apply: boolean; nextAppliedVersion: number; state?: T } {
  const { syncVersion, lastAppliedVersion, fetching, local, remote } = params;
  if (syncVersion === undefined || syncVersion === lastAppliedVersion) {
    return { apply: false, nextAppliedVersion: lastAppliedVersion };
  }
  if (fetching || local?.current?.busy || !remote) {
    // Keep lastAppliedVersion unchanged so the pending sync applies once fetching/busy clears.
    return { apply: false, nextAppliedVersion: lastAppliedVersion };
  }
  return {
    apply: true,
    nextAppliedVersion: syncVersion,
    state: restorePracticeState(remote, local),
  };
}

export function restorePracticeState<T extends PracticeStateLike>(
  remote: T,
  local?: T | null,
): T {
  const sameCurrentItem =
    remote.current &&
    local?.current &&
    remote.current.item.id === local.current.item.id;

  const restoredCurrent = remote.current
    ? {
        ...remote.current,
        attempt:
          sameCurrentItem && !remote.current.attempt && local?.current?.attempt
            ? local.current.attempt
            : remote.current.attempt,
        photo: sameCurrentItem ? (local?.current?.photo ?? null) : null,
        checkedPhoto: null,
        busy: false,
      }
    : null;

  return {
    ...remote,
    current: restoredCurrent,
  };
}
