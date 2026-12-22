export function cleanName(name) {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

export function splitNames(text) {
  return text
    .split(/[,\n]+/)
    .map(cleanName)
    .filter(Boolean);
}

export function nameKey(name) {
  return cleanName(name).toLowerCase();
}
