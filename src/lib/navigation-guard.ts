/**
 * Navigation programmée (palette de commandes…) soumise à la même
 * confirmation que les liens quand une page retient l'utilisateur, comme la
 * page Réglages avec des modifications non enregistrées.
 */
type Guard = (href: string) => boolean;
let guard: Guard | null = null;

export function setNavigationGuard(next: Guard) {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** Vrai si la navigation est retenue : la page affiche sa confirmation. */
export function guardNavigation(href: string) {
  return guard?.(href) ?? false;
}
