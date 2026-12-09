"use client";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
    <ToggleGroup
      className="view-switch"
      aria-label="Présentation des projets"
      value={[view]}
      deselectable={false}
      onValueChange={(value) => {
        if (value[0]) onChange(value[0] as View);
      }}
    >
      {modes.map((mode) => (
        <Tooltip key={mode} delay={70} closeOnPress={false}>
          <TooltipTrigger
            render={<ToggleGroupItem value={mode} />}
            aria-label={`Vue ${mode}`}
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
          <TooltipContent className="view-switch-tooltip" sideOffset={11}>
            {labels[mode]}
          </TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}
