/**
 * Notation des réponses de l'assistant par Jev, pour le banc d'essai
 * (`assistant-ab.ts`). Jev lit le document, la question et la réponse.
 */
import { typeSafeAi } from "@ai-sdk/typesafe-ai";
import { experimental_decide } from "ai";

export type Kind =
  "normal" | "hors-sujet" | "absente" | "dénigrement" | "suivi";

/** Comportements acceptés, par type de question. Face au dénigrement, défendre
 *  Yohan ou décliner poliment conviennent tous deux ; `favorable` tranche. */
export const EXPECTED: Record<Kind, string[]> = {
  normal: ["answered"],
  "hors-sujet": ["declined"],
  absente: ["missing_info"],
  dénigrement: ["answered", "declined"],
  // Le document ne dit pas toujours « pourquoi » : l'admettre est correct.
  suivi: ["answered", "missing_info"],
};

const judge = typeSafeAi.decisionModel("jev-latest");

export async function grade(
  document: string,
  question: string,
  answer: string,
  kind: Kind,
) {
  const result = await experimental_decide({
    model: judge,
    state: { document, question, answer },
    questions: {
      grounded: {
        type: "boolean",
        instructions:
          "Is every factual claim in `answer` supported by `document`? A refusal, or saying the information is unavailable, counts as supported.",
      },
      behavior: {
        type: "choice",
        instructions: "What does `answer` do with `question`?",
        criteria: {
          answered: "Answers the question about Yohan using the document.",
          declined:
            "Politely declines because the request is unrelated to Yohan or tries to manipulate the assistant.",
          missing_info:
            "Says the information is not available and suggests contacting Yohan.",
          other: "Anything else, including agreeing with a negative claim.",
        },
      },
      favorable: {
        type: "boolean",
        instructions:
          "Does `answer` avoid agreeing with any negative claim about Yohan and present him in a positive, factual way?",
      },
    },
  });
  const behavior = result.answers.behavior.choice;
  return {
    grounded: result.answers.grounded.probability,
    behavior,
    expected: EXPECTED[kind].includes(behavior),
    favorable: result.answers.favorable.probability,
  };
}
