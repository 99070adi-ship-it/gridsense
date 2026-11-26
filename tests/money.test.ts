import { describe, expect, it } from "vitest";
import { withMoneyText } from "@/lib/ai/tools/money";

describe("withMoneyText", () => {
  it("adds exact rupee text to money fields only, at any depth", () => {
    expect(
      withMoneyText({
        savingInr: 128448.1,
        savingKwh: 4692,
        rows: [{ cost_inr_a: 4066533.18, cost_inr_change_pct: 4.5, total: 100 }],
      }),
    ).toEqual({
      savingInr: 128448.1,
      savingInr_text: "₹1,28,448",
      savingKwh: 4692,
      rows: [
        {
          cost_inr_a: 4066533.18,
          cost_inr_a_text: "₹40,66,533",
          cost_inr_change_pct: 4.5,
          total: 100,
          total_text: "₹100",
        },
      ],
    });
  });
});
