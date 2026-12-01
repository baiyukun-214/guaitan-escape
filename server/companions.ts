import type { Phase, Skill } from "../src/shared.js";
import { COMBINATIONS } from "./story.js";

export const COMPANION_NAMES = ["顾晚", "沈予"] as const;
export const COMPANION_SKILLS: Skill[] = ["shield", "insight"];
export const COMPANION_PAUSE = 800;
export const COMPANION_HOLD = 7000;
export const COMPANION_SEARCH = [
  "先断开红色电源，再开柜。",
  "核对纸质签名和闸机日志。",
  "先去上层检修梯，再用手动绞盘开闸。",
];

export type CompanionPlayer = {
  id: string;
  name: string;
  hp: number;
  skill?: Skill;
  companion?: boolean;
  cards: string[];
};

export type CompanionState = {
  phase: Phase;
  penalty?: { target?: string };
  players: CompanionPlayer[];
  shared: string[];
  solo: { player: string; done: boolean; found: number };
  duo: {
    players: string[];
    done: boolean;
    timer: string;
    guesser: string;
    start?: number;
    elapsed?: number;
  };
  companionSaid?: string[];
};

export type CompanionPlan = {
  actor: string;
  action?: { type: string; [k: string]: unknown };
  say?: string;
  sayId?: string;
  wait?: number;
};

export const isCompanion = (p: { companion?: boolean }) => !!p.companion;

export function companionsOf(r: { players: CompanionPlayer[] }) {
  return r.players.filter(isCompanion);
}

function living(r: CompanionState, id: string) {
  return r.players.find((p) => p.id === id && p.hp > 0);
}

function said(r: CompanionState, id: string) {
  return r.companionSaid?.includes(id);
}

function speaker(r: CompanionState, prefer?: string) {
  const seats = companionsOf(r);
  return seats.find((p) => p.id === prefer) ?? seats[0];
}

export function planCompanion(
  r: CompanionState,
  now: number,
): CompanionPlan | undefined {
  const seats = companionsOf(r);
  if (!seats.length || r.phase === "ended") return undefined;
  const first = seats[0];

  if (r.phase === "lobby") {
    const unskilled = seats.find((p) => !p.skill);
    if (unskilled)
      return {
        actor: unskilled.id,
        action: {
          type: "skill",
          skill:
            COMPANION_SKILLS[seats.findIndex((p) => p.id === unskilled.id)] ??
            "medic",
        },
      };
    if (!said(r, "lobby"))
      return {
        actor: first.id,
        say: `${first.name}：我和${seats[1]?.name ?? "同事"}在邻席。技能我们按规程备好了，你选好自己的，分配完线路就能开始。`,
        sayId: "lobby",
      };
    return undefined;
  }

  if (r.penalty?.target && seats.some((p) => p.id === r.penalty?.target)) {
    const target = seats.find((p) => p.id === r.penalty?.target)!;
    return {
      actor: target.id,
      action: { type: "confirm", accept: true },
      say: `${target.name}：这次我来担。你继续查。`,
    };
  }

  if (r.phase === "hypothesis" && !said(r, "hypothesis"))
    return {
      actor: first.id,
      say: `${first.name}：五个方向我心里有些想法，但还是你来写。先记下判断就好，不必急着下定论。`,
      sayId: "hypothesis",
    };

  if (r.phase === "tasks" && !r.penalty) {
    const searcher = r.players.find((p) => p.id === r.solo.player);
    if (searcher?.companion && !r.solo.done && searcher.hp > 0) {
      return {
        actor: searcher.id,
        action: {
          type: "search",
          answer: COMPANION_SEARCH[r.solo.found] ?? COMPANION_SEARCH[0],
        },
        say: `${searcher.name}：我按交接柜上的操作说明来。`,
      };
    }

    if (!r.duo.done) {
      const timer = r.players.find((p) => p.id === r.duo.timer);
      const guesser = r.players.find((p) => p.id === r.duo.guesser);
      if (timer?.companion && living(r, timer.id)) {
        if (r.duo.start !== undefined)
          return {
            actor: timer.id,
            action: { type: "release" },
            wait: Math.max(0, r.duo.start + COMPANION_HOLD - now),
          };
        if (r.duo.elapsed === undefined)
          return {
            actor: timer.id,
            action: { type: "hold" },
            say: said(r, "hold")
              ? undefined
              : `${timer.name}：测试音我来按，你听着点。`,
            sayId: "hold",
          };
      }
      if (
        guesser?.companion &&
        living(r, guesser.id) &&
        r.duo.elapsed !== undefined
      )
        return {
          actor: guesser.id,
          action: {
            type: "guessTime",
            seconds: Math.round(r.duo.elapsed / 1000),
          },
          say: `${guesser.name}：我听着数的，报这个时辰。`,
        };
    }
  }

  if (["tasks", "deduction"].includes(r.phase)) {
    for (const p of seats)
      for (const card of p.cards)
        if (!r.shared.includes(card) && card !== "TIP")
          return {
            actor: p.id,
            action: { type: "publish", card },
            say: `${p.name}：这张我先放到共享板上。`,
          };

    if (!r.penalty)
      for (const combo of COMBINATIONS)
        if (
          r.shared.includes(combo.a) &&
          r.shared.includes(combo.b) &&
          !r.shared.includes(combo.card.id)
        ) {
          const actor = speaker(r).id;
          return {
            actor,
            action: { type: "combine", a: combo.a, b: combo.b },
            say: `${speaker(r).name}：这两张标了能关联，我先把对上的部分写上。`,
          };
        }
  }

  if (r.phase === "deduction" && !said(r, "deduction")) {
    const pending = r.players.some(
      (p) =>
        !p.companion &&
        p.cards.some((c) => !r.shared.includes(c) && c !== "TIP"),
    );
    return {
      actor: first.id,
      say: pending
        ? `${first.name}：公开的线索可以对着看。你手上要是还有没摊开的，方便的话也放到板上。最后那句话还是得你来定。`
        : `${first.name}：公开的线索可以对着看，最后那句话还是得你来定。我们不会替你下结论。`,
      sayId: "deduction",
    };
  }

  return undefined;
}
