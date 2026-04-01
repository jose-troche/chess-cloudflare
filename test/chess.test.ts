import test from "node:test";
import assert from "node:assert/strict";
import { applyMove, createInitialPosition, generateLegalMoves } from "../src/chess";

function playMoves(moves: Array<[string, string]>) {
  let position = createInitialPosition();
  for (const [from, to] of moves) {
    position = applyMove(position, { from, to });
  }
  return position;
}

test("initial position has 20 legal moves", () => {
  const position = createInitialPosition();
  const legalMoves = generateLegalMoves(position);
  assert.equal(legalMoves.length, 20);
});

test("scholar's mate ends game with white checkmate", () => {
  const position = playMoves([
    ["e2", "e4"],
    ["e7", "e5"],
    ["d1", "h5"],
    ["b8", "c6"],
    ["f1", "c4"],
    ["g8", "f6"],
    ["h5", "f7"]
  ]);

  assert.equal(position.status, "finished");
  assert.equal(position.winner, "white");
  assert.match(position.outcome ?? "", /Checkmate/);
});

test("white can castle king side when path is clear", () => {
  const position = playMoves([
    ["e2", "e4"],
    ["e7", "e5"],
    ["g1", "f3"],
    ["b8", "c6"],
    ["f1", "e2"],
    ["g8", "f6"],
    ["e1", "g1"]
  ]);

  assert.equal(position.board.g1?.type, "king");
  assert.equal(position.board.f1?.type, "rook");
  assert.equal(position.board.e1, null);
  assert.equal(position.board.h1, null);
});

test("en passant capture works", () => {
  const position = playMoves([
    ["e2", "e4"],
    ["a7", "a6"],
    ["e4", "e5"],
    ["d7", "d5"],
    ["e5", "d6"]
  ]);

  assert.equal(position.board.d6?.type, "pawn");
  assert.equal(position.board.d6?.color, "white");
  assert.equal(position.board.d5, null);
});

test("illegal move is rejected", () => {
  const position = createInitialPosition();
  assert.throws(() => applyMove(position, { from: "e2", to: "e5" }), /Illegal move/);
});
