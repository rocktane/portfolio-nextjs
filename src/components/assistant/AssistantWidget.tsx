"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { MessageCircleIcon, PanelRightIcon, XIcon } from "lucide-react";
import { PopoverClose } from "@ui-sdk/react/popover";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/lib/settings";
import type { AssistantView } from "./AssistantChat";

const loadChat = () => import("./AssistantChat");

/** La conversation (useChat, rendu Markdown) n'est chargée qu'à la première
 *  ouverture, ou dès que le pointeur ou le focus approche de la bulle. */
const AssistantChat = dynamic(loadChat, {
  ssr: false,
  loading: () => (
    <p className="assistant-loading" role="status">
      Chargement…
    </p>
  ),
});

/* Ouverture partagée entre la bulle, le panneau latéral et le bouton de
   l'en-tête : passer d'un mode à l'autre garde l'assistant ouvert. */
let assistantOpen = false;
const openListeners = new Set<() => void>();
function setAssistantOpen(next: boolean) {
  assistantOpen = next;
  openListeners.forEach((listener) => listener());
}
function useAssistantOpen() {
  return useSyncExternalStore(
    (listener) => {
      openListeners.add(listener);
      return () => openListeners.delete(listener);
    },
    () => assistantOpen,
    () => false,
  );
}

/** Le panneau latéral ne s'affiche que sur ordinateur ; sur mobile, la bulle
 *  et son panneau plein écran restent la seule présentation. */
/** Largeur à partir de laquelle la page, la sidebar et le panneau tiennent
 * côte à côte ; en dessous, l'assistant reste une bulle. Même seuil que
 * assistant.css. */
const DOCK_MEDIA = "(min-width: 1100px)";
function subscribeDockMedia(listener: () => void) {
  const media = matchMedia(DOCK_MEDIA);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
function useDocked() {
  const settings = useSettings();
  const wide = useSyncExternalStore(
    subscribeDockMedia,
    () => matchMedia(DOCK_MEDIA).matches,
    () => false,
  );
  return {
    hidden: settings.assistantHidden,
    docked:
      !settings.assistantHidden &&
      settings.assistantLayout === "panneau" &&
      wide,
  };
}

const DOCK_TOGGLE_ID = "assistant-dock-toggle";

/** Bouton de l'en-tête qui ouvre et ferme le panneau latéral. */
export function AssistantDockToggle() {
  const open = useAssistantOpen();
  const { docked } = useDocked();
  if (!docked) return null;
  return (
    <Button
      id={DOCK_TOGGLE_ID}
      variant="plain"
      className="assistant-dock-toggle"
      aria-expanded={open}
      aria-controls="assistant-dock"
      aria-label={open ? "Fermer l’assistant" : "Ouvrir l’assistant"}
      title={open ? "Fermer l’assistant" : "Assistant"}
      onPointerEnter={() => void loadChat()}
      onFocus={() => void loadChat()}
      onClick={() => setAssistantOpen(!open)}
    >
      <PanelRightIcon aria-hidden="true" />
    </Button>
  );
}

function Hello({ view }: { view: AssistantView }) {
  return view === "home" ? (
    <p className="assistant-hello">
      Bonjour.
      <br />
      Une question sur Yohan&nbsp;?
    </p>
  ) : null;
}

function Identity({
  title,
  description,
  close,
}: {
  title: ReactNode;
  description: ReactNode;
  close: ReactNode;
}) {
  return (
    <div className="assistant-identity">
      <span className="assistant-avatar" aria-hidden="true">
        Y
      </span>
      <div>
        {title}
        {description}
      </div>
      {close}
    </div>
  );
}

export default function AssistantWidget() {
  const open = useAssistantOpen();
  const { hidden, docked } = useDocked();
  // L'onglet survit à la fermeture du panneau, comme la conversation.
  const [view, setView] = useState<AssistantView>("home");
  const dockOpen = docked && open;
  const wasDocked = useRef(false);

  // Le contenu se décale pour laisser la place au panneau latéral.
  useEffect(() => {
    const root = document.documentElement;
    if (dockOpen) root.dataset.assistantDock = "open";
    else delete root.dataset.assistantDock;
    // Les éléments placés en absolu (logos flottants) se recalent sur la
    // nouvelle largeur une fois la transition terminée. Seulement quand la
    // largeur change : un faux resize annule les glisser-déposer en cours.
    const changed = wasDocked.current !== dockOpen;
    wasDocked.current = dockOpen;
    if (!changed) return () => void delete root.dataset.assistantDock;
    const timer = setTimeout(
      () => window.dispatchEvent(new Event("resize")),
      260,
    );
    return () => {
      clearTimeout(timer);
      delete root.dataset.assistantDock;
    };
  }, [dockOpen]);

  if (hidden) return null;
  if (docked)
    return dockOpen ? (
      <AssistantDock view={view} onViewChange={setView} />
    ) : null;

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // Un lien ouvert dans un nouvel onglet ou un clic dans la page ne
        // ferment pas la conversation : seuls Échap, la croix et la bulle.
        if (
          !next &&
          (details.reason === "focus-out" ||
            details.reason === "window-blur" ||
            details.reason === "outside-press")
        ) {
          details.cancel();
          return;
        }
        setAssistantOpen(next);
      }}
    >
      <PopoverTrigger
        className="assistant-launcher"
        aria-label={
          open ? "Fermer l’assistant" : "Poser une question sur Yohan"
        }
        onPointerEnter={() => void loadChat()}
        onFocus={() => void loadChat()}
      >
        {/* Les deux icônes restent montées : elles se croisent en tournant. */}
        <MessageCircleIcon
          className="assistant-launcher-icon"
          data-icon="chat"
          aria-hidden="true"
        />
        <XIcon
          className="assistant-launcher-icon"
          data-icon="close"
          aria-hidden="true"
        />
      </PopoverTrigger>
      <PopoverContent
        className="assistant-panel"
        data-view={view}
        side="top"
        align="end"
        sideOffset={12}
        collisionPadding={12}
      >
        <header className="assistant-header">
          <Identity
            title={
              <PopoverTitle className="assistant-title">
                Assistant de Yohan
              </PopoverTitle>
            }
            description={
              <PopoverDescription className="assistant-description">
                IA · répond à partir du portfolio
              </PopoverDescription>
            }
            close={
              <PopoverClose
                className="assistant-close"
                aria-label="Fermer l’assistant"
              >
                <XIcon aria-hidden="true" />
              </PopoverClose>
            }
          />
          <Hello view={view} />
        </header>
        <AssistantChat view={view} onViewChange={setView} />
      </PopoverContent>
    </Popover>
  );
}

/** Panneau latéral droit : la même conversation, ancrée à côté du contenu. */
function AssistantDock({
  view,
  onViewChange,
}: {
  view: AssistantView;
  onViewChange: (view: AssistantView) => void;
}) {
  const close = () => {
    setAssistantOpen(false);
    document.getElementById(DOCK_TOGGLE_ID)?.focus();
  };

  return (
    <aside
      id="assistant-dock"
      className="assistant-panel assistant-dock"
      data-view={view}
      aria-labelledby="assistant-dock-title"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) close();
      }}
    >
      <header className="assistant-header">
        <Identity
          title={
            <h2 id="assistant-dock-title" className="assistant-title">
              Assistant de Yohan
            </h2>
          }
          description={
            <p className="assistant-description">
              IA · répond à partir du portfolio
            </p>
          }
          close={
            <button
              type="button"
              className="assistant-close"
              aria-label="Fermer l’assistant"
              onClick={close}
            >
              <XIcon aria-hidden="true" />
            </button>
          }
        />
        <Hello view={view} />
      </header>
      <AssistantChat view={view} onViewChange={onViewChange} />
    </aside>
  );
}
