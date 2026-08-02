/**
 * Union of docs/rules.md's and docs/financial-domain.md's recommendation
 * categories (the two docs list slightly different sets — this takes the
 * union rather than guessing which is authoritative).
 */
export type ScenarioRecommendation =
  | "safe_now"
  | "safe_within_budget"
  | "safe_with_adjustment"
  | "wait"
  | "high_risk"
  | "insufficient_data";
