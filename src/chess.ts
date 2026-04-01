import type { Color, Move, MoveRecord, Piece, PieceType } from "./types";

const FILES = "abcdefgh";
const BACK_RANK: PieceType[] = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];

export interface ChessPosition {
  board: Record<string, Piece | null>;
  turn: Color;
  castling: Record<Color, { kingSide: boolean; queenSide: boolean }>;
  enPassant: string | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  status: "active" | "finished";
  winner: Color | "draw" | null;
  outcome: string | null;
  moves: MoveRecord[];
}

interface GeneratedMove extends Move {
  piece: PieceType;
  color: Color;
  san: string;
  captured?: Piece;
  isCastle?: "kingSide" | "queenSide";
  isEnPassant?: boolean;
}

export function createInitialPosition(): ChessPosition {
  const board = emptyBoard();

  for (let file = 0; file < 8; file += 1) {
    board[toSquare(file, 1)] = { color: "white", type: "pawn" };
    board[toSquare(file, 6)] = { color: "black", type: "pawn" };
    board[toSquare(file, 0)] = { color: "white", type: BACK_RANK[file] };
    board[toSquare(file, 7)] = { color: "black", type: BACK_RANK[file] };
  }

  return {
    board,
    turn: "white",
    castling: {
      white: { kingSide: true, queenSide: true },
      black: { kingSide: true, queenSide: true }
    },
    enPassant: null,
    halfmoveClock: 0,
    fullmoveNumber: 1,
    status: "active",
    winner: null,
    outcome: null,
    moves: []
  };
}

export function generateLegalMoves(position: ChessPosition, color = position.turn): Move[] {
  return generateDetailedMoves(position, color).map(({ from, to, promotion }) => ({ from, to, promotion }));
}

export function applyMove(position: ChessPosition, move: Move): ChessPosition {
  const detailedMove = generateDetailedMoves(position, position.turn).find(
    (candidate) => candidate.from === move.from && candidate.to === move.to && candidate.promotion === move.promotion
  );

  if (!detailedMove) {
    throw new Error("Illegal move.");
  }

  const next = clonePosition(position);
  const movingPiece = next.board[detailedMove.from];
  if (!movingPiece) {
    throw new Error("Missing moving piece.");
  }

  const targetBefore = next.board[detailedMove.to];
  next.board[detailedMove.from] = null;

  if (detailedMove.isEnPassant) {
    const [toFile, toRank] = fromSquare(detailedMove.to);
    const captureRank = movingPiece.color === "white" ? toRank - 1 : toRank + 1;
    next.board[toSquare(toFile, captureRank)] = null;
  }

  const placedPiece: Piece = {
    color: movingPiece.color,
    type: detailedMove.promotion ?? movingPiece.type
  };
  next.board[detailedMove.to] = placedPiece;

  if (detailedMove.isCastle) {
    if (detailedMove.isCastle === "kingSide") {
      const rank = movingPiece.color === "white" ? 0 : 7;
      next.board[toSquare(5, rank)] = next.board[toSquare(7, rank)];
      next.board[toSquare(7, rank)] = null;
    } else {
      const rank = movingPiece.color === "white" ? 0 : 7;
      next.board[toSquare(3, rank)] = next.board[toSquare(0, rank)];
      next.board[toSquare(0, rank)] = null;
    }
  }

  updateCastling(next, movingPiece, detailedMove.from, detailedMove.to, targetBefore ?? detailedMove.captured ?? null);

  if (movingPiece.type === "pawn" && Math.abs(fromSquare(detailedMove.from)[1] - fromSquare(detailedMove.to)[1]) === 2) {
    const [file, rank] = fromSquare(detailedMove.from);
    next.enPassant = toSquare(file, rank + (movingPiece.color === "white" ? 1 : -1));
  } else {
    next.enPassant = null;
  }

  const captureOccurred = Boolean(targetBefore) || detailedMove.isEnPassant;
  next.halfmoveClock = movingPiece.type === "pawn" || captureOccurred ? 0 : next.halfmoveClock + 1;
  next.fullmoveNumber += movingPiece.color === "black" ? 1 : 0;
  next.turn = oppositeColor(position.turn);

  next.moves.push({
    from: detailedMove.from,
    to: detailedMove.to,
    promotion: detailedMove.promotion,
    san: detailedMove.san,
    color: detailedMove.color,
    piece: detailedMove.piece,
    captured: targetBefore ?? detailedMove.captured,
    createdAt: Date.now()
  });

  const nextMoves = generateDetailedMoves(next, next.turn);
  const inCheck = isKingInCheck(next, next.turn);

  if (nextMoves.length === 0) {
    next.status = "finished";
    if (inCheck) {
      next.winner = movingPiece.color;
      next.outcome = `Checkmate. ${capitalize(movingPiece.color)} wins.`;
    } else {
      next.winner = "draw";
      next.outcome = "Draw by stalemate.";
    }
  } else if (next.halfmoveClock >= 100) {
    next.status = "finished";
    next.winner = "draw";
    next.outcome = "Draw by 50-move rule.";
  }

  return next;
}

export function isKingInCheck(position: ChessPosition, color: Color): boolean {
  const kingSquare = Object.entries(position.board).find(([, piece]) => piece?.color === color && piece.type === "king")?.[0];
  if (!kingSquare) {
    return false;
  }
  return isSquareAttacked(position, kingSquare, oppositeColor(color));
}

function generateDetailedMoves(position: ChessPosition, color: Color, includeSan = true): GeneratedMove[] {
  const moves: GeneratedMove[] = [];

  for (const [square, piece] of Object.entries(position.board)) {
    if (!piece || piece.color !== color) {
      continue;
    }
    const pseudoMoves = generatePieceMoves(position, square, piece);
    for (const candidate of pseudoMoves) {
      const simulated = simulateMove(position, candidate);
      if (!isKingInCheck(simulated, color)) {
        moves.push({
          ...candidate,
          san: includeSan ? moveToSan(position, candidate, simulated) : ""
        });
      }
    }
  }

  return moves;
}

function generatePieceMoves(position: ChessPosition, from: string, piece: Piece): GeneratedMove[] {
  switch (piece.type) {
    case "pawn":
      return generatePawnMoves(position, from, piece);
    case "knight":
      return generateJumpMoves(position, from, piece, [
        [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]
      ]);
    case "bishop":
      return generateSlidingMoves(position, from, piece, [[1, 1], [1, -1], [-1, 1], [-1, -1]]);
    case "rook":
      return generateSlidingMoves(position, from, piece, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
    case "queen":
      return generateSlidingMoves(position, from, piece, [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]);
    case "king":
      return generateKingMoves(position, from, piece);
  }
}

function generatePawnMoves(position: ChessPosition, from: string, piece: Piece): GeneratedMove[] {
  const moves: GeneratedMove[] = [];
  const [file, rank] = fromSquare(from);
  const direction = piece.color === "white" ? 1 : -1;
  const startRank = piece.color === "white" ? 1 : 6;
  const promotionRank = piece.color === "white" ? 7 : 0;

  const oneForward = toSquare(file, rank + direction);
  if (isInside(file, rank + direction) && !position.board[oneForward]) {
    if (rank + direction === promotionRank) {
      for (const promotion of ["queen", "rook", "bishop", "knight"] as const) {
        moves.push({ from, to: oneForward, promotion, color: piece.color, piece: piece.type, san: "" });
      }
    } else {
      moves.push({ from, to: oneForward, color: piece.color, piece: piece.type, san: "" });
    }

    const twoForward = toSquare(file, rank + direction * 2);
    if (rank === startRank && !position.board[twoForward]) {
      moves.push({ from, to: twoForward, color: piece.color, piece: piece.type, san: "" });
    }
  }

  for (const fileDelta of [-1, 1]) {
    const targetFile = file + fileDelta;
    const targetRank = rank + direction;
    if (!isInside(targetFile, targetRank)) {
      continue;
    }
    const targetSquare = toSquare(targetFile, targetRank);
    const targetPiece = position.board[targetSquare];
    if (targetPiece && targetPiece.color !== piece.color) {
      if (targetRank === promotionRank) {
        for (const promotion of ["queen", "rook", "bishop", "knight"] as const) {
          moves.push({ from, to: targetSquare, promotion, color: piece.color, piece: piece.type, captured: targetPiece, san: "" });
        }
      } else {
        moves.push({ from, to: targetSquare, color: piece.color, piece: piece.type, captured: targetPiece, san: "" });
      }
    }
    if (position.enPassant === targetSquare) {
      moves.push({
        from,
        to: targetSquare,
        color: piece.color,
        piece: piece.type,
        captured: { color: oppositeColor(piece.color), type: "pawn" },
        isEnPassant: true,
        san: ""
      });
    }
  }

  return moves;
}

function generateJumpMoves(position: ChessPosition, from: string, piece: Piece, deltas: Array<[number, number]>): GeneratedMove[] {
  const moves: GeneratedMove[] = [];
  const [file, rank] = fromSquare(from);

  for (const [fileDelta, rankDelta] of deltas) {
    const nextFile = file + fileDelta;
    const nextRank = rank + rankDelta;
    if (!isInside(nextFile, nextRank)) {
      continue;
    }
    const to = toSquare(nextFile, nextRank);
    const target = position.board[to];
    if (!target || target.color !== piece.color) {
      moves.push({ from, to, color: piece.color, piece: piece.type, captured: target ?? undefined, san: "" });
    }
  }

  return moves;
}

function generateSlidingMoves(position: ChessPosition, from: string, piece: Piece, directions: Array<[number, number]>): GeneratedMove[] {
  const moves: GeneratedMove[] = [];
  const [file, rank] = fromSquare(from);

  for (const [fileDelta, rankDelta] of directions) {
    let cursorFile = file + fileDelta;
    let cursorRank = rank + rankDelta;
    while (isInside(cursorFile, cursorRank)) {
      const to = toSquare(cursorFile, cursorRank);
      const target = position.board[to];
      if (!target) {
        moves.push({ from, to, color: piece.color, piece: piece.type, san: "" });
      } else {
        if (target.color !== piece.color) {
          moves.push({ from, to, color: piece.color, piece: piece.type, captured: target, san: "" });
        }
        break;
      }
      cursorFile += fileDelta;
      cursorRank += rankDelta;
    }
  }

  return moves;
}

function generateKingMoves(position: ChessPosition, from: string, piece: Piece): GeneratedMove[] {
  const moves = generateJumpMoves(position, from, piece, [
    [1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]
  ]);

  const [file, rank] = fromSquare(from);
  const rights = position.castling[piece.color];
  if (file !== 4 || (piece.color === "white" ? rank !== 0 : rank !== 7) || isKingInCheck(position, piece.color)) {
    return moves;
  }

  if (rights.kingSide) {
    const transitSquares = [toSquare(5, rank), toSquare(6, rank)];
    if (transitSquares.every((square) => !position.board[square]) &&
        transitSquares.every((square) => !isSquareAttacked(position, square, oppositeColor(piece.color)))) {
      moves.push({ from, to: toSquare(6, rank), color: piece.color, piece: piece.type, isCastle: "kingSide", san: "" });
    }
  }

  if (rights.queenSide) {
    const emptySquares = [toSquare(3, rank), toSquare(2, rank), toSquare(1, rank)];
    const safeSquares = [toSquare(3, rank), toSquare(2, rank)];
    if (emptySquares.every((square) => !position.board[square]) &&
        safeSquares.every((square) => !isSquareAttacked(position, square, oppositeColor(piece.color)))) {
      moves.push({ from, to: toSquare(2, rank), color: piece.color, piece: piece.type, isCastle: "queenSide", san: "" });
    }
  }

  return moves;
}

function simulateMove(position: ChessPosition, move: GeneratedMove): ChessPosition {
  const next = clonePosition(position);
  const movingPiece = next.board[move.from];
  if (!movingPiece) {
    return next;
  }

  next.board[move.from] = null;
  if (move.isEnPassant) {
    const [toFile, toRank] = fromSquare(move.to);
    const captureRank = movingPiece.color === "white" ? toRank - 1 : toRank + 1;
    next.board[toSquare(toFile, captureRank)] = null;
  }
  next.board[move.to] = { color: movingPiece.color, type: move.promotion ?? movingPiece.type };
  if (move.isCastle) {
    const rank = movingPiece.color === "white" ? 0 : 7;
    if (move.isCastle === "kingSide") {
      next.board[toSquare(5, rank)] = next.board[toSquare(7, rank)];
      next.board[toSquare(7, rank)] = null;
    } else {
      next.board[toSquare(3, rank)] = next.board[toSquare(0, rank)];
      next.board[toSquare(0, rank)] = null;
    }
  }
  next.turn = oppositeColor(position.turn);
  next.enPassant = null;
  return next;
}

function isSquareAttacked(position: ChessPosition, square: string, byColor: Color): boolean {
  const [targetFile, targetRank] = fromSquare(square);

  for (const [from, piece] of Object.entries(position.board)) {
    if (!piece || piece.color !== byColor) {
      continue;
    }
    const [file, rank] = fromSquare(from);

    if (piece.type === "pawn") {
      const direction = byColor === "white" ? 1 : -1;
      for (const fileDelta of [-1, 1]) {
        if (file + fileDelta === targetFile && rank + direction === targetRank) {
          return true;
        }
      }
      continue;
    }

    if (piece.type === "knight") {
      const deltas = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
      if (deltas.some(([df, dr]) => file + df === targetFile && rank + dr === targetRank)) {
        return true;
      }
      continue;
    }

    if (piece.type === "king") {
      if (Math.max(Math.abs(file - targetFile), Math.abs(rank - targetRank)) === 1) {
        return true;
      }
      continue;
    }

    const directions = piece.type === "bishop"
      ? [[1,1],[1,-1],[-1,1],[-1,-1]]
      : piece.type === "rook"
        ? [[1,0],[-1,0],[0,1],[0,-1]]
        : [[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];

    for (const [df, dr] of directions) {
      let cursorFile = file + df;
      let cursorRank = rank + dr;
      while (isInside(cursorFile, cursorRank)) {
        const cursorSquare = toSquare(cursorFile, cursorRank);
        if (cursorFile === targetFile && cursorRank === targetRank) {
          return true;
        }
        if (position.board[cursorSquare]) {
          break;
        }
        cursorFile += df;
        cursorRank += dr;
      }
    }
  }

  return false;
}

function moveToSan(position: ChessPosition, move: GeneratedMove, simulated: ChessPosition): string {
  if (move.isCastle === "kingSide") {
    return withSuffix("O-O", simulated);
  }
  if (move.isCastle === "queenSide") {
    return withSuffix("O-O-O", simulated);
  }

  const pieceLetter = move.piece === "pawn" ? "" : sanLetter(move.piece);
  const capture = move.captured ? "x" : "";
  const pawnPrefix = move.piece === "pawn" && move.captured ? move.from[0] : "";
  const promotion = move.promotion ? `=${sanLetter(move.promotion)}` : "";
  return withSuffix(`${pieceLetter}${pawnPrefix}${capture}${move.to}${promotion}`, simulated);
}

function withSuffix(prefix: string, position: ChessPosition): string {
  const nextMoves = generateDetailedMoves(position, position.turn, false);
  if (nextMoves.length === 0 && isKingInCheck(position, position.turn)) {
    return `${prefix}#`;
  }
  if (isKingInCheck(position, position.turn)) {
    return `${prefix}+`;
  }
  return prefix;
}

function updateCastling(
  position: ChessPosition,
  movingPiece: Piece,
  from: string,
  to: string,
  captured: Piece | null
): void {
  if (movingPiece.type === "king") {
    position.castling[movingPiece.color].kingSide = false;
    position.castling[movingPiece.color].queenSide = false;
  }

  if (movingPiece.type === "rook") {
    if (from === "a1") position.castling.white.queenSide = false;
    if (from === "h1") position.castling.white.kingSide = false;
    if (from === "a8") position.castling.black.queenSide = false;
    if (from === "h8") position.castling.black.kingSide = false;
  }

  if (captured?.type === "rook") {
    if (to === "a1") position.castling.white.queenSide = false;
    if (to === "h1") position.castling.white.kingSide = false;
    if (to === "a8") position.castling.black.queenSide = false;
    if (to === "h8") position.castling.black.kingSide = false;
  }
}

function clonePosition(position: ChessPosition): ChessPosition {
  const board = emptyBoard();
  for (const [square, piece] of Object.entries(position.board)) {
    board[square] = piece ? { ...piece } : null;
  }
  return {
    board,
    turn: position.turn,
    castling: {
      white: { ...position.castling.white },
      black: { ...position.castling.black }
    },
    enPassant: position.enPassant,
    halfmoveClock: position.halfmoveClock,
    fullmoveNumber: position.fullmoveNumber,
    status: position.status,
    winner: position.winner,
    outcome: position.outcome,
    moves: [...position.moves]
  };
}

function emptyBoard(): Record<string, Piece | null> {
  const board: Record<string, Piece | null> = {};
  for (let file = 0; file < 8; file += 1) {
    for (let rank = 0; rank < 8; rank += 1) {
      board[toSquare(file, rank)] = null;
    }
  }
  return board;
}

function toSquare(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

function fromSquare(square: string): [number, number] {
  return [FILES.indexOf(square[0]), Number(square[1]) - 1];
}

function isInside(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

function sanLetter(piece: Exclude<PieceType, "pawn">): string {
  switch (piece) {
    case "king": return "K";
    case "queen": return "Q";
    case "rook": return "R";
    case "bishop": return "B";
    case "knight": return "N";
  }
}

function oppositeColor(color: Color): Color {
  return color === "white" ? "black" : "white";
}

function capitalize(value: string): string {
  return value[0].toUpperCase() + value.slice(1);
}
