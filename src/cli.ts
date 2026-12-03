import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findPii, maskValue, redactPii, type Replacement } from "./find.js";
import type { ScanOptions } from "./scan.js";
import { PII_TYPES, type PiiType } from "./types.js";

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
  readFile: (path: string) => string;
  readStdin: () => Promise<string>;
}

const HELP = `Usage: pii-br [options] [file...]

Lists the personal data found in the files, or in standard input when no file is given.
Values are shown masked; use --redact to get the text back with the data replaced.

Options:
  -r, --redact              print the text with the data replaced (one input only)
      --replacement <how>   label (default), mask or partial
  -t, --types <list>        only these types, comma separated: cpf,phone,email
      --high                only findings with high confidence
      --term <text>         also find this word or phrase (repeatable)
      --ocr                 the text came from OCR (fixes O for 0 and l for 1 in numbers)
      --json                one JSON object per finding, with the value masked
  -h, --help
  -v, --version

Exit status: 0 when nothing is found, 1 when something is, 2 on errors.
With --redact the status is 0 on success.

Types: ${PII_TYPES.join(", ")}
`;

const REPLACEMENTS = ["label", "mask", "partial"];

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return String(pkg.version);
}

function parseTypes(list: string | undefined): PiiType[] | undefined {
  if (list === undefined) return undefined;
  const types = list
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const unknown = types.filter((t) => !(PII_TYPES as readonly string[]).includes(t));
  if (unknown.length > 0) throw new Error(`unknown type: ${unknown.join(", ")}`);
  return types as PiiType[];
}

export async function main(argv: string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        redact: { type: "boolean", short: "r" },
        replacement: { type: "string" },
        types: { type: "string", short: "t" },
        high: { type: "boolean" },
        term: { type: "string", multiple: true },
        ocr: { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    io.err(`pii-br: ${(error as Error).message}\n`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    io.out(HELP);
    return 0;
  }
  if (values.version) {
    io.out(`${version()}\n`);
    return 0;
  }

  let options: ScanOptions;
  try {
    options = {
      types: parseTypes(values.types),
      terms: values.term ?? [],
      minConfidence: values.high ? "high" : "medium",
      ocr: values.ocr ?? false,
    };
    if (values.replacement !== undefined && !REPLACEMENTS.includes(values.replacement)) {
      throw new Error(`--replacement must be one of ${REPLACEMENTS.join(", ")}`);
    }
    if (values.redact && positionals.length > 1) {
      throw new Error("--redact takes one input at a time");
    }
  } catch (error) {
    io.err(`pii-br: ${(error as Error).message}\n`);
    return 2;
  }

  const inputs = positionals.length > 0 ? positionals : ["-"];
  let found = 0;
  for (const path of inputs) {
    let text: string;
    try {
      text = path === "-" ? await io.readStdin() : io.readFile(path);
    } catch (error) {
      io.err(
        `pii-br: ${path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message}\n`,
      );
      return 2;
    }
    if (values.redact) {
      const replacement = (values.replacement ?? "label") as Replacement;
      io.out(redactPii(text, { ...options, replacement }));
      return 0;
    }
    const name = path === "-" ? "<stdin>" : path;
    for (const f of findPii(text, options)) {
      found++;
      const masked = maskValue(f.value, f.type);
      io.out(
        values.json
          ? `${JSON.stringify({ file: name, line: f.line, column: f.column, type: f.type, confidence: f.confidence, value: masked })}\n`
          : `${name}:${f.line}:${f.column}  ${f.type}  ${f.confidence}  ${masked}\n`,
      );
    }
  }
  return found > 0 ? 1 : 0;
}
