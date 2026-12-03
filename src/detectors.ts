import {
  entropy,
  isValidBech32,
  isValidBoleto,
  isValidCnpj,
  isValidCns,
  isValidCpf,
  isValidDdd,
  isValidIban,
  isValidNfeKey,
  isValidPis,
  isValidTituloEleitor,
  isValidTracking,
  passesLuhn,
} from "./validate.js";
import { fold, type LineCtx } from "./text.js";
import type { Confidence, Match, PiiType as Category } from "./types.js";

type Detector = (ctx: LineCtx, all: LineCtx[]) => Match[];

function scan(
  re: RegExp,
  source: string,
  build: (m: RegExpExecArray) => Match | Match[] | null,
): Match[] {
  const out: Match[] = [];
  for (const m of source.matchAll(re)) {
    const built = build(m as RegExpExecArray);
    if (built) out.push(...(Array.isArray(built) ? built : [built]));
  }
  return out;
}

const make = (category: Category, confidence: Confidence, start: number, end: number): Match => ({
  category,
  confidence,
  start,
  end,
});

const digitsOnly = (s: string) => s.replace(/\D/g, "");
const previous = (ctx: LineCtx, all: LineCtx[]) => all[ctx.index - 1];
const hasLetters = (s: string) => /\p{L}/u.test(s);
const whole = (category: Category, confidence: Confidence) => (m: RegExpExecArray) =>
  make(category, confidence, m.index, m.index + m[0].length);
const group =
  (category: Category, confidence: Confidence, accept: (value: string) => boolean = () => true) =>
  (m: RegExpExecArray) => {
    const range = m.indices?.[1];
    return range && accept(m[1] ?? "") ? make(category, confidence, range[0], range[1]) : null;
  };

// This line and the few above it, folded, for keywords that sit on a label line.
const around = (ctx: LineCtx, all: LineCtx[], above = 1) =>
  all
    .slice(Math.max(0, ctx.index - above), ctx.index + 1)
    .map((l) => l.folded)
    .join(" \n ");

// Receipts print the CPF half hidden (***.456.789-**); the middle digits still point to a person.
const MASKED_CPF = /(?<![\d*•])[*•xX]{3}\.\d{3}\.\d{3}-[*•xX]{2}(?![\d*•])/g;

export const cpf: Detector = ({ text, norm }) => [
  ...scan(/(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})(?!\d)/g, norm, (m) => {
    const valid = isValidCpf(m[0]);
    const punctuated = m[0].length > 11;
    if (!valid && !punctuated) return null;
    return make("cpf", valid ? "high" : "medium", m.index, m.index + m[0].length);
  }),
  ...scan(MASKED_CPF, text, whole("cpf", "high")),
];

export const cnpj: Detector = ({ text, norm }) => {
  const pattern =
    /(?<![\p{L}\p{N}])[A-Z0-9]{2}\.?[A-Z0-9]{3}\.?[A-Z0-9]{3}\/?[A-Z0-9]{4}-?\d{2}(?![\p{L}\p{N}])/gu;
  const build = (m: RegExpExecArray) => {
    if (!/\d/.test(m[0])) return null;
    const valid = isValidCnpj(m[0]);
    const punctuated = /\./.test(m[0]) && m[0].includes("/") && m[0].includes("-");
    if (!valid && !punctuated) return null;
    return make("cnpj", valid ? "high" : "medium", m.index, m.index + m[0].length);
  };
  // Letters in an alphanumeric CNPJ must not be rewritten as digits, so check both views.
  return [...scan(pattern, text, build), ...scan(pattern, norm, build)];
};

const DOC_KEYWORDS =
  /\b(?:rg|identidade|registro geral|cnh|habilitacao|titulo de eleitor|passaporte|passport|matricula|nis|pis|pasep|nit|cns|cartao sus|cartao do sus|ctps|carteira de trabalho|renavam|chassi|vin|documento|ssn|social security|dni|cuit|cuil|cedula|nif|niss|cartao de cidadao)\b/;
const PIS_FAMILY = /\b(?:pis|pasep|nit|nis)\b/;
const TITULO_KEYWORD = /\btitulo de eleitor\b/;
const CNS_FAMILY = /\b(?:cns|cartao sus|cartao do sus)\b/;
const VIN_KEYWORD = /\b(?:chassi|vin)\b/;
// A chassis number has 17 characters, mixes letters and digits and never uses I, O or Q.
const VIN =
  /(?<![A-Z0-9])(?=[A-Z0-9]{0,16}\d)(?=[A-Z0-9]{0,16}[A-Z])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/g;

const upper = (s: string) =>
  Array.from(s, (c) => (c.toUpperCase().length === c.length ? c.toUpperCase() : c)).join("");

export const document: Detector = (ctx, all) => {
  const context = `${fold(ctx.text)} ${fold(previous(ctx, all)?.text ?? "")}`;
  if (!DOC_KEYWORDS.test(context)) return [];
  const chassis = VIN_KEYWORD.test(context)
    ? scan(VIN, upper(ctx.text), (m) => make("document", "high", m.index, m.index + m[0].length))
    : [];
  const numbers = scan(/(?<![\w.])\d(?:[.\- ]?\d){6,}[Xx]?(?!\w)/g, ctx.norm, (m) => {
    const before = ctx.norm.slice(Math.max(0, m.index - 3), m.index);
    const after = ctx.norm.slice(m.index + m[0].length, m.index + m[0].length + 3);
    if (/R\$\s?$/.test(before) || /^,\d/.test(after)) return null;
    const digits = digitsOnly(m[0]);
    let confidence: Confidence = "high";
    if (PIS_FAMILY.test(context) && digits.length === 11 && !isValidPis(digits))
      confidence = "medium";
    if (TITULO_KEYWORD.test(context) && digits.length === 12 && !isValidTituloEleitor(digits))
      confidence = "medium";
    if (CNS_FAMILY.test(context) && digits.length === 15 && !isValidCns(digits))
      confidence = "medium";
    return make("document", confidence, m.index, m.index + m[0].length);
  });
  return [...numbers, ...chassis];
};

const SECRET_KEYWORD =
  /\b(?:senha|password|passwd|pwd|pass|passcode|palavra-passe|pin|codigo de verificacao|codigo de seguranca|codigo de recuperacao|recovery code|backup code|token|otp|secret|chave secreta|secret key|api key|chave de api|chave da api)\b\s*(?::|=|-|\bis\b|\be\b)?\s*([^\s,;]{4,})/dg;
const CARD_CODE = /\b(?:cvv2?|cvc2?|codigo de seguranca)\b\s*[:=-]?\s*(\d{3,4})(?!\d)/dg;
// Messages with one-time codes put words between "código" and the number ("Seu código de
// verificação do WhatsApp é 123-456"), so the number is taken only when the line says what it is.
const CODE_WORD = /\b(?:codigo|code)\b\D{0,40}?(?<![\d-])(\d{3}[- ]\d{3}|\d{4,8})(?![\d-])/dg;
const CODE_CONTEXT =
  /\b(?:verificacao|confirmacao|acesso|login|autenticacao|seguranca|whatsapp|telegram|sms|nao compartilhe|nunca compartilhe|verification|confirmation|security|sign in|log in|do not share|don't share|never share)\b/;

const capture = (m: RegExpExecArray) => {
  const range = m.indices?.[1];
  return range ? make("secret", "high", range[0], range[1]) : null;
};

export const secret: Detector = ({ text }) => {
  const folded = fold(text);
  const keyword = scan(SECRET_KEYWORD, folded, (m) => {
    const range = m.indices?.[1];
    if (!range) return null;
    const token = text.slice(range[0], range[1]);
    const looksLikeSecret =
      /\d/.test(token) ||
      (token.length >= 6 &&
        (/[^\p{L}\p{N}]/u.test(token) || (/\p{Ll}/u.test(token) && /\p{Lu}/u.test(token))));
    return looksLikeSecret ? make("secret", "high", range[0], range[1]) : null;
  });
  const oneTime = CODE_CONTEXT.test(folded) ? scan(CODE_WORD, folded, capture) : [];
  return [...keyword, ...scan(CARD_CODE, folded, capture), ...oneTime];
};

// The 12 or 24 words that restore a crypto wallet: anyone who reads them takes the money.
const SEED_CONTEXT =
  /\b(?:frase de recuperacao|frase secreta|palavras de recuperacao|frase semente|seed phrase|recovery phrase|secret recovery phrase|mnemonic|mnemonica)\b/;
const SEED_LINE = /^(?:\d{1,2}[.)]?\s*)?[a-z]{3,8}(?:\s+(?:\d{1,2}[.)]?\s*)?[a-z]{3,8}){2,}$/;

export const seedPhrase: Detector = (ctx, all) =>
  SEED_LINE.test(ctx.text) && SEED_CONTEXT.test(around(ctx, all, 4))
    ? [make("secret", "high", 0, ctx.text.length)]
    : [];

export const phone: Detector = ({ norm }) => {
  const national = scan(
    // Glued to a letter or a hyphen, the digits are part of an id such as CVE-2024-3094.
    /(?<![\dA-Za-z-])(?:\+?55[\s-]?)?(?:\(?(\d{2})\)?[\s-]?)?(9?\d{4})([-\s.]?)(\d{4})(?![\d])/g,
    norm,
    (m) => {
      const [, ddd, head, separator, tail] = m;
      const number = `${head}${tail}`;
      if (number.length === 9 ? number[0] !== "9" : !/^[2-5]/.test(number)) return null;
      if (ddd !== undefined) {
        if (!isValidDdd(ddd)) return null;
        return make("phone", "high", m.index, m.index + m[0].length);
      }
      if (separator === "") return null;
      return make("phone", "medium", m.index, m.index + m[0].length);
    },
  );
  const international = scan(
    /(?<![\d+])\+(?!55\b)\d{1,3}[\s-]?(?:[\d()-]\s?){8,14}\d(?!\d)/g,
    norm,
    (m) => make("phone", "high", m.index, m.index + m[0].length),
  );
  return [...national, ...international];
};

export const email: Detector = ({ text }) =>
  scan(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, text, (m) =>
    make("email", "high", m.index, m.index + m[0].length),
  );

export const cep: Detector = ({ text, norm }) => [
  ...scan(/(?<!\d)\d{5}-\d{3}(?!\d)/g, norm, (m) =>
    make("cep", "high", m.index, m.index + m[0].length),
  ),
  ...(/\bcep\b/.test(fold(text))
    ? scan(/(?<![\d-])\d{8}(?![\d-])/g, norm, (m) => make("cep", "high", m.index, m.index + 8))
    : []),
];

const STREET_WORDS =
  /(?<![\p{L}\p{N}])(?:rua|r\.|av\.?|avenida|travessa|tv\.|alameda|rodovia|estrada|pra[cç]a|quadra|qd\.?|lote|lt\.?|setor|bairro|apto\.?|apartamento|bloco|condom[ií]nio|residencial|edif[ií]cio|ed\.|ch[aá]cara|conjunto|cj\.|loteamento|n[º°])\s+(\S)/giu;
const STREET_EN =
  /(?<![\p{L}\p{N}])\d{1,5}\s+(?:\p{Lu}\p{Ll}+\s+){1,3}(?:Street|St\.|Avenue|Ave\.|Road|Rd\.|Boulevard|Blvd\.|Lane|Ln\.|Drive|Dr\.|Court|Ct\.|Way)(?!\p{L})/u;
const ADDRESS_LABEL = /^(?:endere[cç]o|logradouro|complemento|address|morada)\s*:\s*\S/iu;

export const address: Detector = ({ text }) => {
  const found = scan(STREET_WORDS, text, (m) =>
    /^[\p{Lu}\d]/u.test(m[1] ?? "") ? make("address", "medium", 0, text.length) : null,
  );
  if (found.length === 0 && (STREET_EN.test(text) || ADDRESS_LABEL.test(text)))
    return [make("address", "medium", 0, text.length)];
  return found.slice(0, 1);
};

const UUID_V4 =
  /(?<![0-9a-f-])[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![0-9a-f-])/gi;
const PIX_MARKER = /br\.gov\.bcb\.pix|^000201/i;
// A random Pix key is a UUID v4, and so is every request id in a log; only "Pix" nearby settles it.
const PIX_CONTEXT = /\b(?:pix|chave|key)\b/;

function isPixToken(token: string) {
  return token.length >= 20 && PIX_MARKER.test(token);
}

const isLongWord = (line: LineCtx) => !line.text.includes(" ") && line.text.length >= 25;

function continuesPixPayload(ctx: LineCtx, all: LineCtx[]): boolean {
  if (!isLongWord(ctx)) return false;
  for (let i = ctx.index - 1; i >= 0; i--) {
    const line = all[i];
    if (!line) return false;
    if (line.text.split(" ").some(isPixToken)) return true;
    if (!isLongWord(line)) return false;
  }
  return false;
}

export const pix: Detector = (ctx, all) => {
  const confidence = PIX_CONTEXT.test(around(ctx, all, 2)) ? "high" : "medium";
  const key = scan(UUID_V4, ctx.text, (m) =>
    make("pix", confidence, m.index, m.index + m[0].length),
  );
  const payload = scan(/\S{20,}/g, ctx.text, (m) =>
    isPixToken(m[0]) ? make("pix", "high", m.index, m.index + m[0].length) : null,
  );
  const continuation = continuesPixPayload(ctx, all)
    ? [make("pix", "high", 0, ctx.text.length)]
    : [];
  return [...key, ...payload, ...continuation];
};

const CARD_CONTEXT =
  /\b(?:cart|cartao|card|credito|debito|credit|debit|visa|mastercard|master|elo|amex|hipercard)/;
const EXPIRY =
  /\b(?:validade|valido ate|val|expira|expiracao|exp|expiry|expires|valid thru|good thru)\b\.?\s*:?\s*((?:0[1-9]|1[0-2])\s?\/\s?(?:\d{4}|\d{2}))(?![\d/])/dg;

export const card: Detector = (ctx, all) => {
  const { text, norm } = ctx;
  // Digits glued to letters belong to a hash or an address, not to a card printed on its own.
  const full = scan(/(?<![\p{L}\p{N}])\d(?:[ -]?\d){12,18}(?![\p{L}\p{N}])/gu, norm, (m) =>
    passesLuhn(m[0]) ? make("card", "high", m.index, m.index + m[0].length) : null,
  );
  const folded = fold(text);
  const last4 = /cart/.test(folded)
    ? scan(/\bfinal\s*(\d{4})\b/dg, folded, group("card", "medium"))
    : [];
  const onCard = CARD_CONTEXT.test(around(ctx, all, 2));
  const expiry = scan(EXPIRY, fold(norm), group("card", onCard ? "high" : "medium"));
  return [...full, ...last4, ...expiry];
};

const BANK_KEYWORD =
  /(?<![a-z])(?:agencia|ag|conta corrente|conta poupanca|conta|c\/c|poupanca)\b\.?\s*(?:n[o°º]\.?)?\s*[:.-]?\s*(\d[\d.]*(?:\s?-\s?[\dx])?)/dg;

const IBAN = /(?<![A-Z0-9])[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?(?![A-Z0-9])/g;

export const bank: Detector = ({ text, norm }) => [
  ...scan(BANK_KEYWORD, fold(norm), (m) => {
    const range = m.indices?.[1];
    if (!range || digitsOnly(m[1] ?? "").length < 2) return null;
    return make("bank", "high", range[0], range[1]);
  }),
  ...scan(IBAN, text, (m) => (isValidIban(m[0]) ? whole("bank", "high")(m) : null)),
];

const NOT_PLATE = new Set([
  "CPF",
  "CEP",
  "CNH",
  "RGP",
  "PIS",
  "NIS",
  "CNS",
  "NIT",
  "TEL",
  "FAX",
  "PIX",
  // Ticket, error and standard ids in logs and code share the shape of an old plate (ABC-1234).
  "ERR",
  "REQ",
  "RFC",
  "CVE",
  "ISO",
  "SHA",
  "BUG",
  "INC",
  "TKT",
  "CHG",
]);

export const plate: Detector = ({ text }) =>
  scan(/(?<![A-Za-z0-9])([A-Z]{3})(?:-?\d{4}|\d[A-Z]\d{2})(?![A-Za-z0-9])/g, text, (m) =>
    NOT_PLATE.has(m[1] ?? "") ? null : make("plate", "medium", m.index, m.index + m[0].length),
  );

const DATE =
  /(?<!\d)\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)|(?<!\d)\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}|(?<![\d-])(?:19|20)\d{2}-[01]\d-[0-3]\d(?![\d-])/gi;

export const birthdate: Detector = ({ text, norm }) =>
  /nascimento|nasc\b|\bdn\b|nascid[oa]|aniversario|date of birth|\bdob\b|\bborn\b|birth ?day|birth ?date/.test(
    fold(text),
  )
    ? scan(DATE, norm, (m) => make("birthdate", "high", m.index, m.index + m[0].length))
    : [];

const NAME_LABEL =
  /(?:nome(?:\s+completo|\s+social|\s+do\s+titular|\s+da\s+m[aã]e|\s+do\s+pai)?|titular|paciente|alun[oa]|benefici[aá]ri[oa]|favorecid[oa]|destinat[aá]ri[oa]|pagador|recebedor|respons[aá]vel|cliente|remetente|filia[cç][aã]o|m[aã]e|pai|contato)\s*:\s*(\S.*)$|^(?:full\s+name|name|recipient|payee|account\s+holder|cardholder)\s*:\s*(\S.*)$/dgiu;
// Pix receipts and transfer screens put the label on one line and the person on the next.
const NAME_ABOVE =
  /^(?:nome(?: completo)?|para|de|destino|destinatario|origem|favorecido|pagador|recebedor|beneficiario|titular|quem recebeu|quem pagou|recipient|payee|from|to)\s*:?$/;
const CONNECTORS = new Set(["da", "de", "do", "das", "dos", "e"]);

function looksLikePerson(text: string): boolean {
  const words = text.split(" ");
  if (words.length < 2 || words.length > 7) return false;
  const capitalised = words.filter((w) => /^\p{Lu}[\p{L}'’-]+$/u.test(w)).length;
  return (
    capitalised >= 2 && capitalised + words.filter((w) => CONNECTORS.has(w)).length === words.length
  );
}

export const name: Detector = (ctx, all) => {
  const { text } = ctx;
  const labelled = scan(NAME_LABEL, text, (m) => {
    const range = m.indices?.[1] ?? m.indices?.[2];
    return range && hasLetters(text.slice(range[0], range[1]))
      ? make("name", "medium", range[0], range[1])
      : null;
  });
  const label = previous(ctx, all);
  const below =
    label && NAME_ABOVE.test(fold(label.text).trim()) && looksLikePerson(text)
      ? [make("name", "medium", 0, text.length)]
      : [];
  return [...labelled, ...below];
};

// Plain clock times (12:30:45) have the right shape, so require a hex letter or "::".
function isIpv6(candidate: string): boolean {
  const compressed = candidate.split("::");
  if (compressed.length > 2) return false;
  const groups = candidate.split(":").filter((g) => g !== "");
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return false;
  if (compressed.length === 2) return groups.length <= 7;
  return (
    groups.length === 8 ||
    (/[a-f]/i.test(candidate) &&
      groups.length >= 3 &&
      candidate.split(":").length === groups.length)
  );
}

export const ip: Detector = ({ text }) => {
  const v4 = scan(
    /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g,
    text,
    (m) => make("ip", "medium", m.index, m.index + m[0].length),
  );
  const v6 = scan(/(?<![\w:])[0-9a-f:]{3,39}(?![\w:])/gi, text, (m) =>
    isIpv6(m[0]) ? make("ip", "medium", m.index, m.index + m[0].length) : null,
  );
  return [...v4, ...v6];
};

const CREDENTIAL_PREFIXES = new RegExp(
  [
    "sk-[A-Za-z0-9_-]{16,}",
    "(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}",
    "whsec_[A-Za-z0-9]{20,}",
    "gh[pousr]_[A-Za-z0-9]{20,}",
    "github_pat_[A-Za-z0-9_]{20,}",
    "glpat-[A-Za-z0-9_-]{20,}",
    "xox[baprs]-[A-Za-z0-9-]{10,}",
    "xapp-[A-Za-z0-9-]{10,}",
    "(?:AKIA|ASIA)[0-9A-Z]{16}",
    "AIza[0-9A-Za-z_-]{35}",
    "ya29\\.[A-Za-z0-9_-]{20,}",
    "npm_[A-Za-z0-9]{36}",
    "pypi-[A-Za-z0-9_-]{20,}",
    "hf_[A-Za-z0-9]{30,}",
    "dop_v1_[a-f0-9]{64}",
    "shp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}",
    "SG\\.[A-Za-z0-9_-]{16,}\\.[A-Za-z0-9_-]{16,}",
    "\\d{8,10}:AA[A-Za-z0-9_-]{33}",
    "https://hooks\\.slack\\.com/services/\\S+",
    "https://(?:ptb\\.|canary\\.)?discord(?:app)?\\.com/api/webhooks/\\S+",
    "AccountKey=[A-Za-z0-9+/=]{20,}",
    "-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----",
    "eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+",
  ].join("|"),
  "g",
);
// Windows and game licence keys: five groups of five letters and digits.
const PRODUCT_KEY =
  /(?<![A-Z0-9-])(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{5}(?:-[A-Z0-9]{5}){4}(?![A-Z0-9-])/g;

function classCount(token: string) {
  return [/[a-z]/, /[A-Z]/, /\d/, /[_\-+/=]/].filter((re) => re.test(token)).length;
}

export const credential: Detector = ({ text }) => {
  const known = [
    ...scan(CREDENTIAL_PREFIXES, text, whole("credential", "high")),
    ...scan(PRODUCT_KEY, text, whole("credential", "high")),
  ];
  const random = scan(/\S+/g, text, (m) => {
    const token = m[0];
    if (!/^[A-Za-z0-9_\-+/=]{32,}$/.test(token) || isPixToken(token)) return null;
    if (entropy(token) <= 3.5 || classCount(token) < 3) return null;
    return make("credential", "medium", m.index, m.index + token.length);
  });
  return [...known, ...random];
};

const URL_PARAM =
  /\S*[?&#](?:token|key|access_token|refresh_token|id_token|code|sig|signature|api_key|apikey|password|passwd|pwd|secret|client_secret|auth|session|sessionid|sid|otp|x-amz-signature|x-amz-credential)=\S+/gi;
// postgres://user:password@host and the like carry the password in the address itself.
const URL_LOGIN = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@\S+/gi;

export const urlSecret: Detector = ({ text }) => [
  ...scan(URL_PARAM, text, whole("url-secret", "high")),
  ...scan(URL_LOGIN, text, whole("url-secret", "high")),
];

// Bank slips (47 or 48 digits) and NF-e keys (44) are checked block by block.
const BOLETO = /(?<!\d)\d[\d. -]{42,66}\d(?!\d)/g;

export const boleto: Detector = ({ norm }) =>
  scan(BOLETO, norm, (m) => {
    const digits = digitsOnly(m[0]);
    if (digits.length === 44) return isValidNfeKey(digits) ? whole("boleto", "high")(m) : null;
    if (digits.length !== 47 && digits.length !== 48) return null;
    return whole("boleto", isValidBoleto(digits) ? "high" : "medium")(m);
  });

const MONEY_CONTEXT =
  /\b(?:saldo|limite|salario|renda|rendimentos?|patrimonio|investid[oa]s?|investimentos?|aplicad[oa]s?|fatura|divida|emprestimo|financiamento|balance|salary|income|net worth|portfolio)\b/;
const AMOUNT =
  /(?:R\$|US\$|U\$|€|£|\$)\s?-?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})?(?!\d)|(?<![\d.,$])\d{1,3}(?:\.\d{3})*,\d{2}(?![\d,])/g;

// Only amounts that describe someone's finances (balance, salary, limit), never every price.
export const money: Detector = (ctx, all) =>
  MONEY_CONTEXT.test(around(ctx, all)) ? scan(AMOUNT, ctx.norm, whole("money", "high")) : [];

const LAT_LONG =
  /(?<![\d.])-?(?:[1-8]?\d\.\d{4,}|90\.0{4,})°?\s*[NS]?\s*[,;]\s*-?(?:1[0-7]\d\.\d{4,}|[1-9]?\d\.\d{4,}|180\.0{4,})°?\s*[EWLO]?(?![\d.])/g;
const DMS = /\d{1,3}°\s?\d{1,2}['’′]\s?\d{1,2}(?:[.,]\d+)?["”″]?\s?[NSEWLO](?![\p{L}])/gu;

export const geo: Detector = ({ text }) => [
  ...scan(LAT_LONG, text, whole("geo", "high")),
  ...scan(DMS, text, whole("geo", "high")),
];

const IMEI = /(?<!\d)\d{2}[- ]?\d{6}[- ]?\d{6}[- ]?\d(?!\d)/g;
const MAC =
  /(?<![0-9A-Fa-f:-])[0-9A-Fa-f]{2}([:-])(?:[0-9A-Fa-f]{2}\1){4}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g;
const SERIAL =
  /\b(?:numero de serie|n\.? de serie|no\.? de serie|serial(?: number| no\.?)?|s\/n)\b\s*[:#-]?\s*([a-z0-9][a-z0-9-]{5,})/dgi;

export const device: Detector = (ctx, all) => {
  const { text, norm } = ctx;
  const imei = /\b(?:imei|meid)\b/.test(around(ctx, all))
    ? scan(IMEI, norm, (m) => (passesLuhn(m[0]) ? whole("device", "high")(m) : null))
    : [];
  const serial = scan(
    SERIAL,
    fold(text),
    group("device", "high", (v) => /\d/.test(v)),
  );
  return [...imei, ...scan(MAC, text, whole("device", "medium")), ...serial];
};

const S10 = /(?<![A-Z0-9])[A-Z]{2}\d{9}[A-Z]{2}(?![A-Z0-9])/g;
const TRACKING_CONTEXT =
  /\b(?:rastreio|rastreamento|objeto|encomenda|correios|tracking|shipment)\b/;
const TRACKING_CODE =
  /\b(?:codigo de rastreio|rastreio|rastreamento|tracking(?: number| code| no\.?)?)\b\s*:?\s*([a-z0-9]{10,30})\b/dgi;

export const tracking: Detector = (ctx, all) => {
  const near = TRACKING_CONTEXT.test(around(ctx, all));
  const postal = scan(S10, ctx.text, (m) =>
    isValidTracking(m[0]) || near
      ? whole("tracking", isValidTracking(m[0]) ? "high" : "medium")(m)
      : null,
  );
  const labelled = scan(
    TRACKING_CODE,
    fold(ctx.text),
    group("tracking", "medium", (v) => /\d/.test(v)),
  );
  return [...postal, ...labelled];
};

const ETH = /(?<![0-9A-Za-z])0x[0-9a-fA-F]{40}(?![0-9A-Za-z])/g;
const BECH32_ADDRESS = /(?<![0-9A-Za-z])(?:bc|tb|ltc)1[02-9ac-hj-np-z]{11,87}(?![0-9A-Za-z])/gi;
const BASE58 =
  /(?<![0-9A-Za-z])(?=[1-9A-HJ-NP-Za-km-z]*\d)(?=[1-9A-HJ-NP-Za-km-z]*[a-km-z])(?=[1-9A-HJ-NP-Za-km-z]*[A-HJ-NP-Z])[1-9A-HJ-NP-Za-km-z]{26,44}(?![0-9A-Za-z])/g;
const CRYPTO_CONTEXT =
  /\b(?:btc|bitcoin|eth|ethereum|usdt|usdc|tron|trc20|erc20|bep20|solana|cripto|crypto|wallet|carteira|endereco de deposito|deposit address)\b/;

export const crypto: Detector = (ctx, all) => {
  const { text } = ctx;
  const legacy = CRYPTO_CONTEXT.test(around(ctx, all))
    ? scan(BASE58, text, whole("crypto", "medium"))
    : [];
  return [
    ...scan(ETH, text, whole("crypto", "high")),
    ...scan(BECH32_ADDRESS, text, (m) =>
      whole("crypto", isValidBech32(m[0]) ? "high" : "medium")(m),
    ),
    ...legacy,
  ];
};

const HANDLE =
  /(?<![\p{L}\p{N}_.@/])@[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])(?![\p{L}\p{N}_@(])/gu;
// Decorators, CSS rules and chat mentions that start with "@" but name no one.
const NOT_HANDLE = new Set([
  "param",
  "return",
  "returns",
  "media",
  "import",
  "override",
  "keyframes",
  "apply",
  "layer",
  "tailwind",
  "type",
  "types",
  "deprecated",
  "see",
  "throws",
  "author",
  "since",
  "example",
  "property",
  "supports",
  "container",
  "charset",
  "namespace",
  "font-face",
  "use",
  "include",
  "mixin",
  "extend",
  "each",
  "test",
  "component",
  "injectable",
  "input",
  "output",
  "entity",
  "autowired",
  "bean",
  "service",
  "controller",
  "data",
  "value",
  "staticmethod",
  "classmethod",
  "dataclass",
  "everyone",
  "here",
  "channel",
  "all",
]);

export const handle: Detector = ({ text }) =>
  scan(HANDLE, text, (m) => {
    const id = m[0].slice(1);
    return /\p{L}/u.test(id) && !NOT_HANDLE.has(id.toLowerCase())
      ? whole("handle", "medium")(m)
      : null;
  });

// Health data is "dado sensível" under the LGPD: CID codes and labelled diagnoses or medicines.
const CID_CONTEXT = /\b(?:cid|cid-10|cid10|icd|icd-10)\b/;
const CID = /(?<![\p{L}\p{N}])[A-TV-Z]\d{2}(?:\.\d{1,2})?(?![\p{L}\p{N}])/gu;
const HEALTH_LABEL =
  /(?:diagn[oó]stico|hip[oó]tese diagn[oó]stica|alergias?|medicamentos?|medica[cç][aã]o|tratamento|doen[cç]as?|comorbidades?|tipo sangu[ií]neo|diagnosis|allergies|medications?|blood type)\s*:\s*(\S.*)$/dgiu;

export const health: Detector = (ctx, all) => [
  ...(CID_CONTEXT.test(around(ctx, all)) ? scan(CID, ctx.text, whole("health", "high")) : []),
  ...scan(HEALTH_LABEL, ctx.text, group("health", "medium")),
];

export const detectors: Detector[] = [
  cpf,
  cnpj,
  document,
  secret,
  phone,
  email,
  cep,
  address,
  pix,
  card,
  bank,
  plate,
  birthdate,
  name,
  ip,
  credential,
  urlSecret,
  seedPhrase,
  boleto,
  money,
  geo,
  device,
  tracking,
  crypto,
  handle,
  health,
];
