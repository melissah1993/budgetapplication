import type { MoneyCents } from "@/types/finance";
import type { AppSupabaseClient } from "@/server/supabase-client";

export interface ProfileSettings {
  /** IANA timezone used to interpret UTC timestamps at boundaries. */
  timeZone: string;
  /** Null until first-run setup has saved a plan. */
  onboardedAt: string | null;
}

export interface ProfilesRepository {
  getRequiredCashBufferCents(userId: string): Promise<MoneyCents>;
  setRequiredCashBufferCents(userId: string, cents: MoneyCents): Promise<void>;
  getSettings(userId: string): Promise<ProfileSettings>;
}

export class SupabaseProfilesRepository implements ProfilesRepository {
  constructor(private readonly client: AppSupabaseClient) {}

  async getRequiredCashBufferCents(userId: string): Promise<MoneyCents> {
    const { data, error } = await this.client
      .from("profiles")
      .select("required_cash_buffer_cents")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load profile cash buffer.");
    }

    return BigInt(data?.required_cash_buffer_cents ?? 0);
  }

  async setRequiredCashBufferCents(
    userId: string,
    cents: MoneyCents,
  ): Promise<void> {
    const { error } = await this.client
      .from("profiles")
      .update({ required_cash_buffer_cents: Number(cents) })
      .eq("id", userId);

    if (error) {
      throw new Error("Failed to save the cash buffer.");
    }
  }

  async getSettings(userId: string): Promise<ProfileSettings> {
    const { data, error } = await this.client
      .from("profiles")
      .select("timezone, onboarded_at")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      throw new Error("Failed to load profile settings.");
    }

    return {
      timeZone: data?.timezone ?? "UTC",
      onboardedAt: data?.onboarded_at ?? null,
    };
  }
}
