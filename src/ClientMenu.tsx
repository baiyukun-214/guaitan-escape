import React, { type RefObject } from "react";

export const STORIES = [
  {
    id: "night-call" as const,
    title: "夜班来电",
    tag: "档案 001 · 可独自值班",
    duration: "约 30—45 分钟",
    blurb: "今晚是热线最后一班，机房明早拆除。封存的线路却突然亮了。",
    open: true,
  },
  {
    id: "next-shift" as const,
    title: "下一班次",
    tag: "即将开放",
    blurb: "这份档案还在整理，暂时不能调阅。",
    open: false,
  },
  {
    id: "sealed" as const,
    title: "封存柜",
    tag: "尚未解封",
    blurb: "柜门仍锁着。有新班次时，会在目录里亮起。",
    open: false,
  },
];

export function ClientHome({ onOpen }: { onOpen: () => void }) {
  return (
    <main className="client-home">
      <section className="client-lobby">
        <div className="eyebrow">夜班档案</div>
        <h1>怪谈逃生</h1>
        <p className="client-lead">
          接线台已接通。今晚要调阅哪一份剧本，请从目录里选。
        </p>
        <div className="board-lamps" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} className={i % 3 === 0 ? "lit" : ""} />
          ))}
        </div>
      </section>
      <section className="catalog" aria-label="剧本目录">
        {STORIES.map((story) =>
          story.open ? (
            <button
              key={story.id}
              type="button"
              className="title-card is-open"
              onClick={onOpen}
            >
              <span className="title-cover" aria-hidden="true" />
              <span className="title-meta">
                <span className="title-tag">{story.tag}</span>
                <h2>{story.title}</h2>
                <span className="title-blurb">{story.blurb}</span>
                <span className="title-cta">进入剧本 →</span>
              </span>
            </button>
          ) : (
            <article
              key={story.id}
              className="title-card is-locked"
              aria-disabled="true"
            >
              <div className="title-cover is-dim" aria-hidden="true" />
              <div className="title-meta">
                <span className="title-tag">{story.tag}</span>
                <h2>{story.title}</h2>
                <p className="title-blurb">{story.blurb}</p>
              </div>
            </article>
          ),
        )}
      </section>
    </main>
  );
}

export function StoryGate({
  name,
  setName,
  nameHint,
  setNameHint,
  nameRef,
  code,
  setCode,
  busy,
  health,
  enter,
  onBack,
}: {
  name: string;
  setName: (value: string) => void;
  nameHint: boolean;
  setNameHint: (value: boolean) => void;
  nameRef: RefObject<HTMLInputElement | null>;
  code: string;
  setCode: (value: string) => void;
  busy: boolean;
  health?: { aiMode: string; devAvailable: boolean };
  enter: (join: boolean, kind?: "live" | "dev" | "solo") => void;
  onBack: () => void;
}) {
  const story = STORIES[0];
  return (
    <main className="story-gate">
      <button type="button" className="text-button gate-back" onClick={onBack}>
        ← 返回目录
      </button>
      <article className="gate-cover">
        <div className="title-cover" aria-hidden="true" />
        <div className="gate-copy">
          <div className="eyebrow">槐桥求助热线 · 最后一班</div>
          <p className="hero-kicker">CASE FILE 001 / 原创故事</p>
          <h1>
            夜班<span>来电</span>
          </h1>
          <p className="hero-english">The last shift at the municipal line</p>
          <p className="title-blurb">{story.blurb}</p>
          <div className="hero-tags">
            <span>可独自值班</span>
            <span>也可三人合作</span>
            <span>{story.duration}</span>
          </div>
        </div>
      </article>
      <section className="entry panel desk-plate">
        <div className="eyebrow">值班台 / NO ACCOUNT NEEDED</div>
        <h2>坐到灯下来</h2>
        <p>
          填一个昵称，就可以独自值完这班。邻席两位同事会按规程配合，结论仍由你来下。
        </p>
        <label>
          接线员昵称
          <input
            ref={nameRef}
            value={name}
            maxLength={16}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim()) setNameHint(false);
            }}
            placeholder="今晚怎么称呼你？"
            aria-invalid={nameHint && !name.trim()}
            aria-describedby={nameHint ? "name-hint" : undefined}
          />
        </label>
        {nameHint && !name.trim() && (
          <small id="name-hint" className="field-hint" role="status">
            请先填一个接线员昵称。
          </small>
        )}
        <button
          className="primary"
          disabled={busy}
          onClick={() => enter(false, "solo")}
        >
          独自值完这班 <span>→</span>
        </button>
        <p className="entry-note">不必等人到齐。你只坐自己的位子。</p>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => enter(false)}
        >
          开启三人接线台
        </button>
        <div className="divider">或加入已有房间</div>
        <div className="join">
          <input
            aria-label="六位房间码"
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="6位房间码"
          />
          <button
            disabled={busy || code.length !== 6}
            onClick={() => enter(true)}
          >
            接入
          </button>
        </div>
        <div className="mode-label">
          {health?.aiMode ?? "正在确认主持模式…"}
        </div>
        <small className="muted">
          当前仅本机/已开放的局域网可连接，不代表已部署互联网。三人局请各用一台设备，并用外部语音交流。
        </small>
        {health?.devAvailable && (
          <button
            className="dev-button"
            disabled={busy}
            onClick={() => enter(false, "dev")}
          >
            开发试玩：一人切换三席（独立沙盒）
          </button>
        )}
      </section>
    </main>
  );
}
