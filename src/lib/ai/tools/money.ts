/**
 * The model misplaces digits when it formats rupees itself (a tool's 128448.1 once became "₹12,84,448"),
 * so every money value it reads comes with the exact text to quote.
 */
import { format } from "@/lib/format";

const MONEY = /inr|cost|charge|revenue|adjustment|^total$/i;
const NOT_MONEY = /pct|percent|_text$/i;

export function withMoneyText(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withMoneyText);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]) =>
      typeof v === "number" && MONEY.test(key) && !NOT_MONEY.test(key)
        ? [
            [key, v],
            [`${key}_text`, format(v, "inr")],
          ]
        : [[key, withMoneyText(v)]],
    ),
  );
}
