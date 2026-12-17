import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Copy, Check, Trash2, Download, Save, Loader2, Sparkles, BookmarkPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { apiClient } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadText } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES, type ProcessingJob, type Dataset } from '../../types/platform.ts';

const SCRIPT_OPTIONS = [
  'Devanagari',
  'Ol Chiki',
  'Latin',
  'Gunjala Gondi',
  'Mundari Bani',
  'Warang Citi',
  'Bengali',
  'Kannada',
  'Odia',
];

export const TextToTextPage: React.FC = () => {
  const { firebaseUser, profile, languages, settings } = useAuth();
  const { showToast } = useToast();
  const activeLanguages = React.useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsTranslation);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsTranslation);
  }, [languages]);

  const [mode, setMode] = useState<'translate' | 'transliterate'>('translate');
  const [sourceLanguage, setSourceLanguage] = useState('Santali');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [sourceScript, setSourceScript] = useState('Ol Chiki');
  const [targetScript, setTargetScript] = useState('Devanagari');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [notes, setNotes] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<ProcessingJob[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [saveDatasetId, setSaveDatasetId] = useState('');

  const maxChars = settings.maxTranslationChars || 5000;

  useEffect(() => {
    if (!firebaseUser) return;
    dbService.listProcessingJobs(firebaseUser.uid, 'text-to-text').then(setHistory).catch(console.error);
    dbService
      .listDatasets()
      .then((ds) => {
        const tp = ds.filter((d) => d.datasetType === 'TranslationPair');
        setDatasets(tp);
        if (tp.length > 0) setSaveDatasetId(tp[0].id);
      })
      .catch(console.error);
  }, [firebaseUser]);

  const handleSwap = () => {
    setSourceLanguage(targetLanguage);
    setTargetLanguage(sourceLanguage);
    if (translatedText) {
      setSourceText(translatedText);
      setTranslatedText(sourceText);
    }
  };

  const handleTranslate = async () => {
    setError(null);
    setSuccess(null);
    if (!sourceText.trim()) {
      setError(`Enter source text to ${mode === 'translate' ? 'translate' : 'transliterate'}.`);
      return;
    }
    if (sourceText.length > maxChars) {
      setError(`Text exceeds maximum allowed ${maxChars} characters.`);
      return;
    }
    if (mode === 'translate' && sourceLanguage === targetLanguage) {
      setError('Select different source and target languages.');
      return;
    }
    if (mode === 'transliterate' && sourceScript === targetScript) {
      setError('Select different source and target scripts.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'translate') {
        const res = await apiClient.translate({
          text: sourceText,
          sourceLanguage,
          targetLanguage,
          maxChars,
        });
        setTranslatedText(res.translatedText);
        setNotes(res.linguisticNotes || '');
        setModelUsed(res.modelUsed);

        if (firebaseUser) {
          try {
            const job: Omit<ProcessingJob, 'createdAt'> = {
              id: makeId('job'),
              toolType: 'text-to-text',
              userId: firebaseUser.uid,
              sourceLanguage,
              targetLanguage,
              status: 'Completed',
              inputSummary: sourceText.slice(0, 4000),
              outputSummary: res.translatedText.slice(0, 8000),
              resultPayload: { modelUsed: res.modelUsed, notes: res.linguisticNotes || '' },
            };
            await dbService.createProcessingJob(job);
            await dbService.logAudit({
              actorId: firebaseUser.uid,
              actorName: profile?.displayName,
              actorRole: profile?.role || 'Annotator',
              action: 'Text-to-Text Translation',
              entityType: 'processing_job',
              entityId: job.id,
              details: `${sourceLanguage} -> ${targetLanguage}`,
            });
            const updated = await dbService.listProcessingJobs(firebaseUser.uid, 'text-to-text');
            setHistory(updated);
          } catch (dbErr) {
            console.warn('Non-blocking translation job persistence warning:', dbErr);
          }
        }
      } else {
        const res = await apiClient.transliterate({
          text: sourceText,
          sourceScript,
          targetScript,
          language: sourceLanguage,
        });
        setTranslatedText(res.transliteratedText);
        setNotes(`Phonetic script conversion: ${sourceScript} → ${targetScript} (${sourceLanguage})`);
        setModelUsed(res.modelUsed);

        if (firebaseUser) {
          try {
            const job: Omit<ProcessingJob, 'createdAt'> = {
              id: makeId('job'),
              toolType: 'transliteration',
              userId: firebaseUser.uid,
              sourceLanguage,
              targetLanguage: targetScript,
              status: 'Completed',
              inputSummary: sourceText.slice(0, 4000),
              outputSummary: res.transliteratedText.slice(0, 8000),
              resultPayload: { sourceScript, targetScript, modelUsed: res.modelUsed },
            };
            await dbService.createProcessingJob(job);
          } catch (dbErr) {
            console.warn('Non-blocking transliteration job persistence warning:', dbErr);
          }
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'Processing failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSavePhrase = async () => {
    if (!firebaseUser || !sourceText.trim() || !translatedText.trim()) return;
    try {
      await dbService.createSavedPhrase({
        id: makeId('phr'),
        userId: firebaseUser.uid,
        sourceLanguage,
        targetLanguage: mode === 'translate' ? targetLanguage : `${sourceLanguage} (${targetScript})`,
        sourceText: sourceText.slice(0, 1900),
        translatedText: translatedText.slice(0, 1900),
        category: mode === 'translate' ? 'Translation' : 'Transliteration',
        notes: notes || undefined,
      });
      showToast('Saved to your personal Phrasebook.', 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save phrase.'), 'error');
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(translatedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const content = `Source (${sourceLanguage}):\n${sourceText}\n\nTranslation (${targetLanguage}):\n${translatedText}\n`;
    downloadText(content, `translation_${sourceLanguage}_${targetLanguage}.txt`);
  };

  const handleSaveToDataset = async () => {
    if (!firebaseUser || !saveDatasetId || !translatedText.trim()) return;
    setError(null);
    setSuccess(null);
    try {
      const recId = makeId('rec');
      await dbService.addDatasetRecord({
        id: recId,
        datasetId: saveDatasetId,
        datasetType: 'TranslationPair',
        language: sourceLanguage,
        targetLanguage,
        domain: 'General',
        qualityStatus: 'Unchecked',
        payload: {
          inputText: sourceText,
          outputText: translatedText,
          machineTranslation: translatedText,
          context: 'Saved from Adivaani Text-to-Text Translation studio',
          labseScore: 0,
          rating: 0,
        },
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      setSuccess(`Saved translation pair (${recId}) to TranslationPair dataset.`);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to save translation.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Text-to-Text Translation &amp; Transliteration</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Translate tribal &amp; Indian language text or convert between regional scripts with dataset persistence.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('translate')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                mode === 'translate'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Translation
            </button>
            <button
              type="button"
              onClick={() => setMode('transliterate')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                mode === 'transliterate'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Transliteration
            </button>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Limit: {maxChars.toLocaleString()} chars
          </div>
        </div>
      </div>

      {/* Language / Script Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        {mode === 'translate' ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Language</label>
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} — {l.nativeName} ({l.script})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              aria-label="Swap languages"
              onClick={handleSwap}
              className="mt-5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Language</label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} — {l.nativeName} ({l.script})
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Language</label>
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} ({l.nativeName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Script</label>
              <select
                value={sourceScript}
                onChange={(e) => setSourceScript(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {SCRIPT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Script</label>
              <select
                value={targetScript}
                onChange={(e) => setTargetScript(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {SCRIPT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Quick Sample Presets */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] text-slate-500">Quick Samples:</span>
          {[
            {
              label: 'Santali → English',
              srcLang: 'Santali',
              tgtLang: 'English',
              text: 'ᱟᱵᱚᱣᱟᱜ ᱟᱹᱛᱩ ᱨᱮᱱᱟᱜ ᱵᱤᱨ ᱟᱨ ᱫᱟᱜ ᱡᱟᱹᱯᱩᱫ ᱥᱟᱧᱪᱟᱣ ᱫᱚ ᱥᱟᱱᱟᱢ ᱦᱚᱲᱟᱜ ᱫᱟᱹᱭᱛᱚ ᱠᱟᱱᱟ᱾',
            },
            {
              label: 'Gondi → Hindi',
              srcLang: 'Gondi',
              tgtLang: 'Hindi',
              text: 'मावा नाटे तगा कोया पुनेम आनि जंगल पाटा रच्छा कियना मन्ताल।',
            },
            {
              label: 'Bhili → Hindi',
              srcLang: 'Bhili',
              tgtLang: 'Hindi',
              text: 'गाम नी निशाल मा छोरा छोरी ने स्थानीय बोली मा पण सिखाडवू जोइए।',
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSourceLanguage(preset.srcLang);
                setTargetLanguage(preset.tgtLang);
                setSourceText(preset.text);
                setTranslatedText('');
                setNotes('');
                setError(null);
              }}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Dual Editor */}
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Source Text ({sourceLanguage})</span>
              <span className={`font-mono tabular-nums ${sourceText.length > maxChars ? 'text-red-600 font-semibold' : ''}`}>
                {sourceText.length} / {maxChars}
              </span>
            </div>
            <textarea
              rows={8}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder={`Enter ${sourceLanguage} text here...`}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Translation Output ({targetLanguage})</span>
              {modelUsed && <span className="font-mono text-[11px]">Model: {modelUsed}</span>}
            </div>
            <textarea
              rows={8}
              value={translatedText}
              onChange={(e) => setTranslatedText(e.target.value)}
              placeholder="Translated output will appear here..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {notes && (
          <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
            <span className="font-semibold">Linguistic Note: </span>
            {notes}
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleTranslate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>
                {loading
                  ? mode === 'translate'
                    ? 'Translating...'
                    : 'Transliterating...'
                  : mode === 'translate'
                  ? 'Translate'
                  : 'Transliterate'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceText('');
                setTranslatedText('');
                setNotes('');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              disabled={!translatedText}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              disabled={!translatedText}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              disabled={!translatedText}
              onClick={handleSavePhrase}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save Phrase</span>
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
                disabled={!translatedText}
                onClick={handleSaveToDataset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Translation</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Translation History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Translation History</h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {history.slice(0, 8).map((h) => (
            <div key={h.id} className="py-3 grid md:grid-cols-12 gap-3 items-start text-xs">
              <div className="md:col-span-3 font-medium text-slate-700 dark:text-slate-300">
                {h.sourceLanguage} → {h.targetLanguage}
              </div>
              <div className="md:col-span-4 text-slate-600 dark:text-slate-400 line-clamp-2">
                {h.inputSummary}
              </div>
              <div className="md:col-span-5 text-slate-900 dark:text-white line-clamp-2">
                {h.outputSummary}
              </div>
            </div>
          ))}
          {history.length === 0 && (
            <p className="text-xs text-slate-500 py-4">No translation history recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
