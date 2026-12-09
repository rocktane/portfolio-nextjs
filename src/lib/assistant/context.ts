import type { CareerEntry } from "@/data/career";
import type { CreditLine, Project, ProjectStatus } from "@/types";

/**
 * Le document que lit l'assistant : `content/assistant.md` complété par les
 * données du site, mises en Markdown à chaque démarrage du serveur. Rien n'est
 * recopié à la main : modifier un projet ou une ligne du parcours suffit.
 */

const SITE_URL = "https://yohangouiran.com";

const STATUS: Record<ProjectStatus, string> = {
  live: "en production",
  beta: "en bêta",
  wip: "en cours de développement",
  unreleased: "non déployé",
  sunset: "archivé, plus maintenu",
};

const SECTION: Record<Project["section"], string> = {
  projets: "projet principal",
  labo: "outil ou expérimentation (labo)",
  archives: "ancien projet (archives)",
};

/** Un projet non déployé reste un chantier privé : l'assistant n'en parle pas. */
export function isPublished(project: Project): boolean {
  return project.status !== "unreleased";
}

const line = (label: string, value: string | undefined) =>
  value?.trim() ? `- ${label} : ${value.trim()}` : null;

export function projectToMarkdown(project: Project, notes?: string): string {
  return [
    `### ${project.title}`,
    project.tagline,
    "",
    project.summary,
    "",
    line("Rôle", project.role),
    line("Année", project.year),
    line("Statut", STATUS[project.status]),
    line("Catégorie", SECTION[project.section]),
    line("Stack", project.stack.join(", ")),
    line("Lien", project.href),
    line("Fiche sur le site", `${SITE_URL}/projets/${project.id}`),
    line("Précisions", notes),
  ]
    .filter((part) => part !== null)
    .join("\n");
}

export function projectsToMarkdown(
  projects: Project[],
  notes: ProjectNotes = {},
): string {
  return projects
    .filter(isPublished)
    .map((project) => projectToMarkdown(project, notes[project.id]))
    .join("\n\n");
}

/** Les valeurs « N/A » des données du parcours n'apportent rien au modèle. */
const known = (value: string) => (value === "N/A" ? "" : value);

export function careerEntryToMarkdown(entry: CareerEntry): string {
  const organization = known(entry.organization);
  return [
    `### ${entry.title}${organization ? ` — ${organization}` : ""}`,
    line("Type", entry.kind),
    line("Période", entry.period),
    line("Contrat", known(entry.contract)),
    line("Domaine", entry.domain),
    line("Diplôme", entry.diploma),
    line("Spécialité", entry.specialty),
    line("Équipe", entry.team),
    line("Contexte", entry.context),
    entry.contributions.length
      ? [
          "- Réalisations :",
          ...entry.contributions.map((c) => `  - ${c}`),
        ].join("\n")
      : null,
    line("Compétences", entry.skills.join(", ")),
    line("Lien", entry.url),
  ]
    .filter((part) => part !== null)
    .join("\n");
}

export function careerToMarkdown(career: CareerEntry[]): string {
  return career.map(careerEntryToMarkdown).join("\n\n");
}

export function creditsToMarkdown(credits: CreditLine[]): string {
  return credits.map(({ role, value }) => `- ${role} : ${value}`).join("\n");
}

/**
 * Retire du fichier écrit à la main ce qui ne doit pas atteindre le modèle :
 * commentaires HTML et lignes `TODO`. Une information en TODO est donc
 * simplement absente, et l'assistant répond qu'il ne la connaît pas.
 */
export function cleanNotes(markdown: string): string {
  return markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .filter((text) => !/^\s*(?:[-*]\s*)?TODO\b/.test(text))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Précisions réservées à l'assistant, par id de projet. */
export type ProjectNotes = Partial<Record<string, string>>;

export type AssistantSources = {
  notes: string;
  projects: Project[];
  projectNotes?: ProjectNotes;
  career: CareerEntry[];
  stack: CreditLine[];
};

export function buildAssistantDocument({
  notes,
  projects,
  projectNotes,
  career,
  stack,
}: AssistantSources): string {
  return [
    cleanNotes(notes),
    "# Stack technique",
    creditsToMarkdown(stack),
    "# Projets",
    projectsToMarkdown(projects, projectNotes),
    "# Parcours",
    careerToMarkdown(career),
  ].join("\n\n");
}
