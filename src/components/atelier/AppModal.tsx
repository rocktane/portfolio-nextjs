"use client";
import { prefersReducedMotion } from "@/lib/settings";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import type { CatalogApp } from "@/types";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";

type Props = {
  app: CatalogApp;
  apps: CatalogApp[];
  copied: string | null;
  onCopy: (app: CatalogApp, command: string) => void;
  onSelect: (id: string) => void;
  onClose: () => void;
  message: string;
};
/** L'icône de l'app, ou son initiale sur sa couleur. */
export function AppIcon({
  app,
  size,
  className,
}: {
  app: CatalogApp;
  size: number;
  className: string;
}) {
  return app.icon ? (
    <Image
      className={className}
      src={app.icon}
      alt=""
      width={size}
      height={size}
    />
  ) : (
    <span
      className={`${className} favorite-monogram`}
      style={{ "--app-accent": app.accent } as CSSProperties}
      aria-hidden="true"
    >
      {app.name.charAt(0)}
    </span>
  );
}

export default function AppModal({
  app,
  apps,
  copied,
  onCopy,
  onSelect,
  onClose,
  message,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  // Rester monté pendant l'animation de sortie, puis rendre la main au parent.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const dialog = ref.current!;
    let initialized = false;
    let animation: Animation | undefined;
    const resize = () => {
      const style = getComputedStyle(dialog);
      const target = Math.min(
        content.current!.offsetHeight +
          parseFloat(style.borderTopWidth) +
          parseFloat(style.borderBottomWidth),
        parseFloat(style.maxHeight),
      );
      const previous = parseFloat(style.height);
      if (initialized && Math.abs(target - previous) < 0.5) return;
      animation?.cancel();
      dialog.style.height = `${target}px`;
      if (
        initialized &&
        !prefersReducedMotion()
      ) {
        animation = dialog.animate(
          { height: [`${previous}px`, `${target}px`] },
          { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" },
        );
      }
      initialized = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(content.current!);
    addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      removeEventListener("resize", resize);
      animation?.cancel();
    };
  }, []);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [app.id]);
  const site =
    app.site ?? (app.url?.includes("github.com") ? undefined : app.url);
  const github =
    app.github ?? (app.url?.includes("github.com") ? app.url : undefined);
  const hostId = app.module ?? app.id;
  const host = apps.find((a) => a.id === hostId);
  const modules = apps.filter((a) => a.module === hostId);
  const family = host && modules.length ? modules : [];
  const headingApp = app.module && host ? host : app;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        ref={ref}
        className="app-modal"
        aria-label={`Détails de ${app.name}`}
      >
        <div className="app-detail-inner" ref={content}>
          <DialogClose
            className="app-detail-close"
            aria-label="Fermer les détails"
          >
            ×
          </DialogClose>

          <div className="app-detail-content">
            <header className="app-detail-hero">
              <AppIcon
                app={headingApp}
                size={84}
                className="app-detail-hero-icon"
              />
              <div className="app-detail-hero-text">
                <h2>{headingApp.name}</h2>
                <p>{headingApp.description}</p>
              </div>
            </header>
            {family.length > 0 && (
              <nav className="app-detail-family" aria-label={host!.name}>
                {family.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={item.id === app.id ? "page" : undefined}
                    onClick={() =>
                      onSelect(item.id === app.id ? host!.id : item.id)
                    }
                  >
                    <AppIcon
                      app={item}
                      size={20}
                      className="app-detail-family-icon"
                    />
                    {item.name}
                  </button>
                ))}
              </nav>
            )}
            <div className="app-detail-actions">
              {app.command && (
                <button
                  type="button"
                  className="app-detail-button app-detail-button-primary"
                  onClick={() => onCopy(app, app.command!)}
                >
                  {copied === app.id ? "Commande copiée" : "Copier la commande"}
                </button>
              )}
              {site && (
                <a
                  className={`app-detail-button ${app.command ? "" : "app-detail-button-primary"}`}
                  href={site}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ouvrir le site
                </a>
              )}
              {app.download && (
                <a className="app-detail-button" href={app.download}>
                  Télécharger
                </a>
              )}
              {github && (
                <a
                  className={`app-detail-button ${app.command || site || app.download ? "" : "app-detail-button-primary"}`}
                  href={github}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {app.module ? "Documentation" : "GitHub"}
                </a>
              )}
              {!app.command && !site && !github && !app.download && (
                <span className="app-detail-button" aria-disabled="true">
                  Bientôt disponible
                </span>
              )}
            </div>

            <p className="app-detail-feedback" role="status">
              {message}
            </p>
            <div className="app-detail-body">
              <div className="app-detail-description">
                {app.module && (
                  <h3 className="app-detail-module-title">{app.name}</h3>
                )}
                <p className="app-detail-summary">
                  {app.summary ?? app.description}
                </p>
                {app.command && (
                  <code
                    className="app-detail-command"
                    title="Commande d’installation"
                  >
                    {app.command}
                  </code>
                )}
                <dl className="app-detail-group">
                  {site && (
                    <div>
                      <dt>Site</dt>
                      <dd>
                        <a
                          href={site}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {site.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                        </a>
                      </dd>
                    </div>
                  )}
                  {github && (
                    <div>
                      <dt>{app.module ? "Documentation" : "GitHub"}</dt>
                      <dd>
                        <a
                          href={github}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {github.replace(/^https?:\/\//, "")}
                        </a>
                      </dd>
                    </div>
                  )}

                  {app.platform && (
                    <div>
                      <dt>Plateforme</dt>
                      <dd>{app.platform}</dd>
                    </div>
                  )}
                  {app.stack?.length ? (
                    <div>
                      <dt>Technologies</dt>
                      <dd>{app.stack.join(", ")}</dd>
                    </div>
                  ) : null}
                  {app.year && (
                    <div>
                      <dt>Année</dt>
                      <dd>{app.year}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Catégorie</dt>
                    <dd>{app.category}</dd>
                  </div>
                </dl>
              </div>
              {app.shot && (
                <figure className="app-detail-media">
                  <Image
                    className="app-detail-shot"
                    src={app.shot}
                    alt={`Capture d’écran de ${app.name}`}
                    width={1440}
                    height={900}
                    sizes="(max-width: 760px) 90vw, 624px"
                  />
                </figure>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
