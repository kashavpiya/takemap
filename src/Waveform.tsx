import { useEffect, useMemo, useState } from "react";
import { rate } from "./audio";
function stamp(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function Waveform({
  samples,
  player,
  onSeek,
  label,
}: {
  samples: Float32Array;
  player: HTMLAudioElement | null;
  onSeek: (s: number) => void;
  label: string;
}) {
  const [position, set] = useState(0);
  const duration = samples.length / rate;
  const path = useMemo(() => {
    const bars = [];
    for (let i = 0; i < 300; i++) {
      let peak = 0;
      for (
        let j = Math.floor((samples.length * i) / 300);
        j < (samples.length * (i + 1)) / 300;
        j++
      )
        peak = Math.max(peak, Math.abs(samples[j]));
      const h = Math.min(38, Math.max(1, Math.sqrt(peak) * 55));
      bars.push("M" + (i * 4 + 2) + " " + (40 - h) + "v" + 2 * h);
    }
    return bars.join("");
  }, [samples]);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      set(player?.currentTime ?? 0);
      if (player) id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [player]);
  const pct = duration ? (100 * position) / duration : 0;
  return (
    <div className="transport">
      <div className="track">
        <svg
          viewBox="0 0 1200 80"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={path} stroke="#729886" strokeWidth="2.5" />
          <path
            d={path}
            stroke="#17523a"
            strokeWidth="2.5"
            style={{ clipPath: "inset(0 " + (100 - pct) + "% 0 0)" }}
          />
        </svg>
        <div className="needle" style={{ left: pct + "%" }} />
        <input
          aria-label="Seek audio"
          type="range"
          min="0"
          max={duration}
          step=".01"
          value={position}
          onChange={(e) => onSeek(e.target.valueAsNumber)}
        />
      </div>
      <div className="row">
        <small>{stamp(position)}</small>
        <small>{label}</small>
        <small>{stamp(duration)}</small>
      </div>
    </div>
  );
}
