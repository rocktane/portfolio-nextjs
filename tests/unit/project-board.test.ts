import { describe, expect, test } from "bun:test";
import { projects } from "@/data/projects";
import { initialBoard, withNewProjects } from "@/lib/project-board";

const ids = (b: { columns: { cards: { projectId?: string }[] }[] }) =>
  b.columns.flatMap((c) => c.cards.map((k) => k.projectId));

describe("withNewProjects", () => {
  test("adds a project published after the board was saved", () => {
    const saved = {
      columns: initialBoard.columns.map((c) => ({
        ...c,
        cards: c.cards.filter((k) => k.projectId !== "betterview"),
      })),
    };
    const board = withNewProjects(saved);
    expect(ids(board)).toContain("betterview");
    expect(board.knownProjectIds).toEqual(projects.map((p) => p.id));
  });

  test("keeps cards the visitor deleted", () => {
    const saved = {
      ...initialBoard,
      columns: initialBoard.columns.map((c) => ({
        ...c,
        cards: c.cards.filter((k) => k.projectId !== "betterview"),
      })),
    };
    expect(ids(withNewProjects(saved))).not.toContain("betterview");
  });
});
