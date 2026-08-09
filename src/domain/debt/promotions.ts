import type {
  PromotionalBalance,
  PromotionalBalanceWarning,
} from "@/types/finance";
import { daysBetweenIsoDates } from "@/lib/dates/utc";

export function getPromotionalBalanceWarnings(
  promotions: PromotionalBalance[],
  asOfDate: string,
  warningDays = 30,
): PromotionalBalanceWarning[] {
  return promotions
    .map((promotion) => {
      const daysUntilExpiration = daysBetweenIsoDates(
        asOfDate,
        promotion.expiresOn,
      );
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
