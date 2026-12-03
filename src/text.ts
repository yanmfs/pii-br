export interface WordSpan {
  start: number;
  end: number;
}

export interface LineCtx {
  index: number;
  text: string;
  // Same length as `text`; with OCR on, digit look-alikes are fixed inside numeric tokens.
  norm: string;
  folded: string;
  words: WordSpan[];
}

const LOOKALIKE: Record<string, string> = {
  O: "0",
  o: "0",
  D: "0",
  I: "1",
  l: "1",
  "|": "1",
  i: "1",
  S: "5",
  B: "8",
};

// OCR reads "0" as "O" and "1" as "l" often; a token that is mostly digits is a number.
export function fixDigitLookalikes(text: string): string {
  return text.replace(/\S+/g, (token) => {
    const alnum = token.replace(/[^\p{L}\p{N}|]/gu, "");
    const digits = (alnum.match(/\d/g) ?? []).length;
    if (digits < 3 || digits / alnum.length < 0.6) return token;
    return [...token].map((c) => LOOKALIKE[c] ?? c).join("");
  });
}

// Per-character so the result has the same length as the input and indexes carry over.
export const fold = (s: string) =>
  Array.from(s, (c) => {
    const base = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return base.length === c.length ? base : c;
  }).join("");

export function buildLine(text: string, index: number, ocr: boolean): LineCtx {
  return {
    index,
    text,
    norm: ocr ? fixDigitLookalikes(text) : text,
    folded: fold(text),
    words: [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length })),
  };
}

export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;
