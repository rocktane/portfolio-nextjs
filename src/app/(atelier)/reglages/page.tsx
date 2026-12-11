import type { Metadata } from "next";
import SettingsPanel from "@/components/atelier/SettingsPanel";
export const metadata: Metadata = {
  title: "Réglages",
  description:
    "Personnaliser le portfolio : couleur d’accent, arrondis, sidebar, assistant, accessibilité et données locales.",
  alternates: { canonical: "/reglages" },
};
export default function SettingsPage() {
  return (
    <>
      <div className="page-heading">
        <h1>Réglages</h1>
      </div>
      <SettingsPanel />
    </>
  );
}
