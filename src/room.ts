import { applyMove, createInitialPosition, generateLegalMoves, isKingInCheck, type ChessPosition } from "./chess";
import { generatePlayerToken, generateSpectatorToken } from "./id";
import type { ClientToServerMessage, Color, GameStateSnapshot, GameUrls, ServerToClientMessage } from "./types";

const INACTIVE_TTL_MS = 1000 * 60 * 60 * 24 * 2;
const FINISHED_TTL_MS = 1000 * 60 * 60 * 6;

interface Env {
  GAME_ROOM: DurableObjectNamespace;
}

interface Session {
  socket: WebSocket;
  token: string | null;
  color: Color | null;
}

interface StoredState {
  id: string;
  createdAt: number;
  updatedAt: number;
  publicOrigin?: string;
  creatorColor?: Color;
  tokens?: Record<Color, string>;
  spectatorToken: string;
  drawOfferedBy?: Color;
  position: ChessPosition;
}

export class GameRoom implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private sessions = new Set<Session>();
  private stateData: StoredState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    await this.load();
    await this.capturePublicOrigin(url);

    if (request.method === "POST" && url.pathname === "/init") {
      await this.initializeIfNeeded(request);
      return this.handleInit();
    }
    if (request.method === "POST" && url.pathname === "/claim") {
      return this.handleClaim(request);
    }
    if (url.pathname === "/state") {
      return this.json(this.snapshotForToken(url.searchParams.get("token")));
    }
    if (url.pathname === "/ws") {
      return this.handleWebSocket(request);
    }

    return new Response("Not found", { status: 404 });
  }

  async alarm(): Promise<void> {
    await this.load();
    if (!this.stateData) {
      return;
    }
    const now = Date.now();
    const ttl = this.stateData.position.status === "finished" ? FINISHED_TTL_MS : INACTIVE_TTL_MS;
    if (now - this.stateData.updatedAt >= ttl) {
      await this.ctx.storage.deleteAll();
      this.stateData = null;
      for (const session of this.sessions) {
        session.socket.close(1001, "Game expired");
      }
      this.sessions.clear();
      return;
    }
    await this.scheduleCleanup();
  }

  private async handleInit(): Promise<Response> {
    if (!this.stateData) {
      throw new Error("State not loaded.");
    }

    return this.json({
      gameId: this.stateData.id,
      setupUrl: this.buildUrl(`/?game=${encodeURIComponent(this.stateData.id)}`)
    });
  }

  private async initializeIfNeeded(request: Request): Promise<void> {
    if (!this.stateData) {
      const url = new URL(request.url);
      const gameId = url.searchParams.get("game");
      const publicOrigin = url.searchParams.get("__origin") ?? undefined;
      if (!gameId) {
        throw new Error("Missing game id.");
      }
      const now = Date.now();
      this.stateData = {
        id: gameId,
        createdAt: now,
        updatedAt: now,
        publicOrigin,
        spectatorToken: generateSpectatorToken(),
        position: createInitialPosition()
      };
      await this.persist();
      await this.scheduleCleanup();
    }
  }

  private async handleClaim(request: Request): Promise<Response> {
    if (!this.stateData) {
      return this.json({ error: "Game not found." }, 404);
    }
    if (this.stateData.creatorColor) {
      return this.json({ error: "Color already chosen for this game." }, 409);
    }

    const body = await request.json<{ color?: Color }>();
    const color = body.color;
    if (color !== "white" && color !== "black") {
      return this.json({ error: "Choose white or black." }, 400);
    }

    this.stateData.creatorColor = color;
    this.stateData.tokens = {
      white: generatePlayerToken(),
      black: generatePlayerToken()
    };
    this.stateData.updatedAt = Date.now();
    await this.persist();

    return this.json({
      ok: true,
      urls: this.buildUrls(this.stateData.id, this.stateData.tokens)
    });
  }

  private async handleWebSocket(request: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const token = new URL(request.url).searchParams.get("token");
    const color = this.colorForToken(token);

    server.accept();
    const session: Session = { socket: server, token, color };
    this.sessions.add(session);
    this.touch();

    server.addEventListener("message", async (event) => {
      try {
        const message = JSON.parse(String(event.data)) as ClientToServerMessage;
        await this.onMessage(session, message);
      } catch (error) {
        this.send(session.socket, { type: "error", message: error instanceof Error ? error.message : "Unknown error" });
      }
    });

    server.addEventListener("close", () => {
      this.sessions.delete(session);
      void this.broadcastState();
    });

    this.send(server, {
      type: "state",
      state: this.snapshotForToken(token)
    });
    void this.broadcastState();

    return new Response(null, { status: 101, webSocket: client });
  }

  private async onMessage(session: Session, message: ClientToServerMessage): Promise<void> {
    if (!this.stateData) {
      throw new Error("Game not found.");
    }

    if (message.type === "hello") {
      this.send(session.socket, { type: "state", state: this.snapshotForToken(session.token) });
      return;
    }

    if (message.type === "claim-color") {
      if (this.stateData.creatorColor) {
        throw new Error("Color already chosen.");
      }
      this.stateData.creatorColor = message.color;
      this.stateData.tokens = {
        white: generatePlayerToken(),
        black: generatePlayerToken()
      };
      this.touch();
      await this.persist();
      await this.broadcastState();
      return;
    }

    if (message.type === "move") {
      const playerColor = this.colorForToken(session.token);
      if (!playerColor) {
        throw new Error("This link does not belong to a player.");
      }
      if (this.stateData.position.status !== "active") {
        throw new Error("Game is already finished.");
      }
      if (this.stateData.position.turn !== playerColor) {
        throw new Error("It is not your turn.");
      }

      this.stateData.position = applyMove(this.stateData.position, message.move);
      this.stateData.drawOfferedBy = undefined;
      this.touch();
      await this.persist();
      await this.broadcastState();
      return;
    }

    const playerColor = this.colorForToken(session.token);
    if (!playerColor) {
      throw new Error("Only players can use this action.");
    }
    if (this.stateData.position.status !== "active") {
      throw new Error("Game is already finished.");
    }

    if (message.type === "offer-draw") {
      if (this.stateData.drawOfferedBy === playerColor) {
        throw new Error("You already offered a draw.");
      }
      this.stateData.drawOfferedBy = playerColor;
      this.touch();
      await this.persist();
      await this.broadcastState();
      return;
    }

    if (message.type === "accept-draw") {
      if (!this.stateData.drawOfferedBy || this.stateData.drawOfferedBy === playerColor) {
        throw new Error("There is no opponent draw offer to accept.");
      }
      this.stateData.drawOfferedBy = undefined;
      this.stateData.position.status = "finished";
      this.stateData.position.winner = "draw";
      this.stateData.position.outcome = "Draw by agreement.";
      this.touch();
      await this.persist();
      await this.broadcastState();
      return;
    }

    if (message.type === "decline-draw") {
      if (!this.stateData.drawOfferedBy || this.stateData.drawOfferedBy === playerColor) {
        throw new Error("There is no opponent draw offer to decline.");
      }
      this.stateData.drawOfferedBy = undefined;
      this.touch();
      await this.persist();
      await this.broadcastState();
      return;
    }

    if (message.type === "resign") {
      this.stateData.drawOfferedBy = undefined;
      this.stateData.position.status = "finished";
      this.stateData.position.winner = oppositeColor(playerColor);
      this.stateData.position.outcome = `${capitalize(playerColor)} resigned. ${capitalize(oppositeColor(playerColor))} wins.`;
      this.touch();
      await this.persist();
      await this.broadcastState();
    }
  }

  private snapshotForToken(token: string | null): GameStateSnapshot {
    if (!this.stateData) {
      return {
        id: "",
        status: "setup",
        board: {},
        turn: "white",
        winner: null,
        outcome: null,
        check: false,
        moveCount: 0,
        moves: [],
        whiteConnected: false,
        blackConnected: false,
        spectator: false,
        lastActivityAt: Date.now(),
        legalMoves: []
      };
    }

    const playerColor = this.colorForToken(token);
    const urls = this.stateData.tokens ? this.buildUrls(this.stateData.id, this.stateData.tokens) : undefined;
    const spectator = this.isSpectatorToken(token);

    return {
      id: this.stateData.id,
      status: this.stateData.creatorColor ? this.stateData.position.status : "setup",
      board: this.stateData.position.board,
      turn: this.stateData.position.turn,
      playerColor: playerColor ?? undefined,
      creatorColor: this.stateData.creatorColor,
      winner: this.stateData.position.winner,
      outcome: this.stateData.position.outcome,
      check: this.stateData.creatorColor ? isKingInCheck(this.stateData.position, this.stateData.position.turn) : false,
      moveCount: this.stateData.position.moves.length,
      moves: this.stateData.position.moves,
      whiteConnected: this.isColorConnected("white"),
      blackConnected: this.isColorConnected("black"),
      urls,
      spectator,
      drawOfferedBy: this.stateData.drawOfferedBy,
      lastActivityAt: this.stateData.updatedAt,
      legalMoves: playerColor && this.stateData.position.turn === playerColor && this.stateData.position.status === "active"
        ? generateLegalMoves(this.stateData.position, playerColor)
        : []
    };
  }

  private async broadcastState(): Promise<void> {
    for (const session of this.sessions) {
      this.send(session.socket, {
        type: "state",
        state: this.snapshotForToken(session.token)
      });
    }
  }

  private send(socket: WebSocket, message: ServerToClientMessage): void {
    socket.send(JSON.stringify(message));
  }

  private colorForToken(token: string | null): Color | null {
    if (!token || !this.stateData?.tokens) {
      return null;
    }
    if (token === this.stateData.tokens.white) {
      return "white";
    }
    if (token === this.stateData.tokens.black) {
      return "black";
    }
    return null;
  }

  private buildUrls(gameId: string, tokens: Record<Color, string>): GameUrls {
    return {
      white: this.buildUrl(`/?game=${encodeURIComponent(gameId)}&token=${encodeURIComponent(tokens.white)}`),
      black: this.buildUrl(`/?game=${encodeURIComponent(gameId)}&token=${encodeURIComponent(tokens.black)}`),
      spectator: this.buildUrl(`/?game=${encodeURIComponent(gameId)}&token=${encodeURIComponent(this.stateData?.spectatorToken ?? "")}`)
    };
  }

  private buildUrl(pathWithQuery: string): string {
    if (this.stateData?.publicOrigin) {
      return `${this.stateData.publicOrigin}${pathWithQuery}`;
    }
    return pathWithQuery;
  }

  private async capturePublicOrigin(url: URL): Promise<void> {
    const origin = url.searchParams.get("__origin");
    if (!origin || !this.stateData) {
      return;
    }

    if (this.stateData.publicOrigin === origin) {
      return;
    }

    this.stateData.publicOrigin = origin;
    await this.persist();
  }

  private isSpectatorToken(token: string | null): boolean {
    return Boolean(token && this.stateData?.spectatorToken && token === this.stateData.spectatorToken);
  }

  private isColorConnected(color: Color): boolean {
    for (const session of this.sessions) {
      if (session.color === color) {
        return true;
      }
    }
    return false;
  }

  private touch(): void {
    if (!this.stateData) {
      return;
    }
    this.stateData.updatedAt = Date.now();
    void this.scheduleCleanup();
  }

  private async load(): Promise<void> {
    if (this.stateData) {
      return;
    }
    this.stateData = (await this.ctx.storage.get<StoredState>("state")) ?? null;
  }

  private async persist(): Promise<void> {
    if (!this.stateData) {
      return;
    }
    await this.ctx.storage.put("state", this.stateData);
  }

  private async scheduleCleanup(): Promise<void> {
    if (!this.stateData) {
      return;
    }
    const ttl = this.stateData.position.status === "finished" ? FINISHED_TTL_MS : INACTIVE_TTL_MS;
    await this.ctx.storage.setAlarm(this.stateData.updatedAt + ttl);
  }

  private json(payload: unknown, status = 200): Response {
    return new Response(JSON.stringify(payload), {
      status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }
}

function oppositeColor(color: Color): Color {
  return color === "white" ? "black" : "white";
}

function capitalize(value: string): string {
  return value[0].toUpperCase() + value.slice(1);
}
