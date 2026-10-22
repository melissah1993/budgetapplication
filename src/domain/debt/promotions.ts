import type {
  PromotionalBalance,
  PromotionalBalanceWarning,
} from "@/types/finance";
import { daysBetweenIsoDates } from "@/lib/dates/utc";

/**
 * Days before expiration at which a deferred-interest balance is flagged.
 * The flag stays up between marks. `rules.md` Promotional financing #3.
 */
export const PROMO_WARNING_DAYS = [90, 60, 30, 14, 7] as const;

const OUTER_WINDOW_DAYS = PROMO_WARNING_DAYS[0];

function thresholdDays(daysUntilExpiration: number): number {
  const reached = [...PROMO_WARNING_DAYS]
    .reverse()
    .find((days) => daysUntilExpiration <= days);
  return reached ?? PROMO_WARNING_DAYS[PROMO_WARNING_DAYS.length - 1];
}

function severity(
  daysUntilExpiration: number,
): PromotionalBalanceWarning["severity"] {
  if (daysUntilExpiration <= 7) return "critical";
  if (daysUntilExpiration <= 30) return "warning";
  return "info";
}

export function getPromotionalBalanceWarnings(
  promotions: PromotionalBalance[],
  asOfDate: string,
): PromotionalBalanceWarning[] {
  return promotions
    .flatMap((promotion) => {
      if (!promotion.isDeferredInterest || promotion.balanceCents <= 0n) {
        return [];
      }
      const daysUntilExpiration = daysBetweenIsoDates(
        asOfDate,
        promotion.expiresOn,
      );
      if (daysUntilExpiration > OUTER_WINDOW_DAYS) return [];
      return [
        {
          ...promotion,
          daysUntilExpiration,
          thresholdDays: thresholdDays(daysUntilExpiration),
          severity: severity(daysUntilExpiration),
        },
      ];
    })
    .sort((a, b) => a.daysUntilExpiration - b.daysUntilExpiration);
}
