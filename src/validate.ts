const digitsOf = (value: string) => value.replace(/\D/g, "");

function mod11Digit(sum: number): number {
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

function weighted(digits: number[], weights: number[]): number {
  return digits.reduce((acc, d, i) => acc + d * (weights[i] ?? 0), 0);
}

export function isValidCpf(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const nums = [...d].map(Number);
  const first = mod11Digit(weighted(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]));
  const second = mod11Digit(weighted(nums.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return first === nums[9] && second === nums[10];
}

const CNPJ_W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_W2 = [6, ...CNPJ_W1];

// Letters count as their ASCII code minus 48, which is how the alphanumeric CNPJ is defined.
export function isValidCnpj(value: string): boolean {
  const chars = value.replace(/[.\-/\s]/g, "").toUpperCase();
  if (!/^[0-9A-Z]{12}\d{2}$/.test(chars) || /^(\d)\1+$/.test(chars)) return false;
  const nums = [...chars].map((c) => c.charCodeAt(0) - 48);
  const first = mod11Digit(weighted(nums.slice(0, 12), CNPJ_W1));
  const second = mod11Digit(weighted(nums.slice(0, 13), CNPJ_W2));
  return first === nums[12] && second === nums[13];
}

export function isValidPis(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 11) return false;
  const nums = [...d].map(Number);
  const dv = 11 - (weighted(nums.slice(0, 10), [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) % 11);
  return (dv >= 10 ? 0 : dv) === nums[10];
}

// Título de eleitor (TSE): 8 digits of sequence, 2 of the state (01 to 28) and 2 check digits.
// The first one weights the sequence by 2 to 9, the second weights the two state digits and the
// first check digit by 7, 8 and 9, both modulo 11. A remainder of 10 gives 0, and for SP (01) and
// MG (02) a result of 0 becomes 1.
export function isValidTituloEleitor(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 12) return false;
  const nums = [...d].map(Number);
  const uf = nums[8]! * 10 + nums[9]!;
  if (uf < 1 || uf > 28) return false;
  const special = uf <= 2;
  const fix = (rest: number) => (rest === 10 ? 0 : rest === 0 && special ? 1 : rest);
  const first = fix(weighted(nums.slice(0, 8), [2, 3, 4, 5, 6, 7, 8, 9]) % 11);
  const second = fix(weighted([nums[8]!, nums[9]!, first], [7, 8, 9]) % 11);
  return first === nums[10] && second === nums[11];
}

export function isValidCns(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 15) return false;
  const sum = [...d].reduce((acc, c, i) => acc + Number(c) * (15 - i), 0);
  return sum % 11 === 0;
}

export function passesLuhn(value: string): boolean {
  const d = digitsOf(value);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  [...d].reverse().forEach((c, i) => {
    let n = Number(c);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  });
  return sum % 10 === 0;
}

const DDD = new Set(
  [
    ...range(11, 19),
    21,
    22,
    24,
    27,
    28,
    ...range(31, 35),
    37,
    38,
    ...range(41, 49),
    51,
    ...range(53, 55),
    ...range(61, 69),
    71,
    73,
    74,
    75,
    77,
    79,
    ...range(81, 89),
    ...range(91, 99),
  ].map(String),
);

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export const isValidDdd = (ddd: string) => DDD.has(ddd);

// Shannon entropy in bits per character.
export function entropy(value: string): number {
  const counts = new Map<string, number>();
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

// Febraban "módulo 10": weights 2 and 1 from the right, products above 9 add their digits.
export function mod10Digit(digits: string): number {
  let sum = 0;
  [...digits].reverse().forEach((c, i) => {
    const n = Number(c) * (i % 2 === 0 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  });
  return (10 - (sum % 10)) % 10;
}

// "Módulo 11" with weights 2 to 9 from the right, as used by utility bills and the NF-e key.
export function mod11Weighted(digits: string): number {
  return [...digits].reverse().reduce((acc, c, i) => acc + Number(c) * (2 + (i % 8)), 0) % 11;
}

// The typed line of a boleto: 47 digits for bank slips, 48 for utilities and taxes. Each block
// carries its own check digit, so OCR errors and random numbers almost never pass.
export function isValidBoleto(value: string): boolean {
  const d = digitsOf(value);
  if (d.length === 47) {
    return (
      mod10Digit(d.slice(0, 9)) === Number(d[9]) &&
      mod10Digit(d.slice(10, 20)) === Number(d[20]) &&
      mod10Digit(d.slice(21, 31)) === Number(d[31])
    );
  }
  if (d.length === 48 && d[0] === "8") {
    const blocks = [0, 12, 24, 36].map((at) => d.slice(at, at + 12));
    const byTen = d[2] === "6" || d[2] === "7";
    return blocks.every((block) => {
      const body = block.slice(0, 11);
      const rest = mod11Weighted(body);
      const dv = byTen ? mod10Digit(body) : rest < 2 ? 0 : 11 - rest;
      return dv === Number(block[11]);
    });
  }
  return false;
}

// The 44-digit access key printed on every NF-e and NFC-e receipt.
export function isValidNfeKey(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 44) return false;
  const rest = mod11Weighted(d.slice(0, 43));
  return (rest < 2 ? 0 : 11 - rest) === Number(d[43]);
}

// Correios tracking numbers (UPU S10): two letters, eight digits, a check digit, the country.
export function isValidTracking(value: string): boolean {
  const m = /^[A-Z]{2}(\d{8})(\d)[A-Z]{2}$/.exec(value);
  if (!m?.[1]) return false;
  const rest = weighted([...m[1]].map(Number), [8, 6, 4, 2, 3, 5, 9, 7]) % 11;
  const dv = rest === 0 ? 5 : rest === 1 ? 0 : 11 - rest;
  return dv === Number(m[2]);
}

export function isValidIban(value: string): boolean {
  const iban = value.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const c of moved) {
    const n = /\d/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const digit of n) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

// Native SegWit and Taproot addresses (bc1…) end in a six-character checksum (BIP 173 and 350).
export function isValidBech32(value: string): boolean {
  const address = value.toLowerCase();
  const sep = address.lastIndexOf("1");
  if (sep < 1 || address.length - sep < 7 || address.length > 90) return false;
  const data = [...address.slice(sep + 1)].map((c) => BECH32.indexOf(c));
  if (data.some((n) => n < 0)) return false;
  const hrp = [...address.slice(0, sep)].map((c) => c.charCodeAt(0));
  const values = [...hrp.map((c) => c >> 5), 0, ...hrp.map((c) => c & 31), ...data];
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    GEN.forEach((g, i) => {
      if ((top >> i) & 1) chk ^= g;
    });
  }
  return chk === 1 || chk === 0x2bc830a3;
}
