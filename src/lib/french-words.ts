const UNITS = [
  "zéro",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
];

const TENS = [
  "",
  "dix",
  "vingt",
  "trente",
  "quarante",
  "cinquante",
  "soixante",
  "soixante",
  "quatre-vingt",
  "quatre-vingt",
];

function underHundred(n: number): string {
  if (n < 17) return UNITS[n] ?? "";
  if (n < 20) return `dix-${UNITS[n - 10] ?? ""}`;

  const ten = Math.floor(n / 10);
  const unit = n % 10;

  if (ten === 7 || ten === 9) {
    const sub = 10 + unit;
    if (ten === 7 && unit === 1) return "soixante et onze";
    return `${TENS[ten]}-${underHundred(sub)}`;
  }

  if (ten === 8) {
    if (unit === 0) return "quatre-vingts";
    return `quatre-vingt-${UNITS[unit] ?? ""}`;
  }

  if (unit === 0) return TENS[ten] ?? "";
  if (unit === 1) return `${TENS[ten]} et un`;
  return `${TENS[ten]}-${UNITS[unit] ?? ""}`;
}

function underThousand(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;

  if (hundred === 0) return underHundred(rest);

  const prefix = hundred === 1 ? "cent" : `${UNITS[hundred] ?? ""} cent`;
  if (rest === 0) {
    return hundred > 1 ? `${prefix}s` : prefix;
  }
  return `${prefix} ${underHundred(rest)}`;
}

export function numberToFrenchWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return "zéro";

  const parts: string[] = [];

  const billions = Math.floor(n / 1_000_000_000);
  const remBillion = n % 1_000_000_000;
  if (billions > 0) {
    parts.push(
      `${numberToFrenchWords(billions)} ${billions > 1 ? "milliards" : "milliard"}`
    );
  }

  const millions = Math.floor(remBillion / 1_000_000);
  const remMillion = remBillion % 1_000_000;
  if (millions > 0) {
    parts.push(
      `${numberToFrenchWords(millions)} ${millions > 1 ? "millions" : "million"}`
    );
  }

  const thousands = Math.floor(remMillion / 1000);
  const remThousand = remMillion % 1000;
  if (thousands > 0) {
    parts.push(
      thousands === 1 ? "mille" : `${underThousand(thousands)} mille`
    );
  }

  if (remThousand > 0) {
    parts.push(underThousand(remThousand));
  }

  return parts.join(" ");
}

/**
 * Formate un montant TTC en toutes lettres selon la convention algérienne
 * (ex: "Onze mille neuf cents dinars algériens").
 */
export function amountToFrenchWords(amount: number, currency = "DZD"): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const roundedCents = Math.round(safe * 100);
  const integerPart = Math.floor(roundedCents / 100);
  const centsPart = roundedCents % 100;

  const isDzd = currency.toUpperCase() === "DZD";
  const unitLabel = isDzd
    ? integerPart <= 1
      ? "dinar algérien"
      : "dinars algériens"
    : currency.toUpperCase();
  const centLabel = isDzd
    ? centsPart <= 1
      ? "centime"
      : "centimes"
    : centsPart <= 1
      ? "centime"
      : "centimes";

  const needsDe = integerPart > 0 && integerPart % 1_000_000 === 0;
  let text = `${numberToFrenchWords(integerPart)} ${needsDe ? "de " : ""}${unitLabel}`;
  if (centsPart > 0) {
    text += ` et ${numberToFrenchWords(centsPart)} ${centLabel}`;
  }

  return text.charAt(0).toUpperCase() + text.slice(1);
}
