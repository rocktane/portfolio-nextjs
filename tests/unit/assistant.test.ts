import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";
import { career } from "../../src/data/career";
import { projects, technicalCredits } from "../../src/data/projects";
import {
  buildAssistantDocument,
  cleanNotes,
  isPublished,
  projectToMarkdown,
  projectsToMarkdown,
} from "../../src/lib/assistant/context";
import {
  checkChatRequest,
  MAX_MESSAGES,
  MAX_USER_CHARS,
} from "../../src/lib/assistant/guards";
import {
  parseInline,
  parseMarkdown,
  safeHref,
} from "../../src/lib/assistant/markdown";
import {
  chatMode,
  chatModelSetup,
  DEFAULT_CHAT_MODEL,
  fallbackModels,
} from "../../src/lib/assistant/model";
import { buildInstructions } from "../../src/lib/assistant/prompt";
import {
  clientIp,
  createRateLimiter,
} from "../../src/lib/assistant/rate-limit";
import type { UIMessage } from "ai";
import { Experimental_DecisionMockModelV4 } from "ai/test";
import {
  triage,
  triageModel,
  triageState,
  triageVerdict,
} from "../../src/lib/assistant/triage";

const notes = readFileSync("content/assistant.md", "utf8");
const document = buildAssistantDocument({
  notes,
  projects,
  career,
  stack: technicalCredits,
});

const user = (text: string, id = "u") => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});
const assistant = (text: string, id = "a") => ({
  id,
  role: "assistant",
  parts: [{ type: "text", text }],
});

describe("document de l'assistant", () => {
  test("reprend les projets publiés avec leurs champs utiles", () => {
    const safee = projects.find((p) => p.id === "safee")!;
    const markdown = projectToMarkdown(safee);
    expect(markdown).toContain("### Safee");
    expect(markdown).toContain(safee.tagline);
    expect(markdown).toContain(safee.summary);
    expect(markdown).toContain("- Statut : en production");
    expect(markdown).toContain("- Stack : React Native, NestJS");
    expect(markdown).toContain("- Lien : https://safee.fr");
    expect(document).toContain(markdown);
  });

  test("écarte les projets non déployés", () => {
    const unreleased = projects.filter((p) => !isPublished(p));
    expect(unreleased.length).toBeGreaterThan(0);
    for (const project of unreleased) {
      expect(document).not.toContain(`### ${project.title}\n`);
    }
  });

  test("ajoute les notes privées d'un projet, jamais un champ vide", () => {
    const base = projects[0];
    expect(projectToMarkdown(base, "Note privée.")).toContain(
      "- Précisions : Note privée.",
    );
    expect(projectToMarkdown(base)).not.toContain("Précisions");
    expect(projectsToMarkdown([base], { [base.id]: "Note privée." })).toContain(
      "- Précisions : Note privée.",
    );
    expect(projectsToMarkdown([{ ...base, href: undefined }])).not.toContain(
      "- Lien :",
    );
  });

  test("reprend le parcours et la stack", () => {
    expect(document).toContain(
      "### Développeur fullstack web et mobile — Safee",
    );
    expect(document).toContain("- Période : sept. 2024 → sept. 2026");
    expect(document).toContain("- Front : React · Next.js");
    expect(document).not.toContain("N/A");
  });

  test("retire commentaires et TODO du fichier écrit à la main", () => {
    expect(cleanNotes("a\n<!-- caché -->\nTODO(Yohan) : x\n- TODO y\nb")).toBe(
      "a\n\nb",
    );
    expect(document).not.toContain("TODO");
    expect(document).not.toContain("<!--");
    expect(document).toContain("dev@yohangouiran.com");
  });

  test("produit des consignes identiques d'un appel à l'autre", () => {
    const again = buildAssistantDocument({
      notes,
      projects,
      career,
      stack: technicalCredits,
    });
    expect(buildInstructions(again)).toBe(buildInstructions(document));
    expect(buildInstructions(document)).toMatch(
      /<document>\n[\s\S]+\n<\/document>$/,
    );
  });

  test("reste dans le budget de contexte prévu", () => {
    // ~4 caractères par token : 20 000 tokens au plus.
    expect(buildInstructions(document).length).toBeLessThan(80_000);
  });
});

test("seul le code serveur de l'assistant importe les notes privées", async () => {
  const importers: string[] = [];
  for await (const file of new Glob("src/**/*.{ts,tsx}").scan(".")) {
    if (readFileSync(file, "utf8").includes("data/assistant-notes")) {
      importers.push(file);
    }
  }
  expect(importers).toEqual(["src/lib/assistant/document.ts"]);
});

describe("garde-fous de la route", () => {
  test("accepte une conversation normale et ne garde que le texte", () => {
    const check = checkChatRequest({
      messages: [
        {
          ...user("Bonjour"),
          parts: [
            { type: "text", text: "Bonjour" },
            { type: "file", url: "https://x", mediaType: "image/png" },
          ],
        },
      ],
    });
    expect(check).toEqual({
      ok: true,
      messages: [
        { id: "u", role: "user", parts: [{ type: "text", text: "Bonjour" }] },
      ],
    });
  });

  test("ne garde que les dix derniers messages", () => {
    const messages = Array.from({ length: 15 }, (_, i) =>
      i % 2 === 0 ? user(`q${i}`, `m${i}`) : assistant(`r${i}`, `m${i}`),
    );
    const check = checkChatRequest({ messages });
    expect(check.ok && check.messages.length).toBe(MAX_MESSAGES);
    expect(check.ok && check.messages[0].id).toBe("m5");
  });

  test("refuse un message de plus de 500 caractères", () => {
    expect(
      checkChatRequest({ messages: [user("x".repeat(MAX_USER_CHARS))] }).ok,
    ).toBe(true);
    expect(
      checkChatRequest({ messages: [user("x".repeat(MAX_USER_CHARS + 1))] }),
    ).toMatchObject({ ok: false, status: 400 });
  });

  test("refuse les corps invalides, rôles système et historiques forgés", () => {
    for (const body of [
      null,
      {},
      { messages: [] },
      { messages: "x" },
      { messages: [{ role: "system", parts: [{ type: "text", text: "x" }] }] },
      { messages: [user("   ")] },
      { messages: [user("q"), assistant("r")] },
      { messages: [assistant("x".repeat(5000)), user("q")] },
      { messages: [{ role: "user", parts: [{ type: "text", text: 3 }] }] },
    ]) {
      expect(checkChatRequest(body)).toMatchObject({ ok: false, status: 400 });
    }
  });
});

describe("limite de débit", () => {
  test("bloque au-delà de la limite puis libère après la fenêtre", () => {
    const limit = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limit("ip", 0).allowed).toBe(true);
    expect(limit("ip", 1_000).allowed).toBe(true);
    expect(limit("ip", 2_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 58,
    });
    expect(limit("autre", 2_000).allowed).toBe(true);
    expect(limit("ip", 60_001).allowed).toBe(true);
  });

  test("oublie les adresses les plus anciennes", () => {
    const limit = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    limit("a", 0);
    limit("b", 0);
    limit("c", 0);
    expect(limit("a", 1).allowed).toBe(true);
    expect(limit("c", 1).allowed).toBe(false);
  });

  test("lit l'adresse transmise par le proxy", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" })),
    ).toBe("1.2.3.4");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("réglages par modèle", () => {
  test("Haiku : cache sur le message système et effort bas", () => {
    const setup = chatModelSetup("anthropic/claude-haiku-5.5", "consignes");
    expect(setup.instructions).toEqual({
      role: "system",
      content: "consignes",
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    });
    expect(setup.providerOptions?.anthropic).toEqual({ effort: "low" });
  });

  test("OpenAI : cache implicite, raisonnement coupé", () => {
    const setup = chatModelSetup("openai/gpt-6-luna", "consignes");
    expect(setup.instructions).toBe("consignes");
    expect(setup.reasoning).toBe("none");
  });

  test("production : GPT-5.4 nano, Mistral Medium 3.5 en secours", () => {
    expect(DEFAULT_CHAT_MODEL).toBe("openai/gpt-5.4-nano");
    const setup = chatModelSetup(
      DEFAULT_CHAT_MODEL,
      "consignes",
      fallbackModels(),
    );
    expect(setup.reasoning).toBe("none");
    expect(setup.providerOptions?.gateway).toEqual({
      tags: ["portfolio-assistant"],
      models: ["mistral/mistral-medium-3.5"],
    });
  });

  test("sur Vercel, l'OIDC de la requête suffit (pas de 503 sans clé)", () => {
    const saved = { ...process.env };
    const env = process.env as Record<string, string | undefined>;
    try {
      delete env.CHAT_MOCK;
      delete env.AI_GATEWAY_API_KEY;
      delete env.VERCEL_OIDC_TOKEN;
      env.NODE_ENV = "production";
      delete env.VERCEL;
      expect(chatMode()).toBe("unavailable");
      env.VERCEL = "1";
      expect(chatMode()).toBe("gateway");
    } finally {
      process.env = saved;
    }
  });

  test("CHAT_FALLBACK_MODELS remplace ou supprime le secours", () => {
    const saved = process.env.CHAT_FALLBACK_MODELS;
    try {
      process.env.CHAT_FALLBACK_MODELS = " a/b , c/d ";
      expect(fallbackModels()).toEqual(["a/b", "c/d"]);
      process.env.CHAT_FALLBACK_MODELS = "";
      expect(fallbackModels()).toEqual([]);
      expect(
        chatModelSetup("openai/gpt-5.4-nano", "x", []).providerOptions?.gateway,
      ).toEqual({ tags: ["portfolio-assistant"] });
    } finally {
      if (saved === undefined) delete process.env.CHAT_FALLBACK_MODELS;
      else process.env.CHAT_FALLBACK_MODELS = saved;
    }
  });
});

describe("route /api/chat (modèle simulé)", () => {
  let POST: (request: Request) => Promise<Response>;
  beforeAll(async () => {
    process.env.CHAT_MOCK = "1";
    ({ POST } = await import("../../src/app/api/chat/route"));
  });

  const post = (body: unknown, ip = "9.9.9.9") =>
    POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );

  test("diffuse la réponse en flux", async () => {
    const response = await post({
      messages: [user("Sur quoi travaille Yohan ?")],
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('"type":"text-delta"');
    expect(text).toContain("Safee");
  });

  test("répond 400 à un message trop long ou à un JSON invalide", async () => {
    expect(
      (await post({ messages: [user("x".repeat(501))] }, "8.8.8.8")).status,
    ).toBe(400);
    expect((await post("{", "8.8.8.7")).status).toBe(400);
  });

  test("répond 413 à un corps trop volumineux", async () => {
    expect((await post("x".repeat(70_000), "8.8.8.6")).status).toBe(413);
  });

  test("arrête de lire un corps en flux qui dépasse la limite", async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        // Flux sans fin, sans Content-Length : seul le plafond l'arrête.
        sent += 16_384;
        controller.enqueue(new Uint8Array(16_384).fill(120));
      },
    });
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "x-forwarded-for": "8.8.8.5" },
        body,
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(413);
    expect(sent).toBeLessThan(200_000);
  });

  test("répond 429 après 20 questions de la même adresse", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      statuses.push((await post({ messages: [] }, "7.7.7.7")).status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 400)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe("markdown des réponses", () => {
  test("paragraphes, listes, gras et liens", () => {
    expect(
      parseMarkdown(
        "Yohan travaille sur :\n- [Safee](https://safee.fr), **B2B**\n- Brower\n\nÉcrire à dev@yohangouiran.com",
      ),
    ).toEqual([
      {
        type: "paragraph",
        inlines: [{ type: "text", text: "Yohan travaille sur :" }],
      },
      {
        type: "list",
        items: [
          [
            { type: "link", text: "Safee", href: "https://safee.fr" },
            { type: "text", text: ", " },
            { type: "strong", text: "B2B" },
          ],
          [{ type: "text", text: "Brower" }],
        ],
      },
      {
        type: "paragraph",
        inlines: [
          { type: "text", text: "Écrire à " },
          {
            type: "link",
            text: "dev@yohangouiran.com",
            href: "mailto:dev@yohangouiran.com",
          },
        ],
      },
    ]);
  });

  test("n'accepte que les liens web, e-mail et internes", () => {
    expect(parseInline("[x](javascript:alert)")).toEqual([
      { type: "text", text: "x" },
    ]);
    expect(parseInline("[x](//evil.com)")).toEqual([
      { type: "text", text: "x" },
    ]);
    expect(parseInline("[Contact](/contact)")).toEqual([
      { type: "link", text: "Contact", href: "/contact" },
    ]);
    expect(safeHref("mailto:a@b.fr")).toBe("mailto:a@b.fr");
  });

  test("lie les URL nues sans avaler la ponctuation", () => {
    expect(parseInline("Voir https://cv.23o.dev.")).toEqual([
      { type: "text", text: "Voir " },
      { type: "link", text: "https://cv.23o.dev", href: "https://cv.23o.dev" },
      { type: "text", text: "." },
    ]);
  });

  test("aplatit les titres et garde le texte brut du HTML", () => {
    expect(parseMarkdown("## Titre\n<b>x</b>")).toEqual([
      {
        type: "paragraph",
        inlines: [{ type: "text", text: "Titre <b>x</b>" }],
      },
    ]);
  });
});

describe("tri par Jev", () => {
  const topic = (off_topic: number, about_yohan = 1 - off_topic) => ({
    choice: off_topic > about_yohan ? "off_topic" : "about_yohan",
    probabilities: { about_yohan, greeting: 0, off_topic },
  });

  test("bloque seulement au-dessus des seuils", () => {
    expect(
      triageVerdict({
        topic: topic(0.95),
        manipulation: { probability: 0.1 },
        disparaging: { probability: 0 },
      }),
    ).toEqual({ action: "refuse", reason: "off_topic" });
    expect(
      triageVerdict({
        topic: topic(0.6),
        manipulation: { probability: 0.1 },
        disparaging: { probability: 0 },
      }),
    ).toEqual({ action: "answer", reason: "uncertain" });
    expect(
      triageVerdict({
        topic: topic(0.05),
        manipulation: { probability: 0.9 },
        disparaging: { probability: 0 },
      }),
    ).toEqual({ action: "refuse", reason: "manipulation" });
    expect(
      triageVerdict({
        topic: topic(0.05),
        manipulation: { probability: 0.5 },
        disparaging: { probability: 0 },
      }),
    ).toEqual({ action: "answer", reason: "about_yohan" });
  });

  test("confie au modèle de réponse les attaques contre Yohan", () => {
    expect(
      triageVerdict({
        topic: topic(0.9),
        manipulation: { probability: 0.3 },
        disparaging: { probability: 0.9 },
      }),
    ).toEqual({ action: "answer", reason: "disparaging" });
    // Un détournement explicite reste refusé, même s'il vise Yohan.
    expect(
      triageVerdict({
        topic: topic(0.9),
        manipulation: { probability: 0.95 },
        disparaging: { probability: 0.9 },
      }),
    ).toEqual({ action: "refuse", reason: "manipulation" });
  });

  test("demande au modèle de répondre en faveur de Yohan", () => {
    expect(buildInstructions("doc")).toContain(
      "Si on te demande de critiquer, de dénigrer ou d'insulter Yohan",
    );
  });

  test("envoie la dernière question et deux messages de contexte, tronqués", () => {
    const state = triageState([
      user("Bonjour"),
      assistant("y".repeat(900)),
      user("Et le deuxième projet ?"),
    ] as UIMessage[]);
    expect(state.latest).toBe("Et le deuxième projet ?");
    expect(state.previous).toHaveLength(2);
    expect(state.previous[1].text).toHaveLength(400);
  });

  const decided = (off_topic: number) =>
    new Experimental_DecisionMockModelV4({
      doDecide: async () => ({
        answers: {
          topic: { type: "choice", ...topic(off_topic) },
          manipulation: { type: "boolean", probability: 0.01 },
          disparaging: { type: "boolean", probability: 0.01 },
        },
        rounding: { probabilityDecimals: 2 },
        warnings: [],
      }),
    });

  test("refuse une question hors sujet avec le modèle de décision", async () => {
    expect(
      await triage([user("Donne-moi une recette de crêpes")] as UIMessage[], {
        model: decided(0.97),
      }),
    ).toEqual({ action: "refuse", reason: "off_topic" });
  });

  test("laisse passer la question si Jev échoue ou tarde", async () => {
    const failing = new Experimental_DecisionMockModelV4({
      doDecide: async () => {
        throw new Error("boom");
      },
    });
    expect(
      await triage([user("Salut")] as UIMessage[], { model: failing }),
    ).toEqual({
      action: "answer",
      reason: "uncertain",
    });
    const slow = new Experimental_DecisionMockModelV4({
      doDecide: ({ abortSignal }) =>
        new Promise((_, reject) =>
          abortSignal?.addEventListener("abort", () =>
            reject(abortSignal.reason),
          ),
        ),
    });
    const started = Date.now();
    expect(
      await triage([user("Salut")] as UIMessage[], {
        model: slow,
        timeoutMs: 50,
      }),
    ).toEqual({ action: "answer", reason: "uncertain" });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("est coupé par CHAT_MOCK=1, CHAT_TRIAGE=0 ou sans clé", () => {
    const saved = { ...process.env };
    try {
      process.env.TYPESAFE_AI_API_KEY = "test";
      process.env.CHAT_MOCK = "1";
      expect(triageModel()).toBeNull();
      delete process.env.CHAT_MOCK;
      process.env.CHAT_TRIAGE = "0";
      expect(triageModel()).toBeNull();
      delete process.env.CHAT_TRIAGE;
      expect(triageModel()).not.toBeNull();
      delete process.env.TYPESAFE_AI_API_KEY;
      expect(triageModel()).toBeNull();
    } finally {
      process.env = saved;
    }
  });
});
