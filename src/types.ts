export type Color = "white" | "black";

export type PieceType = "pawn" | "rook" | "knight" | "bishop" | "queen" | "king";

export interface Piece {
  color: Color;
  type: PieceType;
}

export interface Square {
  file: number;
  rank: number;
}

export interface Move {
  from: string;
  to: string;
  promotion?: Exclude<PieceType, "king" | "pawn">;
}

export interface MoveRecord extends Move {
  san: string;
  color: Color;
  piece: PieceType;
  captured?: Piece;
  createdAt: number;
}

export interface GameUrls {
  white: string;
  black: string;
  spectator: string;
}

export interface GameStateSnapshot {
  id: string;
  status: "setup" | "active" | "finished";
  board: Record<string, Piece | null>;
  turn: Color;
  playerColor?: Color;
  creatorColor?: Color;
  winner: Color | "draw" | null;
  outcome: string | null;
  check: boolean;
  moveCount: number;
  moves: MoveRecord[];
  whiteConnected: boolean;
  blackConnected: boolean;
  urls?: GameUrls;
  spectator: boolean;
  drawOfferedBy?: Color;
  lastActivityAt: number;
  legalMoves?: Move[];
}

export type ClientToServerMessage =
  | { type: "hello" }
  | { type: "claim-color"; color: Color }
  | { type: "move"; move: Move }
  | { type: "offer-draw" }
  | { type: "accept-draw" }
  | { type: "decline-draw" }
  | { type: "resign" };

export type ServerToClientMessage =
  | { type: "state"; state: GameStateSnapshot }
  | { type: "error"; message: string };
