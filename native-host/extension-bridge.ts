// HTTP bridge between MCP server and Chrome extension
// Uses Server-Sent Events for real-time command streaming

import type { RequestMessage, ResponseMessage, MessageType } from "../shared/protocol";

interface PendingRequest {
  resolve: (response: ResponseMessage) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

export class ExtensionBridge {
  private port: number;
  private server: ReturnType<typeof Bun.serve> | null = null;
  private pendingRequests = new Map<string, PendingRequest>();
  private requestCounter = 0;
  private sseClients: Set<ReadableStreamDefaultController<Uint8Array>> = new Set();
  private connected = false;
  private messageQueue: RequestMessage[] = [];

  constructor(port: number) {
    this.port = port;
  }

  async start(): Promise<void> {
    this.server = Bun.serve({
      port: this.port,
      fetch: async (req) => {
        const url = new URL(req.url);

        // CORS headers for extension
        const corsHeaders = {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        };

        if (req.method === "OPTIONS") {
          return new Response(null, { headers: corsHeaders });
        }

        // SSE endpoint for extension to receive commands
        if (url.pathname === "/events" && req.method === "GET") {
          return this.handleSSE(req, corsHeaders);
        }

        // Response endpoint for extension to send results
        if (url.pathname === "/response" && req.method === "POST") {
          return this.handleResponse(req, corsHeaders);
        }

        // Health check
        if (url.pathname === "/health") {
          return new Response(JSON.stringify({ status: "ok", connected: this.connected }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response("Not Found", { status: 404, headers: corsHeaders });
      },
    });
  }

  private handleSSE(
    req: Request,
    corsHeaders: Record<string, string>
  ): Response {
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.sseClients.add(controller);
        this.connected = true;

        // Send any queued messages
        for (const msg of this.messageQueue) {
          const data = `data: ${JSON.stringify(msg)}\n\n`;
          controller.enqueue(encoder.encode(data));
        }
        this.messageQueue = [];

        console.error("Extension connected via SSE");
      },
      cancel: (controller) => {
        this.sseClients.delete(controller as any);
        if (this.sseClients.size === 0) {
          this.connected = false;
        }
        console.error("Extension disconnected");
      },
    });

    return new Response(stream, {
      headers: {
        ...corsHeaders,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  private async handleResponse(
    req: Request,
    corsHeaders: Record<string, string>
  ): Promise<Response> {
    try {
      const response = (await req.json()) as ResponseMessage;
      const pending = this.pendingRequests.get(response.id);

      if (pending) {
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(response.id);

        if (response.success) {
          pending.resolve(response);
        } else {
          pending.reject(new Error(response.error || "Unknown error"));
        }
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({ error: "Invalid request" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }
  }

  async sendCommand<T = unknown>(
    type: MessageType,
    params: Record<string, unknown>,
    timeoutMs = 30000
  ): Promise<T> {
    const id = `req_${++this.requestCounter}`;
    const message: RequestMessage = { id, type, params };

    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Command ${type} timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingRequests.set(id, {
        resolve: (response) => resolve(response.result as T),
        reject,
        timeout,
      });

      // Send to connected SSE clients
      if (this.connected) {
        const encoder = new TextEncoder();
        const data = `data: ${JSON.stringify(message)}\n\n`;

        for (const client of this.sseClients) {
          try {
            client.enqueue(encoder.encode(data));
          } catch {
            this.sseClients.delete(client);
          }
        }
      } else {
        // Queue message if no extension connected
        this.messageQueue.push(message);
      }
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  stop(): void {
    if (this.server) {
      this.server.stop();
      this.server = null;
    }
  }
}
