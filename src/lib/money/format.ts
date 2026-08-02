export function maskAccountIdentifier(identifier: string): string {
  if (identifier.length <= 4) {
    return "****";
  }
  return `****${identifier.slice(-4)}`;
}

export function formatCents(cents: number): string {
  const dollars = Math.floor(Math.abs(cents) / 100);
  const remainder = Math.abs(cents) % 100;
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${dollars}.${remainder.toString().padStart(2, "0")}`;
}
