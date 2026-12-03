import { describe, expect, it } from "vitest";
import { main, type Io } from "../src/cli.js";
import { makeCpf } from "./helpers/generate.js";

const cpf = makeCpf(2);

async function run(argv: string[], files: Record<string, string> = {}, stdin = "") {
  let out = "";
  let err = "";
  const io: Io = {
    out: (t) => (out += t),
    err: (t) => (err += t),
    readFile: (path) => {
      const text = files[path];
      if (text === undefined) throw Object.assign(new Error("missing"), { code: "ENOENT" });
      return text;
    },
    readStdin: async () => stdin,
  };
  const code = await main(argv, io);
  return { code, out, err };
}

describe("pii-br command", () => {
  it("lists findings with the value masked and exits 1", async () => {
    const { code, out } = await run(["a.txt"], { "a.txt": `ok\nCPF ${cpf}` });
    expect(code).toBe(1);
    expect(out).toMatch(/^a\.txt:2:5 {2}cpf {2}high {2}\d{3}\.•••\.•••-\d{2}\n$/);
    expect(out).not.toContain(cpf);
  });

  it("exits 0 when nothing is found", async () => {
    expect(await run(["a.txt"], { "a.txt": "nada" })).toMatchObject({ code: 0, out: "" });
  });

  it("reads standard input", async () => {
    const { code, out } = await run([], {}, "mail: ana@exemplo.com");
    expect(code).toBe(1);
    expect(out).toContain("<stdin>:1:7  email");
  });

  it("prints JSON lines", async () => {
    const { out } = await run(["--json", "a.txt"], { "a.txt": `CPF ${cpf}` });
    expect(JSON.parse(out)).toMatchObject({ file: "a.txt", line: 1, column: 5, type: "cpf" });
  });

  it("redacts one input and exits 0", async () => {
    const { code, out } = await run(["-r", "--replacement", "mask"], {}, `CPF ${cpf}\n`);
    expect(code).toBe(0);
    expect(out).toBe("CPF ***.***.***-**\n");
  });

  it("passes types, terms and confidence on", async () => {
    const text = `CPF ${cpf} tel 99999-8888 projeto Fênix`;
    const only = await run(["-t", "phone", "--high"], {}, text);
    expect(only.out).toBe("");
    const term = await run(["-t", "term", "--term", "fenix"], {}, text);
    expect(term.out).toContain("term");
  });

  it("reports errors with exit 2", async () => {
    expect(await run(["-t", "cpf,nope"])).toMatchObject({
      code: 2,
      err: "pii-br: unknown type: nope\n",
    });
    expect(await run(["missing.txt"])).toMatchObject({
      code: 2,
      err: "pii-br: missing.txt: ENOENT\n",
    });
    expect((await run(["--replacement", "blur"])).code).toBe(2);
    expect((await run(["-r", "a", "b"])).code).toBe(2);
    expect((await run(["--nope"])).code).toBe(2);
  });

  it("prints help and version", async () => {
    expect((await run(["--help"])).out).toContain("Usage: pii-br");
    expect((await run(["-v"])).out).toMatch(/^\d+\.\d+\.\d+\n$/);
  });
});
