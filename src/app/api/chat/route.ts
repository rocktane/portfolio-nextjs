import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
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
import { triage, triageModel, TRIAGE_REPLIES } from "@/lib/assistant/triage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** 20 questions par tranche de 10 minutes et par IP, sur une même instance. */
const rateLimit = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

const jsonError = (error: string, status: number, headers?: HeadersInit) =>
  Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );

/**
 * Lit le corps sans jamais en garder plus que `limit` octets : refus dès
 * l'en-tête Content-Length s'il est trop grand, sinon arrêt de la lecture dès
 * que le flux dépasse la limite (corps envoyé par morceaux, en-tête mensonger).
 */
async function readCapped(
  request: Request,
  limit: number,
): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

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

  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) return jsonError("Requête trop volumineuse.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("Requête invalide.", 400);
  }
  const check = checkChatRequest(body);
  if (!check.ok) return jsonError(check.error, check.status);

  // Tri par Jev : une question hors sujet reçoit une réponse toute faite.
  const decisionModel = triageModel();
  if (decisionModel) {
    const verdict = await triage(check.messages, {
      model: decisionModel,
      signal: request.signal,
    });
    if (verdict.action === "refuse") {
      return cannedReply(TRIAGE_REPLIES[verdict.reason]);
    }
  }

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

/** Réponse écrite à l'avance, au même format que celle du modèle. */
function cannedReply(text: string) {
  const id = generateId();
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
      },
    }),
  });
}
