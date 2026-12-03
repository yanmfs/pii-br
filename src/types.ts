export const PII_TYPES = [
  "cpf",
  "cnpj",
  "document",
  "secret",
  "phone",
  "email",
  "cep",
  "address",
  "pix",
  "card",
  "bank",
  "plate",
  "birthdate",
  "name",
  "ip",
  "credential",
  "url-secret",
  "boleto",
  "money",
  "geo",
  "device",
  "tracking",
  "crypto",
  "handle",
  "health",
  "term",
] as const;

export type PiiType = (typeof PII_TYPES)[number];

/** `high`: the value passed its check digits or sits next to a clear label. */
export type Confidence = "high" | "medium";

export interface Match {
  category: PiiType;
  confidence: Confidence;
  start: number;
  end: number;
}
