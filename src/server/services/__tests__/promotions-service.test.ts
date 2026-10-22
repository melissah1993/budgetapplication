import { describe, expect, it } from "vitest";
import {
  PromotionDebtError,
  PromotionsService,
} from "@/server/services/promotions-service";
import type {
  PromotionWrite,
  PromotionsRepository,
} from "@/server/repositories/debt-promotions-repository";

describe("PromotionsService", () => {
  it("rejects a debt the user does not have and does not save", async () => {
    let saved = false;
    const promotions: PromotionsRepository = {
      listPromotions: async () => [],
      savePromotion: async () => {
        saved = true;
      },
    };
    const service = new PromotionsService(promotions, {
      listDebts: async () => [],
    });

    await expect(
      service.save("user", {
        id: null,
        debtId: "11111111-1111-4111-8111-111111111111",
        balanceCents: 30_000n,
        expiresOn: "2026-12-06",
        isDeferredInterest: true,
      }),
    ).rejects.toBeInstanceOf(PromotionDebtError);
    expect(saved).toBe(false);
  });

  it("saves a promotional balance on the user's debt", async () => {
    let saved: PromotionWrite | null = null;
    const promotions: PromotionsRepository = {
      listPromotions: async () => [],
      savePromotion: async (_userId, input) => {
        saved = input;
      },
    };
    const service = new PromotionsService(promotions, {
      listDebts: async () => [{ id: "11111111-1111-4111-8111-111111111111" }],
    });

    await service.save("user", {
      id: null,
      debtId: "11111111-1111-4111-8111-111111111111",
      balanceCents: 30_000n,
      expiresOn: "2026-12-06",
      isDeferredInterest: true,
    });

    expect(saved).toEqual({
      id: null,
      debtId: "11111111-1111-4111-8111-111111111111",
      balanceCents: 30_000n,
      expiresOn: "2026-12-06",
      isDeferredInterest: true,
    });
  });
});
