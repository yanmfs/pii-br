import { describe, expect, it } from "vitest";
import {
  isValidBoleto,
  isValidNfeKey,
  isValidTracking,
  scanLines,
  type PiiType,
} from "../src/index.js";
import {
  makeBoleto,
  makeImei,
  makeNfeKey,
  makeTracking,
  makeUtilityBill,
} from "./helpers/generate.js";

const of = (lines: string[], type: PiiType) =>
  scanLines(lines, { ocr: true }).filter((d) => d.type === type);

const brokenKey = (() => {
  const key = makeNfeKey(6);
  return key.slice(0, -1) + String((Number(key.at(-1)) + 1) % 10);
})();

type Cases = Record<string, { positive: string[][]; negative: string[][] }>;

const cases: Cases = {
  boleto: {
    positive: [
      [makeBoleto(1)],
      [`Linha digitável: ${makeBoleto(2)}`],
      [makeUtilityBill(3)],
      [`Chave de acesso ${makeNfeKey(4)}`],
      [makeBoleto(5).replace(/[ .]/g, "")],
    ],
    negative: [
      ["Pedido 1234 5678"],
      ["Total R$ 1.234.567,89"],
      ["Código 12345 67890 12345 67890 12345 67890"],
      [brokenKey],
      ["Telefone (62) 99999-8888"],
    ],
  },
  money: {
    positive: [
      ["Saldo disponível R$ 12.345,67"],
      ["Saldo", "R$ 3.210,00"],
      ["Limite do cartão: R$ 8.000,00"],
      ["Salário 4.532,10"],
      ["Available balance $1,234.56"],
    ],
    negative: [
      ["Total R$ 1.234,56"],
      ["Preço R$ 49,90"],
      ["Frete grátis acima de R$ 99,00"],
      ["Saldo de pontos 1200"],
      ["Limite de 3 itens"],
    ],
  },
  geo: {
    positive: [
      ["-16.686891, -49.264794"],
      ["Localização: -23.5505, -46.6333"],
      [`16°40'52"S 49°15'53"W`],
      ["40.712776, -74.005974"],
      ["Lat -15.7939; -47.8828"],
    ],
    negative: [
      ["Versão 1.2, 3.4"],
      ["Total 1.234, 5.678"],
      ["Temperatura 23°C"],
      ["12.3456 pontos"],
      ["Placar 2,5 x 3,1"],
    ],
  },
  device: {
    positive: [
      [`IMEI: ${makeImei(1)}`],
      ["IMEI", makeImei(2)],
      ["MAC 3C:22:FB:9A:1B:7E"],
      ["Endereço físico: 3c-22-fb-9a-1b-7e"],
      ["Número de série: C02XK1JHJG5H"],
    ],
    negative: [
      [makeImei(3)],
      ["Hora 12:30:45"],
      ["Série A do campeonato"],
      ["Modelo A2338"],
      ["Versão 3.2.1-beta"],
    ],
  },
  tracking: {
    positive: [
      [makeTracking(1)],
      [`Código de rastreio: ${makeTracking(2)}`],
      ["Rastreamento: LP00123456789012"],
      ["Tracking number 1Z999AA10123456784"],
      ["Objeto", makeTracking(3, false)],
    ],
    negative: [
      ["Placa ABC1D23"],
      ["Pedido AB123456789"],
      [makeTracking(4, false)],
      ["Rastreie seu pedido"],
      ["Tracking is enabled"],
    ],
  },
  crypto: {
    positive: [
      ["0x52908400098527886E0F7030069857D2E4169EE7"],
      ["Carteira BTC: bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"],
      ["bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297"],
      ["Endereço de depósito USDT (TRC20)", "TJRabPrwbZy45sbavfcjinPJC18kjpRTv8"],
      ["Bitcoin: 1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"],
    ],
    negative: [
      ["0x1234"],
      ["Hash do commit 3f2a9c1"],
      ["bc1 é o prefixo"],
      ["1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2"],
      ["Pedido 0x"],
    ],
  },
  handle: {
    positive: [
      ["Me segue lá @maria.silva"],
      ["@joao_123 mandou uma mensagem"],
      ["Perfil: @Fulano"],
      ["cc @ana e @bia"],
      ["Instagram @loja.exemplo"],
    ],
    negative: [
      ["fulano@gmail.com"],
      ["@media (max-width: 600px)"],
      ["@Override"],
      ["@everyone reunião às 10h"],
      ["Preço @ R$ 10"],
    ],
  },
  health: {
    positive: [
      ["CID: F32.1"],
      ["CID-10 J45"],
      ["Diagnóstico: diabetes tipo 2"],
      ["Alergias: dipirona"],
      ["Tipo sanguíneo: O+"],
    ],
    negative: [
      ["Cidade: Goiânia"],
      ["Modelo F32"],
      ["Tratamento de dados pessoais"],
      ["Medicamento genérico"],
      ["Sala A12"],
    ],
  },
};

describe.each(Object.entries(cases))("%s detector", (category, { positive, negative }) => {
  it.each(positive.map((lines) => [lines.join(" / "), lines] as const))("finds %s", (_, lines) => {
    expect(of(lines, category as PiiType).length).toBeGreaterThan(0);
  });

  it.each(negative.map((lines) => [lines.join(" / "), lines] as const))(
    "ignores %s",
    (_, lines) => {
      expect(of(lines, category as PiiType)).toEqual([]);
    },
  );
});

describe("more of the existing categories", () => {
  it.each([
    ["half-hidden CPF on a receipt", ["CPF ***.456.789-**"], "cpf"],
    ["half-hidden CPF with dots", ["•••.123.456-••"], "cpf"],
    ["card expiry below the number", ["Cartão de crédito", "Validade 08/29"], "card"],
    ["card expiry in English", ["VALID THRU 12/30"], "card"],
    ["IBAN with spaces", ["IBAN GB82 WEST 1234 5698 7654 32"], "bank"],
    ["IBAN without spaces", ["DE89370400440532013000"], "bank"],
    ["GitLab token", ["glpat-abcdefghij1234567890"], "credential"],
    ["npm token", [`npm_${"aB3".repeat(12)}`], "credential"],
    ["private key header", ["-----BEGIN OPENSSH PRIVATE KEY-----"], "credential"],
    ["product key", ["Chave: ABCDE-12345-FGHIJ-67890-KLMNO"], "credential"],
    ["Telegram bot token", [`123456789:AA${"x1Y".repeat(11)}`], "credential"],
    [
      "database address with password",
      ["postgres://admin:s3nh4@db.exemplo.com:5432/app"],
      "url-secret",
    ],
    ["password in a link", ["https://x.com/login?password=abc"], "url-secret"],
    [
      "seed phrase",
      ["Frase de recuperação", "abandon ability able about", "above absent absorb abstract"],
      "secret",
    ],
    ["name below a Pix label", ["Para", "Maria da Silva Souza"], "name"],
    ["name below a label in capitals", ["Favorecido:", "JOÃO PEREIRA"], "name"],
    ["payee in English", ["Payee: John Smith"], "name"],
    ["street in English", ["1600 Pennsylvania Avenue"], "address"],
    ["labelled address", ["Endereço: Goiânia, centro"], "address"],
    ["ISO birth date", ["Date of birth 1990-05-14"], "birthdate"],
    ["passport number", ["Passport 123456789"], "document"],
    ["US social security number", ["SSN 123-45-6789"], "document"],
  ] as const)("finds a %s", (_, lines, category) => {
    expect(of([...lines], category).length).toBeGreaterThan(0);
  });

  it.each([
    ["ordinary text after a Pix label", ["Para", "você e sua família"], "name"],
    ["a file name", ["File name: report.pdf"], "name"],
    ["a sentence with lowercase words", ["Frase do dia", "seja gentil com todos"], "secret"],
    ["a food expiry date", ["Validade 10/12/2026"], "card"],
    ["a wrong IBAN", ["GB82 WEST 1234 5698 7654 33"], "bank"],
  ] as const)("ignores %s", (_, lines, category) => {
    expect(of([...lines], category)).toEqual([]);
  });
});

describe("check digits", () => {
  it("accepts generated slips, bills, keys and tracking numbers", () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(isValidBoleto(makeBoleto(seed))).toBe(true);
      expect(isValidBoleto(makeUtilityBill(seed))).toBe(true);
      expect(isValidNfeKey(makeNfeKey(seed))).toBe(true);
      expect(isValidTracking(makeTracking(seed))).toBe(true);
      expect(isValidTracking(makeTracking(seed, false))).toBe(false);
    }
  });

  it("rejects a slip with one wrong digit", () => {
    const line = makeBoleto(7).replace(/[ .]/g, "");
    const wrong = line.slice(0, 3) + String((Number(line[3]) + 1) % 10) + line.slice(4);
    expect(isValidBoleto(wrong)).toBe(false);
  });
});
