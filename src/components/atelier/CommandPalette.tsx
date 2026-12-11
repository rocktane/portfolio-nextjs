"use client";
import { useEffect, useState } from "react";
import { guardNavigation } from "@/lib/navigation-guard";
import { useRouter } from "next/navigation";
import { projects } from "@/data/projects";
import { normalizeSearch } from "@/lib/atelier";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import Icon from "./Icon";
const pages = [
  ["Accueil", "/"],
  ["Projets", "/projets"],
  ["À essayer", "/a-essayer"],
  ["Favoris", "/favoris"],
  ["Le labo", "/labo"],
  ["Parcours", "/parcours"],
  ["Archives", "/archives"],
  ["Statistiques", "/statistiques"],
  ["Contact", "/contact"],
];
const entries = [
  ...pages.map(([label, href]) => ({
    label,
    href,
    detail: "Page",
    terms: label,
  })),
  ...projects.map((p) => ({
    label: p.title,
    href: `/projets/${p.id}`,
    detail: p.stack.join(", "),
    terms: [p.title, p.tagline, ...p.stack].join(" "),
  })),
  {
    label: "Ouvrir le CV",
    href: "/CV.pdf",
    detail: "PDF",
    terms: "cv curriculum vitae recruteur",
    external: true,
  },
  {
    label: "Copier l’e-mail",
    href: "",
    detail: "dev@yohangouiran.com",
    terms: "mail email contact copier",
    copy: true,
  },
];
const matches = (terms: string, query: string) =>
  normalizeSearch(terms).includes(normalizeSearch(query));

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();
  function show(next: boolean) {
    if (next) {
      setQuery("");
      setMessage("");
    }
    setOpen(next);
  }
  useEffect(() => {
    // ⌘K et Ctrl+K sur toutes les plateformes, comme avant la migration.
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setOpen((value) => {
          if (!value) {
            setQuery("");
            setMessage("");
          }
          return !value;
        });
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  async function choose(entry: (typeof entries)[number]) {
    if ("copy" in entry && entry.copy) {
      try {
        await navigator.clipboard.writeText("dev@yohangouiran.com");
        setMessage("Adresse copiée.");
      } catch {
        setMessage("Copie indisponible. Adresse : dev@yohangouiran.com");
      }
      return;
    }
    setOpen(false);
    if ("external" in entry && entry.external)
      window.open(entry.href, "_blank", "noopener,noreferrer");
    else if (!guardNavigation(entry.href)) router.push(entry.href);
  }
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger
        className="command-trigger"
        aria-label="Rechercher dans le portfolio"
        aria-keyshortcuts="Meta+K Control+K"
      >
        <Icon name="search" />
        <span>Rechercher</span>
        <kbd>⌘K</kbd>
      </DialogTrigger>
      <DialogContent
        className="command-dialog"
        initialFocus='[data-slot="command-input"]'
        onKeyDownCapture={(event) => {
          // Échap ferme la palette même quand la recherche contient du texte.
          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <div className="command-heading">
          <DialogTitle>Rechercher</DialogTitle>
          <DialogClose aria-label="Fermer la recherche">Échap</DialogClose>
        </div>
        <Command
          query={query}
          onQueryChange={(next) => {
            setQuery(next);
            setMessage("");
          }}
          filter={(item, text) => matches(item.keywords?.join(" ") ?? "", text)}
          onAction={(value) => {
            const entry = entries.find((e) => e.label === value);
            if (entry) return choose(entry);
          }}
        >
          <label className="command-search">
            <Icon name="search" />
            {/* UI SDK impose type="text" ; render garde le champ de recherche natif. */}
            <CommandInput
              render={<input type="search" />}
              aria-label="Rechercher une page, un projet ou une technologie"
              placeholder="Page, projet, technologie…"
            />
          </label>
          <CommandList className="command-results" aria-label="Résultats">
            {entries.map((entry) => (
              <CommandItem
                key={entry.label}
                value={entry.label}
                label={entry.label}
                keywords={[entry.terms]}
              >
                <span>
                  {entry.label}
                  <small>{entry.detail}</small>
                </span>
                <Icon name="arrow" />
              </CommandItem>
            ))}
          </CommandList>
          <CommandEmpty className="command-empty">Aucun résultat.</CommandEmpty>
        </Command>
        <p className="command-feedback" role="status">
          {message}
        </p>
      </DialogContent>
    </Dialog>
  );
}
