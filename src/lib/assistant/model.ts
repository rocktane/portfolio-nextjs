import {
  gateway,
  simulateReadableStream,
  type Instructions,
  type LanguageModel,
  type streamText,
} from "ai";
import { MockLanguageModelV4 } from "ai/test";

/** Modèle par défaut quand `CHAT_MODEL` est absent. */
export const DEFAULT_CHAT_MODEL = "anthropic/claude-haiku-5.5";
/** Plafond de la réponse : trois phrases tiennent largement dedans. */
export const MAX_OUTPUT_TOKENS = 400;

type ProviderOptions = NonNullable<
  Parameters<typeof streamText>[0]["providerOptions"]
>;

export type ChatModelSetup = {
  id: string;
  model: LanguageModel;
  instructions: Instructions;
  reasoning?: "none" | "minimal" | "low";
  providerOptions?: ProviderOptions;
};

/** Étiquette visible dans les rapports de dépense de l'AI Gateway. */
const gatewayOptions = { tags: ["portfolio-assistant"] };

/**
 * Réglages propres à chaque famille de modèles :
 * - Anthropic ne met en cache que ce qu'on lui désigne : `cacheControl` sur le
 *   message système, et `effort: "low"` pour des réponses courtes et peu chères.
 * - OpenAI met le préfixe en cache tout seul ; on coupe le raisonnement,
 *   inutile pour relire un document (le Gateway n'annonce pas « minimal » pour GPT-6). Les
 *   variantes `-fast` (Luna, Terra) sont des identifiants Gateway distincts.
 */
export function chatModelSetup(id: string, text: string): ChatModelSetup {
  if (id.startsWith("anthropic/")) {
    return {
      id,
      model: gateway(id),
      instructions: {
        role: "system",
        content: text,
        providerOptions: {
          anthropic: { cacheControl: { type: "ephemeral" } },
        },
      },
      providerOptions: {
        gateway: gatewayOptions,
        anthropic: { effort: "low" },
      },
    };
  }
  if (id.startsWith("openai/")) {
    return {
      id,
      model: gateway(id),
      instructions: text,
      reasoning: "none",
      providerOptions: { gateway: gatewayOptions },
    };
  }
  return {
    id,
    model: gateway(id),
    instructions: text,
    providerOptions: { gateway: gatewayOptions },
  };
}

const hasGatewayCredentials = () =>
  Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);

/**
 * Le modèle simulé sert aux tests et au développement sans clé : `CHAT_MOCK=1`
 * le force ; hors production, il remplace aussi une clé absente. En production
 * sans clé, l'assistant est indisponible plutôt que faux.
 */
export function chatMode(): "mock" | "gateway" | "unavailable" {
  if (process.env.CHAT_MOCK === "1") return "mock";
  if (hasGatewayCredentials()) return "gateway";
  return process.env.NODE_ENV === "production" ? "unavailable" : "mock";
}

export function resolveChatModel(text: string): ChatModelSetup {
  if (chatMode() === "mock") {
    return { id: "mock", model: createMockModel(), instructions: text };
  }
  return chatModelSetup(process.env.CHAT_MODEL || DEFAULT_CHAT_MODEL, text);
}

/** Réponses du modèle simulé, choisies d'après la dernière question. */
export function mockReply(question: string): string {
  const q = question.toLowerCase();
  if (/disponible|available/.test(q)) {
    return "Je n'ai pas cette information. Le plus simple est de lui écrire : [page contact](https://yohangouiran.com/contact).";
  }
  if (/recette|code|python|météo/.test(q)) {
    return "Je ne réponds qu'aux questions sur Yohan et son travail.";
  }
  return [
    "Réponse simulée. Yohan travaille notamment sur :",
    "- [Safee](https://safee.fr), une solution de sécurité B2B",
    "- **Brower**, un brew store pour Homebrew",
    "",
    "Plus de détails sur [le site](https://yohangouiran.com/projets).",
  ].join("\n");
}

function lastUserText(prompt: { role: string; content: unknown }[]): string {
  const message = prompt.findLast((m) => m.role === "user");
  if (!message || !Array.isArray(message.content)) return "";
  return message.content
    .map((part: { type?: string; text?: string }) =>
      part.type === "text" ? (part.text ?? "") : "",
    )
    .join("");
}

function createMockModel() {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "portfolio-assistant",
    doStream: async ({ prompt }) => {
      const words = mockReply(lastUserText(prompt)).split(/(?<= )/);
      return {
        stream: simulateReadableStream({
          initialDelayInMs: 150,
          chunkDelayInMs: 25,
          chunks: [
            { type: "text-start" as const, id: "t" },
            ...words.map((delta) => ({
              type: "text-delta" as const,
              id: "t",
              delta,
            })),
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              finishReason: { unified: "stop" as const, raw: undefined },
              usage: {
                inputTokens: {
                  total: 0,
                  noCache: 0,
                  cacheRead: undefined,
                  cacheWrite: undefined,
                },
                outputTokens: {
                  total: words.length,
                  text: words.length,
                  reasoning: undefined,
                },
              },
            },
          ],
        }),
      };
    },
  });
}
