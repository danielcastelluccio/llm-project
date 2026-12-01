interface CloudflareEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  WORKSPACE_SYNC?: DurableObjectNamespace;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  WORKSPACE_SECRET?: string;
}

declare module '*/.open-next/worker.js' {
  const openNextWorker: {
    fetch: (request: Request, env: CloudflareEnv, ctx: ExecutionContext) => Promise<Response>;
  };
  export default openNextWorker;
}
