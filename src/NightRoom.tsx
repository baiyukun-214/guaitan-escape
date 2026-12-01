import React, { useEffect, useRef } from "react";

export type NightScene = "menu" | "landing" | "duty" | "ended";

const DROPS = [
  { left: 18, top: 14, delay: 0, duration: 12, size: 6 },
  { left: 27, top: 22, delay: 2.4, duration: 14, size: 8 },
  { left: 36, top: 8, delay: 5.1, duration: 11, size: 5 },
  { left: 44, top: 28, delay: 1.2, duration: 15, size: 7 },
  { left: 52, top: 12, delay: 7.8, duration: 13, size: 9 },
  { left: 61, top: 19, delay: 3.3, duration: 16, size: 6 },
  { left: 69, top: 9, delay: 0.8, duration: 12, size: 7 },
  { left: 76, top: 25, delay: 6.4, duration: 14, size: 8 },
  { left: 83, top: 16, delay: 4.0, duration: 11, size: 5 },
  { left: 31, top: 36, delay: 8.6, duration: 15, size: 6 },
  { left: 58, top: 33, delay: 2.0, duration: 13, size: 7 },
  { left: 72, top: 38, delay: 9.2, duration: 17, size: 6 },
  { left: 41, top: 6, delay: 10.5, duration: 12, size: 5 },
  { left: 88, top: 21, delay: 1.7, duration: 14, size: 8 },
  { left: 22, top: 31, delay: 5.9, duration: 16, size: 6 },
  { left: 65, top: 5, delay: 3.8, duration: 13, size: 5 },
];

type Streak = {
  x: number;
  y: number;
  len: number;
  speed: number;
  width: number;
  alpha: number;
  drift: number;
};

export function NightRoom({ scene }: { scene: NightScene }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof requestAnimationFrame !== "function") return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduced = motion?.matches ?? false;
    let raf = 0;
    let running = false;
    let last = 0;
    let streaks: Streak[] = [];

    const spawn = (w: number, h: number, scattered = false): Streak => ({
      x: Math.random() * w,
      y: scattered ? Math.random() * h : -24 - Math.random() * 90,
      len: 10 + Math.random() * 18,
      speed: 500 + Math.random() * 420,
      width: 0.65 + Math.random() * 0.9,
      alpha: 0.1 + Math.random() * 0.2,
      drift: -22 + Math.random() * 10,
    });

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
      const tight = coarse || w < 760;
      const dpr = Math.min(window.devicePixelRatio || 1, tight ? 1.25 : 1.5);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = tight ? (w < 400 ? 28 : 40) : 88;
      streaks = Array.from({ length: count }, () => spawn(w, h, true));
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || reduced || !running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(232, 224, 208, 1)";
      ctx.lineCap = "round";
      for (const drop of streaks) {
        drop.y += drop.speed * dt;
        drop.x += drop.drift * dt;
        if (drop.y > h + 28 || drop.x < -20 || drop.x > w + 20)
          Object.assign(drop, spawn(w, h));
        ctx.globalAlpha = drop.alpha;
        ctx.lineWidth = drop.width;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + drop.drift * 0.04, drop.y + drop.len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const start = () => {
      if (running || reduced) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };
    const onMotion = () => {
      reduced = motion?.matches ?? false;
      if (reduced) stop();
      else start();
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    motion?.addEventListener?.("change", onMotion);
    const onVis = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      motion?.removeEventListener?.("change", onMotion);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div className={"night-room night-room-" + scene} aria-hidden="true">
      <picture>
        <source type="image/webp" srcSet="/art/rain-night.webp" />
        <img
          className="night-art"
          src="/art/rain-night.jpg"
          alt=""
          width={1280}
          height={720}
        />
      </picture>
      <canvas ref={canvasRef} className="night-rain" />
      <div className="night-flash" />
      <div className="night-drops">
        {DROPS.map((drop, i) => (
          <span
            key={i}
            className="night-drop"
            style={{
              left: drop.left + "%",
              top: drop.top + "%",
              width: drop.size,
              height: drop.size * 1.65,
              animationDelay: drop.delay + "s",
              animationDuration: drop.duration + "s",
            }}
          />
        ))}
      </div>
      <div className="night-lamp" />
      <div className="night-vignette" />
    </div>
  );
}
