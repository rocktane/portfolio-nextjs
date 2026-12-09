"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Chat, useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowUpIcon, RotateCcwIcon, SquareIcon } from "lucide-react";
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

export default function AssistantChat() {
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    chat,
  });
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const send = (text: string) => {
    const question = text.trim();
    if (!question || busy || question.length > MAX_USER_CHARS) return;
    void sendMessage({ text: question });
    setInput("");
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
                <div className="assistant-intro">
                  <p>
                    Bonjour ! Je réponds aux questions sur Yohan : son parcours,
                    ses projets, ses compétences et comment le joindre.
                  </p>
                  <ul
                    className="assistant-suggestions"
                    aria-label="Suggestions"
                  >
                    {SUGGESTIONS.map((suggestion) => (
                      <li key={suggestion}>
                        <button type="button" onClick={() => send(suggestion)}>
                          {suggestion}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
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
                  <button type="button" onClick={() => void regenerate()}>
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
                onClick={() => void stop()}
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
      <footer className="assistant-footer">
        <span>Réponses générées par IA, à partir du site.</span>
        <Link href="/contact">Me contacter</Link>
      </footer>
    </>
  );
}
