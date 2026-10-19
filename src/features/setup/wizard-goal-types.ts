import type { GoalType } from "@/types/finance";

/** The goal types the setup wizard offers (its own, friendlier set). */
export type WizardGoalType =
  | "emergency_fund"
  | "debt_payoff"
  | "savings"
  | "future_purchase"
  | "travel"
  | "home_project"
  | "retirement"
  | "custom";

/**
 * Wizard goal type → the canonical `goal_type` stored in the database. Lives
 * in features so the server (SetupService) can use it without importing a
 * component module.
 */
export const WIZARD_GOAL_TYPE_TO_CANONICAL: Record<WizardGoalType, GoalType> = {
  emergency_fund: "emergency_fund",
  debt_payoff: "debt_payoff",
  savings: "sinking_fund",
  future_purchase: "future_purchase",
  travel: "travel",
  home_project: "home_maintenance",
  retirement: "retirement",
  custom: "custom",
};
