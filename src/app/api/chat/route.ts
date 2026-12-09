import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import { assistantInstructions } from "@/lib/assistant/document";
import { checkChatRequest, MAX_BODY_BYTES } from "@/lib/assistant/guards";
import {
  chatMode,
  MAX_OUTPUT_TOKENS,
  resolveChatModel,
} from "@/lib/assistant/model";
import { clientIp, createRateLimiter } from "@/lib/assistant/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** 20 questions par tranche de 10 minutes et par IP, sur une même instance. */
const rateLimit = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

const jsonError = (error: string, status: number, headers?: HeadersInit) =>
  Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );

export async function POST(request: Request) {
  const { allowed, retryAfterSeconds } = rateLimit(clientIp(request.headers));
  if (!allowed) {
    return jsonError("Trop de questions, réessayez dans un moment.", 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }
  if (chatMode() === "unavailable") {
    return jsonError("L'assistant est indisponible pour le moment.", 503);
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return jsonError("Requête trop volumineuse.", 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("Requête invalide.", 400);
  }
  const check = checkChatRequest(body);
  if (!check.ok) return jsonError(check.error, check.status);

  const setup = resolveChatModel(assistantInstructions());
  const result = streamText({
    model: setup.model,
    instructions: setup.instructions,
    messages: await convertToModelMessages(check.messages),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    reasoning: setup.reasoning,
    providerOptions: setup.providerOptions,
    abortSignal: request.signal,
    maxRetries: 1,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: () => "L'assistant n'a pas pu répondre. Réessayez plus tard.",
    }),
  });
}
