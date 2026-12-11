"use client";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import {
  accents,
  assistantLayouts,
  homeIconStyles,
  avatarColors,
  BASE_RADIUS_PX,
  clearLocalData,
  customAccent,
  discardDraft,
  draftDefaults,
  editSettings,
  editTheme,
  hasDraft,
  isDefault,
  MAX_RADIUS_SCALE,
  radii,
  saveDraft,
  settingsStore,
  sidebarStyles,
  subscribeDraft,
  temperatureUnits,
  useEffectiveTheme,
  useHasDraft,
  useSettings,
  type Settings,
} from "@/lib/settings";
import { type ThemePreference } from "@/lib/theme";
import { projectBoardStore } from "@/lib/project-board";
import { readableInk } from "@/lib/accent-palette";
import {
  DEFAULT_GUEST_NAME,
  GUEST_NAME_KEY,
  guestInitials,
  normalizeGuestName,
} from "@/lib/guest-name";
import ColorPicker from "./ColorPicker";
import Icon, { type IconName } from "./Icon";
import WorkspaceDialog from "./WorkspaceDialog";
import { setNavigationGuard } from "@/lib/navigation-guard";

const tabs = [
  { id: "apparence", label: "Apparence", icon: "palette" },
  { id: "assistant", label: "Assistant", icon: "message" },
  { id: "accessibilite", label: "Accessibilité", icon: "eye" },
  { id: "profil", label: "Profil et région", icon: "user" },
  { id: "donnees", label: "Données", icon: "database" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type Tab = (typeof tabs)[number]["id"];

const themes: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
  { value: "system", label: "Système" },
];

/** Couleurs claires : la coche passe en foncé pour rester lisible. */
const LIGHT_SWATCHES = new Set<string>(avatarColors.map((a) => a.swatch));

/* --- Onglet actif, gardé dans l'ancre de l'URL (#apparence…) ------------ */
const TAB_EVENT = "atelier:settings-tab";
function readTab(): Tab {
  const id = window.location.hash.slice(1);
  return tabs.some((tab) => tab.id === id) ? (id as Tab) : "apparence";
}
function subscribeTab(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener(TAB_EVENT, listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener(TAB_EVENT, listener);
  };
}
function selectTab(id: Tab) {
  history.replaceState(history.state, "", `#${id}`);
  window.dispatchEvent(new Event(TAB_EVENT));
}

/* --- Briques ------------------------------------------------------------ */

/** Une section : titre et explication à gauche, réglages à droite. */
function Group({
  title,
  description,
  danger,
  children,
}: {
  title: string;
  description: ReactNode;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="settings-group" data-danger={danger || undefined}>
      <header>
        <h2>{title}</h2>
        <p>{description}</p>
      </header>
      <div className="settings-controls">{children}</div>
    </section>
  );
}

/** Un réglage dans une section. */
function Field({
  id,
  title,
  description,
  inline,
  hideTitle,
  children,
}: {
  id: string;
  title: string;
  /** Titre lu par les lecteurs d'écran seulement (même nom que la section). */
  hideTitle?: boolean;
  description?: ReactNode;
  /** Contrôle à droite du libellé (interrupteur, bouton). */
  inline?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="settings-field" data-inline={inline || undefined}>
      <div className="settings-label">
        <strong id={id} className={hideTitle ? "sr-only" : undefined}>
          {title}
        </strong>
        {description && <span id={`${id}-description`}>{description}</span>}
      </div>
      {children}
    </div>
  );
}

/** Groupe de choix exclusifs (radio) : flèches, Début et Fin au clavier. */
function Choice<T extends string>({
  label,
  value,
  onChange,
  className,
  indicator,
  children,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  className: string;
  indicator?: boolean;
  children: ReactNode;
}) {
  return (
    <SegmentedControl
      className={className}
      aria-labelledby={label}
      aria-describedby={`${label}-description`}
      loop
      value={value}
      onKeyDown={(event) => {
        // UI SDK ne gère pas Début et Fin dans un groupe radio.
        if (event.key !== "Home" && event.key !== "End") return;
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            '[data-slot="segmented-control-item"]',
          ),
        ];
        const item = event.key === "Home" ? items[0] : items.at(-1);
        if (!item) return;
        event.preventDefault();
        item.focus();
        item.click();
      }}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
    >
      {indicator && <SegmentedControlIndicator />}
      {children}
    </SegmentedControl>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="settings-switch"
      aria-labelledby={label}
      aria-describedby={`${label}-description`}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    />
  );
}

function Swatch({
  value,
  label,
  swatch,
  ink,
  children,
}: {
  value: string;
  label: string;
  swatch: string;
  ink?: string;
  children?: ReactNode;
}) {
  return (
    <SegmentedControlItem
      value={value}
      className="settings-swatch"
      data-light={LIGHT_SWATCHES.has(swatch) || undefined}
      data-custom={value === "custom" || undefined}
      style={
        {
          "--swatch": swatch,
          ...(ink && { "--swatch-ink": ink }),
        } as CSSProperties
      }
    >
      <span>{children ?? <Icon name="check" />}</span>
      <span>{label}</span>
    </SegmentedControlItem>
  );
}

/** Carte de choix illustrée par une mini-maquette du site. */
function Preview({
  value,
  label,
  hint,
  mock,
  children,
}: {
  value: string;
  label: string;
  hint?: string;
  mock?: string;
  children: ReactNode;
}) {
  return (
    <SegmentedControlItem value={value} className="settings-preview">
      <span className="settings-mock" aria-hidden="true" data-mock={mock}>
        {children}
      </span>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </SegmentedControlItem>
  );
}

const themeNames = { light: "Clair", dark: "Sombre" } as const;

/** Ratios WCAG de l'accent libre, une fois les corrections appliquées. */
function Legibility({ hex }: { hex: string }) {
  const result = customAccent(hex);
  const adjusted = result.adjusted.light.length + result.adjusted.dark.length;
  return (
    <div className="settings-legibility" aria-live="polite">
      <p>
        <Icon name="check" />
        {adjusted
          ? "Nuances ajustées pour rester lisibles : la teinte est gardée, certains textes ou fonds sont un peu plus clairs ou foncés."
          : "Lisible telle quelle : tous les contrastes atteignent le niveau AA."}
      </p>
      <div className="settings-legibility-themes">
        {(["light", "dark"] as const).map((theme) => (
          <div key={theme}>
            <span className="settings-legibility-title">
              <span
                className="settings-legibility-chip"
                style={{ background: result.action[theme] }}
                aria-hidden="true"
              />
              {themeNames[theme]}
            </span>
            <ul>
              {result.report[theme].map((pair) => (
                <li key={pair.label}>
                  <span>{pair.label}</span>
                  <strong>
                    {pair.ratio.toFixed(1).replace(".", ",")}&nbsp;:&nbsp;1
                  </strong>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/* --- Nom de la configuration, comme une ambiance ------------------------ */
function radiusWord(scale: number) {
  if (scale === 0) return "carrée";
  if (scale <= 0.6) return "douce";
  if (scale <= 1.2) return "équilibrée";
  return "ronde";
}
function configName(s: Settings) {
  const accent = accents.find((a) => a.value === s.accent)?.label ?? "Forêt";
  const sidebar = s.sidebarStyle === "ancree" ? "ancrée" : "flottante";
  return `${accent}, ${radiusWord(s.radiusScale)} et ${sidebar}`;
}

function Summary({
  settings,
  theme,
}: {
  settings: Settings;
  theme: ThemePreference;
}) {
  const px = Math.round(settings.radiusScale * BASE_RADIUS_PX);
  return (
    <div className="settings-summary">
      <div>
        <span className="settings-summary-kicker">Votre configuration</span>
        <p className="settings-summary-name">{configName(settings)}</p>
        <ul className="settings-summary-pills">
          <li>Thème {themes.find((t) => t.value === theme)?.label}</li>
          <li>Arrondis {px}&nbsp;px</li>
          <li>
            Assistant{" "}
            {settings.assistantHidden
              ? "masqué"
              : settings.assistantLayout === "panneau"
                ? "en panneau"
                : "en bulle"}
          </li>
        </ul>
      </div>
      <div className="settings-summary-site" aria-hidden="true">
        <i className="mock-side" />
        <span>
          <i className="mock-title" />
          <i className="mock-line" />
          <i className="mock-line" data-short />
          <span className="mock-actions">
            <i className="mock-cta" />
            <i className="mock-ghost" />
          </span>
        </span>
      </div>
    </div>
  );
}

/* --- Profil et données -------------------------------------------------- */
function subscribeGuest(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("atelier:guest", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("atelier:guest", listener);
  };
}
function readGuest() {
  try {
    return normalizeGuestName(
      localStorage.getItem(GUEST_NAME_KEY) ?? DEFAULT_GUEST_NAME,
    );
  } catch {
    return DEFAULT_GUEST_NAME;
  }
}

/** Le tableau des projets a-t-il été modifié dans ce navigateur ? */
function readBoardCustomized() {
  try {
    return localStorage.getItem("atelier.project-board.v1") !== null;
  } catch {
    return projectBoardStore.get() !== projectBoardStore.initial;
  }
}
function useBoardCustomized() {
  return useSyncExternalStore(
    projectBoardStore.subscribe,
    readBoardCustomized,
    () => false,
  );
}
function subscribeDefaults(listener: () => void) {
  const unsubscribe = subscribeDraft(listener);
  const unsubscribeSaved = settingsStore.subscribe(listener);
  window.addEventListener("atelier:theme", listener);
  return () => {
    unsubscribe();
    unsubscribeSaved();
    window.removeEventListener("atelier:theme", listener);
  };
}

type Confirm = "board" | "everything" | null;

export default function SettingsPanel() {
  const settings = useSettings();
  const theme = useEffectiveTheme();
  const dirty = useHasDraft();
  const atDefaults = useSyncExternalStore(
    subscribeDefaults,
    isDefault,
    () => true,
  );
  const tab = useSyncExternalStore(subscribeTab, readTab, () => "apparence");
  const guest = useSyncExternalStore(
    subscribeGuest,
    readGuest,
    () => DEFAULT_GUEST_NAME,
  );
  const boardCustomized = useBoardCustomized();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  function notify(text: string) {
    setToast({ id: Date.now(), text });
  }
  const set = (patch: Partial<Settings>) => editSettings(patch);
  function save() {
    notify(
      saveDraft()
        ? "Réglages enregistrés dans ce navigateur"
        : "Enregistrement incomplet : les modifications restantes sont toujours en brouillon",
    );
  }

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  // ⌘S / Ctrl+S enregistre, comme dans un éditeur.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "s") {
        event.preventDefault();
        if (hasDraft()) save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const radiusPx = Math.round(settings.radiusScale * BASE_RADIUS_PX);

  return (
    <div className="settings-page">
      <div className="settings-bar">
        <div
          className="settings-tabs"
          role="tablist"
          aria-label="Catégories de réglages"
          onKeyDown={(event) => {
            const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const index = tabs.findIndex((t) => t.id === tab);
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? tabs.length - 1
                  : (index +
                      (event.key === "ArrowRight" ? 1 : -1) +
                      tabs.length) %
                    tabs.length;
            selectTab(tabs[next].id);
            tabRefs.current[tabs[next].id]?.focus();
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              ref={(node) => {
                tabRefs.current[t.id] = node;
              }}
              type="button"
              role="tab"
              id={`settings-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="settings-tabpanel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => selectTab(t.id)}
            >
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="settings-button"
          data-variant="ghost"
          disabled={atDefaults}
          title="Remet tous les réglages et le thème par défaut. Rien n’est perdu avant d’enregistrer."
          onClick={() => {
            draftDefaults();
            notify(
              "Valeurs par défaut appliquées : enregistrez pour les garder",
            );
          }}
        >
          <Icon name="refresh" />
          Tout réinitialiser
        </button>
      </div>

      <div
        id="settings-tabpanel"
        className="settings-panel"
        role="tabpanel"
        aria-labelledby={`settings-tab-${tab}`}
      >
        {tab === "apparence" && (
          <>
            <Summary settings={settings} theme={theme} />
            <Group
              title="Thème"
              description="Clair, sombre, ou selon les réglages de votre appareil."
            >
              <Field id="setting-theme" title="Thème" hideTitle>
                <Choice
                  label="setting-theme"
                  className="settings-previews settings-themes"
                  value={theme}
                  onChange={editTheme}
                >
                  {themes.map((t) => (
                    <Preview
                      key={t.value}
                      value={t.value}
                      label={t.label}
                      mock={t.value}
                    >
                      <i className="mock-side" />
                      <i className="mock-main" />
                    </Preview>
                  ))}
                </Choice>
              </Field>
            </Group>

            <Group
              title="Accent et formes"
              description="Toute couleur est acceptée : les contrastes sont corrigés pour que le texte reste lisible."
            >
              <Field
                id="setting-accent"
                title="Couleur d’accent"
                description="Boutons, liens, sélections et surfaces."
              >
                <Choice
                  label="setting-accent"
                  className="settings-swatches"
                  value={settings.accent}
                  onChange={(accent) => set({ accent })}
                >
                  {accents.map((a) => (
                    <Swatch
                      key={a.value}
                      {...a}
                      swatch={
                        a.value === "custom"
                          ? customAccent(settings.customAccent).action.light
                          : a.swatch
                      }
                    />
                  ))}
                </Choice>
                {settings.accent === "custom" && (
                  <div className="settings-custom">
                    <div className="settings-custom-picker">
                      <ColorPicker
                        label="Couleur d’accent"
                        value={settings.customAccent}
                        onChange={(customAccent) => set({ customAccent })}
                      />
                      <p className="settings-hint">
                        La teinte et l’intensité sont reprises ; la luminosité
                        suit celle du site pour garder les textes lisibles.
                      </p>
                    </div>
                    <Legibility hex={settings.customAccent} />
                  </div>
                )}
              </Field>
              <Field
                id="setting-radius"
                title="Arrondis"
                description="Angles des cartes, boutons et fenêtres. Les pastilles restent rondes."
              >
                <div className="settings-radius">
                  <Choice
                    label="setting-radius"
                    className="settings-segmented"
                    indicator
                    value={String(settings.radiusScale)}
                    onChange={(value) => set({ radiusScale: Number(value) })}
                  >
                    {radii.map((r) => (
                      <SegmentedControlItem
                        key={r.value}
                        value={String(r.value)}
                      >
                        {r.label}
                      </SegmentedControlItem>
                    ))}
                  </Choice>
                  <label className="settings-range">
                    <span className="sr-only">Rayon de base, en pixels</span>
                    <input
                      type="range"
                      min={0}
                      max={MAX_RADIUS_SCALE * BASE_RADIUS_PX}
                      step={1}
                      value={radiusPx}
                      aria-valuetext={`${radiusPx} pixels`}
                      onChange={(event) =>
                        set({
                          radiusScale:
                            Number(event.currentTarget.value) / BASE_RADIUS_PX,
                        })
                      }
                    />
                    <output>{radiusPx}&nbsp;px</output>
                  </label>
                </div>
              </Field>
            </Group>

            <Group
              title="Mise en page"
              description="La forme de la navigation à gauche."
            >
              <Field id="setting-sidebar" title="Style de la sidebar">
                <Choice
                  label="setting-sidebar"
                  className="settings-previews"
                  value={settings.sidebarStyle}
                  onChange={(sidebarStyle) => set({ sidebarStyle })}
                >
                  {sidebarStyles.map((s) => (
                    <Preview
                      key={s.value}
                      value={s.value}
                      label={s.label}
                      mock={s.value}
                      hint={
                        s.value === "flottante"
                          ? "Détachée du bord, fond translucide"
                          : "Pleine hauteur, séparée par un trait"
                      }
                    >
                      <i className="mock-side" />
                      <i className="mock-main" />
                    </Preview>
                  ))}
                </Choice>
              </Field>
            </Group>

            <Group
              title="Accueil"
              description="Les logos des outils posés autour de la présentation."
            >
              <Field
                id="setting-home-icons"
                title="Icônes des outils"
                description="Flottantes, elles lévitent doucement. En stickers, le coin sous la souris se décolle, et un clic décolle le sticker pour le déplacer."
              >
                <Choice
                  label="setting-home-icons"
                  className="settings-segmented"
                  indicator
                  value={settings.homeIcons}
                  onChange={(homeIcons) => set({ homeIcons })}
                >
                  {homeIconStyles.map((h) => (
                    <SegmentedControlItem key={h.value} value={h.value}>
                      {h.label}
                    </SegmentedControlItem>
                  ))}
                </Choice>
              </Field>
            </Group>
          </>
        )}

        {tab === "assistant" && (
          <>
            <Group
              title="Affichage"
              description="L’assistant IA répond aux questions sur Yohan. Sur les écrans étroits, il reste une bulle (plein écran sur téléphone)."
            >
              <Field id="setting-assistant-layout" title="Mode d’affichage">
                <Choice
                  label="setting-assistant-layout"
                  className="settings-previews"
                  value={settings.assistantLayout}
                  onChange={(assistantLayout) => set({ assistantLayout })}
                >
                  {assistantLayouts.map((l) => (
                    <Preview
                      key={l.value}
                      value={l.value}
                      label={l.label}
                      hint={
                        l.value === "bulle"
                          ? "En bas à droite, par-dessus la page"
                          : "À droite, le contenu se décale"
                      }
                    >
                      <i className="mock-side" />
                      <i className="mock-main" />
                      {l.value === "bulle" ? (
                        <i className="mock-bubble" />
                      ) : (
                        <i className="mock-dock" />
                      )}
                    </Preview>
                  ))}
                </Choice>
              </Field>
            </Group>
            <Group
              title="Présence"
              description="Pour visiter le portfolio sans l’assistant."
            >
              <Field
                id="setting-assistant-hidden"
                title="Masquer l’assistant"
                description="Retire la bulle et le panneau de toutes les pages."
                inline
              >
                <Switch
                  label="setting-assistant-hidden"
                  checked={settings.assistantHidden}
                  onChange={(assistantHidden) => set({ assistantHidden })}
                />
              </Field>
            </Group>
          </>
        )}

        {tab === "accessibilite" && (
          <>
            <Group
              title="Mouvement"
              description="Moins de mouvement à l’écran, même si votre appareil ne le demande pas."
            >
              <Field
                id="setting-motion"
                title="Réduire les animations"
                description="Coupe transitions et animations."
                inline
              >
                <Switch
                  label="setting-motion"
                  checked={settings.reduceMotion}
                  onChange={(reduceMotion) => set({ reduceMotion })}
                />
              </Field>
              <Field
                id="setting-radial"
                title="Animation radiale du thème"
                description="Le cercle qui se propage depuis le bouton au changement de thème."
                inline
              >
                <Switch
                  label="setting-radial"
                  checked={settings.radialThemeTransition}
                  onChange={(radialThemeTransition) =>
                    set({ radialThemeTransition })
                  }
                />
              </Field>
            </Group>
            <Group
              title="Lisibilité"
              description="Des repères plus marqués pour lire plus facilement."
            >
              <Field
                id="setting-contrast"
                title="Contraste renforcé"
                description="Textes secondaires et bordures plus marqués."
                inline
              >
                <Switch
                  label="setting-contrast"
                  checked={settings.highContrast}
                  onChange={(highContrast) => set({ highContrast })}
                />
              </Field>
              <Field
                id="setting-links"
                title="Souligner les liens"
                description="Les liens du contenu restent soulignés, sans survol."
                inline
              >
                <Switch
                  label="setting-links"
                  checked={settings.underlineLinks}
                  onChange={(underlineLinks) => set({ underlineLinks })}
                />
              </Field>
            </Group>
          </>
        )}

        {tab === "profil" && (
          <>
            <Group
              title="Avatar"
              description={`Votre identité de visite, ${guest}, affichée sous le logo dans la sidebar.`}
            >
              <Field id="setting-avatar" title="Couleur de l’avatar">
                <Choice
                  label="setting-avatar"
                  className="settings-swatches"
                  value={settings.avatar}
                  onChange={(avatar) => set({ avatar })}
                >
                  {avatarColors.map((a) => (
                    <Swatch
                      key={a.value}
                      {...a}
                      swatch={
                        a.value === "custom" ? settings.customAvatar : a.swatch
                      }
                      ink={
                        a.value === "custom"
                          ? readableInk(settings.customAvatar)
                          : undefined
                      }
                    >
                      <span className="settings-swatch-initials">
                        {guestInitials(guest)}
                      </span>
                    </Swatch>
                  ))}
                </Choice>
                {settings.avatar === "custom" && (
                  <div className="settings-custom">
                    <div className="settings-custom-picker">
                      <ColorPicker
                        label="Couleur de l’avatar"
                        value={settings.customAvatar}
                        onChange={(customAvatar) => set({ customAvatar })}
                      />
                      <p className="settings-hint">
                        Les initiales passent en clair ou en foncé selon le
                        fond.
                      </p>
                    </div>
                  </div>
                )}
              </Field>
            </Group>
            <Group
              title="Région"
              description="Unités d’affichage de la météo, dans l’en-tête et la sidebar."
            >
              <Field id="setting-unit" title="Unité de température">
                <Choice
                  label="setting-unit"
                  className="settings-segmented"
                  indicator
                  value={settings.temperatureUnit}
                  onChange={(temperatureUnit) => set({ temperatureUnit })}
                >
                  {temperatureUnits.map((u) => (
                    <SegmentedControlItem key={u.value} value={u.value}>
                      {u.label}
                    </SegmentedControlItem>
                  ))}
                </Choice>
              </Field>
            </Group>
          </>
        )}

        {tab === "donnees" && (
          <>
            <Group
              title="Stockage local"
              description="Vos réglages et modifications sont enregistrés dans ce navigateur, nulle part ailleurs."
            >
              <Field
                id="setting-board"
                title="Tableau des projets"
                description={
                  boardCustomized
                    ? "Vous avez modifié le Kanban de la page Projets."
                    : "Le Kanban de la page Projets est dans son état d’origine."
                }
                inline
              >
                <button
                  type="button"
                  className="settings-button"
                  disabled={!boardCustomized}
                  aria-describedby="setting-board-description"
                  onClick={() => setConfirm("board")}
                >
                  Réinitialiser le tableau
                </button>
              </Field>
              <Field
                id="setting-reset"
                title="Réglages par défaut"
                description="Remet tous les réglages et le thème à leurs valeurs d’origine, en aperçu jusqu’à l’enregistrement."
                inline
              >
                <button
                  type="button"
                  className="settings-button"
                  disabled={atDefaults}
                  aria-describedby="setting-reset-description"
                  onClick={() => {
                    draftDefaults();
                    notify(
                      "Valeurs par défaut appliquées : enregistrez pour les garder",
                    );
                  }}
                >
                  Tout réinitialiser
                </button>
              </Field>
            </Group>
            <Group
              title="Zone dangereuse"
              description="Cette action ne peut pas être annulée."
              danger
            >
              <Field
                id="setting-clear"
                title="Effacer toutes les données locales"
                description="Réglages, thème, nom d’invité, sidebar et tableau des projets."
                inline
              >
                <button
                  type="button"
                  className="settings-button"
                  data-variant="danger"
                  aria-describedby="setting-clear-description"
                  onClick={() => setConfirm("everything")}
                >
                  Tout effacer
                </button>
              </Field>
            </Group>
          </>
        )}
      </div>

      {dirty && (
        <div
          className="settings-savebar"
          role="region"
          aria-label="Enregistrement"
        >
          <p>
            <strong>Modifications non enregistrées</strong>
            <span>Déjà visibles sur le site, pour cette visite.</span>
          </p>
          <div>
            <button
              type="button"
              className="settings-button"
              data-variant="on-ink"
              onClick={() => {
                discardDraft();
                notify("Modifications annulées");
              }}
            >
              Annuler
            </button>
            <button
              type="button"
              className="settings-button"
              data-variant="inverse"
              onClick={save}
            >
              Enregistrer
            </button>
          </div>
        </div>
      )}

      <LeaveGuard
        dirty={dirty}
        onSaved={(saved) =>
          notify(
            saved
              ? "Réglages enregistrés"
              : "Enregistrement incomplet : les modifications restantes sont toujours en brouillon",
          )
        }
      />
      {confirm && (
        <ConfirmDialog
          kind={confirm}
          onClose={() => setConfirm(null)}
          onDone={notify}
        />
      )}
      {toast && (
        <p key={toast.id} className="settings-toast" role="status">
          {toast.text}
        </p>
      )}
    </div>
  );
}

/**
 * Demande confirmation avant de quitter la page avec des modifications non
 * enregistrées : liens internes, bouton Retour du navigateur, rechargement et
 * fermeture de l'onglet. En quittant, le brouillon est oublié.
 */
function LeaveGuard({
  dirty,
  onSaved,
}: {
  dirty: boolean;
  onSaved: (saved: boolean) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  // Une entrée d'historique en double retient le bouton Retour.
  const guarded = useRef(false);

  useEffect(() => {
    if (!dirty) {
      if (guarded.current) {
        guarded.current = false;
        // Sauter l'entrée en double ramènerait son ancre : l'onglet ouvert
        // entre-temps est gardé.
        const hash = location.hash;
        const restore = () => {
          if (location.hash === hash) return;
          history.replaceState(history.state, "", hash || location.pathname);
          window.dispatchEvent(new Event(TAB_EVENT));
        };
        window.addEventListener("popstate", restore, { once: true });
        history.back();
      }
      return;
    }
    if (!guarded.current) {
      history.pushState(history.state, "", location.href);
      guarded.current = true;
    }
    // Adresse affichée (onglet compris) : Retour puis Rester y revient.
    let href = location.href;
    const onTab = () => {
      href = location.href;
    };
    const onPop = () => {
      if (!hasDraft()) return;
      history.pushState(history.state, "", href);
      window.dispatchEvent(new Event(TAB_EVENT));
      setPending("back");
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      // Brouillon oublié entre-temps (Tout effacer) : rien à confirmer.
      if (!hasDraft()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download")
      )
        return;
      const url = new URL(link.href, location.href);
      // Les autres sites passent par la confirmation du navigateur.
      if (url.origin !== location.origin || url.pathname === location.pathname)
        return;
      event.preventDefault();
      event.stopPropagation();
      setPending(url.pathname + url.search + url.hash);
    };
    window.addEventListener(TAB_EVENT, onTab);
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    const releaseGuard = setNavigationGuard((href) => {
      const url = new URL(href, location.href);
      if (!hasDraft() || url.pathname === location.pathname) return false;
      setPending(href);
      return true;
    });
    return () => {
      releaseGuard();
      window.removeEventListener(TAB_EVENT, onTab);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  // Quitter autrement (navigation programmée) oublie le brouillon.
  useEffect(
    () => () => {
      if (hasDraft()) discardDraft();
    },
    [],
  );

  if (!pending) return null;
  function leave(saveFirst: boolean) {
    const target = pending;
    setPending(null);
    if (saveFirst) {
      const saved = saveDraft();
      onSaved(saved);
      // Rien n'est perdu : on reste sur la page, réglages appliqués.
      if (!saved) return;
    }
    guarded.current = false;
    if (!saveFirst) discardDraft();
    // L'entrée en double est remplacée (lien) ou sautée (Retour).
    if (target === "back") history.go(-2);
    else if (target) router.replace(target);
  }
  return (
    <WorkspaceDialog
      title="Quitter sans enregistrer ?"
      onClose={() => setPending(null)}
    >
      <p>
        Vos modifications sont visibles sur le site mais pas encore
        enregistrées. Si vous quittez la page, le site revient aux réglages
        enregistrés.
      </p>
      <div className="settings-dialog-actions">
        <button
          type="button"
          className="settings-button"
          onClick={() => setPending(null)}
        >
          Rester
        </button>
        <button
          type="button"
          className="settings-button"
          data-variant="danger"
          onClick={() => leave(false)}
        >
          Quitter sans enregistrer
        </button>
        <button
          type="button"
          className="settings-button"
          data-variant="primary"
          onClick={() => leave(true)}
        >
          Enregistrer et quitter
        </button>
      </div>
    </WorkspaceDialog>
  );
}

const confirmations = {
  board: {
    title: "Réinitialiser le tableau ?",
    body: "Les projets retrouvent leurs colonnes d’origine. Vos cartes, colonnes et déplacements seront perdus.",
    action: "Réinitialiser le tableau",
    done: "Tableau réinitialisé",
  },
  everything: {
    title: "Effacer toutes les données locales ?",
    body: "Tout ce que le portfolio a enregistré dans ce navigateur sera supprimé, puis la page sera rechargée.",
    action: "Tout effacer",
    done: "Données effacées",
  },
};

function ConfirmDialog({
  kind,
  onClose,
  onDone,
}: {
  kind: Exclude<Confirm, null>;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const copy = confirmations[kind];
  return (
    <WorkspaceDialog title={copy.title} onClose={onClose}>
      <p>{copy.body}</p>
      <div className="settings-dialog-actions">
        <button type="button" className="settings-button" onClick={onClose}>
          Annuler
        </button>
        <button
          type="button"
          className="settings-button"
          data-variant="danger-solid"
          onClick={() => {
            if (kind === "board") projectBoardStore.reset();
            if (kind === "everything") {
              discardDraft();
              clearLocalData();
              window.location.reload();
              return;
            }
            onDone(copy.done);
            onClose();
          }}
        >
          {copy.action}
        </button>
      </div>
    </WorkspaceDialog>
  );
}
