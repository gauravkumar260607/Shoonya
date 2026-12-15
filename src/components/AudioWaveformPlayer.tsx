import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Play, Pause, RotateCcw, Scissors } from 'lucide-react';
import type { AudioSegment } from '../types/platform.ts';

interface Props {
  audioUrl: string;
  segments?: AudioSegment[];
  activeSegmentId?: string;
  onSelectTime?: (seconds: number) => void;
  onCreateRegion?: (start: number, end: number) => void;
  onDurationDetected?: (duration: number) => void;
  playbackRequest?: { start: number; end: number; nonce: number } | null;
}

export const AudioWaveformPlayer: React.FC<Props> = ({
  audioUrl,
  segments = [],
  activeSegmentId,
  onCreateRegion,
  onDurationDetected,
  playbackRequest,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [markStart, setMarkStart] = useState<number | null>(null);
  const regionStopAtRef = useRef<number | null>(null);

  // Decode waveform peaks when audioUrl changes
  useEffect(() => {
    if (!audioUrl) {
      // Synthesize a subtle flat baseline when no audio file is attached yet
      setPeaks(Array.from({ length: 120 }, (_, i) => 0.12 + 0.08 * Math.sin(i * 0.4)));
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(audioUrl);
        const buf = await resp.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buf);
        if (cancelled) {
          ctx.close();
          return;
        }
        setDuration(decoded.duration);
        onDurationDetected?.(decoded.duration);

        const data = decoded.getChannelData(0);
        const bins = 140;
        const blockSize = Math.max(1, Math.floor(data.length / bins));
        const computed: number[] = [];
        for (let i = 0; i < bins; i++) {
          let max = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < data.length; j++) {
            const v = Math.abs(data[start + j]);
            if (v > max) max = v;
          }
          computed.push(Math.max(0.06, max));
        }
        setPeaks(computed);
        ctx.close();
      } catch {
        setPeaks(Array.from({ length: 120 }, (_, i) => 0.18 + 0.25 * Math.abs(Math.sin(i * 0.3))));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [audioUrl, onDurationDetected]);

  // Handle external segment playback request
  useEffect(() => {
    if (!playbackRequest || !audioRef.current || !audioUrl) return;
    const el = audioRef.current;
    el.currentTime = playbackRequest.start;
    regionStopAtRef.current = playbackRequest.end;
    el.play().then(() => setPlaying(true)).catch(() => {});
  }, [playbackRequest, audioUrl]);

  // Draw waveform + segment overlays
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const effectiveDur = duration > 0 ? duration : 15;

    // Draw segments
    for (const seg of segments) {
      const x1 = (seg.startTime / effectiveDur) * w;
      const x2 = (seg.endTime / effectiveDur) * w;
      const isActive = seg.id === activeSegmentId;
      ctx.fillStyle = isActive ? 'rgba(37, 99, 235, 0.24)' : 'rgba(59, 130, 246, 0.12)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
      ctx.strokeStyle = isActive ? 'rgba(29, 78, 216, 0.9)' : 'rgba(59, 130, 246, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x1, 0.5, Math.max(2, x2 - x1), h - 1);
    }

    // Draw pending markStart line
    if (markStart !== null) {
      const mx = (markStart / effectiveDur) * w;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, h);
      ctx.stroke();
    }

    // Draw waveform bars
    const barCount = peaks.length || 120;
    const barWidth = w / barCount;
    const progressRatio = effectiveDur > 0 ? currentTime / effectiveDur : 0;

    for (let i = 0; i < barCount; i++) {
      const amp = peaks[i] ?? 0.15;
      const barH = Math.max(4, amp * (h * 0.82));
      const x = i * barWidth;
      const y = (h - barH) / 2;
      const ratio = i / barCount;
      ctx.fillStyle = ratio <= progressRatio ? '#1d4ed8' : '#94a3b8';
      ctx.fillRect(x + 1, y, Math.max(1.5, barWidth - 2), barH);
    }

    // Playhead
    const px = progressRatio * w;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [peaks, segments, activeSegmentId, currentTime, duration, markStart]);

  useEffect(() => {
    draw();
  }, [draw]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    regionStopAtRef.current = null;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const replay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    regionStopAtRef.current = null;
    el.currentTime = 0;
    el.play().then(() => setPlaying(true)).catch(() => {});
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const effectiveDur = duration > 0 ? duration : 15;
    const targetSec = Number((ratio * effectiveDur).toFixed(2));
    setCurrentTime(targetSec);
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = targetSec;
    }
  };

  const handleMarkRegion = () => {
    if (markStart === null) {
      setMarkStart(Number(currentTime.toFixed(2)));
    } else {
      const s = Math.min(markStart, currentTime);
      const e = Math.max(markStart, currentTime);
      if (e - s >= 0.2 && onCreateRegion) {
        onCreateRegion(Number(s.toFixed(2)), Number(e.toFixed(2)));
      }
      setMarkStart(null);
    }
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 space-y-3">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (isFinite(d) && d > 0) {
              setDuration(d);
              onDurationDetected?.(d);
            }
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            if (regionStopAtRef.current !== null && t >= regionStopAtRef.current) {
              e.currentTarget.pause();
              setPlaying(false);
              regionStopAtRef.current = null;
            }
          }}
          onEnded={() => {
            setPlaying(false);
            regionStopAtRef.current = null;
          }}
          className="hidden"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!audioUrl}
            onClick={togglePlay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-40 transition-colors"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={!audioUrl}
            onClick={replay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Replay
          </button>
          {onCreateRegion && (
            <button
              type="button"
              onClick={handleMarkRegion}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                markStart !== null
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              {markStart !== null ? `End Region (${markStart.toFixed(1)}s–${currentTime.toFixed(1)}s)` : 'Mark Region Start'}
            </button>
          )}
        </div>
        <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          {currentTime.toFixed(2)}s / {(duration > 0 ? duration : 0).toFixed(2)}s
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={900}
        height={88}
        onClick={handleCanvasClick}
        className="w-full h-22 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer"
      />
      {!audioUrl && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No audio file attached to this record yet. Upload an audio recording above to enable synchronized waveform playback.
        </p>
      )}
    </div>
  );
};
