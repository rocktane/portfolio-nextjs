"use client";
import { Button } from "@/components/ui/button";
import Link from "next/link";
export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="error-page" role="alert">
      <h1>Impossible d’afficher cette page.</h1>
      <div className="contact-actions">
        <Button onClick={reset}>Réessayer</Button>
        <Button variant="outline" render={<Link href="/" />}>
          Revenir aux projets
        </Button>
      </div>
    </section>
  );
}
