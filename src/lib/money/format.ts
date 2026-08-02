export function maskAccountIdentifier(identifier: string): string {
  if (identifier.length <= 4) {
    return "****";
  }
  return `****${identifier.slice(-4)}`;
}

export function formatCents(cents: bigint): string {
  const absCents = cents < 0n ? -cents : cents;
  const dollars = absCents / 100n;
  const remainder = absCents % 100n;
  const sign = cents < 0n ? "-" : "";
  return `${sign}$${dollars}.${remainder.toString().padStart(2, "0")}`;
}
