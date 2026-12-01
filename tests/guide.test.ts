import test from "node:test";
import assert from "node:assert/strict";
import { nextStep } from "../src/guide.js";
import type { PublicPlayer, View } from "../src/shared.js";
import { setup, guesses } from "./helpers.js";

function player(over: Partial<PublicPlayer>): PublicPlayer {
  return {
    id: "p1",
    name: "甲",
    hp: 5,
    used: false,
    connected: true,
    ...over,
  };
}

function view(over: Partial<View> = {}): View {
  const { tasks: taskOver, ...rest } = over;
  const players = rest.players ?? [
    player({ id: "p1", name: "甲", skill: "medic" }),
    player({ id: "p2", name: "乙", skill: "shield" }),
    player({ id: "p3", name: "丙", skill: "insight" }),
  ];
  return {
    code: "ABCD",
    mode: "live",
    phase: "lobby",
    host: "p1",
    me: "p1",
    revision: 1,
    aiMode: "离线试玩主持（非AI）",
    aiStatus: "ok",
    story: "",
    rules: [],
    logs: [],
    cards: [],
    shared: [],
    attempts: [],
    ...rest,
    players,
    tasks: {
      solo: {
        player: "p1",
        loss: 0,
        found: 0,
        total: 3,
        done: false,
        prompt: "请描述操作",
        ...taskOver?.solo,
      },
      duo: {
        players: ["p2", "p3"],
        loss: 0,
        wins: 0,
        fails: 0,
        done: false,
        timer: "p2",
        guesser: "p3",
        holding: false,
        ready: false,
        ...taskOver?.duo,
      },
    },
  };
}

const text = (g: { title: string; body: string }) => `${g.title} ${g.body}`;

test("lobby: ask to choose a skill, then to start duty", () => {
  const unskilled = view({
    players: [
      player({ id: "p1", name: "甲" }),
      player({ id: "p2", name: "乙" }),
      player({ id: "p3", name: "丙" }),
    ],
  });
  assert.match(nextStep(unskilled).title, /先选一件值班装备/);
  const ready = view();
  assert.match(nextStep(ready).title, /可以开始值班了/);
  assert.match(text(nextStep(ready)), /指定单人搜证者/);
});

test("solo lobby names the colleagues when starting", () => {
  const g = nextStep(
    view({
      mode: "solo",
      players: [
        player({ id: "p1", name: "甲", skill: "medic" }),
        player({
          id: "p2",
          name: "顾晚",
          skill: "shield",
          companion: true,
        }),
        player({
          id: "p3",
          name: "沈予",
          skill: "insight",
          companion: true,
        }),
      ],
    }),
  );
  assert.match(g.title, /可以开始值班了/);
  assert.match(text(g), /顾晚/);
  assert.match(text(g), /沈予/);
});

test("after choosing a skill, wait if others are not ready", () => {
  const g = nextStep(
    view({
      players: [
        player({ id: "p1", name: "甲", skill: "medic" }),
        player({ id: "p2", name: "乙" }),
        player({ id: "p3", name: "丙", skill: "insight" }),
      ],
    }),
  );
  assert.match(g.title, /装备已选好/);
  assert.match(text(g), /绝缘手套|应急药盒|交叉核对/);
});

test("hypothesis phase asks to write five guesses", () => {
  const g = nextStep(view({ phase: "hypothesis" }));
  assert.equal(g.title, "接下来请写下五个猜想");
  assert.match(g.body, /五个方向/);
});

test("hypothesis phase after an AI failure asks to resubmit", () => {
  const g = nextStep(
    view({
      phase: "hypothesis",
      aiStatus: "AI 不可用：五项原文已保留，请重试；未扣血",
      hypothesisDraft: guesses,
    }),
  );
  assert.match(g.title, /再提交一次/);
  assert.match(g.body, /未扣血/);
});

test("after the five guesses, the searcher is told to retrieve files", () => {
  const g = nextStep(
    view({
      phase: "tasks",
      hypothesisCount: 5,
      tasks: { solo: { found: 0, done: false } } as View["tasks"],
    }),
  );
  assert.equal(g.title, "现在由你去检索档案");
  assert.match(g.body, /五个猜想已记下/);
  assert.match(g.body, /5项中答对5项/);
});

test("timing task guidance covers waiting, holding, and reporting", () => {
  const holding = nextStep(
    view({
      phase: "tasks",
      me: "p2",
      tasks: { duo: { holding: true } } as View["tasks"],
    }),
  );
  assert.match(holding.title, /测试信号进行中/);
  const readyGuesser = nextStep(
    view({
      phase: "tasks",
      me: "p3",
      tasks: { duo: { ready: true, hint: 7 } } as View["tasks"],
    }),
  );
  assert.equal(readyGuesser.title, "请报出完整秒数");
  assert.match(readyGuesser.body, /末位是7/);
  const waitStart = nextStep(
    view({
      phase: "tasks",
      me: "p2",
      tasks: { solo: { done: true, found: 3 } } as View["tasks"],
    }),
  );
  assert.match(waitStart.title, /请开始音轨校验/);
});

test("after a search finishes, unpublished cards must be published", () => {
  const g = nextStep(
    view({
      phase: "tasks",
      me: "p1",
      tasks: {
        solo: { player: "p1", done: true, found: 3 },
        duo: { done: true },
      } as View["tasks"],
      cards: [{ id: "S1", title: "线索一", text: "……" }],
      shared: [],
    }),
  );
  assert.match(g.title, /请公开你的线索/);
});

test("when public cards can be combined, ask to combine them", () => {
  const g = nextStep(
    view({
      phase: "tasks",
      combinable: 2,
      tasks: {
        solo: { done: true, found: 3 },
        duo: { done: true },
      } as View["tasks"],
    }),
  );
  assert.equal(g.title, "把已公开的线索组合看看");
  assert.match(g.body, /计时任务已完成|搜证和校验都已完成/);
});

test("a team penalty asks for a nominee, then for confirmation", () => {
  const need = nextStep(
    view({
      phase: "tasks",
      penalty: { id: "pen", reason: "初步猜想不足3项" },
    }),
  );
  assert.match(need.title, /请先处理这次试错/);
  assert.match(need.body, /提名/);
  const mine = nextStep(
    view({
      phase: "tasks",
      penalty: { id: "pen", reason: "初步猜想不足3项", target: "p1" },
    }),
  );
  assert.match(mine.title, /请确认是否承担这1血/);
});

test("solo penalty copy can name a colleague", () => {
  const g = nextStep(
    view({
      mode: "solo",
      phase: "tasks",
      penalty: { id: "pen", reason: "初步猜想不足3项", target: "p2" },
      players: [
        player({ id: "p1", name: "甲", skill: "medic" }),
        player({
          id: "p2",
          name: "顾晚",
          skill: "shield",
          companion: true,
        }),
        player({
          id: "p3",
          name: "沈予",
          skill: "insight",
          companion: true,
        }),
      ],
    }),
  );
  assert.match(g.body, /顾晚/);
});

test("deduction asks for the final testimony", () => {
  const g = nextStep(
    view({
      phase: "deduction",
      combinable: 0,
    }),
  );
  assert.equal(g.title, "可以写还原证词了");
  assert.match(g.body, /五个猜想|完整叙述/);
});

test("ended shift points to the archive, not a next action", () => {
  assert.match(nextStep(view({ phase: "ended" })).title, /已经归档/);
});

test("guidance copy does not name protected clues or ids", () => {
  const samples = [
    nextStep(view({ phase: "hypothesis" })),
    nextStep(
      view({
        phase: "tasks",
        hypothesisCount: 4,
        tasks: { solo: { found: 0 } } as View["tasks"],
      }),
    ),
    nextStep(view({ phase: "deduction", combinable: 1 })),
  ];
  const blob = samples.map(text).join("\n");
  for (const banned of ["洪水报警单", "带压痕的签名", "tokenHash", "F1", "TRUTH"])
    assert.equal(blob.includes(banned), false);
});

test("snapshot keeps locked hypotheses for later review, not the live draft", async () => {
  const { game, r, start, act, creds } = setup();
  await start();
  const draft = game.snapshot(r, creds[0].playerId);
  assert.equal(draft.phase, "hypothesis");
  assert.equal(draft.hypotheses, undefined);
  await act(0, { type: "hypotheses", guesses });
  const locked = game.snapshot(r, creds[0].playerId);
  assert.equal(locked.phase, "tasks");
  assert.deepEqual(locked.hypotheses, guesses);
  assert.equal(typeof locked.hypothesisCount, "number");
  assert.equal(locked.hypothesisDraft, undefined);
});

test("snapshot combinable counts only unfinished public pairs", async () => {
  const { game, r, tasks, solve, act, creds } = setup();
  await tasks();
  await solve();
  assert.equal(game.snapshot(r, creds[0].playerId).combinable, 0);
  for (const id of r.players[0].cards.filter((c) => c !== "TIP"))
    await act(0, { type: "publish", card: id });
  assert.equal(game.snapshot(r, creds[0].playerId).combinable, 0);
  for (const id of r.players[2].cards.filter((c) => c !== "TIP"))
    await act(2, { type: "publish", card: id });
  assert.equal(game.snapshot(r, creds[0].playerId).combinable, 3);
  await act(0, { type: "combine", a: "S1", b: "D1" });
  assert.equal(game.snapshot(r, creds[0].playerId).combinable, 2);
});
