/**
 * Précisions sur les projets, lues seulement par l'assistant du portfolio,
 * par id de projet. Jamais affichées sur le site.
 *
 * Elles vivent hors de `projects.ts`, que des composants client importent :
 * dans ce fichier, elles ne partent pas dans le JavaScript du navigateur. Seul
 * `src/lib/assistant/document.ts` (serveur) doit l'importer.
 *
 * Tout ce que lit l'assistant peut finir dans une réponse : n'écrire ici rien
 * de confidentiel, seulement ce qu'on accepte de dire à un visiteur.
 */
export const assistantNotes: Partial<Record<string, string>> = {
  // safee: "Exemple : ce que le résumé public ne dit pas.",
};
