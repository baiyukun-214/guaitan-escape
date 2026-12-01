import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { JSDOM } from "jsdom";
import type { io } from "socket.io-client";
import { App } from "../src/App.js";
import { Game } from "../server/game.js";
import { HostAI } from "../server/ai.js";
import type { Credentials } from "../src/shared.js";
import { guesses } from "./helpers.js";

// Non-browser DOM only: no browser automation, real URLs, or HTTP requests.
async function fixture(t: TestContext) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://game.test",
  });
  const globals: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    localStorage: dom.window.localStorage,
    confirm: () => true,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = new Map(
    Object.keys(globals).map((k) => [
      k,
      Object.getOwnPropertyDescriptor(globalThis, k),
    ]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  const { render, fireEvent, act, cleanup, waitFor } =
    await import("@testing-library/react");
  const game = new Game(new HostAI({ enabled: false, timeout: 1000 }));
  const createRoom = (name = "byk") => {
    const c = game.create(name, true);
    game.rooms.get(c.code)!.players.forEach((p) => {
      p.skill = "medic";
    });
    return c;
  };
  const first = createRoom();
  localStorage.setItem("night-call-session", JSON.stringify(first));
  const sockets: FakeSocket[] = [],
    packets: any[] = [];
  class FakeSocket {
    connected = true;
    listeners = new Map<string, ((...a: any[]) => void)[]>();
    viewId: string;
    constructor(public credentials: Credentials) {
      this.viewId = credentials.playerId;
    }
    on(event: string, listener: (...a: any[]) => void) {
      this.listeners.set(event, [
        ...(this.listeners.get(event) ?? []),
        listener,
      ]);
      return this;
    }
    receive(event: string, ...args: any[]) {
      this.listeners.get(event)?.forEach((fn) => fn(...args));
    }
    publish() {
      this.receive(
        "state",
        game.snapshot(game.rooms.get(this.credentials.code)!, this.viewId),
      );
    }
    disconnect() {
      this.connected = false;
    }
    timeout() {
      return this;
    }
    async emitWithAck(event: string, packet: any) {
      assert.equal(event, "action");
      packets.push(packet);
      try {
        await game.command(
          game.rooms.get(this.credentials.code)!,
          this.credentials.playerId,
          packet,
        );
        this.publish();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    }
    emit(event: string, playerId: string, ack: (result: any) => void) {
      assert.equal(event, "view");
      this.viewId = playerId;
      this.publish();
      ack({ ok: true });
    }
  }
  const connect = (() => {
    const credentials = JSON.parse(localStorage.getItem("night-call-session")!);
    const s = new FakeSocket(credentials);
    sockets.push(s);
    queueMicrotask(() => {
      s.receive("connect");
      s.publish();
    });
    return s;
  }) as unknown as typeof io;
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (async (path: string, options?: RequestInit) => {
    if (path === "/api/health")
      return {
        json: async () => ({
          aiMode: "离线试玩主持（非AI）",
          devAvailable: true,
        }),
      };
    assert.equal(path, "/api/rooms");
    const body = JSON.parse(options!.body as string);
    if (body.solo) {
      return {
        ok: true,
        json: async () => game.create(body.name, { solo: true }),
      };
    }
    assert.equal(body.dev, true);
    return { ok: true, json: async () => createRoom(body.name) };
  }) as typeof fetch;
  const ui = render(React.createElement(App, { connect }));
  t.after(async () => {
    await act(async () => cleanup());
    await new Promise<void>((resolve) => setImmediate(resolve));
    globalThis.fetch = savedFetch;
    dom.window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const select = () => ui.getByLabelText(/单人搜证者/) as HTMLSelectElement;
  const start = () => ui.getByRole("button", { name: /三人就位.*开始值班/ });
  await waitFor(() =>
    assert.equal((start() as HTMLButtonElement).disabled, false),
  );
  return {
    game,
    first,
    sockets,
    packets,
    ui,
    fireEvent,
    act,
    waitFor,
    select,
    start,
  };
}

test("actual lobby: untouched default select submits a player ID, not the displayed nickname", async (t) => {
  const x = await fixture(t);
  assert.equal(x.select().selectedOptions[0].textContent, "byk");
  assert.equal(x.select().value, x.first.playerId);
  await x.act(async () => {
    x.fireEvent.click(x.start());
  });
  await x.waitFor(() =>
    assert.equal(x.game.rooms.get(x.first.code)!.phase, "hypothesis"),
  );
  assert.equal(x.packets.at(-1).action.solo, x.first.playerId);
});

test("actual lobby regression: leave A, create B without reload, default byk selection must submit B ID", async (t) => {
  const x = await fixture(t);
  x.fireEvent.click(x.ui.getByRole("button", { name: "返回目录" }));
  await x.waitFor(() => x.ui.getByRole("heading", { name: "怪谈逃生" }));
  x.fireEvent.click(x.ui.getByRole("button", { name: /夜班来电/ }));
  await x.waitFor(() => x.ui.getByLabelText("接线员昵称"));
  x.fireEvent.change(x.ui.getByLabelText("接线员昵称"), {
    target: { value: "byk" },
  });
  x.fireEvent.click(
    x.ui.getByRole("button", { name: /开发试玩：一人切换三席/ }),
  );
  await x.waitFor(() => assert.equal(x.sockets.length, 2));
  await x.waitFor(() =>
    assert.equal((x.start() as HTMLButtonElement).disabled, false),
  );
  const second = x.sockets[1].credentials;
  assert.notEqual(second.playerId, x.first.playerId);
  // Native select looks correct even in the broken code: React was keeping an invalid old value.
  assert.equal(x.select().selectedOptions[0].textContent, "byk");
  assert.equal(x.select().value, second.playerId);
  await x.act(async () => {
    x.fireEvent.click(x.start());
  });
  await x.waitFor(() =>
    assert.equal(x.game.rooms.get(second.code)!.phase, "hypothesis"),
  );
  assert.equal(x.packets.at(-1).action.solo, second.playerId);
  assert.equal(x.ui.queryByRole("alert"), null);
});

test("actual lobby: manual selection survives sandbox seat switches and reconnect state broadcasts", async (t) => {
  const x = await fixture(t),
    r = x.game.rooms.get(x.first.code)!,
    other = r.players[2].id;
  x.fireEvent.change(x.select(), { target: { value: other } });
  x.fireEvent.change(x.ui.getByLabelText("切换试玩席位"), {
    target: { value: r.players[1].id },
  });
  x.fireEvent.change(x.ui.getByLabelText("切换试玩席位"), {
    target: { value: r.host },
  });
  await x.act(async () => {
    x.sockets[0].receive("disconnect");
    x.sockets[0].receive("connect");
    x.sockets[0].publish();
  });
  assert.equal(x.select().value, other);
  await x.act(async () => {
    x.fireEvent.click(x.start());
  });
  await x.waitFor(() => assert.equal(r.phase, "hypothesis"));
  assert.equal(r.solo.player, other);
});

test("landing: empty nickname shows an inline hint and focuses the field", async (t) => {
  const x = await fixture(t);
  x.fireEvent.click(x.ui.getByRole("button", { name: "返回目录" }));
  await x.waitFor(() => x.ui.getByRole("heading", { name: "怪谈逃生" }));
  x.fireEvent.click(x.ui.getByRole("button", { name: /夜班来电/ }));
  const input = (await x.waitFor(() =>
    x.ui.getByLabelText("接线员昵称"),
  )) as HTMLInputElement;
  await x.act(async () => {
    x.fireEvent.click(x.ui.getByRole("button", { name: /独自值完这班/ }));
  });
  assert.equal(x.ui.getByText("请先填一个接线员昵称。").id, "name-hint");
  assert.equal(document.activeElement, input);
});

test("after submitting the five guesses, the next step is shown and they can be reread", async (t) => {
  const x = await fixture(t);
  await x.act(async () => {
    x.fireEvent.click(x.start());
  });
  await x.waitFor(() =>
    x.ui.getByRole("heading", { name: "接下来请写下五个猜想" }),
  );
  const areas = x.ui.getAllByRole("textbox");
  assert.equal(areas.length, 5);
  for (const [i, g] of guesses.entries())
    x.fireEvent.change(areas[i], { target: { value: g } });
  await x.act(async () => {
    x.fireEvent.click(x.ui.getByRole("button", { name: /提交五个猜想/ }));
  });
  await x.waitFor(() =>
    x.ui.getByRole("heading", { name: "现在由你去检索档案" }),
  );
  assert.match(
    x.ui.getByRole("status").textContent ?? "",
    /五个猜想已记下/,
  );
  const details = document.getElementById(
    "hypotheses-review",
  ) as HTMLDetailsElement;
  assert.ok(details);
  assert.equal(details.querySelectorAll("textarea, input").length, 0);
  x.fireEvent.click(details.querySelector("summary")!);
  assert.equal(details.open, true);
  for (const [i, g] of guesses.entries()) {
    assert.match(details.textContent ?? "", new RegExp(g));
    assert.match(details.textContent ?? "", new RegExp(`0${i + 1}`));
  }
  details.open = false;
  await x.act(async () => {
    window.location.hash = "#hypotheses-review";
    window.dispatchEvent(new window.Event("hashchange"));
  });
  assert.equal(details.open, true);
  assert.ok(x.ui.getAllByRole("link", { name: "回看猜想" }).length >= 1);
});

test("client home lists 夜班来电 as a playable story and keeps the others locked", async (t) => {
  const x = await fixture(t);
  x.fireEvent.click(x.ui.getByRole("button", { name: "返回目录" }));
  await x.waitFor(() => x.ui.getByRole("heading", { name: "怪谈逃生" }));
  assert.equal(x.ui.queryByRole("button", { name: /独自值完这班/ }), null);
  const catalog = x.ui.getByRole("region", { name: "剧本目录" });
  // section with aria-label becomes region
  assert.match(catalog.textContent ?? "", /夜班来电/);
  assert.match(catalog.textContent ?? "", /即将开放/);
  assert.match(catalog.textContent ?? "", /尚未解封/);
  x.fireEvent.click(x.ui.getByRole("button", { name: /夜班来电/ }));
  await x.waitFor(() =>
    x.ui.getByRole("button", { name: /独自值完这班/ }),
  );
  x.fireEvent.click(x.ui.getByRole("button", { name: "← 返回目录" }));
  await x.waitFor(() => x.ui.getByRole("heading", { name: "怪谈逃生" }));
});

test("in-game tabs switch the play screen without needing a long page", async (t) => {
  const x = await fixture(t);
  const root = document.querySelector(".play-root") as HTMLElement;
  const tabs = x.ui.getByRole("navigation", { name: "值班台分页" });
  assert.equal(root.getAttribute("data-play-screen"), "duty");
  x.fireEvent.click(x.ui.getByRole("button", { name: "共享" }));
  assert.equal(root.getAttribute("data-play-screen"), "board");
  x.fireEvent.click(x.ui.getByRole("button", { name: /线索/ }));
  assert.equal(root.getAttribute("data-play-screen"), "hand");
  x.fireEvent.click(x.ui.getByRole("button", { name: "任务" }));
  assert.equal(root.getAttribute("data-play-screen"), "duty");
  assert.ok(tabs.contains(x.ui.getByRole("button", { name: "任务" })));
  await x.act(async () => {
    x.fireEvent.click(x.start());
  });
  const areas = await x.waitFor(() => {
    const list = x.ui.getAllByRole("textbox");
    assert.equal(list.length, 5);
    return list;
  });
  for (const [i, g] of guesses.entries())
    x.fireEvent.change(areas[i], { target: { value: g } });
  await x.act(async () => {
    x.fireEvent.click(x.ui.getByRole("button", { name: /提交五个猜想/ }));
  });
  await x.waitFor(() =>
    x.ui.getByRole("heading", { name: "现在由你去检索档案" }),
  );
  x.fireEvent.click(x.ui.getByRole("link", { name: "回看猜想" }));
  assert.equal(root.getAttribute("data-play-screen"), "notes");
  const details = document.getElementById(
    "hypotheses-review",
  ) as HTMLDetailsElement;
  assert.ok(details);
  x.fireEvent.click(details.querySelector("summary")!);
  assert.match(details.textContent ?? "", new RegExp(guesses[0]));
});
