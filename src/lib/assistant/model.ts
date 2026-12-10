import {
  gateway,
  simulateReadableStream,
  type Instructions,
  type LanguageModel,
  type streamText,
} from "ai";
import { MockLanguageModelV4 } from "ai/test";

/**
 * Modèle par défaut quand `CHAT_MODEL` est absent. Choisi au banc d'essai du
 * 10 décembre 2026 parmi les modèles des crédits gratuits du Gateway
 * (docs/ASSISTANT.md) : aussi juste que les meilleurs, sous la seconde avant
 * le premier mot, 0,33 $ pour 1 000 réponses.
 */
export const DEFAULT_CHAT_MODEL = "openai/gpt-5.4-nano";
/**
 * Secours, essayés dans l'ordre quand le modèle principal échoue, notamment à
 * cause de la limite des crédits gratuits (5 requêtes par minute et par
 * modèle). Un autre fournisseur a son propre quota. `CHAT_FALLBACK_MODELS`
 * (liste séparée par des virgules, vide pour aucun) les remplace.
 */
export const DEFAULT_FALLBACK_MODELS = ["mistral/mistral-medium-3.5"];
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

export function fallbackModels(): string[] {
  const configured = process.env.CHAT_FALLBACK_MODELS;
  if (configured === undefined) return DEFAULT_FALLBACK_MODELS;
  return configured
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/** Étiquette visible dans les rapports de dépense de l'AI Gateway, et secours. */
function gatewayOptions(fallbacks: string[]) {
  return {
    tags: ["portfolio-assistant"],
    ...(fallbacks.length ? { models: fallbacks } : {}),
  };
}

/**
 * Réglages propres à chaque famille de modèles :
 * - Anthropic ne met en cache que ce qu'on lui désigne : `cacheControl` sur le
 *   message système, et `effort: "low"` pour des réponses courtes et peu chères.
 * - OpenAI met le préfixe en cache tout seul ; on coupe le raisonnement,
 *   inutile pour relire un document. GPT-5.4 et GPT-6 acceptent « none » ;
 *   GPT-5 mini et nano demandent « minimal » (voir le banc d'essai).
 * - Le réglage de raisonnement s'applique aussi au secours : Mistral Medium 3.5
 *   accepte « none ».
 */
export function chatModelSetup(
  id: string,
  text: string,
  fallbacks: string[] = [],
): ChatModelSetup {
  const gateway_ = gatewayOptions(fallbacks);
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
        gateway: gateway_,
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
      providerOptions: { gateway: gateway_ },
    };
  }
  return {
    id,
    model: gateway(id),
    instructions: text,
    providerOptions: { gateway: gateway_ },
  };
}

/**
 * Sur Vercel, le jeton OIDC n'est pas une variable d'environnement : il arrive
 * avec chaque requête (en-tête `x-vercel-oidc-token`), et le Gateway le lit
 * seul. `VERCEL=1` suffit donc à dire que des identifiants existent.
 */
const hasGatewayCredentials = () =>
  Boolean(
    process.env.AI_GATEWAY_API_KEY ||
    process.env.VERCEL_OIDC_TOKEN ||
    process.env.VERCEL === "1",
  );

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
  return chatModelSetup(
    process.env.CHAT_MODEL || DEFAULT_CHAT_MODEL,
    text,
    fallbackModels(),
  );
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
