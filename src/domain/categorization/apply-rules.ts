import type {
  CategorizationRule,
  CategorizationSuggestion,
  TransactionType,
} from "@/types/finance";

function matches(rule: CategorizationRule, description: string): boolean {
  const haystack = description.toLowerCase();
  const pattern = rule.matchPattern;

  switch (rule.matchType) {
    case "exact":
      return haystack === pattern.toLowerCase();
    case "regex":
      try {
        return new RegExp(pattern, "i").test(description);
      } catch {
        return false;
      }
    case "contains":
    default:
      return haystack.includes(pattern.toLowerCase());
  }
}

/**
 * Deterministic, priority-ordered categorization. Highest priority wins.
 * No AI. Rules are user-scoped before being passed here.
 */
export function applyCategorizationRules(
  description: string,
  rules: CategorizationRule[],
): CategorizationSuggestion {
  const active = [...rules]
    .filter((rule) => rule.isActive)
    .sort((a, b) => b.priority - a.priority);

  for (const rule of active) {
    if (!matches(rule, description)) continue;
    return {
      transactionType: (rule.transactionType ?? undefined) as
        | TransactionType
        | undefined,
      bucketId: rule.bucketId ?? undefined,
      merchantId: rule.merchantId ?? undefined,
      matchedRuleId: rule.id,
    };
  }

  return {};
}

export function suggestTransactionTypeFromDirection(
  direction: string,
): TransactionType {
  const normalized = direction.toLowerCase();
  if (normalized === "credit") return "income";
  if (normalized.includes("transfer")) return "transfer_out";
  return "purchase";
}
