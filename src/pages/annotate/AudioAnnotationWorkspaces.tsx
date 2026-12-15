import React, { useState } from 'react';
import { Upload, Plus, Trash2, Play } from 'lucide-react';
import { AnnotationWorkbenchShell } from './AnnotationWorkbenchShell.tsx';
import { AudioWaveformPlayer } from '../../components/AudioWaveformPlayer.tsx';
import { apiClient } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type { AudioSegment } from '../../types/platform.ts';

function useAudioUploader() {
  const { firebaseUser } = useAuth();
  const [uploading, setUploading] = useState(false);

  const uploadAudio = async (
    file: File,
    onDone: (downloadUrl: string) => void
  ) => {
    setUploading(true);
    try {
      const res = await apiClient.uploadFile(file, 100);
      if (firebaseUser) {
        await dbService.createFileMetadata({
          id: res.fileId,
          fileName: res.fileName,
          originalName: res.originalName,
          mimeType: res.mimeType,
          sizeBytes: res.sizeBytes,
          category: 'audio',
          storageKey: res.storageKey,
          downloadUrl: res.downloadUrl,
          uploadedBy: firebaseUser.uid,
          isShared: true,
        });
      }
      onDone(res.downloadUrl);
    } finally {
      setUploading(false);
    }
  };

  return { uploadAudio, uploading };
}

// G. Single Speaker Audio Transcription Editing
export const SingleSpeakerAudioPage: React.FC = () => {
  const { uploadAudio, uploading } = useAudioUploader();
  const [playbackReq, setPlaybackReq] = useState<{ start: number; end: number; nonce: number } | null>(null);

  return (
    <AnnotationWorkbenchShell
      annotationType="SingleSpeakerAudioTranscription"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const audioUrl = String(draft.audioUrl || record.payload.audioUrl || '');
        const segments = (Array.isArray(draft.segments)
          ? draft.segments
          : Array.isArray(record.payload.segments)
          ? record.payload.segments
          : []) as AudioSegment[];

        const updateSeg = (idx: number, patch: Partial<AudioSegment>) => {
          const next = segments.map((s, i) => (i === idx ? { ...s, ...patch } : s));
          setDraft((d) => ({ ...d, segments: next }));
        };

        const addSeg = (start = 0, end = 4) => {
          setDraft((d) => ({
            ...d,
            segments: [
              ...segments,
              { id: makeId('seg'), startTime: start, endTime: end, speaker: 'Speaker 1', transcript: '' },
            ],
          }));
        };

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Uploading Audio...' : 'Upload Audio Recording'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  disabled={readOnly || uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadAudio(f, (url) => setDraft((d) => ({ ...d, audioUrl: url })));
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => addSeg(segments.length * 4, segments.length * 4 + 4)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Speech Segment</span>
              </button>
            </div>

            <AudioWaveformPlayer
              audioUrl={audioUrl}
              segments={segments}
              playbackRequest={playbackReq}
              onCreateRegion={(start, end) => addSeg(start, end)}
            />

            <div className="space-y-3">
              {segments.map((seg, idx) => (
                <div
                  key={seg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!audioUrl}
                        onClick={() => setPlaybackReq({ start: seg.startTime, end: seg.endTime, nonce: Date.now() })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium disabled:opacity-40"
                      >
                        <Play className="w-3 h-3" />
                        <span>Play Segment</span>
                      </button>
                      <span className="font-mono text-slate-500">#{idx + 1}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        disabled={readOnly}
                        value={seg.startTime}
                        onChange={(e) => updateSeg(idx, { startTime: Number(e.target.value) })}
                        className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 font-mono text-xs"
                      />
                      <span>→</span>
                      <input
                        type="number"
                        step="0.1"
                        disabled={readOnly}
                        value={seg.endTime}
                        onChange={(e) => updateSeg(idx, { endTime: Number(e.target.value) })}
                        className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setDraft((d) => ({ ...d, segments: segments.filter((_, i) => i !== idx) }))}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    disabled={readOnly}
                    value={seg.transcript || ''}
                    onChange={(e) => updateSeg(idx, { transcript: e.target.value })}
                    placeholder="Enter transcript for this speech segment..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }}
    />
  );
};

// H. Audio Segmentation
export const AudioSegmentationPage: React.FC = () => {
  const { uploadAudio, uploading } = useAudioUploader();
  const [newSpeaker, setNewSpeaker] = useState('');

  return (
    <AnnotationWorkbenchShell
      annotationType="AudioSegmentation"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const audioUrl = String(draft.audioUrl || record.payload.audioUrl || '');
        const speakers = (Array.isArray(draft.speakerLabels)
          ? draft.speakerLabels
          : ['Speaker 1', 'Speaker 2']) as string[];
        const segments = (Array.isArray(draft.segments)
          ? draft.segments
          : Array.isArray(record.payload.segments)
          ? record.payload.segments
          : []) as AudioSegment[];

        const addSpeaker = () => {
          if (!newSpeaker.trim() || speakers.includes(newSpeaker.trim())) return;
          setDraft((d) => ({ ...d, speakerLabels: [...speakers, newSpeaker.trim()] }));
          setNewSpeaker('');
        };

        const addRegion = (start: number, end: number) => {
          setDraft((d) => ({
            ...d,
            segments: [
              ...segments,
              { id: makeId('seg'), startTime: start, endTime: end, speaker: speakers[0] || 'Speaker 1' },
            ],
          }));
        };

        const updateSeg = (idx: number, patch: Partial<AudioSegment>) => {
          const next = segments.map((s, i) => (i === idx ? { ...s, ...patch } : s));
          setDraft((d) => ({ ...d, segments: next }));
        };

        return (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload Multi-Speaker Audio'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    disabled={readOnly || uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadAudio(f, (url) => setDraft((d) => ({ ...d, audioUrl: url })));
                    }}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSpeaker}
                    onChange={(e) => setNewSpeaker(e.target.value)}
                    placeholder="New speaker label..."
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={addSpeaker}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    Add Speaker
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => addRegion(segments.length * 3, segments.length * 3 + 3)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Region</span>
                  </button>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                Active Speakers: {speakers.join(' · ')}
              </div>
            </div>

            <AudioWaveformPlayer audioUrl={audioUrl} segments={segments} onCreateRegion={addRegion} />

            <div className="space-y-2.5">
              {segments.map((seg, idx) => (
                <div
                  key={seg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <span className="font-mono font-semibold">Region #{idx + 1}</span>
                  <select
                    disabled={readOnly}
                    value={seg.speaker || speakers[0]}
                    onChange={(e) => updateSeg(idx, { speaker: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {speakers.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      disabled={readOnly}
                      value={seg.startTime}
                      onChange={(e) => updateSeg(idx, { startTime: Number(e.target.value) })}
                      className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 font-mono"
                    />
                    <span>→</span>
                    <input
                      type="number"
                      step="0.1"
                      disabled={readOnly}
                      value={seg.endTime}
                      onChange={(e) => updateSeg(idx, { endTime: Number(e.target.value) })}
                      className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 font-mono"
                    />
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => setDraft((d) => ({ ...d, segments: segments.filter((_, i) => i !== idx) }))}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }}
    />
  );
};

// I. Audio Transcription Editing (Pre-segmented audio)
export const AudioTranscriptionEditingPage: React.FC = () => {
  const [playbackReq, setPlaybackReq] = useState<{ start: number; end: number; nonce: number } | null>(null);

  return (
    <AnnotationWorkbenchShell
      annotationType="AudioTranscriptionEditing"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const audioUrl = String(draft.audioUrl || record.payload.audioUrl || '');
        const segments = (Array.isArray(draft.segments)
          ? draft.segments
          : Array.isArray(record.payload.segments)
          ? record.payload.segments
          : []) as AudioSegment[];

        const updateTranscript = (idx: number, transcript: string) => {
          const next = segments.map((s, i) => (i === idx ? { ...s, transcript } : s));
          setDraft((d) => ({ ...d, segments: next }));
        };

        return (
          <div className="space-y-4">
            <AudioWaveformPlayer audioUrl={audioUrl} segments={segments} playbackRequest={playbackReq} />
            <div className="space-y-3">
              {segments.map((seg, idx) => (
                <div
                  key={seg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!audioUrl}
                        onClick={() => setPlaybackReq({ start: seg.startTime, end: seg.endTime, nonce: Date.now() })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium disabled:opacity-40"
                      >
                        <Play className="w-3 h-3" />
                        <span>Play Region</span>
                      </button>
                      <span className="font-semibold">{seg.speaker || `Speaker ${idx + 1}`}</span>
                    </div>
                    <span className="font-mono text-slate-500">
                      {seg.startTime.toFixed(2)}s — {seg.endTime.toFixed(2)}s (Locked)
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    disabled={readOnly}
                    value={seg.transcript || ''}
                    onChange={(e) => updateTranscript(idx, e.target.value)}
                    placeholder="Transcribe this speaker region..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }}
    />
  );
};

// J. Acoustic Normalised Transcription Editing (Verbatim + Normalized)
export const AcousticNormalisedPage: React.FC = () => {
  const [playbackReq, setPlaybackReq] = useState<{ start: number; end: number; nonce: number } | null>(null);

  return (
    <AnnotationWorkbenchShell
      annotationType="AcousticNormalisedTranscription"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const audioUrl = String(draft.audioUrl || record.payload.audioUrl || '');
        const segments = (Array.isArray(draft.segments)
          ? draft.segments
          : Array.isArray(record.payload.segments)
          ? record.payload.segments
          : []) as AudioSegment[];

        const updateSeg = (idx: number, patch: Partial<AudioSegment>) => {
          const next = segments.map((s, i) => (i === idx ? { ...s, ...patch } : s));
          setDraft((d) => ({ ...d, segments: next }));
        };

        return (
          <div className="space-y-4">
            <AudioWaveformPlayer audioUrl={audioUrl} segments={segments} playbackRequest={playbackReq} />
            <div className="space-y-3">
              {segments.map((seg, idx) => (
                <div
                  key={seg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!audioUrl}
                        onClick={() => setPlaybackReq({ start: seg.startTime, end: seg.endTime, nonce: Date.now() })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium disabled:opacity-40"
                      >
                        <Play className="w-3 h-3" />
                        <span>Play Region</span>
                      </button>
                      <span className="font-semibold">{seg.speaker || `Speaker ${idx + 1}`}</span>
                    </div>
                    <span className="font-mono text-slate-500">
                      {seg.startTime.toFixed(2)}s — {seg.endTime.toFixed(2)}s
                    </span>
                  </div>

                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Verbatim Transcription (disfluencies, fillers, spoken form)
                      </label>
                      <textarea
                        rows={3}
                        disabled={readOnly}
                        value={seg.verbatimTranscript ?? seg.transcript ?? ''}
                        onChange={(e) => updateSeg(idx, { verbatimTranscript: e.target.value })}
                        placeholder="Enter exact verbatim acoustic speech..."
                        className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Normalized Transcription (standard orthography &amp; numerals)
                      </label>
                      <textarea
                        rows={3}
                        disabled={readOnly}
                        value={seg.normalizedTranscript ?? seg.transcript ?? ''}
                        onChange={(e) => updateSeg(idx, { normalizedTranscript: e.target.value })}
                        placeholder="Enter normalized standard written text..."
                        className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }}
    />
  );
};
