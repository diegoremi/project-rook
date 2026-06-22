export function hexStringToNumber(hex: string): number {
  const normalized = hex.startsWith('#') ? hex.slice(1) : hex;
  return parseInt(normalized, 16);
}
