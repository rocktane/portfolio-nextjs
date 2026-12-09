/**
 * Markdown minimal des réponses de l'assistant : paragraphes, listes à puces,
 * gras et liens. Le reste reste du texte. Le résultat est une structure que le
 * widget rend en éléments React : aucun HTML venu du modèle n'est injecté.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "link"; text: string; href: string };

export type Block =
  | { type: "paragraph"; inlines: Inline[] }
  | { type: "list"; items: Inline[][] };

/** Seuls les liens web, e-mail et internes au site sont cliquables. */
export function safeHref(href: string): string | null {
  const value = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (/^\/(?!\/)/.test(value)) return value;
  return null;
}

const INLINE =
  /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|(https?:\/\/[^\s)<>]+[^\s)<>.,;:!?»"'])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

export function parseInline(text: string): Inline[] {
  const inlines: Inline[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = inlines.at(-1);
    if (last?.type === "text") last.text += value;
    else inlines.push({ type: "text", text: value });
  };
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    pushText(text.slice(index, match.index));
    const [whole, label, href, strong, url, email] = match;
    if (label !== undefined) {
      const safe = safeHref(href);
      if (safe) inlines.push({ type: "link", text: label, href: safe });
      else pushText(label);
    } else if (strong !== undefined) {
      inlines.push({ type: "strong", text: strong });
    } else if (url !== undefined) {
      inlines.push({ type: "link", text: url, href: url });
    } else if (email !== undefined) {
      inlines.push({ type: "link", text: email, href: `mailto:${email}` });
    } else {
      pushText(whole);
    }
    index = match.index + whole.length;
  }
  pushText(text.slice(index));
  return inlines;
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({
        type: "paragraph",
        inlines: parseInline(paragraph.join(" ")),
      });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (items.length) {
      blocks.push({ type: "list", items: items.map(parseInline) });
      items = [];
    }
  };

  for (const raw of text.split("\n")) {
    // Les titres n'ont pas leur place dans une bulle : on garde le texte.
    const line = raw.replace(/^\s*#{1,6}\s+/, "").trimEnd();
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (BULLET.test(line)) {
      flushParagraph();
      items.push(line.replace(BULLET, ""));
    } else if (items.length && /^\s{2,}\S/.test(raw)) {
      // Suite d'un élément de liste sur la ligne suivante.
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}
