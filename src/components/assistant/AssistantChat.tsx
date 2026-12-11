"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Chat, useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  ArrowUpIcon,
  ChevronRightIcon,
  HouseIcon,
  MessageCircleIcon,
  RotateCcwIcon,
  SquareIcon,
} from "lucide-react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { MAX_MESSAGES, MAX_USER_CHARS } from "@/lib/assistant/guards";
import { parseMarkdown, type Inline } from "@/lib/assistant/markdown";

export const SUGGESTIONS = [
  "Sur quoi travaille Yohan ?",
  "Est-il disponible ?",
  "Quelle est sa stack ?",
];

/** Une seule conversation par visite : elle survit à la fermeture du panneau
 *  et aux changements de page. */
const chat = new Chat<UIMessage>({
  transport: new DefaultChatTransport({
    api: "/api/chat",
    prepareSendMessagesRequest: ({ messages }) => ({
      body: { messages: messages.slice(-MAX_MESSAGES) },
    }),
  }),
});

function textOf(message: UIMessage): string {
  return message.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}

/** Le message d'erreur renvoyé par la route, ou une formule générique. */
function errorText(error: Error): string {
  try {
    const parsed: unknown = JSON.parse(error.message);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "error" in parsed &&
      typeof parsed.error === "string"
    ) {
      return parsed.error;
    }
  } catch {}
  return "L’assistant n’a pas pu répondre. Réessayez dans un instant.";
}

function renderInline(inlines: Inline[]): ReactNode {
  return inlines.map((inline, index) => {
    if (inline.type === "strong")
      return <strong key={index}>{inline.text}</strong>;
    if (inline.type === "link") {
      return inline.href.startsWith("/") ? (
        <Link key={index} href={inline.href}>
          {inline.text}
        </Link>
      ) : (
        <a
          key={index}
          href={inline.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {inline.text}
        </a>
      );
    }
    return <Fragment key={index}>{inline.text}</Fragment>;
  });
}

function Markdown({ text }: { text: string }) {
  return parseMarkdown(text).map((block, index) =>
    block.type === "list" ? (
      <ul key={index}>
        {block.items.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>
    ) : (
      <p key={index}>{renderInline(block.inlines)}</p>
    ),
  );
}

export type AssistantView = "home" | "chat";

export default function AssistantChat({
  view,
  onViewChange,
}: {
  view: AssistantView;
  onViewChange: (view: AssistantView) => void;
}) {
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    chat,
  });
  const busy = status === "submitted" || status === "streaming";

  const send = (text: string) => {
    const question = text.trim();
    if (!question || busy || question.length > MAX_USER_CHARS) return false;
    void sendMessage({ text: question });
    onViewChange("chat");
    return true;
  };

  return (
    <Tabs
      className="assistant-tabs"
      value={view}
      onValueChange={(value) => {
        if (value === "home" || value === "chat") onViewChange(value);
      }}
    >
      <TabsContent value="home" className="assistant-view">
        <AssistantHome
          onAsk={() => onViewChange("chat")}
          onSuggestion={send}
          started={messages.length > 0}
          active={view === "home"}
        />
      </TabsContent>
      <TabsContent value="chat" className="assistant-view">
        <Conversation
          messages={messages}
          status={status}
          error={error}
          busy={busy}
          onSend={send}
          onStop={() => void stop()}
          onRetry={() => void regenerate()}
          active={view === "chat"}
        />
      </TabsContent>
      <TabsList className="assistant-nav" aria-label="Sections de l’assistant">
        <TabsTrigger value="home">
          <HouseIcon aria-hidden="true" />
          Accueil
        </TabsTrigger>
        <TabsTrigger value="chat">
          <MessageCircleIcon aria-hidden="true" />
          Conversation
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

/** Accueil façon messagerie : une carte pour écrire, les questions fréquentes. */
function AssistantHome({
  onAsk,
  onSuggestion,
  started,
  active,
}: {
  onAsk: () => void;
  onSuggestion: (text: string) => boolean;
  started: boolean;
  active: boolean;
}) {
  const askRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (active) askRef.current?.focus({ preventScroll: true });
  }, [active]);

  return (
    <div className="assistant-home">
      <button
        ref={askRef}
        type="button"
        className="assistant-card assistant-ask"
        onClick={onAsk}
      >
        <span className="assistant-ask-text">
          <strong>
            {started ? "Reprendre la conversation" : "Poser une question"}
          </strong>
          <span>Réponse en quelques secondes</span>
        </span>
        <span className="assistant-ask-icon" aria-hidden="true">
          <ArrowUpIcon />
        </span>
      </button>
      <div className="assistant-card assistant-faq">
        <h3 className="assistant-faq-title" id="assistant-faq-title">
          Questions fréquentes
        </h3>
        <ul aria-labelledby="assistant-faq-title">
          {SUGGESTIONS.map((suggestion) => (
            <li key={suggestion}>
              <button type="button" onClick={() => onSuggestion(suggestion)}>
                {suggestion}
                <ChevronRightIcon aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="assistant-home-note">
        Réponses générées par IA, à partir du site.{" "}
        <Link href="/contact">Me contacter</Link>
      </p>
    </div>
  );
}

/** Question en cours de saisie, partagée par la bulle et le panneau. */
let unsentInput = "";

function Conversation({
  messages,
  status,
  error,
  busy,
  onSend,
  onStop,
  onRetry,
  active,
}: {
  messages: UIMessage[];
  status: ReturnType<typeof useChat>["status"];
  error: Error | undefined;
  busy: boolean;
  onSend: (text: string) => boolean;
  onStop: () => void;
  onRetry: () => void;
  active: boolean;
}) {
  // La saisie survit au passage du panneau latéral à la bulle (fenêtre
  // rétrécie), qui remonte ce composant.
  const [input, setInputState] = useState(() => unsentInput);
  const setInput = (text: string) => {
    unsentInput = text;
    setInputState(text);
  };
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Le focus suit l'onglet : la saisie dès qu'on arrive sur la conversation.
  useEffect(() => {
    if (active) inputRef.current?.focus({ preventScroll: true });
  }, [active]);

  const send = (text: string) => {
    if (onSend(text)) setInput("");
    inputRef.current?.focus();
  };

  const last = messages.at(-1);
  const waiting =
    status === "submitted" ||
    (status === "streaming" && last?.role === "assistant" && !textOf(last));

  return (
    <>
      <MessageScrollerProvider>
        <MessageScroller className="assistant-scroller">
          <MessageScrollerViewport aria-label="Conversation avec l’assistant">
            <MessageScrollerContent className="assistant-messages">
              {messages.length === 0 && (
                <p className="assistant-intro">
                  Bonjour ! Je réponds aux questions sur Yohan : son parcours,
                  ses projets, ses compétences et comment le joindre.
                </p>
              )}
              {messages.map((message) => {
                const text = textOf(message);
                if (!text) return null;
                const mine = message.role === "user";
                return (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={mine}
                  >
                    <Message align={mine ? "end" : "start"}>
                      <MessageContent>
                        <Bubble
                          align={mine ? "end" : "start"}
                          variant={mine ? "default" : "muted"}
                          className="assistant-bubble"
                          data-role={message.role}
                        >
                          <BubbleContent>
                            {mine ? <p>{text}</p> : <Markdown text={text} />}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                );
              })}
              {waiting && (
                <div className="assistant-typing" role="status">
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                  <span aria-hidden="true" />
                  <span className="sr-only">L’assistant écrit…</span>
                </div>
              )}
              {error && (
                <div className="assistant-error" role="alert">
                  <p>{errorText(error)}</p>
                  <button type="button" onClick={onRetry}>
                    <RotateCcwIcon aria-hidden="true" />
                    Réessayer
                  </button>
                </div>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton aria-label="Aller au dernier message" />
        </MessageScroller>
      </MessageScrollerProvider>
      <form
        className="assistant-form"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <InputGroup className="assistant-input">
          <InputGroupTextarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                send(input);
              }
            }}
            maxLength={MAX_USER_CHARS}
            rows={1}
            placeholder="Posez votre question…"
            aria-label="Votre question"
            aria-describedby="assistant-counter"
          />
          <InputGroupAddon align="inline-end">
            {busy ? (
              <InputGroupButton
                type="button"
                size="icon-xs"
                variant="ghost"
                className="assistant-send"
                aria-label="Arrêter la réponse"
                onClick={onStop}
              >
                <SquareIcon aria-hidden="true" />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                size="icon-xs"
                variant="ghost"
                className="assistant-send"
                aria-label="Envoyer"
                disabled={!input.trim()}
              >
                <ArrowUpIcon aria-hidden="true" />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
        <p
          id="assistant-counter"
          className="assistant-counter"
          data-near={input.length > MAX_USER_CHARS - 50 || undefined}
        >
          {input.length}/{MAX_USER_CHARS}
        </p>
      </form>
    </>
  );
}
