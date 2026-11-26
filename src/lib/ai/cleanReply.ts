/**
 * Some models now and then type a tool call into their prose ("<render_insight>{…}</render_insight>").
 * It did not run, so the markup is only noise: drop it, including a block still being streamed.
 */
const LEAKED =
  /<(render_insight|render_chart|render_table|suggest_actions|focus_view|tool_call|result)\b[^>]*>[\s\S]*?(<\/\1>|$)/g;

/** The same mistake without tags: a card's arguments as a bare line of JSON. */
const BARE =
  /^\{"(tone|x|y|type|title|unit|headline|figure|data|dataRef|series|columns|actions|target)":.*$/gm;

export const cleanReply = (text: string) =>
  text
    .replace(LEAKED, "")
    .replace(BARE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
