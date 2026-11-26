import { describe, expect, it } from "vitest";
import { cleanReply } from "@/lib/ai/cleanReply";

describe("cleanReply", () => {
  it("removes typed tool calls and keeps the prose around them", () => {
    expect(
      cleanReply(
        'Headline.\n\n<render_insight>\n{"a":1}\n</render_insight>\n\n<result type="x">...</result>\n\nCaveat.',
      ),
    ).toBe("Headline.\n\nCaveat.");
  });
  it("hides a block that is still streaming", () => {
    expect(cleanReply('Headline.\n<render_table>\n{"rows":[')).toBe("Headline.");
  });
  it("removes a card typed as bare JSON", () => {
    expect(cleanReply('Headline.\n\n{"tone":"neutral","figure":"1"}\n{"x":{"key":"group"}')).toBe(
      "Headline.",
    );
  });
  it("leaves ordinary text alone", () => {
    expect(cleanReply("Idle < 5% and load > 80%.")).toBe("Idle < 5% and load > 80%.");
  });
});
