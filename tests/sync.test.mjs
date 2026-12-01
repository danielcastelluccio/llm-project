import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkspaceSync } from '../lib/sync/durable-object.ts';
import { notifyWorkspaceSync } from '../lib/sync/notify.ts';
import { GET as syncGet } from '../app/api/sync/route.ts';
import { getWorkspaceId, setWorkspaceCookie } from '../lib/workspace/session.ts';
import { nextPracticeItemId, resolveDeferredPracticeSync, restorePracticeState } from '../lib/practice/sync.ts';
import { canApplyRemoteProblemText } from '../lib/sync/draft.ts';

function makeMockSocket(clientId, { throwOnSend = false } = {}) {
  const sent = [];
  let closedWith = null;
  return {
    sent,
    get closedWith() {
      return closedWith;
    },
    deserializeAttachment() {
      return clientId ? { clientId } : null;
    },
    send(msg) {
      if (throwOnSend) throw new Error('socket closed');
      sent.push(JSON.parse(msg));
    },
    close(code, reason) {
      closedWith = { code, reason };
    },
  };
}

test('WorkspaceSync /notify broadcasts to other clients and skips senderId', async () => {
  const sockA = makeMockSocket('client-a');
  const sockB = makeMockSocket('client-b');
  const ctx = {
    getWebSockets() {
      return [sockA, sockB];
    },
    acceptWebSocket() {},
  };

  const sync = new WorkspaceSync(ctx);
  const res = await sync.fetch(
    new Request('https://sync/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderId: 'client-a' }),
    }),
  );

  assert.equal(res.status, 200);
  assert.equal(sockA.sent.length, 0);
  assert.equal(sockB.sent.length, 1);
  assert.equal(sockB.sent[0].type, 'threads_updated');
  assert.equal(sockB.sent[0].senderId, 'client-a');
  assert.ok(typeof sockB.sent[0].updatedAt === 'string');
});

test('WorkspaceSync /notify broadcasts to all clients when senderId is omitted or body is empty', async () => {
  const sockA = makeMockSocket('client-a');
  const sockB = makeMockSocket('client-b');
  const ctx = {
    getWebSockets() {
      return [sockA, sockB];
    },
    acceptWebSocket() {},
  };

  const sync = new WorkspaceSync(ctx);
  const res = await sync.fetch(
    new Request('https://sync/notify', {
      method: 'POST',
    }),
  );

  assert.equal(res.status, 200);
  assert.equal(sockA.sent.length, 1);
  assert.equal(sockB.sent.length, 1);
  assert.equal(sockA.sent[0].senderId, null);
});

test('WorkspaceSync /notify skips closed sockets that throw on send', async () => {
  const broken = makeMockSocket('client-a', { throwOnSend: true });
  const healthy = makeMockSocket('client-b');
  const ctx = {
    getWebSockets() {
      return [broken, healthy];
    },
    acceptWebSocket() {},
  };

  const sync = new WorkspaceSync(ctx);
  const res = await sync.fetch(
    new Request('https://sync/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderId: 'client-c' }),
    }),
  );

  assert.equal(res.status, 200);
  assert.equal(broken.sent.length, 0);
  assert.equal(healthy.sent.length, 1);
});

test('WorkspaceSync returns 404 for unknown non-websocket requests', async () => {
  const sync = new WorkspaceSync({ getWebSockets: () => [], acceptWebSocket() {} });
  const res = await sync.fetch(new Request('https://sync/unknown'));
  assert.equal(res.status, 404);
});

test('WorkspaceSync webSocketClose and webSocketError handle closing safely', () => {
  const sync = new WorkspaceSync({ getWebSockets: () => [], acceptWebSocket() {} });
  const sock = makeMockSocket('client-a');
  sync.webSocketClose(sock, 1000, 'normal');
  assert.deepEqual(sock.closedWith, { code: 1000, reason: 'normal' });

  sync.webSocketError(sock);
  assert.deepEqual(sock.closedWith, { code: 1011, reason: 'WebSocket error' });

  const throwingSock = {
    close() {
      throw new Error('already closed');
    },
  };
  assert.doesNotThrow(() => sync.webSocketClose(throwingSock, 1000, 'normal'));
  assert.doesNotThrow(() => sync.webSocketError(throwingSock));
});

test('notifyWorkspaceSync gracefully no-ops when WORKSPACE_SYNC is unavailable or in development', async () => {
  await assert.doesNotReject(() => notifyWorkspaceSync('ws-123', 'client-a'));

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    await assert.doesNotReject(() => notifyWorkspaceSync('ws-123', 'client-a'));
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test('GET /api/sync rejects non-websocket requests with 426 and returns 503 when DO binding is absent', async () => {
  const nonWs = await syncGet(new Request('http://127.0.0.1:5173/api/sync'));
  assert.equal(nonWs.status, 426);

  const wsRes = await syncGet(
    new Request('http://127.0.0.1:5173/api/sync', {
      headers: { upgrade: 'websocket' },
    }),
  );
  assert.equal(wsRes.status, 503);
});

test('getWorkspaceId verifies mt_workspace cookie using passed Worker env when OpenNext context is absent', async () => {
  const secretEnv = { WORKSPACE_SECRET: 'cf-worker-secret-value' };
  const workspaceId = '11111111-2222-4333-8444-555555555555';

  // Sign cookie with the secret available in process.env (simulating OpenNext route handler)
  const prevSecret = process.env.WORKSPACE_SECRET;
  process.env.WORKSPACE_SECRET = secretEnv.WORKSPACE_SECRET;
  const headers = new Headers();
  try {
    await setWorkspaceCookie(headers, workspaceId, new Request('https://example.com/api/workspace'));
  } finally {
    if (prevSecret === undefined) delete process.env.WORKSPACE_SECRET;
    else process.env.WORKSPACE_SECRET = prevSecret;
  }

  const cookie = headers.get('set-cookie').split(';')[0];

  // Without env (when getCloudflareContext throws outside OpenNext), signature fails and generates a new id
  const withoutEnv = await getWorkspaceId(
    new Request('https://example.com/api/sync', { headers: { cookie } }),
  );
  assert.equal(withoutEnv.isNew, true);
  assert.notEqual(withoutEnv.id, workspaceId);

  // With env passed directly (as in worker.ts), signature succeeds and returns the exact workspaceId
  const withEnv = await getWorkspaceId(
    new Request('https://example.com/api/sync', { headers: { cookie } }),
    secretEnv,
  );
  assert.equal(withEnv.isNew, false);
  assert.equal(withEnv.id, workspaceId);
});

test('restorePracticeState switches to new remote practice problem and preserves unsent attempt on same item', () => {
  const local = {
    skill: 'Linear equations',
    startScore: 50,
    pool: [{ id: 2 }],
    current: {
      item: { id: 1 },
      attempt: 'x = 4',
      photo: { name: 'work.jpg' },
      checkedPhoto: { name: 'old.jpg' },
      busy: true,
    },
    done: [],
    weak: [],
  };

  // Remote moved to next practice problem (id: 2)
  const remoteNext = {
    skill: 'Linear equations',
    startScore: 50,
    pool: [{ id: 3 }],
    current: {
      item: { id: 2 },
      attempt: '',
      photo: null,
      checkedPhoto: null,
      busy: false,
    },
    done: [{ id: 1 }],
    weak: [],
  };

  const switched = restorePracticeState(remoteNext, local);
  assert.equal(switched.current.item.id, 2);
  assert.equal(switched.current.attempt, '');
  assert.equal(switched.current.photo, null);
  assert.equal(switched.current.busy, false);
  assert.equal(nextPracticeItemId(switched), 4);

  // Remote updated same item (id: 1) while user had unsent local attempt/photo
  const remoteSame = {
    ...local,
    current: {
      item: { id: 1 },
      attempt: '',
      photo: null,
      checkedPhoto: null,
      busy: false,
    },
  };
  const merged = restorePracticeState(remoteSame, local);
  assert.equal(merged.current.attempt, 'x = 4');
  assert.deepEqual(merged.current.photo, { name: 'work.jpg' });
  assert.equal(merged.current.checkedPhoto, null);
  assert.equal(merged.current.busy, false);
});

test('resolveDeferredPracticeSync defers while fetching/busy without losing pending syncVersion', () => {
  const localBusy = {
    skill: 'Algebra',
    startScore: 40,
    pool: [{ id: 1 }],
    current: { item: { id: 0 }, attempt: '', photo: null, checkedPhoto: null, busy: true },
    done: [],
    weak: [],
  };
  const remote = {
    skill: 'Algebra',
    startScore: 40,
    pool: [{ id: 2 }],
    current: { item: { id: 1 }, attempt: '', photo: null, checkedPhoto: null, busy: false },
    done: [{ id: 0 }],
    weak: [],
  };

  // While fetching is true, defer AND keep lastAppliedVersion at 1
  const whileFetching = resolveDeferredPracticeSync({
    syncVersion: 2,
    lastAppliedVersion: 1,
    fetching: true,
    local: { ...localBusy, current: { ...localBusy.current, busy: false } },
    remote,
  });
  assert.equal(whileFetching.apply, false);
  assert.equal(whileFetching.nextAppliedVersion, 1);

  // While run is busy, defer AND keep lastAppliedVersion at 1
  const whileBusy = resolveDeferredPracticeSync({
    syncVersion: 2,
    lastAppliedVersion: 1,
    fetching: false,
    local: localBusy,
    remote,
  });
  assert.equal(whileBusy.apply, false);
  assert.equal(whileBusy.nextAppliedVersion, 1);

  // Once fetching and busy clear, the pending syncVersion=2 applies
  const ready = resolveDeferredPracticeSync({
    syncVersion: 2,
    lastAppliedVersion: whileBusy.nextAppliedVersion,
    fetching: false,
    local: { ...localBusy, current: { ...localBusy.current, busy: false } },
    remote,
  });
  assert.equal(ready.apply, true);
  assert.equal(ready.nextAppliedVersion, 2);
  assert.equal(ready.state.current.item.id, 1);
});

test('canApplyRemoteProblemText updates when unfocused or idle, but protects active typing', () => {
  // Unfocused: always allow remote update even if text box is non-empty
  assert.equal(
    canApplyRemoteProblemText({ isFocused: false, lastTypedAt: 1000, now: 1200 }),
    true,
  );

  // Focused and typed within the active window: block overwrite
  assert.equal(
    canApplyRemoteProblemText({ isFocused: true, lastTypedAt: 1000, now: 1800 }),
    false,
  );

  // Focused, but idle past the active typing window: allow remote update
  assert.equal(
    canApplyRemoteProblemText({ isFocused: true, lastTypedAt: 1000, now: 3500 }),
    true,
  );
});
