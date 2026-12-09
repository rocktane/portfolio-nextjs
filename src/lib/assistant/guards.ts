import type { UIMessage } from "ai";

/** Messages d'historique transmis au modèle, question comprise. */
export const MAX_MESSAGES = 10;
/** Longueur maximale d'une question du visiteur. */
export const MAX_USER_CHARS = 500;
/** Une réponse de l'assistant est plafonnée à ~400 tokens : au-delà, l'historique
 *  a été fabriqué à la main. */
export const MAX_ASSISTANT_CHARS = 3000;
/** Corps de requête maximal, avant même de lire le JSON. */
export const MAX_BODY_BYTES = 64 * 1024;

export type ChatRequestCheck =
  | { ok: true; messages: UIMessage[] }
  | { ok: false; status: 400 | 413; error: string };

const fail = (error: string, status: 400 | 413 = 400): ChatRequestCheck => ({
  ok: false,
  status,
  error,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Le texte d'un message, seule partie transmise au modèle. */
function textOf(parts: unknown): string | null {
  if (!Array.isArray(parts)) return null;
  let text = "";
  for (const part of parts) {
    if (!isRecord(part)) return null;
    if (part.type === "text") {
      if (typeof part.text !== "string") return null;
      text += part.text;
    }
  }
  return text;
}

/**
 * Valide le corps envoyé par `useChat` et le réduit à l'essentiel : rôles
 * utilisateur et assistant, texte seul, dix derniers messages. Tout le reste
 * (fichiers, outils, messages système) est refusé ou ignoré.
 */
export function checkChatRequest(body: unknown): ChatRequestCheck {
  if (!isRecord(body) || !Array.isArray(body.messages)) {
    return fail("Requête invalide.");
  }
  const recent = body.messages.slice(-MAX_MESSAGES);
  if (recent.length === 0) return fail("Aucun message.");

  const messages: UIMessage[] = [];
  for (const [index, message] of recent.entries()) {
    if (!isRecord(message)) return fail("Message invalide.");
    const { role } = message;
    if (role !== "user" && role !== "assistant") {
      return fail("Rôle de message non autorisé.");
    }
    const text = textOf(message.parts);
    if (text === null) return fail("Message invalide.");
    const limit = role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
    if (text.length > limit) {
      return fail(
        role === "user"
          ? `Message trop long : ${MAX_USER_CHARS} caractères au plus.`
          : "Historique invalide.",
      );
    }
    if (role === "user" && !text.trim()) return fail("Message vide.");
    messages.push({
      id: typeof message.id === "string" ? message.id : `m${index}`,
      role,
      parts: [{ type: "text", text }],
    });
  }
  if (messages.at(-1)?.role !== "user") {
    return fail("Le dernier message doit venir du visiteur.");
  }
  return { ok: true, messages };
}
