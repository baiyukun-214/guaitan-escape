import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Game } from "../server/game.js";
import { HostAI } from "../server/ai.js";
import { TRUTH } from "../server/story.js";
import { guesses, solution, flushCompanions } from "./helpers.js";

function setupSolo() {
  let now = 100000;
  const game = new Game(
    new HostAI({ enabled: false, timeout: 1000 }),
    () => {},
    () => now,
  );
  const creds = game.create("甲", { solo: true });
  const r = game.rooms.get(creds.code)!;
  const act = (action: any, extra: any = {}) =>
    game.command(r, creds.playerId, { id: randomUUID(), action, ...extra });
  const tick = (ms: number) => (now += ms);
  const flush = () => flushCompanions(game, r, tick);
  return { game, r, creds, act, tick, flush };
}

test("solo room: two scripted colleagues sit in, outsiders cannot join, no seat impersonation", async () => {
  const { game, r, creds, act } = setupSolo();
  assert.equal(r.mode, "solo");
  assert.equal(r.players.length, 3);
  assert.equal(r.players.filter((p) => p.companion).length, 2);
  assert.deepEqual(
    r.players.filter((p) => p.companion).map((p) => p.name),
    ["顾晚", "沈予"],
  );
  assert.ok(r.players.every((p) => (p.companion ? p.skill : true)));
  assert.throws(() => game.join(r.code, "闯入者"), /不可加入/);
  const view = game.snapshot(r, creds.playerId);
  assert.equal(view.mode, "solo");
  assert.equal(view.reveal, undefined);
  assert.ok(view.players.every((p) => p.companion || p.id === creds.playerId));
  assert.ok(view.players.filter((p) => p.companion).every((p) => p.connected));
  const other = r.players.find((p) => p.companion)!.id;
  await assert.rejects(
    act({ type: "skill", skill: "medic" }, { actor: other }),
    /不能代替/,
  );
});

test("solo: player searches, colleagues complete timing, share and combine, never dump the truth", async () => {
  const { r, creds, act, flush } = setupSolo();
  await act({ type: "skill", skill: "medic" });
  await act({ type: "start", solo: creds.playerId });
  await flush();
  await act({ type: "hypotheses", guesses });
  assert.equal(r.phase, "tasks");
  for (const answer of [
    "断开红色电源",
    "核对纸质签名和闸机日志",
    "上层检修梯手动绞盘",
  ])
    await act({ type: "search", answer });
  for (const card of r.players[0].cards) await act({ type: "publish", card });
  await flush();
  assert.equal(r.solo.done, true);
  assert.equal(r.duo.done, true);
  assert.equal(r.phase, "deduction");
  assert.ok(r.shared.includes("S1"));
  assert.ok(r.shared.includes("D1"));
  assert.ok(r.shared.includes("C1"));
  assert.ok(r.shared.includes("C2"));
  assert.ok(r.shared.includes("C3"));
  const log = r.logs.map((l) => l.text).join("\n");
  assert.ok(!log.includes(TRUTH));
  assert.equal(r.outcome, undefined);
  assert.equal(r.attempts.length, 0);
  await flush();
  assert.equal(r.phase, "deduction");
  await act({ type: "truth", text: solution });
  assert.equal(r.phase, "ended");
  assert.match(r.outcome!, /信号留存/);
});

test("solo: a colleague searches the other line while the player stays on the timing desk", async () => {
  const { r, creds, act, flush, tick } = setupSolo();
  await act({ type: "skill", skill: "medic" });
  const searcher = r.players.find((p) => p.companion)!.id;
  await act({ type: "start", solo: searcher });
  await act({ type: "hypotheses", guesses });
  await flush();
  assert.equal(r.solo.done, true);
  assert.ok(r.players.find((p) => p.id === searcher)!.cards.length >= 3);
  const me = r.duo.players.includes(creds.playerId);
  assert.equal(me, true);
  if (r.duo.timer === creds.playerId) {
    for (let n = 0; n < 3; n++) {
      await act({ type: "hold" });
      tick(7000);
      await act({ type: "release" });
      await flush();
    }
  } else {
    for (let n = 0; n < 3; n++) {
      await flush();
      assert.equal(r.duo.elapsed !== undefined || r.duo.done, true);
      if (r.duo.done) break;
      const seconds = Math.round((r.duo.elapsed ?? 0) / 1000);
      await act({ type: "guessTime", seconds });
    }
    await flush();
  }
  assert.equal(r.duo.done, true);
  assert.equal(r.phase, "deduction");
  await flush();
  assert.ok(r.shared.length >= 9);
  assert.equal(r.phase, "deduction");
});

test("solo: nominated colleague accepts the team penalty so the shift is not stuck", async () => {
  const { r, creds, act, flush } = setupSolo();
  await act({ type: "skill", skill: "medic" });
  await act({ type: "start", solo: creds.playerId });
  await act({ type: "hypotheses", guesses: Array(5).fill("不知道") });
  assert.ok(r.penalty);
  const colleague = r.players.find((p) => p.companion)!;
  const hp = colleague.hp;
  await act({ type: "nominate", target: colleague.id });
  await flush();
  assert.equal(r.penalty, undefined);
  assert.equal(colleague.hp, hp - 1);
  assert.equal(r.phase, "tasks");
});
