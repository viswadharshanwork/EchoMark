import { useEffect, useRef } from 'react';

interface WaveformVisualizerProps {
  /** Web Audio AnalyserNode driving real-time frequency/time-domain rendering. */
  analyser: AnalyserNode | null;
  /** Whether audio is actively transmitting or listening. */
  active: boolean;
  /** Visual style preset. */
  mode?: 'transmit' | 'listen';
  /** Height in CSS pixels. */
  height?: number;
  className?: string;
}

export function WaveformVisualizer({
  analyser,
  active,
  mode = 'transmit',
  height = 112,
  className = '',
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const timeData = new Uint8Array(analyser ? analyser.fftSize : 128);
    const freqData = new Uint8Array(analyser ? analyser.frequencyBinCount : 64);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      resize();
      const width = canvas.clientWidth || 300;
      const h = canvas.clientHeight || height;
      const midY = h / 2;

      ctx.clearRect(0, 0, width, h);

      // Center guide line
      ctx.strokeStyle = active ? 'rgba(34, 211, 238, 0.16)' : 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      phase += active ? 0.09 : 0.025;

      const barCount = Math.max(24, Math.min(56, Math.floor(width / 10)));
      const gap = 3;
      const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);

      let hasLiveSignal = false;
      if (active && analyser) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
        for (let i = 0; i < freqData.length; i++) {
          if (freqData[i] > 6) {
            hasLiveSignal = true;
            break;
          }
        }
      }

      // Draw glowing bar spectrum
      const barGradient = ctx.createLinearGradient(0, 0, 0, h);
      if (mode === 'transmit') {
        barGradient.addColorStop(0, '#a5f3fc');
        barGradient.addColorStop(0.5, '#22d3ee');
        barGradient.addColorStop(1, '#0284c7');
      } else {
        barGradient.addColorStop(0, '#67e8f9');
        barGradient.addColorStop(0.5, '#38bdf8');
        barGradient.addColorStop(1, '#0ea5e9');
      }

      ctx.fillStyle = active ? barGradient : 'rgba(56, 189, 248, 0.22)';

      for (let i = 0; i < barCount; i++) {
        const normX = i / (barCount - 1);
        const envelope = Math.sin(normX * Math.PI); // taper smoothly at edges

        let amp: number;
        if (active && hasLiveSignal && analyser) {
          const bin = Math.min(
            freqData.length - 1,
            Math.floor(Math.pow(normX, 1.05) * freqData.length * 0.85),
          );
          const raw = freqData[bin] / 255;
          amp = Math.max(0.08, Math.min(1, raw * 1.15 * (0.45 + 0.55 * envelope)));
        } else if (active) {
          // Subtle animated carrier wave while active and waiting for energy
          const wave =
            0.5 +
            0.3 * Math.sin(phase * 1.8 + i * 0.38) +
            0.2 * Math.sin(phase * 3.1 - i * 0.22);
          amp = Math.max(0.09, wave * (mode === 'transmit' ? 0.55 : 0.26) * (0.35 + 0.65 * envelope));
        } else {
          // Calm ambient idle wave
          const wave = 0.5 + 0.5 * Math.sin(phase + i * 0.32);
          amp = (0.06 + wave * 0.12) * (0.35 + 0.65 * envelope);
        }

        const barH = Math.max(4, amp * (h * 0.82));
        const x = i * (barW + gap);
        const y = midY - barH / 2;
        const radius = Math.min(barW / 2, 3);

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, radius);
        ctx.fill();
      }

      // Overlay smooth oscilloscope trace when active
      if (active) {
        ctx.save();
        ctx.beginPath();
        ctx.lineWidth = 2;
        ctx.strokeStyle = mode === 'transmit' ? 'rgba(207, 250, 254, 0.92)' : 'rgba(125, 211, 252, 0.85)';
        ctx.shadowColor = 'rgba(34, 211, 238, 0.8)';
        ctx.shadowBlur = 10;

        const points = 96;
        for (let i = 0; i < points; i++) {
          const t = i / (points - 1);
          const x = t * width;
          const env = Math.sin(t * Math.PI);
          let yOffset = 0;

          if (hasLiveSignal && analyser) {
            const idx = Math.min(timeData.length - 1, Math.floor(t * timeData.length));
            yOffset = ((timeData[idx] - 128) / 128) * (h * 0.42);
          } else {
            yOffset =
              Math.sin(t * 14 + phase * 2.2) *
              (mode === 'transmit' ? h * 0.14 : h * 0.06) *
              env;
          }

          const y = midY + yOffset;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [analyser, active, mode, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      className={`block w-full ${className}`}
      aria-label={active ? 'Active audio waveform visualization' : 'Idle audio waveform'}
    />
  );
}
