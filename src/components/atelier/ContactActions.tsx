"use client";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import Icon from "./Icon";
export default function ContactActions() {
  const [copied, setCopied] = useState(false),
    [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText("dev@yohangouiran.com");
      setCopied(true);
      setMessage("");
    } catch {
      setCopied(false);
      setMessage(
        "La copie est indisponible. Sélectionnez l’adresse ci-dessus pour la copier.",
      );
    }
  }
  return (
    <>
      <div className="contact-actions">
        <Button
          variant="site"
          render={<a href="mailto:dev@yohangouiran.com" />}
        >
          Écrire un message
          <Icon name="arrow" />
        </Button>
        <Button variant="site-outline" onClick={copy}>
          {copied ? "Copié !" : "Copier l’adresse"}
        </Button>
      </div>
      <p className="contact-feedback" role="status">
        {message}
      </p>
    </>
  );
}
