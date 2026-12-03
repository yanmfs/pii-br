import { scanLines, type ScanOptions } from "./scan.js";
import type { Confidence, PiiType } from "./types.js";

export interface Finding {
  type: PiiType;
  confidence: Confidence;
  value: string;
  /** Offsets into the whole text, so `text.slice(start, end) === value`. */
  start: number;
  end: number;
  /** 1-based, for messages such as `file.txt:3:15`. */
  line: number;
  column: number;
}

function splitLines(text: string): { lines: string[]; starts: number[] } {
  const lines: string[] = [];
  const starts: number[] = [];
  let from = 0;
  for (const m of text.matchAll(/\r\n|\n|\r/g)) {
    lines.push(text.slice(from, m.index));
    starts.push(from);
    from = m.index + m[0].length;
  }
  lines.push(text.slice(from));
  starts.push(from);
  return { lines, starts };
}

export function findPii(text: string, options: ScanOptions = {}): Finding[] {
  const { lines, starts } = splitLines(text);
  return scanLines(lines, options).map((f) => {
    const base = starts[f.line] ?? 0;
    return {
      type: f.type,
      confidence: f.confidence,
      value: (lines[f.line] ?? "").slice(f.start, f.end),
      start: base + f.start,
      end: base + f.end,
      line: f.line + 1,
      column: f.start + 1,
    };
  });
}

export function hasPii(text: string, options: ScanOptions = {}): boolean {
  return findPii(text, options).length > 0;
}

const MASK = "•";
const isAlnum = (c: string) => /[\p{L}\p{N}]/u.test(c);

/** Keeps just enough to recognise a value (`529.•••.•••-25`), never the whole thing. */
export function maskValue(value: string, type?: PiiType): string {
  const at = value.indexOf("@");
  if (type === "email" && at > 0) return `${value[0]}${MASK.repeat(3)}${value.slice(at)}`;
  if (type === "address") return `${value.split(/\s+/)[0] ?? ""} ${MASK.repeat(3)}`;
  const chars = [...value];
  const alnum = chars.filter(isAlnum).length;
  if (alnum <= 3) return chars.map((c) => (isAlnum(c) ? MASK : c)).join("");
  const head = alnum >= 9 ? 3 : 1;
  const tail = alnum >= 9 ? 2 : 0;
  let seen = 0;
  return chars
    .map((c) => {
      if (!isAlnum(c)) return c;
      seen++;
      return seen <= head || seen > alnum - tail ? c : MASK;
    })
    .join("");
}

/** `label`: `[CPF]`. `mask`: letters and digits become `*`. `partial`: as `maskValue`. */
export type Replacement = "label" | "mask" | "partial" | ((finding: Finding) => string);

export interface RedactOptions extends ScanOptions {
  replacement?: Replacement;
}

function replace(finding: Finding, replacement: Replacement): string {
  if (typeof replacement === "function") return replacement(finding);
  if (replacement === "mask")
    return Array.from(finding.value, (c) => (isAlnum(c) ? "*" : c)).join("");
  if (replacement === "partial") return maskValue(finding.value, finding.type);
  return `[${finding.type.toUpperCase()}]`;
}

export function redactPii(text: string, options: RedactOptions = {}): string {
  const replacement = options.replacement ?? "label";
  // A whole address line and the CEP inside it overlap; overlapping findings are replaced once,
  // as one stretch, so no tail of the narrower one is left behind.
  const ordered = findPii(text, options).sort((a, b) => a.start - b.start || b.end - a.end);
  let out = "";
  let at = 0;
  let i = 0;
  while (i < ordered.length) {
    const first = ordered[i] as Finding;
    let end = first.end;
    for (i++; i < ordered.length && (ordered[i] as Finding).start < end; i++) {
      end = Math.max(end, (ordered[i] as Finding).end);
    }
    const stretch =
      end === first.end ? first : { ...first, end, value: text.slice(first.start, end) };
    out += text.slice(at, first.start) + replace(stretch, replacement);
    at = end;
  }
  return out + text.slice(at);
}
