// Fictional but checksum-valid documents. Nothing here belongs to a real person.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const digits = (next: () => number, n: number) =>
  Array.from({ length: n }, () => Math.floor(next() * 10));

const dv11 = (nums: number[], weights: number[]) => {
  const rest = nums.reduce((a, d, i) => a + d * weights[i]!, 0) % 11;
  return rest < 2 ? 0 : 11 - rest;
};

export function makeCpf(seed: number, punctuated = true): string {
  const next = rng(seed);
  let base = digits(next, 9);
  while (new Set(base).size === 1) base = digits(next, 9);
  const d1 = dv11(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv11([...base, d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const all = [...base, d1, d2].join("");
  return punctuated
    ? `${all.slice(0, 3)}.${all.slice(3, 6)}.${all.slice(6, 9)}-${all.slice(9)}`
    : all;
}

const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const W2 = [6, ...W1];

export function makeCnpj(seed: number, punctuated = true): string {
  const next = rng(seed);
  const base = [...digits(next, 8), 0, 0, 0, 1];
  const d1 = dv11(base, W1);
  const d2 = dv11([...base, d1], W2);
  const all = [...base, d1, d2].join("");
  return punctuated
    ? `${all.slice(0, 2)}.${all.slice(2, 5)}.${all.slice(5, 8)}/${all.slice(8, 12)}-${all.slice(12)}`
    : all;
}

export function makePis(seed: number): string {
  const nums = digits(rng(seed), 10);
  const dv = 11 - (nums.reduce((a, d, i) => a + d * [3, 2, 9, 8, 7, 6, 5, 4, 3, 2][i]!, 0) % 11);
  return [...nums, dv >= 10 ? 0 : dv].join("");
}

export function makeTitulo(seed: number, uf = 1 + (seed % 28)): string {
  const nums = digits(rng(seed), 8);
  const special = uf <= 2;
  const fix = (rest: number) => (rest === 10 ? 0 : rest === 0 && special ? 1 : rest);
  const first = fix(nums.reduce((a, d, i) => a + d * (i + 2), 0) % 11);
  const ufDigits = [Math.floor(uf / 10), uf % 10];
  const second = fix((ufDigits[0]! * 7 + ufDigits[1]! * 8 + first * 9) % 11);
  return [...nums, ...ufDigits, first, second].join("");
}

export function makeCns(seed: number): string {
  const next = rng(seed);
  for (;;) {
    const nums = digits(next, 14);
    const partial = nums.reduce((a, d, i) => a + d * (15 - i), 0);
    for (let last = 0; last < 10; last++) {
      if ((partial + last) % 11 === 0) return [...nums, last].join("");
    }
  }
}

export function makeCard(seed: number, spaced = true): string {
  const nums = [4, ...digits(rng(seed), 14)];
  let sum = 0;
  [...nums].reverse().forEach((n, i) => {
    let v = n;
    if (i % 2 === 0) {
      v *= 2;
      if (v > 9) v -= 9;
    }
    sum += v;
  });
  const all = [...nums, (10 - (sum % 10)) % 10].join("");
  return spaced ? all.replace(/(\d{4})(?=\d)/g, "$1 ") : all;
}

const mod10 = (body: number[]) => {
  const sum = [...body].reverse().reduce((acc, d, i) => {
    const n = d * (i % 2 === 0 ? 2 : 1);
    return acc + (n > 9 ? n - 9 : n);
  }, 0);
  return (10 - (sum % 10)) % 10;
};

const mod11 = (body: number[]) =>
  [...body].reverse().reduce((acc, d, i) => acc + d * (2 + (i % 8)), 0) % 11;

// Typed line of a bank slip: three blocks with their own check digit, then the due factor and value.
export function makeBoleto(seed: number): string {
  const next = rng(seed);
  const f1 = digits(next, 9);
  const f2 = digits(next, 10);
  const f3 = digits(next, 10);
  const b1 = [...f1, mod10(f1)].join("");
  const b2 = [...f2, mod10(f2)].join("");
  const b3 = [...f3, mod10(f3)].join("");
  const tail = digits(next, 14).join("");
  return `${b1.slice(0, 5)}.${b1.slice(5)} ${b2.slice(0, 5)}.${b2.slice(5)} ${b3.slice(0, 5)}.${b3.slice(5)} ${Math.floor(next() * 10)} ${tail}`;
}

// Utility bill (water, power, taxes): starts with 8, four blocks of eleven digits and a check digit.
export function makeUtilityBill(seed: number): string {
  const next = rng(seed);
  const blocks = [0, 1, 2, 3].map((i) => {
    const body = i === 0 ? [8, 2, 6, ...digits(next, 8)] : digits(next, 11);
    return `${body.join("")}-${mod10(body)}`;
  });
  return blocks.join(" ");
}

export function makeNfeKey(seed: number): string {
  for (let s = seed; ; s += 1000) {
    const body = digits(rng(s), 43);
    const rest = mod11(body);
    const all = [...body, rest < 2 ? 0 : 11 - rest].join("");
    return all.match(/\d{4}/g)!.join(" ");
  }
}

export function makeTracking(seed: number, valid = true): string {
  const body = digits(rng(seed), 8);
  const rest = body.reduce((a, d, i) => a + d * [8, 6, 4, 2, 3, 5, 9, 7][i]!, 0) % 11;
  const dv = rest === 0 ? 5 : rest === 1 ? 0 : 11 - rest;
  return `QB${body.join("")}${valid ? dv : (dv + 1) % 10}BR`;
}

export function makeImei(seed: number): string {
  const body = digits(rng(seed), 14);
  const sum = [...body].reverse().reduce((acc, d, i) => {
    const n = i % 2 === 0 ? d * 2 : d;
    return acc + (n > 9 ? n - 9 : n);
  }, 0);
  return [...body, (10 - (sum % 10)) % 10].join("");
}
