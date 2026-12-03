import { describe, expect, it } from "vitest";
import { findPii, hasPii, redactPii, type Finding } from "../src/index.js";
import { makeCpf } from "./helpers/generate.js";

const cpf = makeCpf(1);
const types = (text: string) => findPii(text).map((f) => f.type);

describe("findPii", () => {
  it("gives offsets into the whole text, across LF and CRLF line breaks", () => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      const text = ["Cliente desde 2019", `CPF: ${cpf}`, "E-mail: joao@exemplo.com"].join(eol);
      const found = findPii(text);
      expect(found.map((f) => f.type)).toEqual(["cpf", "email"]);
      for (const f of found) expect(text.slice(f.start, f.end)).toBe(f.value);
    }
  });

  it("reports 1-based lines and columns", () => {
    const [found] = findPii(`linha um\n  CPF ${cpf}`);
    expect(found).toMatchObject({ line: 2, column: 7, value: cpf });
  });

  it("reads the label on the line above", () => {
    expect(types("Para\nMaria da Silva Souza")).toEqual(["name"]);
  });

  it("finds data inside JSON and query strings", () => {
    const json = JSON.stringify({ user: "ana@exemplo.com", cpf: cpf.replace(/\D/g, "") });
    expect(types(json).sort()).toEqual(["cpf", "email"]);
    expect(types("https://api.exemplo.com/v1?access_token=abc123def456")).toEqual(["url-secret"]);
  });

  it("does not fix OCR look-alikes unless asked", () => {
    const noisy = `CPF ${makeCpf(5, false).replace(/0/g, "O").replace(/1/g, "l")}`;
    expect(findPii(noisy, { types: ["cpf"] })).toEqual([]);
    expect(findPii(noisy, { types: ["cpf"], ocr: true })).toHaveLength(1);
  });

  it("filters types after settling overlaps, so a CPF never shows up as a phone", () => {
    expect(findPii(`CPF ${cpf}`, { types: ["phone"] })).toEqual([]);
    expect(findPii(`(62) 99999-8888 e CPF ${cpf}`, { types: ["phone"] })).toHaveLength(1);
  });

  it("drops medium findings when asked for high only", () => {
    expect(findPii("ligue 99999-8888")).toHaveLength(1);
    expect(findPii("ligue 99999-8888", { minConfidence: "high" })).toEqual([]);
  });

  it("finds the terms it is given", () => {
    expect(findPii("Reunião do Projeto Fênix", { terms: ["projeto fenix"] })).toMatchObject([
      { type: "term", value: "Projeto Fênix" },
    ]);
  });

  it("returns nothing for empty text", () => {
    expect(findPii("")).toEqual([]);
    expect(hasPii("")).toBe(false);
    expect(hasPii(`cpf ${cpf}`)).toBe(true);
  });
});

describe("logs and code", () => {
  it.each([
    "2026-12-02T10:15:30.123Z INFO server started on port 8080",
    "commit 3f5e2a9c8b7d6e1f0a2b3c4d5e6f7a8b9c0d1e2f",
    "sha256: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "version 1.2.3 build 20261202 node v25.9.0",
    "Order #123456 total R$ 49,90 shipped",
    'import { useState } from "react"; // @types/node',
    "const timeout = 15000; const retries = 3;",
    "Mon, 02 Dec 2026 10:15:30 GMT",
    "ERR-1234 failed to parse, see CVE-2024-3094 and RFC-9110",
    "at Object.<anonymous> (/app/src/index.js:10:15)",
    "docker run -p 3000:3000 -e NODE_ENV=production app:latest",
  ])("finds nothing in %s", (line) => {
    expect(findPii(line)).toEqual([]);
  });

  it("keeps a request id as a guess, and a Pix key next to its label as certain", () => {
    const id = "7f3c2a1e-9b4d-4c8e-a2f1-3d5e6f7a8b9c";
    expect(findPii(`req_id=${id}`)).toMatchObject([{ type: "pix", confidence: "medium" }]);
    expect(findPii(`req_id=${id}`, { minConfidence: "high" })).toEqual([]);
    expect(findPii(`Chave Pix: ${id}`)).toMatchObject([{ type: "pix", confidence: "high" }]);
  });

  it("reads a large log quickly", () => {
    const line = `2026-12-02 INFO user=ana@exemplo.com cpf=${cpf} ip=187.12.34.56 took 12ms`;
    const text = Array.from({ length: 5000 }, () => line).join("\n");
    const started = performance.now();
    expect(findPii(text)).toHaveLength(15000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe("redactPii", () => {
  const text = `Nome: Ana Souza\nCPF ${cpf}, tel (62) 99999-8888\nobrigada`;

  it("replaces each finding with its label by default", () => {
    expect(redactPii(text)).toBe("Nome: [NAME]\nCPF [CPF], tel [PHONE]\nobrigada");
  });

  it("can keep punctuation and length, or the start and end", () => {
    expect(redactPii(`CPF ${cpf}`, { replacement: "mask" })).toBe("CPF ***.***.***-**");
    expect(redactPii("CPF 529.982.247-25", { replacement: "partial" })).toBe("CPF 529.•••.•••-25");
  });

  it("takes a function", () => {
    const tag = (f: Finding) => `<${f.type}:${f.value.length}>`;
    expect(redactPii(`CPF ${cpf}`, { replacement: tag })).toBe("CPF <cpf:14>");
  });

  it("replaces overlapping findings once, as one stretch", () => {
    const out = redactPii("Rua 5, Qd. 12 - (62) 99999-8888");
    expect(out).toBe("[ADDRESS]");
    expect(redactPii("Endereço: Rua 7, CEP 74000-000 fim")).not.toMatch(/\d/);
  });

  it("leaves text without personal data alone", () => {
    expect(redactPii("nada aqui\r\nnem aqui")).toBe("nada aqui\r\nnem aqui");
  });

  it("respects the scan options", () => {
    expect(redactPii(text, { types: ["phone"] })).toBe(
      `Nome: Ana Souza\nCPF ${cpf}, tel [PHONE]\nobrigada`,
    );
  });
});
