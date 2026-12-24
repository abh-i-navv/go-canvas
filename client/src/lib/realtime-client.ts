"use client";

type Listener = (payload: any) => void;

type ServerMessage = {
  type: string;
  boardId?: string;
  data?: unknown;
};

type EmitPayload =
  | string
  | {
      boardId?: string;
      data?: unknown;
      [key: string]: unknown;
    };

const getSocketUrl = () => {
  const configuredUrl = process.env.NEXT_PUBLIC_WS_URL?.trim();

  if (configuredUrl) {
    return configuredUrl;
  }

  return "ws://localhost:5000/ws";
};

const getEventData = (payload?: EmitPayload) => {
  if (!payload || typeof payload === "string") {
    return undefined;
  }

  if ("data" in payload) {
    return payload.data;
  }

  for (const [key, value] of Object.entries(payload)) {
    if (key !== "boardId") {
      return value;
    }
  }

  return undefined;
};

export class RealtimeClient {
  private socket!: WebSocket;
  private url: string;
  private listeners = new Map<string, Set<Listener>>();
  private queue: string[] = [];
  private lastJoinMessage: string | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosed = false;
  readonly id: string;

  constructor(url = getSocketUrl()) {
    this.id = crypto.randomUUID();
    this.url = url;
    this.connect();
  }

  private connect() {
    if (this.isClosed) {
      return;
    }

    this.socket = new WebSocket(this.url);

    this.socket.addEventListener("open", () => {
      const wasReconnect = this.reconnectAttempt > 0;
      this.reconnectAttempt = 0;

      if (wasReconnect && this.lastJoinMessage) {
        this.socket.send(this.lastJoinMessage);
      }

      for (const message of this.queue) {
        this.socket.send(message);
      }
      this.queue = [];
    });

    this.socket.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(event.data) as ServerMessage;
        const handlers = this.listeners.get(message.type);

        if (!handlers) {
          return;
        }

        for (const handler of handlers) {
          handler(message.data);
        }
      } catch (error) {
        console.error("Failed to parse websocket message", error);
      }
    });

    this.socket.addEventListener("close", () => {
      if (this.isClosed) {
        return;
      }
      const delay = Math.min(15000, 1000 * Math.pow(2, this.reconnectAttempt));
      this.reconnectAttempt += 1;
      this.reconnectTimer = setTimeout(() => {
        this.connect();
      }, delay);
    });
  }

  emit(type: string, payload?: EmitPayload) {
    if (this.isClosed) {
      return;
    }

    const boardId =
      typeof payload === "string" ? payload : String(payload?.boardId ?? "");

    const message = JSON.stringify({
      type,
      boardId,
      data: getEventData(payload),
    });

    if (type === "join-room") {
      this.lastJoinMessage = message;
    }

    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(message);
      return;
    }

    this.queue.push(message);
  }

  on(type: string, listener: Listener) {
    const existing = this.listeners.get(type) ?? new Set<Listener>();
    existing.add(listener);
    this.listeners.set(type, existing);
  }

  off(type: string, listener?: Listener) {
    const existing = this.listeners.get(type);

    if (!existing) {
      return;
    }

    if (!listener) {
      this.listeners.delete(type);
      return;
    }

    existing.delete(listener);

    if (existing.size === 0) {
      this.listeners.delete(type);
    }
  }

  close() {
    this.isClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.listeners.clear();
    this.queue = [];
    this.lastJoinMessage = null;
  }
}
