import { generateText } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { aiConfigured, chatModel, cheapModel } from "@/lib/ai/model";
import { NotFound, runChat } from "@/lib/ai/runChat";
import { analyticsCtx } from "@/lib/analytics/server";
import { can } from "@/lib/auth/permissions";
import { getContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getReadonlyDb } from "@/lib/db/readonly";
import { rateLimit } from "@/lib/rateLimit";

// Analytical answers have taken over two minutes with the default model.
export const maxDuration = 300;

// Only the new text is accepted. History is read from the database, never from the client.
const body = z.object({
  threadId: z.uuid(),
  text: z.string().trim().min(1).max(4000),
  path: z.string().max(300).optional(),
});

const fail = (status: number, message: string) => new NextResponse(message, { status });

export async function POST(request: Request) {
  const app = await getContext();
  if (!app || !can(app.role, "chat:use")) return fail(401, "Not signed in.");
  if (!aiConfigured())
    return fail(503, "The analyst is not switched on yet: an admin needs to add NVIDIA_API_KEY.");
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "That message could not be read.");
  if (!(await rateLimit(`chat:${app.userId}`, 30, 600)))
    return fail(429, "You have sent a lot of messages. Try again in a few minutes.");
  // The public demo account is shared, so cap its total spend as well.
  if (!(await rateLimit(`chat-org-day:${app.orgId}`, Number(process.env.AI_DAILY_LIMIT || 300), 86_400))) {
    return fail(429, "This organisation has reached today's message limit.");
  }

  try {
    return await runChat({
      base: {
        ...analyticsCtx(app),
        userId: app.userId,
        role: app.role,
        tone: app.org.aiTone,
        db: getDb(),
        readonly: getReadonlyDb(),
      },
      orgName: app.org.name,
      userName: app.userName,
      ...parsed.data,
      model: chatModel(),
      title: async (first) => {
        const { text } = await generateText({
          model: cheapModel(),
          maxOutputTokens: 1000,
          prompt: `Write a title of at most six words for a conversation that starts with the message below. Reply with the title only.\n\n<message>${first.slice(0, 500)}</message>`,
        });
        return text.trim().replace(/^"|"$/g, "");
      },
    });
  } catch (error) {
    if (error instanceof NotFound) return fail(404, error.message);
    console.error(error);
    return fail(500, "Something went wrong.");
  }
}
