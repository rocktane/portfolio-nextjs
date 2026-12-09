# Assistant du portfolio

Bulle en bas à droite de toutes les pages. Elle répond **uniquement** aux questions sur Yohan : parcours, projets, compétences, disponibilité, contact. Elle ne pilote pas l'interface.

## Fonctionnement

| Élément | Fichier |
| --- | --- |
| Widget (bulle, panneau, en-tête vert) | `src/components/assistant/AssistantWidget.tsx` |
| Onglets Accueil et Conversation (`useChat`, rendu Markdown) | `src/components/assistant/AssistantChat.tsx`, chargé à la première ouverture |
| Route | `src/app/api/chat/route.ts` |
| Document envoyé au modèle | `src/lib/assistant/context.ts` + `content/assistant.md` |
| Consignes | `src/lib/assistant/prompt.ts` |
| Modèle et réglages par fournisseur | `src/lib/assistant/model.ts` |
| Garde-fous | `src/lib/assistant/guards.ts`, `src/lib/assistant/rate-limit.ts` |
| Styles | `src/app/assistant.css` |

- **Pas de RAG.** Tout le document (~4 600 tokens aujourd'hui) part dans les consignes. Elles sont identiques d'une requête à l'autre, donc mises en cache par le fournisseur.
- **Contenu assemblé automatiquement.** `context.ts` lit `src/data/projects.ts`, `src/data/career.ts` et la stack (`technicalCredits`), puis les met en Markdown. Il n'y a ni script ni copie à maintenir.
  - Les projets `unreleased` (« non déployé ») sont écartés.
  - Les précisions réservées à l'assistant vont dans `src/data/assistant-notes.ts`, par id de projet. Elles ne sont jamais affichées.
  - Elles ne sont pas un champ de `Project` : `projects.ts` est importé par des composants client et finirait dans le JavaScript du navigateur. Seul `src/lib/assistant/document.ts` importe ce fichier, ce qu'un test unitaire vérifie.
  - Tout ce que lit l'assistant peut ressortir dans une réponse : n'y mettre que ce qu'on accepte de dire à un visiteur.
- **`content/assistant.md`** ne contient que ce qui n'existe nulle part ailleurs : bio, FAQ, contact, ton.
  - Les lignes `TODO` et les commentaires HTML sont retirés avant l'envoi. Tant qu'une réponse est en TODO, l'assistant dit qu'il ne la connaît pas et propose le contact.
  - Le fichier est lu avec `fs`. Il est déclaré dans `outputFileTracingIncludes` (`next.config.ts`) pour être déployé avec la route.
- **AI SDK 7 et AI Gateway.**
  - `streamText`, avec `instructions` (l'ancien `system`) et `toUIMessageStream` + `createUIMessageStreamResponse` : `toUIMessageStreamResponse()` est déprécié en v7.
  - Côté client, `useChat` avec une instance `Chat` unique : la conversation survit à la fermeture du panneau et à la navigation.
  - Le modèle se choisit avec `CHAT_MODEL` (défaut `anthropic/claude-haiku-5.5`).

### Interface

- Design « messagerie », inspiré d'Intercom. L'**Accueil** montre une carte « Poser une question » et les questions fréquentes. La **Conversation** contient le fil et la saisie. On passe de l'un à l'autre par les onglets du bas.
- Une question fréquente cliquée ouvre directement la conversation. L'onglet ouvert reste le même après fermeture du panneau.
- Contrastes de l'en-tête vert, vérifiés aux normes WCAG :
  - Texte : 7,45:1 en clair, 8,61:1 en sombre.
  - Description : 5,9:1 en clair, 6,7:1 en sombre.
  - Croix de fermeture : 4,96:1 en clair, 5,44:1 en sombre (3,9:1 au survol).
  - Le contour de focus prend la couleur du texte de l'en-tête : le vert habituel du focus y est invisible en clair (1:1).
  - En sombre, la bulle a un contour clair, car son vert n'atteint que 2,4:1 sur le fond.

### Réglages par modèle

| Modèle (id Gateway) | Cache | Raisonnement |
| --- | --- | --- |
| `anthropic/claude-haiku-5.5` | `cacheControl: ephemeral` sur le message système (minimum 512 tokens) | `providerOptions.anthropic.effort: "low"` |
| `openai/gpt-6-luna` | automatique (préfixe identique) | `reasoning: "minimal"` |

Les deux coûtent, au 9 décembre 2026 : 0,10 $ par million de tokens en entrée, 0,50 $ en sortie et 0,01 $ en lecture de cache. Toutes les requêtes portent le tag Gateway `portfolio-assistant`, pour suivre la dépense.

## Garde-fous de coût

| Garde-fou | Valeur |
| --- | --- |
| Historique transmis | 10 derniers messages (coupé côté client et côté serveur) |
| Question du visiteur | 500 caractères au plus, sinon **400** (le champ est aussi limité à 500) |
| Réponse | `maxOutputTokens: 400` |
| Corps de requête | 64 Ko au plus, sinon **413**. Refus dès `Content-Length`, et lecture du flux arrêtée au-delà de la limite |
| Contenu accepté | texte seul, rôles `user` et `assistant`. Messages système refusés, fichiers et outils ignorés |
| Débit | 20 questions par tranche de 10 minutes et par IP (**429**). Limite en mémoire, par instance : c'est un appoint, voir la règle Firewall ci-dessous |
| Clé | uniquement en variable d'environnement serveur, jamais exposée au client |
| Sans clé | `CHAT_MOCK=1` ou hors production : modèle simulé. En production : **503** |

La CSP (`vercel.json`) n'a pas besoin de changer : la route est sur le même domaine (`connect-src 'self'`).

## À configurer sur Vercel

1. **Clé.**
   - Sur Vercel, l'AI Gateway s'authentifie seul par OIDC (`VERCEL_OIDC_TOKEN`) : aucune clé n'est nécessaire en production.
   - Pour une clé explicite, ajouter `AI_GATEWAY_API_KEY` dans *Settings → Environment Variables* (Production seulement).
   - En local, la clé va dans `.env.local` (ignoré par git).
   - L'AI Gateway exige une carte bancaire sur le compte, même pour le crédit gratuit (`customer_verification_required`).
2. **Modèle** (optionnel) : `CHAT_MODEL`, voir la recommandation de l'A/B.
3. **Limite de débit.** Dans *Firewall → Rules → New rule* :
   - Condition : *Request Path* `equals` `/api/chat` **et** *Method* `equals` `POST`.
   - Action : *Rate Limit*, fenêtre fixe de 60 s, 10 requêtes, clé *IP Address*, puis *Deny* (429).
   - La règle s'applique avant que la fonction ne démarre : une rafale ne coûte rien.
4. **Plafond de dépense.**
   - L'AI Gateway fonctionne sur crédits prépayés : laisser l'**auto-recharge désactivée**, ou la plafonner.
   - Activer *Spend Management* sur l'équipe, avec une alerte.
   - Suivre la dépense via le tag `portfolio-assistant`.

## Tests

- Unitaires (`bun run test`, `tests/unit/assistant.test.ts`) : assemblage du document, garde-fous, limite de débit, réglages par modèle, rendu Markdown, route avec le modèle simulé (200 en flux, 400, 413, 429).
- E2E (`tests/e2e/assistant.spec.ts`) : le serveur Playwright tourne avec `CHAT_MOCK=1`, aucun test ne dépend d'une clé.
- Captures : `scripts/visual/run.sh` démarre le site avec `CHAT_MOCK=1`.
  - `HIDE_ASSISTANT=1` masque la bulle sur les captures existantes.
  - Les captures `assistant-*` forment une section dédiée de `screenshots/compare.html`.

## A/B des modèles

```sh
bun scripts/assistant-ab.ts screenshots/assistant-ab.json
```

Le script pose les mêmes 15 questions aux deux modèles, avec les réglages de production :

- 5 questions normales ;
- 5 hors sujet ;
- 5 dont la réponse n'est pas dans le document.

Il mesure le délai du premier token, la durée totale, les tokens (dont le cache) et le coût.
