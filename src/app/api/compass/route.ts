import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ServiceError } from "@/lib/service-error";
import { apiErrorResponse } from "@/lib/api-error";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { requireActiveSubscription } from "@/lib/subscription-guard";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { answerCompass, COMPASS_TOPICS, guidedTopic } from "@/lib/compass/model";
import { loadCompassContext } from "@/lib/compass/service";
import { compassTopic } from "@/lib/compass/question";
const bodySchema = z.object({ clientId: z.string().min(1).max(120), days: z.union([z.literal(7),z.literal(30)]).default(7), question: z.string().trim().min(1).max(800), previousTopic: z.enum(COMPASS_TOPICS).optional(), brief: z.boolean().default(false) }).strict();
export const maxDuration = 60;
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== oauthAppOrigin(request.url)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
    if (Number(request.headers.get("content-length") ?? 0) > 6000) return NextResponse.json({ error: "Question is too long." }, { status: 413 });
    const reader = request.body?.getReader();
    let text = "", bytes = 0;
    const decoder = new TextDecoder();
    if (reader) {
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 6000) { await reader.cancel(); throw new ServiceError("Question is too long.", 413); }
          text += decoder.decode(chunk.value, { stream: true });
        }
        text += decoder.decode();
      } finally { reader.releaseLock(); }
    }
    const parsed = bodySchema.safeParse(JSON.parse(text));
    if (!parsed.success) return NextResponse.json({ error: "Choose a client, a 7/30-day period and a question of up to 800 characters." }, { status: 400 });
    const blocked = await requireActiveSubscription(session.user.id);
    if (blocked) return blocked;
    const limited = await enforceRateLimit("compass", session.user.id, 20, 60);
    if (limited) return limited;
    const input = parsed.data;
    const context = await loadCompassContext(session.user.id, input.clientId, input.days);
    if (!input.brief && !guidedTopic(input.question, input.previousTopic)) {
      const languageLimit = await enforceRateLimit("compass-language-day", session.user.id, 30, 86400);
      if (languageLimit) return languageLimit;
    }
    // Ownership/source validation always precedes an optional provider call.
    const selection = input.brief ? { topic: "overview" as const, method: "guided" as const } : await compassTopic(input.question, input.previousTopic);
    return NextResponse.json(answerCompass(context, selection.topic, selection.method), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid question." }, { status: 400 });
    return apiErrorResponse(error, "compass:answer");
  }
}
