import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, Download, Save, Loader2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient, buildFileDownloadUrl } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadBlob } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES } from '../../types/platform.ts';

const VOICES = [
  { name: 'Kore', desc: 'Balanced clear female voice' },
  { name: 'Puck', desc: 'Warm expressive male voice' },
  { name: 'Charon', desc: 'Deep authoritative narrator' },
  { name: 'Fenrir', desc: 'Crisp articulate conversational' },
  { name: 'Zephyr', desc: 'Bright natural studio voice' },
];

export const TextToSpeechPage: React.FC = () => {
  const { firebaseUser, languages } = useAuth();
  const activeLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active);
  }, [languages]);

  const [language, setLanguage] = useState('Hindi');
  const [voiceName, setVoiceName] = useState('Kore');
  const [style, setStyle] = useState('Clear, natural, respectful pronunciation');
  const [text, setText] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [serverDownloadUrl, setServerDownloadUrl] = useState('');
  const [generatedFileId, setGeneratedFileId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const selectedLangObj = activeLanguages.find((l) => l.englishName === language);
  const ttsSupported = selectedLangObj ? selectedLangObj.supportsTts : false;

  const handleGenerate = async () => {
    setError(null);
    setSuccess(null);
    if (!ttsSupported) {
      setError(`Text-to-Speech synthesis is not enabled for ${language} in the Language Registry. Select a TTS-supported language or enable TTS support in Language Management once a voice model is connected.`);
      return;
    }
    if (!text.trim()) {
      setError('Enter text to synthesize.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.textToSpeech({
        text,
        language,
        voiceName,
        style,
      });

      const byteChars = atob(res.audioBase64);
      const byteNums = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNums[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteNums], { type: 'audio/wav' });
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      setAudioBlob(blob);
      setAudioUrl(url);
      setServerDownloadUrl(res.file.downloadUrl);
      setGeneratedFileId(res.file.fileId);
      setSuccess('Speech audio generated and stored in File Management.');

      if (firebaseUser) {
        try {
          await dbService.createFileMetadata({
            id: res.file.fileId,
            fileName: res.file.fileName,
            originalName: res.file.originalName,
            mimeType: res.file.mimeType,
            sizeBytes: res.file.sizeBytes,
            category: 'audio',
            storageKey: res.file.storageKey,
            downloadUrl: res.file.downloadUrl,
            uploadedBy: firebaseUser.uid,
            isShared: true,
          });
          await dbService.createProcessingJob({
            id: makeId('job'),
            toolType: 'text-to-speech',
            userId: firebaseUser.uid,
            sourceLanguage: language,
            status: 'Completed',
            inputSummary: text.slice(0, 3000),
            outputSummary: `Synthesized WAV (${res.voiceName})`,
            fileId: res.file.fileId,
          });
        } catch (dbErr) {
          console.warn('Non-blocking TTS metadata persistence warning:', dbErr);
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'TTS generation failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Text-to-Speech Synthesis</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Convert validated text into 24kHz WAV speech. Languages without a connected TTS voice are clearly marked.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setAudioUrl('');
                setAudioBlob(null);
                setError(null);
              }}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {activeLanguages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  {l.englishName} ({l.nativeName}) — {l.supportsTts ? 'TTS Available' : 'TTS Unsupported'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Voice Persona</label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {VOICES.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} — {v.desc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Speaking Style</label>
            <input
              type="text"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        {!ttsSupported && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>{language}</strong> does not currently have a verified TTS voice model active in the Language Registry. Synthetic audio will not be fabricated.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500">Sample Phrases:</span>
          {[
            { label: 'Hindi Sample', lang: 'Hindi', phrase: 'ग्राम सभा की बैठक में वन संरक्षण और जल संचयन पर महत्वपूर्ण निर्णय लिया गया।' },
            { label: 'Santali Sample', lang: 'Santali', phrase: 'ᱟᱵᱚᱣᱟᱜ ᱟᱹᱛᱩ ᱨᱮᱱᱟᱜ ᱵᱤᱨ ᱥᱟᱧᱪᱟᱣ ᱫᱚ ᱥᱟᱱᱟᱢ ᱦᱚᱲᱟᱜ ᱫᱟᱹᱭᱛᱚ ᱠᱟᱱᱟ᱾' },
            { label: 'Bhili Sample', lang: 'Bhili', phrase: 'गाम नी निशाल मा छोरा छोरी ने स्थानीय बोली मा पण सिखाडवू जोइए।' },
          ].map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setLanguage(s.lang);
                setText(s.phrase);
                setAudioUrl('');
                setAudioBlob(null);
                setError(null);
              }}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {s.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Text Input</label>
          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Enter ${language} text to synthesize...`}
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={loading || !ttsSupported}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{loading ? 'Synthesizing...' : 'Generate Speech'}</span>
          </button>

          {audioUrl && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const filename = `tts_${language}_${voiceName}.wav`;
                  if (audioBlob) {
                    downloadBlob(audioBlob, filename);
                  } else if (serverDownloadUrl) {
                    window.location.assign(buildFileDownloadUrl(serverDownloadUrl, filename));
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download WAV</span>
              </button>
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-mono">
                <Save className="w-3.5 h-3.5" />
                Saved ({generatedFileId})
              </span>
            </div>
          )}
        </div>

        {audioUrl && (
          <div className="pt-2">
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}
      </div>
    </div>
  );
};
