# pii-br

[![npm](https://img.shields.io/npm/v/pii-br)](https://www.npmjs.com/package/pii-br)
[![CI](https://github.com/yanmfs/pii-br/actions/workflows/ci.yml/badge.svg)](https://github.com/yanmfs/pii-br/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Português](README.md) · **English**

Finds and hides Brazilian personal data in text: CPF, CNPJ (including the new alphanumeric one), Pix, boleto, phone, card, address, API keys and 20 more types. It checks the check digits, so a random number does not become a CPF. No dependencies; runs on Node, in browsers, on Deno and on Bun.

```js
import { redactPii } from "pii-br";

redactPii("Meu CPF é 529.982.247-25 e o Pix é ana@exemplo.com. Liga no (62) 99999-8888.");
// "Meu CPF é [CPF] e o Pix é [EMAIL]. Liga no [PHONE]."
```

Use it to keep personal data out of logs, support tickets, test databases and text sent to AI APIs, where Brazil's data protection law (LGPD) tends to be forgotten.

## Install

```sh
npm install pii-br
```

## Use

### Hide

```js
import { redactPii } from "pii-br";

const msg = "Meu CPF é 529.982.247-25 e o Pix é ana@exemplo.com. Liga no (62) 99999-8888.";

redactPii(msg);
// "Meu CPF é [CPF] e o Pix é [EMAIL]. Liga no [PHONE]."

redactPii(msg, { replacement: "partial" });
// "Meu CPF é 529.•••.•••-25 e o Pix é a•••@exemplo.com. Liga no (62) 9••••-••88."

redactPii(msg, { replacement: "mask" });
// "Meu CPF é ***.***.***-** e o Pix é ***@*******.***. Liga no (**) *****-****."

redactPii(msg, { replacement: (f) => `<${f.type}>` });
// "Meu CPF é <cpf> e o Pix é <email>. Liga no <phone>."
```

### Find

```js
import { findPii, hasPii } from "pii-br";

findPii("Pedido 123\nCPF: 529.982.247-25");
// [{ type: "cpf", confidence: "high", value: "529.982.247-25",
//    start: 16, end: 30, line: 2, column: 6 }]

hasPii("pedido 123 enviado"); // false
```

`start` and `end` are offsets into the whole text (`text.slice(start, end) === value`). `line` and `column` start at 1.

### Options

They work for `findPii`, `redactPii`, `hasPii` and `scanLines`.

| Option                     | What it does                                                            |
| -------------------------- | ----------------------------------------------------------------------- |
| `types: ["cpf", "phone"]`  | only these types                                                        |
| `minConfidence: "high"`    | only values that passed their check digits or sit next to a clear label |
| `terms: ["Projeto Fênix"]` | also finds these words, ignoring accents and case                       |
| `ocr: true`                | the text came from OCR: fixes O for 0 and l for 1 inside numbers        |

```js
redactPii("CPF 529.982.247-25, tel 99999-8888", { types: ["cpf"] });
// "CPF [CPF], tel 99999-8888"

redactPii("Reunião sobre o Projeto Fênix", { terms: ["projeto fenix"] });
// "Reunião sobre o [TERM]"
```

### Confidence

- **`high`**: passed its check digits (CPF, CNPJ, card, boleto, IMEI…) or sits next to a label (`Senha:`, `Chave Pix:`, `Nascimento:`).
- **`medium`**: the shape matches, but it cannot be told for sure. A phone without area code, a licence plate, an IP, a UUID that may be a Pix key or just a log id.

To hide, hide both. To list or alert, `minConfidence: "high"` brings fewer false positives:

```js
const log =
  "INFO login ok user=ana@exemplo.com ip=187.12.34.56 req=7f3c2a1e-9b4d-4c8e-a2f1-3d5e6f7a8b9c";

redactPii(log);
// "INFO login ok user=[EMAIL] ip=[IP] req=[PIX]"

redactPii(log, { minConfidence: "high" });
// "INFO login ok user=[EMAIL] ip=187.12.34.56 req=7f3c2a1e-9b4d-4c8e-a2f1-3d5e6f7a8b9c"
```

### Validate

```js
import { isValidCpf, isValidCnpj } from "pii-br";

isValidCpf("529.982.247-25"); // true
isValidCnpj("12.ABC.345/01DE-35"); // true, alphanumeric CNPJ
```

Also: `isValidPis`, `isValidCns`, `isValidDdd`, `isValidBoleto`, `isValidNfeKey`, `isValidTracking` (Correios), `isValidIban`, `isValidBech32` and `passesLuhn`. All take the value with or without punctuation.

### Line by line

`scanLines` takes lines already split and returns positions per line. It suits OCR text, where each line has its place in the image. [SafeShot](https://github.com/yanmfs/SafeShot) uses it to cover personal data in screenshots: it ties each finding to the box of the word in the picture.

```js
import { scanLines } from "pii-br";

scanLines(["CPF 529.982.247-2S"], { ocr: true });
// [{ type: "cpf", confidence: "high", line: 0, start: 4, end: 18 }]
```

## Command line

```sh
npx pii-br clientes.csv
# clientes.csv:2:5  cpf  high  529.•••.•••-25
# clientes.csv:2:20  email  high  a•••@exemplo.com

cat log.txt | npx pii-br --redact > clean-log.txt
```

Values are shown masked. The command exits with 1 when it finds something, so it can stop a commit or a CI step that carries personal data. See `npx pii-br --help` for types, confidence, `--json` and the rest.

## What it finds

| Type         | What it is                                                                                                        | How it is checked           |
| ------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `cpf`        | CPF with and without dots, and the half-hidden CPF on receipts (`***.456.789-**`)                                 | check digits                |
| `cnpj`       | numeric and alphanumeric CNPJ                                                                                     | check digits                |
| `document`   | RG, CNH, voter ID, passport, PIS, NIS, CNS, CTPS, RENAVAM, VIN, SSN… near their label                             | PIS, CNS and voter ID by their digits |
| `phone`      | mobile and landline, with or without area code and +55, and international numbers                                 | known area code             |
| `email`      | e-mail                                                                                                            |                             |
| `cep`        | postal code                                                                                                       |                             |
| `address`    | address line: street, avenue, block, lot, "Endereço:"                                                             |                             |
| `pix`        | random Pix key and the copy-and-paste code                                                                        |                             |
| `card`       | card number, "final 1234" and expiry                                                                              | Luhn                        |
| `bank`       | branch, account and IBAN                                                                                          | IBAN by mod 97              |
| `boleto`     | boleto and utility bill lines, NF-e key                                                                           | check digit of each block   |
| `money`      | balance, salary, limit, bill amount (only with those words nearby)                                                |                             |
| `secret`     | password, SMS verification code, CVV, wallet recovery phrase                                                      |                             |
| `credential` | API keys (OpenAI, Stripe, GitHub, GitLab, AWS, Google, Slack, npm…), JWT, private key, product key, random tokens |                             |
| `url-secret` | link with a token or password, `postgres://user:password@…`                                                       |                             |
| `birthdate`  | date of birth near its label                                                                                      |                             |
| `name`       | name after a label (`Nome:`, `Titular:`, `Para` on the line above)                                                |                             |
| `ip`         | IPv4 and IPv6                                                                                                     |                             |
| `plate`      | old and Mercosur licence plates                                                                                   |                             |
| `geo`        | coordinates                                                                                                       |                             |
| `device`     | IMEI, MAC address, serial number                                                                                  | IMEI by Luhn                |
| `tracking`   | Correios tracking code                                                                                            | S10 check digit             |
| `crypto`     | Bitcoin, Ethereum and other wallets                                                                               | bech32 checksum             |
| `handle`     | `@user` profiles                                                                                                  |                             |
| `health`     | ICD codes (CID) and diagnosis, allergy and medicine fields                                                        |                             |
| `term`       | the words given in `terms`                                                                                        |                             |

The full list is in `PII_TYPES`.

## Limits

- Names and addresses are found only with a label or a clear shape. "Falei com a Ana ontem" goes through.
- `medium` is a guess from the shape and has false positives.
- It does not replace review. It helps with the LGPD but guarantees nothing by itself.
- It is built for Portuguese text and Brazilian data. Some formats from elsewhere (IBAN, SSN, international phones, API keys) are found too.

## Compatibility

ESM, with types. Node 20 or newer; `require("pii-br")` works on Node 20.19+ and 22.12+. Also runs in browsers, Deno and Bun: only the command line uses Node APIs. Nothing leaves your machine: there is no network access and no dependency.

## License

[MIT](LICENSE)
