import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AudioAttachment } from '../types';

interface VoiceRecorderCardProps {
  audio: AudioAttachment | null;
  onAudioChange: (attachment: AudioAttachment | null) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  disabled?: boolean;
}

type RecordingState = 'idle' | 'recording' | 'paused';

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function pickSupportedMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mimeType: 'audio/ogg', ext: 'ogg' },
  ];
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export const VoiceRecorderCard: React.FC<VoiceRecorderCardProps> = ({
  audio,
  onAudioChange,
  notes,
  onNotesChange,
  disabled = false,
}) => {
  const [recState, setRecState] = useState<RecordingState>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recExtRef = useRef<string>('webm');
  const recMimeRef = useRef<string>('audio/webm');

  const stopVisualizer = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTimer();
      stopVisualizer();
      releaseStream();
    };
  }, [stopTimer, stopVisualizer, releaseStream]);

  const drawVisualizer = useCallback((paused: boolean) => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const width = rect.width;
    const height = rect.height;
    const barCount = 32;
    const gap = 4;
    const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freqData);

    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < barCount; i++) {
      // Spread samples across voice frequency band
      const sampleIdx = Math.floor((i / barCount) * Math.min(freqData.length * 0.6, 96));
      const raw = paused ? 0 : freqData[sampleIdx] / 255;
      const barHeight = Math.max(4, raw * (height - 6));
      const x = i * (barWidth + gap);
      const y = (height - barHeight) / 2;

      ctx.fillStyle = paused ? '#B7C9C9' : raw > 0.45 ? '#0D7A75' : '#4FA39F';
      ctx.beginPath();
      const radius = Math.min(barWidth / 2, barHeight / 2);
      ctx.roundRect(x, y, barWidth, barHeight, radius);
      ctx.fill();
    }

    rafRef.current = requestAnimationFrame(() => drawVisualizer(paused));
  }, []);

  const startVisualizer = useCallback(
    (stream: MediaStream) => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const audioCtx = new AudioCtx();
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        rafRef.current = requestAnimationFrame(() => drawVisualizer(false));
      } catch {
        // AudioContext may be unavailable on restricted devices; recording still continues.
      }
    },
    [drawVisualizer]
  );

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
  }, [stopTimer]);

  const handleStartRecording = async () => {
    setRecError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setRecError(
        'Microphone recording is not supported in this browser. Please upload an audio file or type clinical notes.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const picked = pickSupportedMimeType();
      recExtRef.current = picked.ext;
      const options: MediaRecorderOptions = picked.mimeType
        ? { mimeType: picked.mimeType }
        : {};
      const recorder = new MediaRecorder(stream, options);
      recMimeRef.current = recorder.mimeType || picked.mimeType || 'audio/webm';
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const durationSec = elapsedRef.current;
        const finalMime = recMimeRef.current.split(';')[0] || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const timestamp = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).replace(':', '');
          onAudioChange({
            blob,
            name: `ward-note-${timestamp}.${recExtRef.current}`,
            mimeType: finalMime,
            durationSec,
            url,
            source: 'recorded',
          });
        }

        stopTimer();
        stopVisualizer();
        releaseStream();
        setRecState('idle');
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      elapsedRef.current = 0;
      setElapsedSec(0);
      setRecState('recording');
      startTimer();
      startVisualizer(stream);
    } catch (err: unknown) {
      releaseStream();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRecError(
          'Microphone permission was denied. Allow mic access in browser settings, or upload an audio file instead.'
        );
      } else {
        setRecError(
          'Could not access the microphone. Check your device settings or upload an audio file.'
        );
      }
    }
  };

  const handlePauseToggle = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (recorder.state === 'recording') {
      recorder.pause();
      stopTimer();
      setRecState('paused');
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      drawVisualizer(true);
    } else if (recorder.state === 'paused') {
      recorder.resume();
      startTimer();
      setRecState('recording');
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => drawVisualizer(false));
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    recorder.stop();
  };

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRecError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const maxBytes = 20 * 1024 * 1024;
    if (file.size > maxBytes) {
      setRecError('Audio file exceeds 20 MB. Please trim or compress the recording.');
      return;
    }

    const allowedExt = /\.(mp3|wav|m4a|mp4|aac|ogg|webm|flac)$/i;
    if (!file.type.startsWith('audio/') && !allowedExt.test(file.name)) {
      setRecError('Please select a valid audio file (.mp3, .wav, or .m4a).');
      return;
    }

    const url = URL.createObjectURL(file);
    onAudioChange({
      blob: file,
      name: file.name,
      mimeType: file.type || 'audio/mpeg',
      url,
      source: 'uploaded',
    });
  };

  const handleClearAudio = () => {
    onAudioChange(null);
    setElapsedSec(0);
    setRecError(null);
  };

  const isBusyRecording = recState === 'recording' || recState === 'paused';

  return (
    <section
      aria-label="Clinical audio recorder and notes"
      className="rounded-2xl border border-[#DCE5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,42,46,0.03)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[#0F2A2E]">
          Dictate or Upload Case
        </h2>
        <span className="font-mono text-xs font-medium tabular-nums text-[#4B6367]">
          {isBusyRecording
            ? recState === 'paused'
              ? `PAUSED · ${formatTimer(elapsedSec)}`
              : formatTimer(elapsedSec)
            : audio?.durationSec
            ? formatTimer(audio.durationSec)
            : '00:00'}
        </span>
      </div>

      {/* Centerpiece Microphone Button & Live Visualizer */}
      <div className="mt-5 flex flex-col items-center rounded-xl bg-[#F6F9F9] px-4 py-6 border border-[#E7EEEE]">
        {recState === 'idle' ? (
          <>
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={disabled}
              className="group relative flex h-24 w-24 items-center justify-center rounded-full bg-[#0D7A75] text-white shadow-md shadow-[#0D7A75]/20 transition-transform duration-150 hover:bg-[#0A615D] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              aria-label="Tap to Dictate Case"
            >
              <Mic className="h-9 w-9" aria-hidden="true" />
            </button>
            <p className="mt-4 text-sm font-semibold text-[#0F2A2E]">
              Tap to Dictate Case
            </p>
            <p className="mt-1 text-center text-xs text-[#667E82]">
              Supports Indian English, Hindi/Hinglish, and brand names
            </p>
          </>
        ) : (
          <>
            <div className="relative flex h-20 w-20 items-center justify-center">
              {recState === 'recording' && (
                <span
                  aria-hidden="true"
                  className="animate-mic-ring absolute inset-0 rounded-full bg-[#C93A3A]/30"
                />
              )}
              <div
                className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-md transition-colors ${
                  recState === 'recording'
                    ? 'bg-[#C93A3A] shadow-[#C93A3A]/25'
                    : 'bg-[#4B6367] shadow-[#4B6367]/20'
                }`}
              >
                <Mic className="h-8 w-8" aria-hidden="true" />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              {recState === 'recording' && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#C93A3A] animate-pulse"
                />
              )}
              <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-[#0F2A2E]">
                {formatTimer(elapsedSec)}
              </span>
            </div>

            <p className="mt-0.5 text-xs font-medium text-[#4B6367]">
              {recState === 'recording'
                ? 'Listening — speak naturally'
                : 'Recording paused mid-round'}
            </p>

            <canvas
              ref={canvasRef}
              aria-label="Live audio waveform visualizer"
              className="mt-4 h-12 w-full max-w-xs"
            />

            <div className="mt-5 flex w-full max-w-xs items-center gap-3">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE5E5] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2A2E] transition-colors hover:bg-[#EDF3F3] active:scale-[0.98] cursor-pointer"
              >
                {recState === 'recording' ? (
                  <>
                    <Pause className="h-4 w-4 text-[#0D7A75]" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 text-[#0D7A75]" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleStopRecording}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F2A2E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#193F45] active:scale-[0.98] cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Upload Audio File */}
      <div className="mt-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.m4a,audio/*"
          onChange={handleFileSelected}
          className="hidden"
          aria-label="Upload audio file"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isBusyRecording}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#C4E0DE] bg-[#E8F4F3]/60 px-4 py-2.5 text-sm font-medium text-[#0D7A75] transition-colors hover:bg-[#E8F4F3] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Upload Audio File (.mp3, .wav, .m4a)</span>
        </button>
      </div>

      {/* Attached Audio Preview */}
      {audio && recState === 'idle' && (
        <div className="mt-4 rounded-xl border border-[#C4E0DE] bg-[#F2F9F8] p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#0D7A75] border border-[#DCE5E5]">
                <FileAudio className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#0F2A2E]">
                  {audio.name}
                </p>
                <p className="text-xs text-[#4B6367] tabular-nums">
                  {audio.source === 'recorded' ? 'Recorded note' : 'Uploaded audio'}
                  <span aria-hidden="true"> · </span>
                  {formatFileSize(audio.blob.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearAudio}
              aria-label="Remove attached audio"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#667E82] transition-colors hover:bg-white hover:text-[#C93A3A] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <audio
            controls
            src={audio.url}
            className="mt-3 h-9 w-full"
            preload="metadata"
          />
        </div>
      )}

      {recError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-3.5 py-2.5 text-xs leading-relaxed text-[#9A2525]"
        >
          {recError}
        </div>
      )}

      {/* Quick Text Notes */}
      <div className="mt-5 pt-5 border-t border-[#E7EEEE]">
        <label
          htmlFor="quick-clinical-notes"
          className="block text-sm font-semibold text-[#0F2A2E]"
        >
          Quick Notes or Paste Text
        </label>
        <p className="mt-0.5 text-xs text-[#667E82]">
          Optional if you recorded or uploaded audio.
        </p>
        <textarea
          id="quick-clinical-notes"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          disabled={disabled}
          rows={4}
          placeholder="e.g., 58M k/c/o T2DM, HTN c/o fever x 4 days, Inj. Piptaz 4.5g IV TDS..."
          className="mt-2.5 w-full resize-y rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3.5 py-3 text-sm leading-relaxed text-[#0F2A2E] placeholder:text-[#7D9396] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 disabled:opacity-60"
        />
      </div>
    </section>
  );
};
