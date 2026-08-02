import type {
  PromotionalBalance,
  PromotionalBalanceWarning,
} from "@/types/finance";

function daysBetween(fromIsoDate: string, toIsoDate: string): number {
  const from = new Date(`${fromIsoDate}T00:00:00.000Z`);
  const to = new Date(`${toIsoDate}T00:00:00.000Z`);
  return Math.floor((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

export function getPromotionalBalanceWarnings(
  promotions: PromotionalBalance[],
  asOfDate: string,
  warningDays = 30,
): PromotionalBalanceWarning[] {
  return promotions
    .map((promotion) => {
      const daysUntilExpiration = daysBetween(asOfDate, promotion.expiresOn);
      let severity: PromotionalBalanceWarning["severity"] = "info";

      if (daysUntilExpiration <= 7) {
        severity = "critical";
      } else if (daysUntilExpiration <= warningDays) {
        severity = "warning";
      }

      return {
        ...promotion,
        daysUntilExpiration,
        severity,
      };
    })
    .filter(
      (promotion) =>
        promotion.daysUntilExpiration <= warningDays &&
        promotion.isDeferredInterest,
    )
    .sort((a, b) => a.daysUntilExpiration - b.daysUntilExpiration);
}
