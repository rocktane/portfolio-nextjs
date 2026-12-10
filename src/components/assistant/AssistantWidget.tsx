"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { MessageCircleIcon, XIcon } from "lucide-react";
import { PopoverClose } from "@ui-sdk/react/popover";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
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

export default function AssistantWidget() {
  const [open, setOpen] = useState(false);
  // L'onglet survit à la fermeture du panneau, comme la conversation.
  const [view, setView] = useState<AssistantView>("home");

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
        setOpen(next);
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
          <div className="assistant-identity">
            <span className="assistant-avatar" aria-hidden="true">
              Y
            </span>
            <div>
              <PopoverTitle className="assistant-title">
                Assistant de Yohan
              </PopoverTitle>
              <PopoverDescription className="assistant-description">
                IA · répond à partir du portfolio
              </PopoverDescription>
            </div>
            <PopoverClose
              className="assistant-close"
              aria-label="Fermer l’assistant"
            >
              <XIcon aria-hidden="true" />
            </PopoverClose>
          </div>
          {view === "home" && (
            <p className="assistant-hello">
              Bonjour.
              <br />
              Une question sur Yohan&nbsp;?
            </p>
          )}
        </header>
        <AssistantChat view={view} onViewChange={setView} />
      </PopoverContent>
    </Popover>
  );
}
