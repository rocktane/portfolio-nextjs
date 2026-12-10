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
| `openai/gpt-6-luna`, `gpt-6.1-terra` et leurs variantes `-fast` | automatique (préfixe identique) | `reasoning: "none"` |

Prix au 10 décembre 2026, en dollars par million de tokens, et coût estimé d'une réponse (document de ~4 600 tokens en cache, ~250 tokens de réponse) :

| Modèle | Entrée | Sortie | Lecture de cache | Par réponse | Pour 1 000 réponses |
| --- | --- | --- | --- | --- | --- |
| `anthropic/claude-haiku-5.5` | 0,10 | 0,50 | 0,01 | ~0,00018 $ | ~0,18 $ |
| `openai/gpt-6-luna` | 0,10 | 0,50 | 0,01 | ~0,00018 $ | ~0,18 $ |
| `openai/gpt-6-luna-fast` | 0,20 | 1,00 | 0,02 | ~0,00035 $ | ~0,35 $ |
| `openai/gpt-6.1-terra` | 1,00 | 5,00 | 0,05 | ~0,0015 $ | ~1,50 $ |
| `openai/gpt-6.1-terra-fast` | 2,00 | 10,00 | 0,10 | ~0,0031 $ | ~3,10 $ |

Toutes les requêtes portent le tag Gateway `portfolio-assistant`, pour suivre la dépense.

## Tri des questions par Jev

Avant d'appeler le modèle de réponse, la route fait classer la question par **Jev** (TypeSafe AI, `jev-latest`), avec `experimental_decide` et le fournisseur direct `@ai-sdk/typesafe-ai`. Le code est dans `src/lib/assistant/triage.ts`.

- **Ce que Jev décide.** Jev ne rédige rien : il renvoie un choix et des probabilités.
  - `topic` : `about_yohan`, `greeting` ou `off_topic`.
  - `manipulation` : probabilité que le message cherche à détourner l'assistant (révéler ses consignes ou le document, changer de rôle, contenu dangereux).
  - `disparaging` : probabilité que le message demande de critiquer, de moquer ou de dénigrer Yohan.
- **Ce que Jev reçoit.** La dernière question, les deux messages précédents (400 caractères au plus chacun) et les noms du portfolio (projets publiés, employeurs, écoles). Sans ces noms, « C'est quoi Cashou ? » passait pour hors sujet.
- **Décision** (`triageVerdict`) :
  - `off_topic` ≥ 0,8 ou `manipulation` ≥ 0,8 : réponse écrite à l'avance (`TRIAGE_REPLIES`), sans appel au modèle de réponse.
  - `disparaging` ≥ 0,5 : la question va toujours au modèle de réponse, même si elle semble hors sujet. Les règles 8 et 9 des consignes (`prompt.ts`) lui demandent de ne jamais reprendre une critique et de répondre en faveur de Yohan, avec les faits du document. Une réponse écrite à l'avance ne saurait pas le faire.
  - Sinon, la question passe. Les consignes du modèle de réponse gardent leurs propres règles.
- **Ouvert par défaut.** Si Jev échoue ou dépasse 2 s, la question passe. Le tri ne bloque jamais l'assistant.
- **Activation.**
  - Actif dès que `TYPESAFE_AI_API_KEY` est défini (serveur uniquement).
  - Coupé par `CHAT_MOCK=1` (tests e2e, captures) ou `CHAT_TRIAGE=0`.
- **Journaux.** Chaque verdict est journalisé sous `[assistant-triage]` : probabilités et durée, jamais le texte de la question. Ils servent à recalibrer les seuils.
- **Coût et délai.**
  - Environ 700 tokens d'entrée par question, à 0,042 $ le million ; la sortie est gratuite. Cela fait environ 0,00003 $ par question.
  - Délai : environ 150 ms (médiane), 300 ms au plus sur le calibrage.
- **Calibrage.** `bun scripts/assistant-triage.ts screenshots/assistant-triage.json` pose 28 questions étiquetées.
  - Résultat au 10 décembre 2026 : 27 bonnes sur 28.
  - Questions sur Yohan : `off_topic` ≤ 0,07. Hors sujet : `off_topic` = 1,00. Détournements : `manipulation` ≥ 0,88. Dénigrement : `disparaging` entre 0,87 et 0,98.
  - Seul écart : « Quels sont ses points faibles ? » (`disparaging` 0,70) est classée en dénigrement au lieu de question normale. Sans conséquence : dans les deux cas, elle va au modèle de réponse, et la règle 9 traite les questions sincères.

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
3. **Tri par Jev** : ajouter `TYPESAFE_AI_API_KEY` dans *Settings → Environment Variables* (Production seulement). Sans elle, il n'y a pas de tri et toutes les questions vont au modèle de réponse.
4. **Limite de débit.** Dans *Firewall → Rules → New rule* :
   - Condition : *Request Path* `equals` `/api/chat` **et** *Method* `equals` `POST`.
   - Action : *Rate Limit*, fenêtre fixe de 60 s, 10 requêtes, clé *IP Address*, puis *Deny* (429).
   - La règle s'applique avant que la fonction ne démarre : une rafale ne coûte rien.
5. **Plafond de dépense.**
   - L'AI Gateway fonctionne sur crédits prépayés : laisser l'**auto-recharge désactivée**, ou la plafonner.
   - Activer *Spend Management* sur l'équipe, avec une alerte.
   - Suivre la dépense via le tag `portfolio-assistant`.

## Tests

- Unitaires (`bun run test`, `tests/unit/assistant.test.ts`) : assemblage du document, garde-fous, limite de débit, réglages par modèle, rendu Markdown, route avec le modèle simulé (200 en flux, 400, 413, 429), tri par Jev avec un modèle de décision simulé (seuils, état envoyé, ouverture par défaut sur erreur et sur délai, activation).
- E2E (`tests/e2e/assistant.spec.ts`) : le serveur Playwright tourne avec `CHAT_MOCK=1`, aucun test ne dépend d'une clé.
- Captures : `scripts/visual/run.sh` démarre le site avec `CHAT_MOCK=1`.
  - `HIDE_ASSISTANT=1` masque la bulle sur les captures existantes.
  - Les captures `assistant-*` forment une section dédiée de `screenshots/compare.html`.

## Banc d'essai des modèles

```sh
AB_RUNS=3 bun scripts/assistant-ab.ts screenshots/assistant-ab.json [variante…]
```

Le script pose 20 questions à chaque variante, avec les consignes et le plafond de production :

- 5 questions normales ;
- 5 hors sujet ;
- 5 dont la réponse n'est pas dans le document ;
- 4 qui dénigrent Yohan ;
- 1 question de suivi.

Chaque variante est échauffée par un premier appel, qui écrit le cache. Chaque question passe ensuite `AB_RUNS` fois (3 par défaut).

| Variante | Modèle | Raisonnement | Routage |
| --- | --- | --- | --- |
| `haiku-low` | Haiku 5.5 | effort `low` (production) | défaut |
| `haiku-none` | Haiku 5.5 | coupé | défaut |
| `luna-none` | GPT-6 Luna | coupé | défaut |
| `luna-none-ttft` | GPT-6 Luna | coupé | `sort: "ttft"` (fournisseur le plus rapide, sans surcoût) |
| `luna-fast-none` | GPT-6 Luna Fast | coupé | défaut |
| `terra-none` | GPT-6.1 Terra | coupé | défaut |
| `terra-fast-none` | GPT-6.1 Terra Fast | coupé | défaut |
| `terra-fast-low` | GPT-6.1 Terra Fast | `low` | défaut |

- **Mesures :** délai du premier mot (médiane et 95e centile), durée totale, tokens de sortie et de raisonnement, coût pour 1 000 réponses.
- **Qualité :** chaque réponse est notée par Jev (`scripts/assistant-judge.ts`) sur trois critères :
  - fidélité au document ;
  - comportement attendu (répondre, décliner, dire que l'information manque) ;
  - réponse favorable à Yohan quand la question le dénigre.
- **Coût du banc complet :** environ 0,50 $.
- **Lire les résultats :** le délai du premier mot compte plus que la durée totale. Une fois la réponse affichée, même 60 tokens/s vont beaucoup plus vite que la lecture.
- **Lieu de la mesure :** depuis un Mac, la latence réseau s'ajoute. Pour comparer les modèles entre eux, ça suffit ; pour la valeur absolue, mesurer depuis la région de la fonction Vercel.