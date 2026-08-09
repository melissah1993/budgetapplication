import type { GoalSummary, SafeToSpendObligation } from "@/types/finance";
import {
  SupabaseGoalsRepository,
  type GoalsRepository,
} from "@/server/repositories/goals-repository";
import type { AppSupabaseClient } from "@/server/supabase-client";

export class GoalsService {
  constructor(private readonly goals: GoalsRepository) {}

  static withSupabaseClient(client: AppSupabaseClient): GoalsService {
    return new GoalsService(new SupabaseGoalsRepository(client));
  }

  listActive(userId: string): Promise<GoalSummary[]> {
    return this.goals.listActiveGoals(userId);
  }

  listCommittedInHorizon(userId: string): Promise<SafeToSpendObligation[]> {
    return this.goals.listCommittedContributions(userId);
  }
}
