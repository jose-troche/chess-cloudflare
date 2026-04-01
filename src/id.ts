const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function randomSlug(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += ALPHABET[bytes[index] % ALPHABET.length];
  }
  return value;
}

export function generateGameId(): string {
  return randomSlug(8);
}

export function generatePlayerToken(): string {
  return randomSlug(14);
}

export function generateSpectatorToken(): string {
  return randomSlug(12);
}
