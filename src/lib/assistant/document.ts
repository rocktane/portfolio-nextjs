import { readFileSync } from "node:fs";
import path from "node:path";
import { assistantNotes } from "@/data/assistant-notes";
import { career } from "@/data/career";
import { projects, technicalCredits } from "@/data/projects";
import { buildAssistantDocument } from "./context";
import { buildInstructions } from "./prompt";

/** Déclaré dans `outputFileTracingIncludes` (next.config.ts) pour être déployé. */
export const NOTES_PATH = path.join(process.cwd(), "content", "assistant.md");

let cached: string | undefined;

/** Les consignes complètes, calculées une fois par instance. */
export function assistantInstructions(): string {
  cached ??= buildInstructions(
    buildAssistantDocument({
      notes: readFileSync(NOTES_PATH, "utf8"),
      projects,
      projectNotes: assistantNotes,
      career,
      stack: technicalCredits,
    }),
  );
  return cached;
}
