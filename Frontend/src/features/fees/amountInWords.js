const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function threeDigits(n) {
  if (n < 100) return twoDigits(n);
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return `${ONES[h]} Hundred${rem ? ` ${twoDigits(rem)}` : ""}`;
}

export function formatRupeesInWords(paise) {
  const totalPaise = Math.max(0, Math.round(Number(paise) || 0));
  const rupees = Math.floor(totalPaise / 100);
  const remPaise = totalPaise % 100;

  if (rupees === 0 && remPaise === 0) return "Rupees Zero Only";

  const parts = [];
  let n = rupees;
  const crores = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakhs = Math.floor(n / 100_000);
  n %= 100_000;
  const thousands = Math.floor(n / 1_000);
  n %= 1_000;

  if (crores) parts.push(`${threeDigits(crores)} Crore`);
  if (lakhs) parts.push(`${twoDigits(lakhs)} Lakh`);
  if (thousands) parts.push(`${twoDigits(thousands)} Thousand`);
  if (n) parts.push(threeDigits(n));

  let text = parts.length ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  if (remPaise) text += ` and ${twoDigits(remPaise)} Paise`;
  return `${text} Only`;
}
