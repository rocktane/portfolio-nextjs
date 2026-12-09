"use client";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import Icon from "./Icon";

type View = "kanban" | "grille" | "liste";
const labels: Record<View, string> = {
  kanban: "Kanban",
  grille: "Grille",
  liste: "Liste",
};

export default function ProjectViewSwitch({
  view,
  kanban,
  onChange,
}: {
  view: View;
  kanban: boolean;
  onChange: (view: View) => void;
}) {
  const modes: View[] = kanban
    ? ["kanban", "grille", "liste"]
    : ["grille", "liste"];
  return (
    <div
      className="view-switch"
      role="group"
      aria-label="Présentation des projets"
    >
      {modes.map((mode) => (
        <Tooltip key={mode} delay={70} closeOnPress={false}>
          <TooltipTrigger
            aria-label={`Vue ${mode}`}
            aria-pressed={view === mode}
            onClick={() => onChange(mode)}
          >
            <Icon
              name={
                mode === "kanban"
                  ? "kanban"
                  : mode === "grille"
                    ? "grid"
                    : "list"
              }
            />
          </TooltipTrigger>
          <TooltipContent className="view-switch-tooltip" sideOffset={8}>
            {labels[mode]}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
