# pii-br

[![npm](https://img.shields.io/npm/v/pii-br)](https://www.npmjs.com/package/pii-br)
[![CI](https://github.com/yanmfs/pii-br/actions/workflows/ci.yml/badge.svg)](https://github.com/yanmfs/pii-br/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

**Português** · [English](README.en.md)

Encontra e esconde dados pessoais brasileiros em texto: CPF, CNPJ (inclusive o alfanumérico), Pix, boleto, telefone, cartão, endereço, chaves de API e mais 20 tipos. Confere os dígitos verificadores, então um número qualquer não vira CPF. Sem dependências, roda no Node, no navegador, no Deno e no Bun.

```js
import { redactPii } from "pii-br";

redactPii("Meu CPF é 529.982.247-25 e o Pix é ana@exemplo.com. Liga no (62) 99999-8888.");
// "Meu CPF é [CPF] e o Pix é [EMAIL]. Liga no [PHONE]."
```

Serve para tirar dados pessoais de logs, de tickets de suporte, de bases de teste e de textos que vão para uma API de IA, que é onde a LGPD costuma ser esquecida.

## Instalar

```sh
npm install pii-br
```

## Usar

### Esconder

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

### Encontrar

```js
import { findPii, hasPii } from "pii-br";

findPii("Pedido 123\nCPF: 529.982.247-25");
// [{ type: "cpf", confidence: "high", value: "529.982.247-25",
//    start: 16, end: 30, line: 2, column: 6 }]

hasPii("pedido 123 enviado"); // false
```

`start` e `end` valem para o texto inteiro (`texto.slice(start, end) === value`). `line` e `column` começam em 1.

### Opções

Valem para `findPii`, `redactPii`, `hasPii` e `scanLines`.

| Opção                      | O que faz                                                                        |
| -------------------------- | -------------------------------------------------------------------------------- |
| `types: ["cpf", "phone"]`  | só esses tipos                                                                   |
| `minConfidence: "high"`    | só o que passou nos dígitos verificadores ou está ao lado de um rótulo claro     |
| `terms: ["Projeto Fênix"]` | também encontra essas palavras, sem ligar para acento e maiúsculas               |
| `ocr: true`                | o texto veio de OCR: corrige O no lugar de 0 e l no lugar de 1 dentro de números |

```js
redactPii("CPF 529.982.247-25, tel 99999-8888", { types: ["cpf"] });
// "CPF [CPF], tel 99999-8888"

redactPii("Reunião sobre o Projeto Fênix", { terms: ["projeto fenix"] });
// "Reunião sobre o [TERM]"
```

### Confiança

- **`high`**: passou nos dígitos verificadores (CPF, CNPJ, cartão, boleto, IMEI…) ou está ao lado de um rótulo (`Senha:`, `Chave Pix:`, `Nascimento:`).
- **`medium`**: o formato bate, mas não dá para ter certeza. Um telefone sem DDD, uma placa, um IP, um UUID que pode ser chave Pix ou só um id de log.

Para esconder, vale esconder os dois. Para listar ou alertar, `minConfidence: "high"` traz menos falsos positivos:

```js
const log =
  "INFO login ok user=ana@exemplo.com ip=187.12.34.56 req=7f3c2a1e-9b4d-4c8e-a2f1-3d5e6f7a8b9c";

redactPii(log);
// "INFO login ok user=[EMAIL] ip=[IP] req=[PIX]"

redactPii(log, { minConfidence: "high" });
// "INFO login ok user=[EMAIL] ip=187.12.34.56 req=7f3c2a1e-9b4d-4c8e-a2f1-3d5e6f7a8b9c"
```

### Validar

```js
import { isValidCpf, isValidCnpj, isValidBoleto } from "pii-br";

isValidCpf("529.982.247-25"); // true
isValidCnpj("12.ABC.345/01DE-35"); // true, CNPJ alfanumérico
```

Também: `isValidPis`, `isValidCns`, `isValidDdd`, `isValidBoleto`, `isValidNfeKey`, `isValidTracking` (Correios), `isValidIban`, `isValidBech32` e `passesLuhn`. Todos aceitam o valor com ou sem pontuação.

### Linha por linha

`scanLines` recebe as linhas já separadas e devolve as posições por linha. Serve para texto de OCR, em que cada linha tem seu lugar na imagem. É o que o [SafeShot](https://github.com/yanmfs/SafeShot) usa para cobrir dados pessoais em prints: ele liga cada achado à caixa da palavra na imagem.

```js
import { scanLines } from "pii-br";

scanLines(["CPF 529.982.247-2S"], { ocr: true });
// [{ type: "cpf", confidence: "high", line: 0, start: 4, end: 18 }]
```

## Linha de comando

```sh
npx pii-br clientes.csv
# clientes.csv:2:5  cpf  high  529.•••.•••-25
# clientes.csv:2:20  email  high  a•••@exemplo.com

cat log.txt | npx pii-br --redact > log-limpo.txt
```

Os valores aparecem mascarados. O comando sai com 1 quando encontra algo, então serve para barrar um commit ou um passo de CI com dados pessoais. Veja `npx pii-br --help` para tipos, confiança, `--json` e o resto.

## O que encontra

| Tipo         | O que é                                                                                                                           | Como confere            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `cpf`        | CPF com e sem pontos, e o CPF meio escondido dos comprovantes (`***.456.789-**`)                                                  | dígitos verificadores   |
| `cnpj`       | CNPJ numérico e o alfanumérico                                                                                                    | dígitos verificadores   |
| `document`   | RG, CNH, título de eleitor, passaporte, PIS, NIS, CNS, CTPS, RENAVAM, chassi, SSN… perto do rótulo                                | PIS, CNS e título de eleitor pelos dígitos |
| `phone`      | celular e fixo, com ou sem DDD e +55, e números internacionais                                                                    | DDD existente           |
| `email`      | e-mail                                                                                                                            |                         |
| `cep`        | CEP                                                                                                                               |                         |
| `address`    | linha de endereço: rua, avenida, quadra, lote, "Endereço:"                                                                        |                         |
| `pix`        | chave aleatória e o código copia e cola                                                                                           |                         |
| `card`       | número do cartão, "final 1234" e validade                                                                                         | Luhn                    |
| `bank`       | agência, conta e IBAN                                                                                                             | IBAN pelo módulo 97     |
| `boleto`     | linha digitável de boleto e de contas de consumo, chave de NF-e                                                                   | dígitos de cada bloco   |
| `money`      | saldo, salário, limite, fatura (só com essas palavras perto)                                                                      |                         |
| `secret`     | senha, código de verificação por SMS, CVV, frase de recuperação de carteira                                                       |                         |
| `credential` | chaves de API (OpenAI, Stripe, GitHub, GitLab, AWS, Google, Slack, npm…), JWT, chave privada, chave de produto, tokens aleatórios |                         |
| `url-secret` | link com token ou senha, `postgres://usuario:senha@…`                                                                             |                         |
| `birthdate`  | data de nascimento perto do rótulo                                                                                                |                         |
| `name`       | nome depois de um rótulo (`Nome:`, `Titular:`, `Para` na linha de cima)                                                           |                         |
| `ip`         | IPv4 e IPv6                                                                                                                       |                         |
| `plate`      | placa antiga e Mercosul                                                                                                           |                         |
| `geo`        | coordenadas                                                                                                                       |                         |
| `device`     | IMEI, endereço MAC, número de série                                                                                               | IMEI pelo Luhn          |
| `tracking`   | código de rastreio dos Correios                                                                                                   | dígito do padrão S10    |
| `crypto`     | carteiras de Bitcoin, Ethereum e outras                                                                                           | checksum bech32         |
| `handle`     | perfis `@usuario`                                                                                                                 |                         |
| `health`     | CID e campos de diagnóstico, alergia e medicamento                                                                                |                         |
| `term`       | as palavras passadas em `terms`                                                                                                   |                         |

A lista completa está em `PII_TYPES`.

## Limites

- Nome e endereço só são encontrados com rótulo ou formato claro. "Falei com a Ana ontem" passa.
- `medium` é palpite pelo formato e tem falsos positivos.
- Não substitui revisão. Ajuda a cumprir a LGPD, mas não garante nada sozinho.
- O foco é texto em português e dados brasileiros. Alguns formatos de fora (IBAN, SSN, telefones internacionais, chaves de API) também entram.

## Compatibilidade

ESM, com tipos. Node 20 ou mais novo; `require("pii-br")` funciona no Node 20.19+ e 22.12+. Também roda em navegadores, Deno e Bun: só a linha de comando usa APIs do Node. Nada sai do seu computador: não há rede nem dependências.

## Licença

[MIT](LICENSE)
