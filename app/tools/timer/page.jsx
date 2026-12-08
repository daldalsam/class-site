"use client";
// 수업 도구 — 타이머
import { useEffect, useRef, useState } from "react";

// 처음에 보이는 시간(분)
const DEFAULT_MINUTES = 3;

// 바로 고르는 시간(분)
const PRESETS = [1, 3, 5, 10];

// 남은 초를 「03:00」 꼴로 바꿉니다.
function format(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// 끝났을 때 「삐 삐 삐」
function beep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    [0, 0.4, 0.8].forEach((start) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + 0.25);
    });
  } catch {
    // 소리를 낼 수 없는 브라우저면 조용히 넘어갑니다.
  }
}

export default function TimerPage() {
  const [total, setTotal] = useState(DEFAULT_MINUTES * 60); // 정한 시간(초)
  const [left, setLeft] = useState(DEFAULT_MINUTES * 60); // 남은 시간(초)
  const [running, setRunning] = useState(false);
  const endAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const remain = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(remain);
      if (remain === 0) {
        setRunning(false);
        beep();
      }
    }, 200);
    return () => clearInterval(id);
  }, [running]);

  function start() {
    if (left === 0) return;
    endAt.current = Date.now() + left * 1000;
    setRunning(true);
  }

  function pause() {
    setRunning(false);
  }

  function reset(seconds = total) {
    setRunning(false);
    setTotal(seconds);
    setLeft(seconds);
  }

  function addMinute(delta) {
    const next = Math.max(60, Math.min(99 * 60, total + delta * 60));
    reset(next);
  }

  return (
    <article>
      <h1>타이머</h1>
      <div className={left === 0 ? "timer-display done" : "timer-display"}>
        {left === 0 ? "끝!" : format(left)}
      </div>
      <div className="row timer-buttons">
        {running ? (
          <button onClick={pause}>멈춤</button>
        ) : (
          <button onClick={start} disabled={left === 0}>
            시작
          </button>
        )}
        <button className="secondary" onClick={() => reset()}>
          처음으로
        </button>
      </div>
      <div className="row timer-buttons" style={{ marginTop: 16 }}>
        <button className="secondary" onClick={() => addMinute(-1)} disabled={running}>
          −1분
        </button>
        {PRESETS.map((m) => (
          <button key={m} className="secondary" onClick={() => reset(m * 60)} disabled={running}>
            {m}분
          </button>
        ))}
        <button className="secondary" onClick={() => addMinute(1)} disabled={running}>
          +1분
        </button>
      </div>
    </article>
  );
}
