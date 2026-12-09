import { Button } from "@/components/ui/button";
import Link from "next/link";
export default function NotFound() {
  return (
    <section className="error-page">
      <span>404</span>
      <h1>Page introuvable.</h1>
      <Button variant="site" render={<Link href="/" />}>
        Revenir aux projets
      </Button>
    </section>
  );
}
