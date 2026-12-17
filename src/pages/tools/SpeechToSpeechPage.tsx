import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Square, Upload, Play, Pause, Download, Save, Loader2, AudioWaveform } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient, buildFileDownloadUrl } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadBlob } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES, type Dataset } from '../../types/platform.ts';

const VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

export const SpeechToSpeechPage: React.FC = () => {
  const { firebaseUser, languages } = useAuth();
  const asrLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsAsr);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsAsr);
  }, [languages]);
  const ttsLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsTts);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsTts);
  }, [languages]);

  const [sourceLanguage, setSourceLanguage] = useState('Hindi');
  const [targetLanguage, setTargetLanguage] = useState('Santali');
  const [voiceName, setVoiceName] = useState('Kore');
  const [listening, setListening] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState('speech.webm');
  const [transcript, setTranscript] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [outputAudioUrl, setOutputAudioUrl] = useState('');
  const [outputAudioBlob, setOutputAudioBlob] = useState<Blob | null>(null);
  const [serverTargetDownloadUrl, setServerTargetDownloadUrl] = useState('');
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [saveDatasetId, setSaveDatasetId] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const outAudioRef = useRef<HTMLAudioElement | null>(null);
  const outBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    dbService
      .listDatasets()
      .then((ds) => {
        const tp = ds.filter((d) => d.datasetType === 'TranslationPair');
        setDatasets(tp);
        if (tp.length > 0) setSaveDatasetId(tp[0].id);
      })
      .catch(console.error);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (outBlobUrlRef.current) URL.revokeObjectURL(outBlobUrlRef.current);
    };
  }, []);

  const startListening = async () => {
    setError(null);
    setSuccess(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioName(`s2s_recording_${Date.now()}.webm`);
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setListening(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone access denied or unavailable.');
    }
  };

  const stopListening = () => {
    mediaRecorderRef.current?.stop();
    setListening(false);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const loadSampleAudio = async (samplePath: string, fileName: string, srcLang: string) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(samplePath);
      if (!res.ok) throw new Error('Sample audio unavailable.');
      const blob = await res.blob();
      setSourceLanguage(srcLang);
      setAudioBlob(blob);
      setAudioName(fileName);
      setSuccess(`Loaded ${fileName} (${srcLang}). Click "Translate Speech" to run S2S.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample audio.');
    }
  };

  const handleRunS2S = async () => {
    if (!audioBlob) {
      setError('Start listening or upload an audio file first.');
      return;
    }
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await apiClient.speechToSpeech({
        audio: audioBlob,
        fileName: audioName,
        sourceLanguage,
        targetLanguage,
        voiceName,
      });
      setTranscript(res.transcript);
      setTranslatedText(res.translatedText);

      const byteChars = atob(res.audioBase64);
      const byteNums = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNums[i] = byteChars.charCodeAt(i);
      }
      const wavBlob = new Blob([byteNums], { type: 'audio/wav' });
      if (outBlobUrlRef.current) URL.revokeObjectURL(outBlobUrlRef.current);
      const blobUrl = URL.createObjectURL(wavBlob);
      outBlobUrlRef.current = blobUrl;
      setOutputAudioBlob(wavBlob);
      setOutputAudioUrl(blobUrl);
      setServerTargetDownloadUrl(res.targetFile.downloadUrl);
      setSuccess(`Speech-to-speech translation complete (${sourceLanguage} → ${targetLanguage}).`);

      if (firebaseUser) {
        try {
          await dbService.createFileMetadata({
            id: res.targetFile.fileId,
            fileName: res.targetFile.fileName,
            originalName: res.targetFile.originalName,
            mimeType: res.targetFile.mimeType,
            sizeBytes: res.targetFile.sizeBytes,
            category: 'audio',
            storageKey: res.targetFile.storageKey,
            downloadUrl: res.targetFile.downloadUrl,
            uploadedBy: firebaseUser.uid,
            isShared: true,
          });
          await dbService.createProcessingJob({
            id: makeId('job'),
            toolType: 'speech-to-speech',
            userId: firebaseUser.uid,
            sourceLanguage,
            targetLanguage,
            status: 'Completed',
            inputSummary: res.transcript.slice(0, 4000),
            outputSummary: res.translatedText.slice(0, 4000),
            fileId: res.targetFile.fileId,
          });
        } catch (dbErr) {
          console.warn('Non-blocking S2S metadata persistence warning:', dbErr);
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'Speech-to-Speech pipeline failed.'));
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = () => {
    if (!outAudioRef.current) return;
    if (outAudioRef.current.paused) {
      outAudioRef.current.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      outAudioRef.current.pause();
      setPlaying(false);
    }
  };

  const handleSave = async () => {
    if (!firebaseUser || !saveDatasetId || !translatedText) return;
    try {
      const recId = makeId('s2s');
      await dbService.addDatasetRecord({
        id: recId,
        datasetId: saveDatasetId,
        datasetType: 'TranslationPair',
        language: sourceLanguage,
        targetLanguage,
        domain: 'General',
        qualityStatus: 'Unchecked',
        payload: {
          inputText: transcript,
          outputText: translatedText,
          machineTranslation: translatedText,
          context: 'Generated via Speech-to-Speech Translation Studio',
          labseScore: 0,
          rating: 0,
        },
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      setSuccess(`Saved speech translation (${recId}) to dataset.`);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to save.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Speech-to-Speech Translation</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          End-to-end ASR recognition, cross-lingual translation, and WAV speech synthesis across supported target languages including Santali, Mundari, and Bhili.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Language</label>
            <select
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {asrLanguages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  {l.englishName} ({l.nativeName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Language (TTS Enabled)</label>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {ttsLanguages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  {l.englishName} ({l.nativeName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Synthesis Voice</label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {VOICES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          {!listening ? (
            <button
              type="button"
              onClick={startListening}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Start Listening</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopListening}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop Recording ({seconds}s)</span>
            </button>
          )}

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Audio</span>
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setAudioBlob(f);
                  setAudioName(f.name);
                }
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => loadSampleAudio('/samples/gondi_folk_sample.wav', 'gondi_folk_sample.wav', 'Gondi')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Load Sample (Gondi)
          </button>

          {audioBlob && <span className="text-xs font-mono text-slate-500">{audioName}</span>}

          <button
            type="button"
            disabled={loading || !audioBlob}
            onClick={handleRunS2S}
            className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AudioWaveform className="w-3.5 h-3.5" />}
            <span>{loading ? 'Translating Speech...' : 'Translate Speech'}</span>
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">Recognized ({sourceLanguage})</div>
            <p className="text-sm text-slate-900 dark:text-white min-h-[56px]">
              {transcript || 'Spoken transcript will appear here.'}
            </p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">Translated ({targetLanguage})</div>
            <p className="text-sm text-slate-900 dark:text-white min-h-[56px]">
              {translatedText || 'Translated text will appear here.'}
            </p>
          </div>
        </div>

        {outputAudioUrl && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <audio
              ref={outAudioRef}
              src={outputAudioUrl}
              onEnded={() => setPlaying(false)}
              className="hidden"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? 'Pause Output' : 'Play Translated Audio'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const filename = `speech_translation_${targetLanguage}.wav`;
                  if (outputAudioBlob) {
                    downloadBlob(outputAudioBlob, filename);
                  } else if (serverTargetDownloadUrl) {
                    window.location.assign(buildFileDownloadUrl(serverTargetDownloadUrl, filename));
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download WAV</span>
              </button>
            </div>

            {datasets.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={saveDatasetId}
                  onChange={(e) => setSaveDatasetId(e.target.value)}
                  className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Audio &amp; Translation</span>
                </button>
              </div>
            )}
          </div>
        )}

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
    </div>
  );
};
