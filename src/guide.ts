import type { View } from "./shared";
import { SKILLS } from "./shared";

export const AXES = [
  "事故是什么、发生在哪里？",
  "今晚声音的来源是什么？",
  "谁切断了什么？",
  "清空报告是否真实、是谁写的？",
  "谁利用哪条线路继续救援？",
];

export type Guide = { title: string; body: string };

const nameOf = (view: View, id: string) =>
  view.players.find((p) => p.id === id)?.name ?? "队友";

const skillName = (view: View) => {
  const me = view.players.find((p) => p.id === view.me);
  return SKILLS.find((s) => s.id === me?.skill)?.name;
};

const unpublished = (view: View) =>
  view.cards.filter(
    (c) => c.id !== "TIP" && !view.shared.some((s) => s.id === c.id),
  );

const colleagues = (view: View) =>
  view.players
    .filter((p) => p.companion)
    .map((p) => p.name)
    .join("、");

export function nextStep(view: View): Guide {
  const me = view.players.find((p) => p.id === view.me);
  const solo = view.mode === "solo";
  const others = colleagues(view);

  if (view.phase === "ended")
    return {
      title: "这一班已经归档",
      body: "你可以回看线索、猜想，以及解封后的底稿。要再值一班，请退出后开新房。",
    };

  if (view.penalty) {
    if (view.penalty.target === view.me)
      return {
        title: "请确认是否承担这1血",
        body: "你被提名了。确认后扣1血；拒绝或超时不扣血，之后可以重新协商。处理完才能继续。",
      };
    if (view.penalty.target)
      return {
        title: "正在等待本人确认",
        body: solo
          ? `已提名${nameOf(view, view.penalty.target)}。同事会确认承担；若拒绝或超时，可重新提名。`
          : `已提名${nameOf(view, view.penalty.target)}。需本人确认后才会扣血；拒绝或超时后可重新提名。`,
      };
    return {
      title: "请先处理这次试错",
      body: solo
        ? "请提名一位有血量的人承担1血：你可以自己来，也可以请邻席同事承担。被提名者确认后才能继续。"
        : "请提名一位有血量的接线员承担1血，并由本人确认。处理完才能继续下一步。",
    };
  }

  if (view.phase === "lobby") {
    const unskilled = view.players.filter((p) => !p.skill);
    if (!me?.skill)
      return {
        title: "先选一件值班装备",
        body:
          view.players.length < 3 && view.mode === "live"
            ? "请从下面三件装备里选一件，并把房间码告诉另外两位接线员。人到齐并选好后，由房主开始值班。"
            : solo
              ? "请从下面三件装备里选一件。选好后，指定谁去查档案，就可以开始值班。"
              : "请从下面三件装备里选一件。三人到齐并选好后，由房主指定搜证者并开始值班。",
      };
    if (unskilled.length)
      return {
        title: "装备已选好",
        body: `你已选好「${skillName(view)}」。请等待其余接线员选好装备，再由房主开始值班。`,
      };
    if (view.host === view.me)
      return {
        title: "可以开始值班了",
        body: solo
          ? `请指定谁去查档案：你可以自己翻柜，或把档案柜交给${others || "同事"}。其余两人做音轨校验。选定后点击开始值班。`
          : "请指定单人搜证者（其余两人组成音轨校验组），然后点击开始值班。",
      };
    return {
      title: "请稍候",
      body: "你已准备就绪，正在等待房主开始值班。",
    };
  }

  if (view.phase === "hypothesis") {
    if (view.aiStatus.startsWith("AI 不可用") && view.hypothesisDraft)
      return {
        title: "五项原文还在，请再提交一次",
        body: "刚才未能完成判定，未扣血。可直接重试，或改用离线判定后再提交。",
      };
    return {
      title: "接下来请写下五个猜想",
      body: "按五个方向各写一项并提交。只公布正确总数，不会标明哪一项命中。正确不少于3项不扣血。",
    };
  }

  if (view.phase === "tasks") {
    const searcher = nameOf(view, view.tasks.solo.player);
    const amSearcher = view.me === view.tasks.solo.player;
    const amTimer = view.me === view.tasks.duo.timer;
    const amGuesser = view.me === view.tasks.duo.guesser;
    const counted =
      view.hypothesisCount === undefined
        ? ""
        : `五个猜想已记下，5项中答对${view.hypothesisCount}项。`;
    const left = view.tasks.solo.total - view.tasks.solo.found;

    if (amSearcher && !view.tasks.solo.done)
      return {
        title:
          view.tasks.solo.found === 0
            ? "现在由你去检索档案"
            : `继续检索档案，还剩${left}张`,
        body:
          (view.tasks.solo.found === 0 && counted ? counted : "") +
          "请按下面的提示描述操作，安全取出线索。取得的线索也可随时公开到共享板。",
      };

    if (!view.tasks.duo.done && (amTimer || amGuesser)) {
      if (amTimer && view.tasks.duo.holding)
        return {
          title: "测试信号进行中",
          body: "在1到15秒内按下「停止测试信号」，然后由报时员报出完整秒数。",
        };
      if (amTimer && view.tasks.duo.ready)
        return {
          title: "测试音已停下",
          body: `请等待${nameOf(view, view.tasks.duo.guesser)}报出完整秒数。`,
        };
      if (amGuesser && view.tasks.duo.ready)
        return {
          title: "请报出完整秒数",
          body: `测试已停，秒数末位是${view.tasks.duo.hint}。请据此报出1到15之间的完整秒数。`,
        };
      if (amTimer)
        return {
          title: "请开始音轨校验",
          body:
            (view.tasks.solo.done ? "档案搜证已完成。" : "") +
            "请按「开始测试信号」，到点后停止，让搭档报时。错3次会扣报时员1血。",
        };
      return {
        title: "等待测试信号",
        body: solo
          ? `${nameOf(view, view.tasks.duo.timer)}会按下测试音。信号结束后，你再根据末位报出完整秒数。`
          : `请等待${nameOf(view, view.tasks.duo.timer)}开始并停止测试信号，再根据末位报时。`,
      };
    }

    if (unpublished(view).length)
      return {
        title: view.tasks.solo.done
          ? "搜证已完成，请公开你的线索"
          : "请把已有的线索公开到共享板",
        body: "未公开的手牌只有你能看见。公开后，队友才能对照、组合。",
      };

    if ((view.combinable ?? 0) > 0)
      return {
        title: "把已公开的线索组合看看",
        body:
          (view.tasks.duo.done && view.tasks.solo.done
            ? "搜证和校验都已完成。"
            : view.tasks.duo.done
              ? "计时任务已完成。"
              : view.tasks.solo.done
                ? "档案搜证已完成。"
                : "") +
          "共享板上有互相标注可关联的线索。请到共享板把它们组合起来。",
      };

    if (!view.tasks.solo.done)
      return {
        title: solo ? "档案柜交给同事了" : `档案搜证由${searcher}负责`,
        body: solo
          ? `${searcher}会按规程搜查，并把线索放到共享板上。你可先留意共享板，或等待音轨校验。`
          : `请等待${searcher}完成搜证并公开线索。你也可以先整理共享板上已有的内容。`,
      };

    if (!view.tasks.duo.done)
      return {
        title: "音轨校验还在进行",
        body: solo
          ? `${others || "同事"}正在校验音轨。完成后会把线索放到共享板上。`
          : "请等待音轨组完成校验并公开线索。",
      };

    return {
      title: "调查任务即将收束",
      body: "搜证与校验都已完成，即将进入还原阶段。也可先整理共享板上的线索。",
    };
  }

  if (view.phase === "deduction") {
    const last = view.attempts.at(-1)?.grade ?? "";
    const retry = /未判定|AI暂不可用/.test(last)
      ? "上次未能完成判定，未扣血，可改用离线判定后重试。"
      : view.attempts.length > 0
        ? "上次还原尚未完整。"
        : "搜证和校验都已完成。";
    if (me?.hp === 0)
      return {
        title: "你已零血，不能提交证词",
        body:
          retry +
          "你仍可公开和组合线索。请有血量的接线员来写证词；若全员零血，本局将结束。",
      };
    if (unpublished(view).length)
      return {
        title: "请先公开你手上的线索",
        body: retry + "把未公开的手牌放到共享板，再对照着写下完整证词。",
      };
    if ((view.combinable ?? 0) > 0)
      return {
        title: "把已公开的线索组合看看",
        body: retry + "共享板上还有互相标注可关联的线索。组合后再写下完整证词。",
      };
    return {
      title: "可以写还原证词了",
      body:
        retry +
        "请在下面用完整叙述把这一晚串起来，然后提交。可随时回看当初的五个猜想。",
    };
  }

  return {
    title: "请看操作台",
    body: "按本页提示继续当前步骤。",
  };
}
