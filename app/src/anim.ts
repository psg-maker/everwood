import type { Resident } from "@everwood/core";
import presentation from "@everwood/core/tbox/presentation.json" with { type: "json" };

type Walker = Readonly<Pick<Resident, "task" | "x" | "y" | "held" | "droppedUntil" | "stunnedUntil" | "greetUntil">>;
const { fps, reversalCosine, liftPx } = presentation.walk;

export class WalkClock {
  private task: Walker["task"] = null;
  private dx = 0;
  private dy = 0;
  private x: number;
  private y: number;
  startedAt = 0;
  walking = false;

  constructor(r: Walker) {
    this.x = r.x;
    this.y = r.y;
  }

  update(r: Walker, t: number) {
    const dx = r.x - this.x, dy = r.y - this.y;
    const walking = r.task?.phase === "walk" && !r.held && t >= r.droppedUntil && t >= r.stunnedUntil && t >= r.greetUntil;
    if (walking) {
      const dot = dx * this.dx + dy * this.dy;
      if (!this.walking || this.task !== r.task ||
          (dot < 0 && dot < reversalCosine * Math.hypot(dx, dy) * Math.hypot(this.dx, this.dy))) {
        this.startedAt = t;
      }
    }
    this.walking = walking;
    this.task = r.task;
    this.x = r.x;
    this.y = r.y;
    this.dx = walking ? dx : 0;
    this.dy = walking ? dy : 0;
  }
}

export function walkFrame(t: number, startedAt: number, carrying = false) {
  const beat = (Math.floor((t - startedAt) * fps) + 1) % 4;
  const raised = beat % 2 === 1;
  return {
    tag: carrying ? "carry" : raised ? "walk" : "idle",
    frame: carrying ? beat : beat === 3 ? 1 : 0,
    lift: raised ? liftPx : 0,
  };
}
