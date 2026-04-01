import { GameRoom } from "./room";
import { generateGameId } from "./id";

export { GameRoom };

interface Env {
  GAME_ROOM: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const publicOrigin = `${url.protocol}//${url.host}`;

    if (request.method === "POST" && url.pathname === "/api/games") {
      const gameId = generateGameId();
      const id = env.GAME_ROOM.idFromName(gameId);
      const stub = env.GAME_ROOM.get(id);
      const initUrl = new URL("https://game.internal/init");
      initUrl.searchParams.set("game", gameId);
      initUrl.searchParams.set("__origin", publicOrigin);
      const response = await stub.fetch(new Request(initUrl, { method: "POST" }));
      const body = await response.text();
      return new Response(body, {
        status: response.status,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store"
        }
      });
    }

    if (url.pathname.startsWith("/api/games/")) {
      const [, , , gameId, ...rest] = url.pathname.split("/");
      if (!gameId) {
        return new Response("Not found", { status: 404 });
      }
      const id = env.GAME_ROOM.idFromName(gameId);
      const stub = env.GAME_ROOM.get(id);
      const forwardUrl = new URL(`https://game.internal/${rest.join("/")}`);
      forwardUrl.search = url.search;
      forwardUrl.searchParams.set("__origin", publicOrigin);
      return stub.fetch(new Request(forwardUrl, request));
    }

    return new Response(renderHtml(), {
      headers: {
        "content-type": "text/html; charset=utf-8"
      }
    });
  }
};

function renderHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Cloud Chess</title>
    <style>
      :root {
        color-scheme: light;
        --bg: #e8f3ff;
        --panel: rgba(255,255,255,0.86);
        --ink: #123149;
        --muted: #4f6f87;
        --accent: #2f7dc0;
        --accent-2: #1565a8;
        --light: #dceeff;
        --dark: #93bcdc;
        --piece-white: #fefefe;
        --piece-black: #0f3d62;
        --line: rgba(18,49,73,0.14);
        --shadow: 0 24px 80px rgba(37, 94, 146, 0.22);
      }

      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: Georgia, "Iowan Old Style", serif;
        background:
          radial-gradient(circle at top left, rgba(47,125,192,0.18), transparent 28%),
          radial-gradient(circle at top right, rgba(21,101,168,0.12), transparent 34%),
          linear-gradient(180deg, #f7fbff 0%, var(--bg) 100%);
        color: var(--ink);
      }

      .shell {
        min-height: 100vh;
        display: grid;
        grid-template-columns: minmax(320px, 560px) minmax(320px, 1fr);
        gap: 24px;
        padding: 24px;
      }

      .hero, .panel {
        backdrop-filter: blur(18px);
        background: var(--panel);
        border: 1px solid var(--line);
        border-radius: 28px;
        box-shadow: var(--shadow);
      }

      .hero {
        padding: 32px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }

      h1 {
        margin: 0 0 12px;
        font-size: clamp(2.4rem, 5vw, 4.6rem);
        line-height: 0.95;
        letter-spacing: -0.04em;
      }

      p, button, input {
        font: inherit;
      }

      .lede {
        font-size: 1.08rem;
        line-height: 1.6;
        color: var(--muted);
        max-width: 36rem;
      }

      .actions {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
        margin-top: 24px;
      }

      button, .linkbox button {
        border: 0;
        border-radius: 999px;
        padding: 14px 20px;
        cursor: pointer;
        transition: transform 120ms ease, opacity 120ms ease;
      }

      button:hover { transform: translateY(-1px); }
      button.primary { background: var(--accent); color: white; }
      button.secondary { background: rgba(18,49,73,0.08); color: var(--ink); }
      button.ghost { background: rgba(255,255,255,0.65); color: var(--ink); }

      .panel {
        padding: 24px;
      }

      .panel-grid {
        display: grid;
        grid-template-columns: minmax(280px, 620px) minmax(260px, 360px);
        gap: 24px;
        align-items: start;
      }

      .pregame {
        min-height: 520px;
        display: grid;
        place-items: center;
        text-align: center;
      }

      .pregame p {
        margin: 8px 0;
      }

      .howto {
        line-height: 1.6;
      }

      .board {
        width: 100%;
        max-width: 620px;
        aspect-ratio: 1;
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        grid-template-rows: repeat(8, 1fr);
        border-radius: 22px;
        overflow: hidden;
        border: 1px solid var(--line);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.5);
      }

      .square {
        width: 100%;
        height: 100%;
        min-width: 0;
        min-height: 0;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        appearance: none;
        display: grid;
        place-items: center;
        position: relative;
        user-select: none;
      }

      .square.light { background: var(--light); }
      .square.dark { background: var(--dark); }
      .square.selected { outline: 3px solid rgba(47,125,192,0.9); outline-offset: -3px; }
      .square.legal::after {
        content: "";
        width: 18%;
        aspect-ratio: 1;
        border-radius: 50%;
        background: rgba(21,101,168,0.7);
      }

      .square.capture::after {
        content: "";
        position: absolute;
        inset: 10%;
        border-radius: 50%;
        border: 5px solid rgba(47,125,192,0.85);
      }

      .coords {
        position: absolute;
        inset: 8px;
        display: flex;
        justify-content: space-between;
        pointer-events: none;
        font-size: 0.72rem;
        opacity: 0.7;
      }

      .piece {
        font-size: clamp(1.7rem, 4vw, 3.1rem);
        line-height: 1;
        font-weight: 700;
        text-rendering: geometricPrecision;
      }

      .piece.white {
        color: var(--piece-white);
        text-shadow:
          0 0 1px rgba(15,61,98,0.95),
          0 1px 2px rgba(15,61,98,0.75),
          0 0 10px rgba(255,255,255,0.35);
      }

      .piece.black {
        color: var(--piece-black);
        text-shadow:
          0 0 1px rgba(255,255,255,0.92),
          0 1px 2px rgba(255,255,255,0.65),
          0 0 8px rgba(12,52,84,0.25);
      }

      .sidebar {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .card {
        padding: 16px;
        border-radius: 18px;
        background: rgba(255,255,255,0.62);
        border: 1px solid var(--line);
      }

      .statusline {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: center;
        margin-bottom: 10px;
      }

      .badge {
        padding: 6px 10px;
        border-radius: 999px;
        background: rgba(21,101,168,0.12);
        color: var(--accent-2);
        font-size: 0.84rem;
      }

      .linkbox {
        display: grid;
        gap: 10px;
      }

      .stack {
        display: grid;
        gap: 12px;
      }

      .linkrow {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 8px;
      }

      input {
        width: 100%;
        padding: 12px 14px;
        border-radius: 14px;
        border: 1px solid var(--line);
        background: rgba(255,255,255,0.88);
      }

      .moves {
        max-height: 280px;
        overflow: auto;
        font-size: 0.95rem;
        line-height: 1.7;
        color: var(--muted);
      }

      .move-row {
        display: grid;
        grid-template-columns: 44px 1fr 1fr;
        gap: 10px;
        padding: 6px 0;
        border-bottom: 1px solid rgba(18,49,73,0.1);
      }

      .move-row:last-child {
        border-bottom: 0;
      }

      .action-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .action-grid button[disabled] {
        opacity: 0.45;
        cursor: default;
        transform: none;
      }

      .presence {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: 0.95rem;
      }

      .presence strong {
        display: block;
        color: var(--ink);
      }

      .choices {
        display: flex;
        gap: 10px;
      }

      .choices button[data-active="true"] {
        background: var(--accent-2);
        color: white;
      }

      .muted { color: var(--muted); }
      .hidden { display: none !important; }

      @media (max-width: 980px) {
        .shell, .panel-grid {
          grid-template-columns: 1fr;
        }
      }

      .copy-toast {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 20;
        background: rgba(21,101,168,0.95);
        color: #f7fbff;
        border: 1px solid rgba(255,255,255,0.35);
        border-radius: 12px;
        padding: 10px 14px;
        font-size: 0.92rem;
        box-shadow: 0 10px 28px rgba(8, 57, 96, 0.35);
        opacity: 0;
        transform: translateY(10px);
        transition: opacity 180ms ease, transform 180ms ease;
        pointer-events: none;
      }

      .copy-toast.show {
        opacity: 1;
        transform: translateY(0);
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <section class="hero">
        <div>
          <div class="badge">Cloudflare Free Tier • Durable Objects • WebSockets</div>
          <h1>Play chess from any device with one shareable link.</h1>
          <p class="lede">
            Start a match, choose your side, send the opposing color URL to your opponent,
            and keep playing in real time with the server holding the board state.
          </p>
          <div class="actions">
            <button class="primary" id="create-game">Start a new game</button>
            <button class="secondary" id="copy-url">Copy this page URL</button>
          </div>
        </div>
        <p class="muted">Finished games and inactive sessions expire automatically so storage stays lightweight.</p>
      </section>

      <section class="panel">
        <div id="pregame" class="card pregame">
          <div>
            <strong>Start a game to reveal the board</strong>
            <p class="muted">Click <em>Start a new game</em>, choose your color, and share the opponent link.</p>
          </div>
        </div>

        <div id="game-layout" class="panel-grid hidden">
          <div id="board" class="board" aria-label="Chess board"></div>
          <div class="sidebar">
            <div class="card">
              <div class="statusline">
                <strong id="game-title">No game yet</strong>
                <span class="badge" id="connection-state">Offline</span>
              </div>
              <p class="muted" id="status-text">Create a game to get started.</p>
            </div>

            <div class="card">
              <strong>How to move</strong>
              <p class="muted howto">Click one of your pieces, then click a highlighted destination square to move. Dots mean normal moves and rings mean captures.</p>
            </div>

            <div class="card hidden" id="color-card">
              <strong>Choose your side</strong>
              <p class="muted">Pick White or Black. We’ll mint a private URL for each player.</p>
              <div class="choices">
                <button class="ghost" id="choose-white">Play White</button>
                <button class="ghost" id="choose-black">Play Black</button>
              </div>
            </div>

            <div class="card hidden" id="links-card">
              <strong>Share links</strong>
              <div class="linkbox">
                <label>White URL</label>
                <div class="linkrow">
                  <input readonly id="white-url" />
                  <button class="secondary" data-copy-target="white-url">Copy</button>
                </div>
                <label>Black URL</label>
                <div class="linkrow">
                  <input readonly id="black-url" />
                  <button class="secondary" data-copy-target="black-url">Copy</button>
                </div>
                <label>Spectator URL</label>
                <div class="linkrow">
                  <input readonly id="spectator-url" />
                  <button class="secondary" data-copy-target="spectator-url">Copy</button>
                </div>
              </div>
            </div>

            <div class="card hidden" id="actions-card">
              <strong>Player actions</strong>
              <div class="stack">
                <p class="muted" id="draw-status">No draw offer pending.</p>
                <div class="action-grid">
                  <button class="secondary" id="offer-draw">Offer draw</button>
                  <button class="secondary hidden" id="accept-draw">Accept draw</button>
                  <button class="secondary hidden" id="decline-draw">Decline draw</button>
                  <button class="ghost" id="resign-game">Resign</button>
                </div>
              </div>
            </div>

            <div class="card">
              <strong>Presence</strong>
              <div class="presence">
                <div><strong>White</strong><span id="white-presence">Offline</span></div>
                <div><strong>Black</strong><span id="black-presence">Offline</span></div>
              </div>
            </div>

            <div class="card">
              <strong>Moves</strong>
              <div class="moves" id="moves-list">No moves yet.</div>
            </div>
          </div>
        </div>
      </section>
    </div>
    <div id="copy-toast" class="copy-toast" role="status" aria-live="polite"></div>

    <script type="module">
      const params = new URLSearchParams(window.location.search);
      const gameId = params.get("game");
      const playerToken = params.get("token");
      const pregameEl = document.getElementById("pregame");
      const gameLayoutEl = document.getElementById("game-layout");
      const boardEl = document.getElementById("board");
      const statusText = document.getElementById("status-text");
      const gameTitle = document.getElementById("game-title");
      const connectionState = document.getElementById("connection-state");
      const colorCard = document.getElementById("color-card");
      const linksCard = document.getElementById("links-card");
      const movesList = document.getElementById("moves-list");
      const whiteUrlInput = document.getElementById("white-url");
      const blackUrlInput = document.getElementById("black-url");
      const spectatorUrlInput = document.getElementById("spectator-url");
      const createButton = document.getElementById("create-game");
      const copyUrlButton = document.getElementById("copy-url");
      const chooseWhiteButton = document.getElementById("choose-white");
      const chooseBlackButton = document.getElementById("choose-black");
      const actionsCard = document.getElementById("actions-card");
      const drawStatus = document.getElementById("draw-status");
      const offerDrawButton = document.getElementById("offer-draw");
      const acceptDrawButton = document.getElementById("accept-draw");
      const declineDrawButton = document.getElementById("decline-draw");
      const resignButton = document.getElementById("resign-game");
      const whitePresence = document.getElementById("white-presence");
      const blackPresence = document.getElementById("black-presence");
      const copyToast = document.getElementById("copy-toast");
      let toastTimer = null;
      const copyButtonTimers = new WeakMap();

      const pieceMap = {
        white: { king: "♚", queen: "♛", rook: "♜", bishop: "♝", knight: "♞", pawn: "♟" },
        black: { king: "♚", queen: "♛", rook: "♜", bishop: "♝", knight: "♞", pawn: "♟" }
      };

      const state = {
        snapshot: null,
        socket: null,
        selected: null
      };

      copyUrlButton.addEventListener("click", async () => {
        await copyWithFeedback(window.location.href, "Page URL copied", copyUrlButton);
      });

      createButton.addEventListener("click", async () => {
        const response = await fetch("/api/games", { method: "POST" });
        const payload = await response.json();
        window.location.href = payload.setupUrl;
      });

      chooseWhiteButton.addEventListener("click", () => claimColor("white"));
      chooseBlackButton.addEventListener("click", () => claimColor("black"));
      offerDrawButton.addEventListener("click", () => sendAction("offer-draw"));
      acceptDrawButton.addEventListener("click", () => sendAction("accept-draw"));
      declineDrawButton.addEventListener("click", () => sendAction("decline-draw"));
      resignButton.addEventListener("click", () => {
        if (window.confirm("Resign this game?")) {
          sendAction("resign");
        }
      });

      document.querySelectorAll("[data-copy-target]").forEach((button) => {
        button.addEventListener("click", async () => {
          const input = document.getElementById(button.dataset.copyTarget);
          if (input && input.value) {
            const label = input.id === "white-url"
              ? "White player link copied"
              : input.id === "black-url"
                ? "Black player link copied"
                : "Spectator link copied";
            await copyWithFeedback(input.value, label, button);
          }
        });
      });

      async function copyWithFeedback(value, successMessage, sourceButton) {
        try {
          await navigator.clipboard.writeText(value);
          flashCopied(sourceButton);
          showToast(successMessage);
        } catch {
          showToast("Copy failed. Try again.");
        }
      }

      function flashCopied(button) {
        if (!button) {
          return;
        }
        if (!button.dataset.originalText) {
          button.dataset.originalText = button.textContent || "Copy";
        }
        button.textContent = "Copied";
        const previousTimer = copyButtonTimers.get(button);
        if (previousTimer) {
          clearTimeout(previousTimer);
        }
        const timer = setTimeout(() => {
          button.textContent = button.dataset.originalText;
        }, 1200);
        copyButtonTimers.set(button, timer);
      }

      function showToast(message) {
        copyToast.textContent = message;
        copyToast.classList.add("show");
        if (toastTimer) {
          clearTimeout(toastTimer);
        }
        toastTimer = setTimeout(() => {
          copyToast.classList.remove("show");
        }, 1800);
      }

      function squareName(file, rank) {
        return "abcdefgh"[file] + String(rank + 1);
      }

      function sendAction(type) {
        if (!state.socket || state.socket.readyState !== WebSocket.OPEN) {
          return;
        }
        state.socket.send(JSON.stringify({ type }));
      }

      function renderBoard(snapshot) {
        boardEl.innerHTML = "";
        const isWhitePerspective = snapshot.playerColor !== "black";
        const ranks = isWhitePerspective ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
        const files = isWhitePerspective ? [...Array(8).keys()] : [...Array(8).keys()].reverse();
        const selectedMoves = legalMovesForSelected(snapshot);

        for (const rank of ranks) {
          for (const file of files) {
            const square = squareName(file, rank);
            const piece = snapshot.board[square];
            const el = document.createElement("button");
            el.className = "square " + (((file + rank) % 2 === 0) ? "light" : "dark");
            if (state.selected === square) {
              el.classList.add("selected");
            }
            if (selectedMoves.has(square)) {
              el.classList.add(piece ? "capture" : "legal");
            }

            const coords = document.createElement("div");
            coords.className = "coords";
            coords.innerHTML = "<span>" + (file === files[0] ? rank + 1 : "") + "</span><span>" + (rank === ranks[ranks.length - 1] ? "abcdefgh"[file] : "") + "</span>";
            el.appendChild(coords);

            if (piece) {
              const pieceEl = document.createElement("span");
              pieceEl.className = "piece " + piece.color;
              pieceEl.textContent = pieceMap[piece.color][piece.type];
              el.appendChild(pieceEl);
            }

            el.addEventListener("click", () => onSquareClick(snapshot, square, piece));
            boardEl.appendChild(el);
          }
        }
      }

      function legalMovesForSelected(snapshot) {
        const moves = new Set();
        if (!state.selected || !snapshot?.legalMoves) return moves;
        for (const move of snapshot.legalMoves) {
          if (move.from === state.selected) {
            moves.add(move.to);
          }
        }
        return moves;
      }

      function onSquareClick(snapshot, square, piece) {
        if (!snapshot.playerColor || snapshot.status !== "active") {
          return;
        }

        const isOwnPiece = piece && piece.color === snapshot.playerColor;
        if (isOwnPiece && snapshot.turn === snapshot.playerColor) {
          state.selected = square;
          renderBoard(snapshot);
          return;
        }

        if (!state.selected) {
          return;
        }

        const matching = (snapshot.legalMoves || []).find((move) => move.from === state.selected && move.to === square);
        if (!matching) {
          state.selected = isOwnPiece ? square : null;
          renderBoard(snapshot);
          return;
        }

        const move = { from: matching.from, to: matching.to, promotion: matching.promotion };
        state.socket?.send(JSON.stringify({ type: "move", move }));
        state.selected = null;
      }

      async function claimColor(color) {
        const response = await fetch("/api/games/" + gameId + "/claim", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ color })
        });
        const payload = await response.json();
        if (!response.ok) {
          alert(payload.error || "Unable to choose color.");
          return;
        }
        window.location.href = payload.urls[color];
      }

      function setConnection(label, connected) {
        connectionState.textContent = label;
        connectionState.style.background = connected ? "rgba(21,101,168,0.12)" : "rgba(47,125,192,0.16)";
        connectionState.style.color = connected ? "var(--accent-2)" : "var(--accent)";
      }

      function render(snapshot) {
        state.snapshot = snapshot;
        const hasGame = Boolean(gameId);
        pregameEl.classList.toggle("hidden", hasGame);
        gameLayoutEl.classList.toggle("hidden", !hasGame);

        if (!hasGame) {
          return;
        }

        gameTitle.textContent = snapshot.id ? "Game " + snapshot.id.slice(0, 8) : "Game";
        colorCard.classList.toggle("hidden", snapshot.status !== "setup");
        linksCard.classList.toggle("hidden", !snapshot.urls);
        actionsCard.classList.toggle("hidden", !snapshot.playerColor || snapshot.status === "setup");
        whiteUrlInput.value = snapshot.urls?.white || "";
        blackUrlInput.value = snapshot.urls?.black || "";
        spectatorUrlInput.value = snapshot.urls?.spectator || "";
        whitePresence.textContent = snapshot.whiteConnected ? "Connected" : "Offline";
        blackPresence.textContent = snapshot.blackConnected ? "Connected" : "Offline";

        const role = snapshot.playerColor
          ? "You are " + snapshot.playerColor + "."
          : snapshot.spectator
            ? "Spectator mode."
            : "Viewer mode.";
        const turn = snapshot.status === "finished"
          ? (snapshot.outcome || "Game over.")
          : (snapshot.turn === "white" ? "White" : "Black") + " to move" + (snapshot.check ? " and in check." : ".");
        statusText.textContent = role + " " + turn;

        const incomingDrawOffer = snapshot.drawOfferedBy && snapshot.playerColor && snapshot.drawOfferedBy !== snapshot.playerColor;
        const ownDrawOffer = snapshot.drawOfferedBy && snapshot.playerColor && snapshot.drawOfferedBy === snapshot.playerColor;
        drawStatus.textContent = incomingDrawOffer
          ? "Your opponent offered a draw."
          : ownDrawOffer
            ? "Waiting for your opponent to respond to your draw offer."
            : "No draw offer pending.";
        offerDrawButton.disabled = !snapshot.playerColor || snapshot.status !== "active" || Boolean(snapshot.drawOfferedBy);
        resignButton.disabled = !snapshot.playerColor || snapshot.status !== "active";
        acceptDrawButton.classList.toggle("hidden", !incomingDrawOffer);
        declineDrawButton.classList.toggle("hidden", !incomingDrawOffer);

        if (snapshot.moves.length) {
          const rows = [];
          for (let index = 0; index < snapshot.moves.length; index += 2) {
            const whiteMove = snapshot.moves[index];
            const blackMove = snapshot.moves[index + 1];
            rows.push(
              '<div class="move-row">' +
                "<strong>" + (Math.floor(index / 2) + 1) + ".</strong>" +
                "<span>" + escapeHtml(whiteMove?.san || "") + "</span>" +
                "<span>" + escapeHtml(blackMove?.san || "") + "</span>" +
              "</div>"
            );
          }
          movesList.innerHTML = rows.join("");
        } else {
          movesList.textContent = "No moves yet.";
        }

        renderBoard(snapshot);
      }

      function escapeHtml(value) {
        return value
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
      }

      function connect() {
        if (!gameId) {
          render({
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
          });
          return;
        }

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const socket = new WebSocket(protocol + "//" + window.location.host + "/api/games/" + gameId + "/ws" + (playerToken ? ("?token=" + encodeURIComponent(playerToken)) : ""));
        state.socket = socket;

        socket.addEventListener("open", () => {
          setConnection("Connected", true);
          socket.send(JSON.stringify({ type: "hello" }));
        });

        socket.addEventListener("close", () => {
          setConnection("Reconnecting", false);
          setTimeout(connect, 1200);
        });

        socket.addEventListener("message", (event) => {
          const payload = JSON.parse(event.data);
          if (payload.type === "state") {
            render(payload.state);
          } else if (payload.type === "error") {
            alert(payload.message);
          }
        });
      }

      connect();
    </script>
  </body>
</html>`;
}
