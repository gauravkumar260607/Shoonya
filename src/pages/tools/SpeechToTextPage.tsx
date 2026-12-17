import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Square, Upload, Copy, Check, Save, Loader2, Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadText } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES, type Dataset } from '../../types/platform.ts';

export const SpeechToTextPage: React.FC = () => {
  const { firebaseUser, languages } = useAuth();
  const asrLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsAsr);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsAsr);
  }, [languages]);
  const trLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsTranslation);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsTranslation);
  }, [languages]);

  const [sourceLanguage, setSourceLanguage] = useState('Hindi');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState('recording.webm');
  const [audioUrl, setAudioUrl] = useState('');
  const [transcript, setTranscript] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [speechDatasets, setSpeechDatasets] = useState<Dataset[]>([]);
  const [saveDatasetId, setSaveDatasetId] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    dbService
      .listDatasets()
      .then((ds) => {
        const sp = ds.filter((d) => d.datasetType === 'SpeechConversation');
        setSpeechDatasets(sp);
        if (sp.length > 0) setSaveDatasetId(sp[0].id);
      })
      .catch(console.error);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const setObjectAudioUrl = (blob: Blob) => {
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const url = URL.createObjectURL(blob);
    blobUrlRef.current = url;
    setAudioUrl(url);
  };

  const startRecording = async () => {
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
        setAudioName(`mic_recording_${Date.now()}.webm`);
        setObjectAudioUrl(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone access denied or unavailable.');
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleUpload = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setAudioBlob(file);
    setAudioName(file.name);
    setObjectAudioUrl(file);
  };

  const loadSampleAudio = async (samplePath: string, fileName: string, lang: string) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(samplePath);
      if (!res.ok) throw new Error('Sample audio unavailable.');
      const blob = await res.blob();
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      setSourceLanguage(lang);
      setAudioBlob(blob);
      setAudioName(fileName);
      setAudioUrl(samplePath);
      setSuccess(`Loaded sample audio (${fileName}) for ${lang}. Click "Transcribe & Translate" to process.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample audio.');
    }
  };

  const handleTranscribe = async () => {
    if (!audioBlob) {
      setError('Record audio with your microphone or upload an audio file first.');
      return;
    }
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await apiClient.speechToText({
        audio: audioBlob,
        fileName: audioName,
        sourceLanguage,
        targetLanguage,
      });
      setTranscript(res.transcript);
      setTranslatedText(res.translatedText);
      setUploadedAudioUrl(res.file.downloadUrl);
      setSuccess(`Transcribed ${res.file.originalName}.`);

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
            toolType: 'speech-to-text',
            userId: firebaseUser.uid,
            sourceLanguage,
            targetLanguage,
            status: 'Completed',
            inputSummary: res.file.originalName,
            outputSummary: res.transcript.slice(0, 8000),
            fileId: res.file.fileId,
          });
        } catch (dbErr) {
          console.warn('Non-blocking STT metadata persistence warning:', dbErr);
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'Speech-to-Text processing failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!firebaseUser || !saveDatasetId || !transcript.trim()) return;
    try {
      const recId = makeId('speech');
      await dbService.addDatasetRecord({
        id: recId,
        datasetId: saveDatasetId,
        datasetType: 'SpeechConversation',
        language: sourceLanguage,
        targetLanguage,
        domain: 'General',
        qualityStatus: 'Unchecked',
        payload: {
          audioUrl: uploadedAudioUrl,
          audioDuration: seconds || 10,
          speakerCount: 1,
          speakersDetails: [{ id: 'SPK_01', label: 'Speaker 1' }],
          segments: [
            {
              id: 'seg-1',
              startTime: 0,
              endTime: seconds || 10,
              speaker: 'Speaker 1',
              transcript,
            },
          ],
          transcription: transcript,
          translatedText,
        },
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      setSuccess(`Saved audio & transcription (${recId}) to SpeechConversation dataset.`);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to save transcription.'));
    }
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const handleDownloadTranscript = () => {
    const content = `Audio: ${audioName}\nRecognized (${sourceLanguage}):\n${transcript}\n\nTranslation (${targetLanguage}):\n${translatedText}\n`;
    downloadText(content, `stt_${sourceLanguage}_${targetLanguage}.txt`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Speech-to-Text &amp; Translation</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Record field speech via microphone or upload audio to recognize text and translate into target languages.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Spoken Source Language (ASR)</label>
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
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Translation Language</label>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {trLanguages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  {l.englishName} ({l.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Recording & Upload Bar */}
        <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Start Recording</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop Recording ({seconds}s)</span>
            </button>
          )}

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer hover:bg-slate-50">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Audio File</span>
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => handleUpload(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => loadSampleAudio('/samples/kokborok_field_sample.wav', 'kokborok_field_sample.wav', 'Kokborok')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Load Sample (Kokborok)
          </button>

          <button
            type="button"
            onClick={() => loadSampleAudio('/samples/gondi_folk_sample.wav', 'gondi_folk_sample.wav', 'Gondi')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Load Sample (Gondi)
          </button>

          {audioBlob && (
            <span className="text-xs text-slate-600 dark:text-slate-300 font-mono">
              Ready: {audioName}
            </span>
          )}

          <button
            type="button"
            disabled={loading || !audioBlob}
            onClick={handleTranscribe}
            className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{loading ? 'Processing Audio...' : 'Transcribe & Translate'}</span>
          </button>
        </div>

        {audioUrl && (
          <div>
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Recognized Speech ({sourceLanguage})</span>
              <button
                type="button"
                disabled={!transcript}
                onClick={() => copyText('transcript', transcript)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 disabled:opacity-40"
              >
                {copiedField === 'transcript' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
            </div>
            <textarea
              rows={6}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Recognized speech transcript will appear here..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Translated Output ({targetLanguage})</span>
              <button
                type="button"
                disabled={!translatedText}
                onClick={() => copyText('translated', translatedText)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 disabled:opacity-40"
              >
                {copiedField === 'translated' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
            </div>
            <textarea
              rows={6}
              value={translatedText}
              onChange={(e) => setTranslatedText(e.target.value)}
              placeholder="Translated output will appear here..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={!transcript && !translatedText}
            onClick={handleDownloadTranscript}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download TXT</span>
          </button>

          {speechDatasets.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={saveDatasetId}
                onChange={(e) => setSaveDatasetId(e.target.value)}
                className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {speechDatasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!transcript}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Audio &amp; Transcription</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
