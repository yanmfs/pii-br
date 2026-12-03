import { detectors } from "./detectors.js";
import { termMatches } from "./terms.js";
import { buildLine, overlaps, type LineCtx } from "./text.js";
import type { Confidence, Match, PiiType } from "./types.js";

export interface ScanOptions {
  /** Report only these types. */
  types?: readonly PiiType[];
  /** Words or phrases that must always be found, such as a client or project name. */
  terms?: readonly string[];
  /** `high` drops the guesses that come from shape alone. */
  minConfidence?: Confidence;
  /** Text that came from OCR: fixes digits read as letters (O for 0, l for 1) in numbers. */
  ocr?: boolean;
}

export interface LineFinding {
  type: PiiType;
  confidence: Confidence;
  /** Index into the lines given to `scanLines`. */
  line: number;
  start: number;
  end: number;
}

// When two detectors claim the same text, the earlier type in this list wins.
const PRIORITY: PiiType[] = [
  "cpf",
  "cnpj",
  "boleto",
  "device",
  "card",
  "pix",
  "crypto",
  "credential",
  "url-secret",
  "phone",
  "document",
  "tracking",
  "bank",
  "secret",
  "money",
  "birthdate",
  "email",
  "handle",
  "cep",
  "geo",
  "ip",
  "plate",
  "term",
  "health",
  "name",
  "address",
];

// Whole-line types overlap everything by design and must not hide the specific match.
const NON_EXCLUSIVE = new Set<PiiType>(["address", "name", "health"]);

type Candidate = { ctx: LineCtx; match: Match };

function resolve(candidates: Candidate[]): Candidate[] {
  const ranked = [...candidates].sort((a, b) => {
    if (a.match.confidence !== b.match.confidence) return a.match.confidence === "high" ? -1 : 1;
    const byPriority = PRIORITY.indexOf(a.match.category) - PRIORITY.indexOf(b.match.category);
    if (byPriority !== 0) return byPriority;
    return b.match.end - b.match.start - (a.match.end - a.match.start);
  });
  const kept: Candidate[] = [];
  for (const candidate of ranked) {
    const exclusive = !NON_EXCLUSIVE.has(candidate.match.category);
    const clash = kept.some(
      (k) =>
        k.ctx.index === candidate.ctx.index &&
        exclusive &&
        !NON_EXCLUSIVE.has(k.match.category) &&
        overlaps(k.match, candidate.match),
    );
    if (!clash) kept.push(candidate);
  }
  return kept;
}

/** Offsets are per line; a label on the line above counts ("Para", then a name below). */
export function scanLines(lines: readonly string[], options: ScanOptions = {}): LineFinding[] {
  const all = lines.map((text, index) => buildLine(text, index, options.ocr ?? false));
  const terms = options.terms ?? [];
  const candidates = all.flatMap((ctx) =>
    [...detectors.flatMap((run) => run(ctx, all)), ...termMatches(ctx, terms)].map((match) => ({
      ctx,
      match,
    })),
  );
  // Filtering after the overlaps are settled keeps a CPF from being reported as a phone.
  const wanted = options.types ? new Set(options.types) : null;
  return resolve(candidates)
    .filter(({ match }) => !wanted || wanted.has(match.category))
    .filter(({ match }) => options.minConfidence !== "high" || match.confidence === "high")
    .sort((a, b) => a.ctx.index - b.ctx.index || a.match.start - b.match.start)
    .map(({ ctx, match }) => ({
      type: match.category,
      confidence: match.confidence,
      line: ctx.index,
      start: match.start,
      end: match.end,
    }));
}
