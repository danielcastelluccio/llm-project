export { WorkspaceSync } from '../lib/sync/durable-object';

const syncWorker = {
  async fetch(): Promise<Response> {
    return new Response('WorkspaceSync worker', { status: 200 });
  },
};

export default syncWorker;
