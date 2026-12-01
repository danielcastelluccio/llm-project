export class WorkspaceSync {
  private ctx: DurableObjectState;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/notify') {
      let senderId: string | null = null;
      try {
        const body = (await request.json()) as { senderId?: string | null };
        if (typeof body?.senderId === 'string') senderId = body.senderId;
      } catch {
        // ignore empty or non-JSON body
      }

      const payload = JSON.stringify({
        type: 'threads_updated',
        senderId,
        updatedAt: new Date().toISOString(),
      });

      for (const ws of this.ctx.getWebSockets()) {
        const attachment = ws.deserializeAttachment() as { clientId?: string } | null;
        if (senderId && attachment?.clientId === senderId) continue;
        try {
          ws.send(payload);
        } catch {
          // ignore closed socket
        }
      }

      return new Response('ok');
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const clientId = url.searchParams.get('clientId') ?? '';

      this.ctx.acceptWebSocket(server);
      if (clientId) {
        server.serializeAttachment({ clientId });
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  webSocketMessage() {
    // Clients only listen for server-pushed updates.
  }

  webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }
  }

  webSocketError(ws: WebSocket) {
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // already closed
    }
  }
}
