import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkspaceSync } from '../lib/sync/durable-object.ts';
import { notifyWorkspaceSync } from '../lib/sync/notify.ts';

function makeMockSocket(clientId) {
  const sent = [];
  return {
    sent,
    deserializeAttachment() {
      return clientId ? { clientId } : null;
    },
    send(msg) {
      sent.push(JSON.parse(msg));
    },
    close() {},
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
});

test('WorkspaceSync /notify broadcasts to all clients when senderId is omitted', async () => {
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
    }),
  );

  assert.equal(res.status, 200);
  assert.equal(sockA.sent.length, 1);
  assert.equal(sockB.sent.length, 1);
});

test('notifyWorkspaceSync gracefully no-ops when WORKSPACE_SYNC is unavailable', async () => {
  await assert.doesNotReject(() => notifyWorkspaceSync('ws-123', 'client-a'));
});
