# Migration vers shadcn/ui sur la base UI SDK

Objectif : remplacer les primitives maison de `src/components/atelier/*` par des
composants shadcn/ui construits sur le UI SDK de Vercel (`@ui-sdk/core` +
`@ui-sdk/react`), sans changer le rendu. Ce document est écrit avant la
migration et mis à jour à la fin (section « Bilan »).

## Versions épinglées

| Paquet                     | Version         | Rôle                                                     |
| -------------------------- | --------------- | -------------------------------------------------------- |
| `@ui-sdk/core`             | `0.1.0-beta.24` | Comportements (focus, clavier, top layer, positionnement) |
| `@ui-sdk/react`            | `0.1.0-beta.24` | Composants React sans style                              |
| `shadcn` (CLI et CSS)      | `4.24.1`        | `shadcn init --base ui-sdk -p nova`, style `ui-sdk-nova` |
| `cn`                       | `0.5.2`         | Fusion de classes (remplace clsx + tailwind-merge)       |
| `class-variance-authority` | `0.7.1`         | Variantes des composants shadcn                          |
| `tw-animate-css`           | `1.4.0`         | Animations utilisées par les composants shadcn           |
| `lucide-react`             | `1.89.0`        | Icônes des composants shadcn                             |

UI SDK est en bêta : toutes les versions sont exactes (pas de `^`). La doc de
référence est celle livrée dans `node_modules/@ui-sdk/react/docs/` (même version
que le paquet), le skill `ui-sdk` est installé dans `.agents/skills/` (ignoré par
git).

## Tokens : stratégie de nommage

`shadcn init` écrase et réutilise des noms que le site emploie déjà avec un autre
sens. Choix retenu : **renommer les tokens du site dont le sens diffère, et
dériver toutes les variables shadcn des tokens du site** (un seul jeu de valeurs
par thème, dans `src/app/themes.css`).

| Nom             | Site (avant)                     | shadcn                      | Décision                                             |
| --------------- | -------------------------------- | --------------------------- | ---------------------------------------------------- |
| `--secondary`   | couleur de texte secondaire (59×) | fond de bouton secondaire   | site renommé `--ink-secondary`                       |
| `--accent`      | `#e6ab69`, inutilisé             | fond de survol              | site renommé `--accent-warm`                         |
| `--input`       | fond des champs                  | bordure des champs          | site renommé `--input-bg`                            |
| `--border`      | couleur de bordure               | couleur de bordure          | même sens, partagé                                   |
| `--card`        | fond de carte                    | fond de carte               | même sens, partagé                                   |
| `--ring`        | halo de focus (translucide)      | couleur d'anneau de focus   | même sens, partagé                                   |

Pourquoi renommer plutôt que préfixer les variables shadcn : les composants
shadcn générés et ceux qu'on ajoutera (chat) utilisent `bg-secondary`,
`border-input`, etc. Les garder standard évite de retoucher chaque composant
ajouté par la CLI. Les tokens du site ne sont lus que par nos CSS.

Correspondance (identique pour les deux thèmes, via `var()`) :
`--background → --paper`, `--foreground → --ink`, `--primary → --action`,
`--primary-foreground → --on-action`, `--secondary → --button-surface`,
`--muted → --surface`, `--muted-foreground → --ink-secondary`,
`--accent → --hover`, `--popover → --card`, `--destructive → --danger` (nouveau
token, reprend les deux rouges de `.danger-text`), `--input → --border-strong`,
`--chart-*` et `--sidebar-*` sur les verts du site.

Autres ajustements de l'init :

- `@custom-variant dark` suit `[data-theme="dark"]` (le site n'utilise pas `.dark`).
- La police Geist ajoutée par l'init dans `layout.tsx` est retirée ; `--font-sans`
  vaut la pile Manrope du site.
- Le bloc `.dark { … }` et les valeurs `oklch` génériques de l'init sont supprimés.

Vérifié : après l'init, les 82 captures sont identiques au pixel près.

## Inventaire de `src/components/atelier/`

### A. À remplacer par un composant shadcn

| Composant (usage)                        | Aujourd'hui                              | Cible shadcn                     |
| ---------------------------------------- | ---------------------------------------- | -------------------------------- |
| `WorkspaceDialog`                        | `<dialog>` + `showModal`, verrou de scroll, retour de focus à la main | `Dialog` |
| Menu des colonnes du kanban (`ProjectBoard`) | `<details class="workspace-menu">`     | `DropdownMenu`                   |
| Infobulle de `ProjectViewSwitch`         | `role="tooltip"` positionné à la main, minuterie | `Tooltip`               |
| `SidebarToggle`                          | `<button>`                               | `Button`                         |
| Boutons `outline-button` / `solid-button` (`ContactActions`, `ProjectBoard`, pages) | `<button>` stylés | `Button` (variantes `outline` / `default`) |

### B. À recomposer avec des composants shadcn

| Composant         | Aujourd'hui                                                        | Recomposition                                                  |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------- |
| `CommandPalette`  | `<dialog>` + combobox et listbox écrits à la main (flèches, `aria-activedescendant`) | `Dialog` + `Command` (`CommandInput`, `CommandList`, `CommandItem`, `CommandEmpty`), filtre sans accents passé à `filter` |
| `AppModal`        | `<dialog>`, verrou de scroll, animation de hauteur, fermeture animée par minuterie | `Dialog` ; l'animation de hauteur reste (propre au contenu), la fermeture animée passe par `data-ending-style` |
| `CareerPopover`   | panneau non modal positionné à la main, fermeture extérieure, Échap | `Popover` contrôlé avec `anchor` (barre d'outils ou puce de vue) |
| `ThemePicker`     | `role="radiogroup"` + flèches à la main + bouton de cycle (mobile) | `SegmentedControl` (radio, indicateur glissant) + `Button`     |
| `ProjectViewSwitch` | groupe de boutons `aria-pressed` + infobulle                     | `ToggleGroup` + `Tooltip`                                      |
| `CatalogFilters`  | groupe `aria-pressed` + indicateur mesuré à la main               | `SegmentedControl` (l'indicateur est mesuré par UI SDK)        |
| `CareerDatabase`  | onglets de vues, sélecteurs, champs                                | `Popover` (via `CareerPopover`), `Dialog` (fiche), `Button`    |
| `ProjectBoard`    | dialogues d'édition, menu de colonne, boutons                      | `Dialog`, `DropdownMenu`, `Button` (le glisser-déposer reste, voir plus bas) |

### C. Hors périmètre

`WorldMap` (d3-geo), `VisitorsChart` (SVG maison), `HomeCardArtwork`,
`HomeProjectBackground`, `RotatingWords`, `Brand`, `Icon`, `ProjectImage`,
`CvQrCode` (SVG serveur), `Weather` (illustrations et easter egg), `SocialLinks`
(liens), `GuestIdentity` (édition en place d'un nom, pas un composant shadcn).

La navigation mobile de `Shell` (bouton « Menu » qui déplie la barre latérale)
reste aussi en place : ce n'est pas une modale mais la même barre latérale qui
change de forme, avec un indicateur animé partagé entre les deux tailles. La
passer en `Sheet` dupliquerait la navigation et changerait le rendu.

### Glisser-déposer : on garde dnd-kit

- `ProjectBoard` utilise dnd-kit (`@dnd-kit/core` + `sortable`) : cartes déplacées
  entre colonnes, colonnes réordonnées, capteur clavier, annonces en français,
  sauvegarde des tableaux.
- `CvQrDrag` et `FloatingTools` n'utilisent pas dnd-kit mais un hook maison
  (`src/lib/use-floating-drag.ts`) pour déplacer librement un élément.

UI SDK propose des équivalents (`createReorder`, `createTransfer` entre listes,
`createMove` pour un déplacement libre, `bindDragPreview`, `createAutoScroll`),
mais seulement dans `@ui-sdk/core`, sous forme de comportements à assembler dans
une primitive écrite soi-même : il n'y a ni composant React ni composant shadcn
pour un kanban. Il faudrait combiner deux comportements imbriqués (cartes entre
colonnes et colonnes entre elles), réécrire l'aperçu de glissement et les
annonces, en bêta. Le gain est faible et le risque de régression élevé sur une
fonction testée. **Décision : garder dnd-kit et le hook de déplacement libre**,
et revoir la question quand UI SDK sera stable.

## Manques de la base UI SDK constatés

- Pas de `segmented-control` dans le registre shadcn alors que UI SDK en fournit
  un : écrit à la main dans `src/components/ui/segmented-control.tsx`, sur le
  modèle des autres composants.
- Le contenu des popups n'est pas un `<dialog>` mais une `div role="dialog"` dans
  le top layer : les sélecteurs `dialog[open]` et `::backdrop` du site doivent
  être adaptés (`[data-slot="dialog-content"]`).
- (Complété pendant la migration, voir « Bilan ».)

## Découpage en étapes (un commit par famille)

1. Outils de captures avant/après (`scripts/visual/`).
2. `shadcn init` (base UI SDK, preset nova), tokens, versions épinglées, doc.
3. Overlays : `Dialog` (WorkspaceDialog, AppModal, palette), `Command` (palette),
   `Popover` (CareerPopover), `DropdownMenu` (menu de colonne), `Tooltip`.
4. Contrôles : `Button`, `ToggleGroup` (vues), `SegmentedControl` (thème,
   filtres du catalogue).
5. Composants du futur chat : `message-scroller`, `message`, `bubble`,
   `input-group` ajoutés et vérifiés (compilation, thèmes), non utilisés.
6. Captures après, comparaison, corrections.

À chaque étape : `bun run typecheck`, `bun run lint`, `bun test`,
`bun run test:e2e`, test clavier des composants touchés, captures comparées.

## Préparer le chatbot

Le chatbot (AI SDK, `useChat`) sera construit dans un autre fil. Ici, seulement :
les composants shadcn `message-scroller`, `message`, `bubble` et `input-group`
sont installés, compilent et suivent les thèmes du site, sans être utilisés. Pas
de widget, pas de route API, pas de LLM. `src/data/projects.ts` et
`src/data/career.ts` gardent leur structure.
