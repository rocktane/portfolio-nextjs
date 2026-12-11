"use client";
import { useEffect } from "react";
import {
  applyEffective,
  applyOnLoad,
  settingsStore,
  subscribeDraft,
  syncDraftTheme,
} from "@/lib/settings";

/**
 * Applique les réglages (et leurs changements depuis un autre onglet) sur
 * <html>. Le premier rendu est rejoué par SETTINGS_INIT depuis le cache ;
 * l'appliquer ici au montage le recalcule s'il manque ou date d'une autre
 * palette. Passer par l'état React appliquerait d'abord les valeurs par
 * défaut du rendu serveur, d'où un flash.
 */
export default function SettingsSync() {
  useEffect(() => {
    applyOnLoad();
    const unsubscribeSaved = settingsStore.subscribe(applyEffective);
    const unsubscribeDraft = subscribeDraft(applyEffective);
    window.addEventListener("atelier:theme", syncDraftTheme);
    return () => {
      unsubscribeSaved();
      unsubscribeDraft();
      window.removeEventListener("atelier:theme", syncDraftTheme);
    };
  }, []);
  return null;
}
