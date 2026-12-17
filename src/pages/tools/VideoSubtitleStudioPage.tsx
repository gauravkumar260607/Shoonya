import React, { useRef, useState } from 'react';
import { Upload, Film, Download, Plus, Trash2, Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadText } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES } from '../../types/platform.ts';

interface SubtitleCue {
  index: number;
  startSeconds: number;
  endSeconds: number;
  sourceText: string;
  translatedText: string;
}

function formatSrtTime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(',', '.');
}

export const VideoSubtitleStudioPage: React.FC = () => {
  const { firebaseUser, languages, settings } = useAuth();
  const activeLanguages = React.useMemo(() => {
    const active = languages.filter((l) => l.active);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active);
  }, [languages]);
  const maxMb = settings.videoMaxSizeMb || 100;

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoSrc, setVideoSrc] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('Auto-Detect');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [detectedLanguage, setDetectedLanguage] = useState('');
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [subtitleTrack, setSubtitleTrack] = useState<'translated' | 'source'>('translated');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const handleVideoUpload = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > maxMb * 1024 * 1024) {
      setError(`Video exceeds the configured ${maxMb} MB limit.`);
      return;
    }
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const url = URL.createObjectURL(file);
    blobUrlRef.current = url;
    setVideoFile(file);
    setVideoSrc(url);
    setVideoUrlInput('');
  };

  const handleLoadUrl = () => {
    setError(null);
    if (!/^https?:\/\//i.test(videoUrlInput.trim())) {
      setError('Enter a valid http:// or https:// direct video URL.');
      return;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setVideoFile(null);
    setVideoSrc(videoUrlInput.trim());
  };

  const handleGenerate = async () => {
    setError(null);
    setSuccess(null);
    if (!videoFile) {
      setError('Upload an MP4, WebM, or MOV video file to run speech extraction and subtitle translation.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.generateVideoSubtitles({
        video: videoFile,
        sourceLanguage,
        targetLanguage,
        maxSizeMb: maxMb,
      });
      setDetectedLanguage(res.detectedLanguage);
      setCues(res.cues);
      setSuccess(`Generated ${res.cues.length} synchronized subtitle lines.`);

      if (firebaseUser) {
        try {
          await dbService.createFileMetadata({
            id: res.file.fileId,
            fileName: res.file.fileName,
            originalName: res.file.originalName,
            mimeType: res.file.mimeType,
            sizeBytes: res.file.sizeBytes,
            category: 'video',
            storageKey: res.file.storageKey,
            downloadUrl: res.file.downloadUrl,
            uploadedBy: firebaseUser.uid,
            isShared: true,
          });
          await dbService.createProcessingJob({
            id: makeId('job'),
            toolType: 'video-subtitle',
            userId: firebaseUser.uid,
            sourceLanguage: res.detectedLanguage || sourceLanguage,
            targetLanguage,
            status: 'Completed',
            inputSummary: res.file.originalName,
            outputSummary: `${res.cues.length} subtitle cues`,
            fileId: res.file.fileId,
          });
        } catch (dbErr) {
          console.warn('Non-blocking video subtitle metadata persistence warning:', dbErr);
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'Subtitle generation failed.'));
    } finally {
      setLoading(false);
    }
  };

  const updateCue = (idx: number, field: keyof SubtitleCue, value: string | number) => {
    setCues((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)));
  };

  const addCue = () => {
    const lastEnd = cues.length > 0 ? cues[cues.length - 1].endSeconds : 0;
    setCues((prev) => [
      ...prev,
      {
        index: prev.length + 1,
        startSeconds: Number(lastEnd.toFixed(2)),
        endSeconds: Number((lastEnd + 3).toFixed(2)),
        sourceText: '',
        translatedText: '',
      },
    ]);
  };

  const loadSampleSubtitles = () => {
    setError(null);
    setDetectedLanguage('Hindi / Gondi');
    setCues([
      {
        index: 1,
        startSeconds: 0.0,
        endSeconds: 3.8,
        sourceText: 'बस्तर के सामुदायिक वन संरक्षण केंद्र में आप सभी का स्वागत है।',
        translatedText: 'Welcome everyone to the Bastar Community Forest Conservation Center.',
      },
      {
        index: 2,
        startSeconds: 4.1,
        endSeconds: 8.4,
        sourceText: 'आज की ग्राम सभा में महुआ और तेंदू पत्ता संग्रहण के नियमों पर चर्चा होगी।',
        translatedText: 'Today’s Gram Sabha will discuss regulations for Mahua and Tendu leaf collection.',
      },
      {
        index: 3,
        startSeconds: 8.7,
        endSeconds: 12.9,
        sourceText: 'सभी स्थानीय भाषाओं में सूचना पत्रक तैयार किए गए हैं।',
        translatedText: 'Information bulletins have been prepared in all local tribal languages.',
      },
      {
        index: 4,
        startSeconds: 13.2,
        endSeconds: 17.5,
        sourceText: 'डिजिटल अभिलेखागार के लिए मौखिक लोकगीतों की रिकॉर्डिंग भी जोड़ी जाएगी।',
        translatedText: 'Oral folk song recordings will also be added to the digital archive.',
      },
    ]);
    setSuccess('Loaded 4 bilingual sample subtitle cues. Edit timings or export SRT/VTT.');
  };

  const activeCue = cues.find(
    (c) => currentTime >= c.startSeconds && currentTime <= c.endSeconds
  );

  const exportSubtitles = (format: 'srt' | 'vtt') => {
    const lines =
      format === 'vtt'
        ? ['WEBVTT', '']
        : [];

    cues.forEach((c, idx) => {
      const start = format === 'srt' ? formatSrtTime(c.startSeconds) : formatVttTime(c.startSeconds);
      const end = format === 'srt' ? formatSrtTime(c.endSeconds) : formatVttTime(c.endSeconds);
      const text = subtitleTrack === 'translated' ? c.translatedText : c.sourceText;
      lines.push(String(idx + 1));
      lines.push(`${start} --> ${end}`);
      lines.push(text || '');
      lines.push('');
    });

    downloadText(lines.join('\n'), `subtitles_${targetLanguage}_${subtitleTrack}.${format}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Video Subtitle Studio</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Upload MP4, WebM, or MOV video, extract speech timestamps, translate subtitles, edit lines, and export SRT/VTT.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums">Max video: {maxMb} MB</span>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Video Player & Controls */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Language</label>
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Auto-Detect">Auto-Detect Spoken Language</option>
                {activeLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} ({l.nativeName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Subtitle Language</label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} ({l.nativeName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              <span>{videoFile ? videoFile.name : 'Upload MP4 / WebM / MOV'}</span>
              <input
                type="file"
                accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                onChange={(e) => handleVideoUpload(e.target.files?.[0])}
                className="hidden"
              />
            </label>
            <div className="flex-1 flex gap-1.5 min-w-[200px]">
              <input
                type="url"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="Or direct video URL (https://...)"
                className="flex-1 text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={handleLoadUrl}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Load
              </button>
            </div>
          </div>

          {/* Video Preview with Synchronized Subtitle Overlay */}
          <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video border border-slate-800 flex items-center justify-center">
            {videoSrc ? (
              <>
                <video
                  ref={videoRef}
                  src={videoSrc}
                  controls
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="w-full h-full object-contain"
                />
                {activeCue && (
                  <div className="pointer-events-none absolute bottom-12 left-4 right-4 text-center">
                    <span className="inline-block px-3 py-1.5 rounded bg-black/80 text-white text-sm font-medium">
                      {subtitleTrack === 'translated' ? activeCue.translatedText : activeCue.sourceText}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center text-slate-500 text-xs space-y-2 p-6">
                <Film className="w-8 h-8 mx-auto opacity-60" />
                <div>Video preview and synchronized subtitle overlay will render here.</div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={loading || !videoFile}
              onClick={handleGenerate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{loading ? 'Extracting & Translating...' : 'Generate Subtitles'}</span>
            </button>

            <button
              type="button"
              onClick={loadSampleSubtitles}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Load Sample Timeline
            </button>

            {detectedLanguage && (
              <span className="text-xs text-slate-500 font-mono">Detected: {detectedLanguage}</span>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
              {success}
            </div>
          )}
        </div>

        {/* Right: Subtitle Editor & Export */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Subtitle Line Editor ({cues.length})</h2>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setSubtitleTrack('translated')}
                  className={`px-2.5 py-1 rounded-md font-medium ${subtitleTrack === 'translated' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}
                >
                  Translated
                </button>
                <button
                  type="button"
                  onClick={() => setSubtitleTrack('source')}
                  className={`px-2.5 py-1 rounded-md font-medium ${subtitleTrack === 'source' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}
                >
                  Source
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto space-y-2.5 pr-1">
              {cues.map((cue, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) videoRef.current.currentTime = cue.startSeconds;
                      }}
                      className="font-mono text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Cue #{idx + 1} (Seek)
                    </button>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        value={cue.startSeconds}
                        onChange={(e) => updateCue(idx, 'startSeconds', Number(e.target.value))}
                        className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                      <span>→</span>
                      <input
                        type="number"
                        step="0.1"
                        value={cue.endSeconds}
                        onChange={(e) => updateCue(idx, 'endSeconds', Number(e.target.value))}
                        className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setCues((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={cue.sourceText}
                    onChange={(e) => updateCue(idx, 'sourceText', e.target.value)}
                    placeholder="Source speech line..."
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <input
                    type="text"
                    value={cue.translatedText}
                    onChange={(e) => updateCue(idx, 'translatedText', e.target.value)}
                    placeholder={`Translated ${targetLanguage} subtitle...`}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                  />
                </div>
              ))}
              {cues.length === 0 && (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Generate subtitles from a video or click &ldquo;Add Cue&rdquo; to author timestamps manually.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={addCue}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Cue</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={cues.length === 0}
                onClick={() => exportSubtitles('srt')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export SRT</span>
              </button>
              <button
                type="button"
                disabled={cues.length === 0}
                onClick={() => exportSubtitles('vtt')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export VTT</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
