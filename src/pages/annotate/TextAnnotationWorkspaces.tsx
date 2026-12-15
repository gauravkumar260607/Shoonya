import React from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { AnnotationWorkbenchShell } from './AnnotationWorkbenchShell.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { QUALITY_STATUSES } from '../../types/platform.ts';
import type { ConversationMessage } from '../../types/platform.ts';

// A. Contextual Sentence Verification
export const SentenceVerificationPage: React.FC = () => (
  <AnnotationWorkbenchShell
    annotationType="ContextualSentenceVerification"
    renderEditor={({ record, draft, setDraft, readOnly }) => {
      const originalText = String(record.payload.text || '');
      const context = String(record.payload.context || '');
      const correctedText =
        typeof draft.correctedText === 'string' ? draft.correctedText : originalText;
      const qualityStatus = String(draft.qualityStatus || 'Unchecked');

      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="font-semibold text-slate-500 mb-1">Language</div>
              <div className="text-sm font-medium">{record.language}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="font-semibold text-slate-500 mb-1">Sentence Context</div>
              <div className="text-xs text-slate-700 dark:text-slate-300">
                {context || 'No contextual note provided.'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Original Sentence
            </label>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
              {originalText}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Corrected Sentence (Manual Grammar &amp; Spelling Edit)
            </label>
            <textarea
              rows={4}
              disabled={readOnly}
              value={correctedText}
              onChange={(e) => setDraft((d) => ({ ...d, correctedText: e.target.value }))}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Quality Status
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUALITY_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={readOnly}
                  onClick={() => setDraft((d) => ({ ...d, qualityStatus: st }))}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                    qualityStatus === st
                      ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }}
  />
);

// B. Contextual Sentence Verification & Domain Classification
export const SentenceVerificationDomainPage: React.FC = () => {
  const { settings, effectiveRole } = useAuth();
  const domainOptions = settings.domainOptions || [];

  return (
    <AnnotationWorkbenchShell
      annotationType="ContextualSentenceVerificationDomain"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const originalText = String(record.payload.text || '');
        const context = String(record.payload.context || '');
        const correctedText =
          typeof draft.correctedText === 'string' && draft.correctedText
            ? draft.correctedText
            : originalText;
        const qualityStatus = String(draft.qualityStatus || 'Unchecked');
        const domain = String(draft.domain || record.domain || '');

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-slate-500 mb-1">Language</div>
                <div className="text-sm font-medium">{record.language}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-slate-500 mb-1">Context</div>
                <div className="text-xs">{context || 'No context provided.'}</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Original Sentence</label>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
                {originalText}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Corrected Sentence</label>
              <textarea
                rows={4}
                disabled={readOnly}
                value={correctedText}
                onChange={(e) => setDraft((d) => ({ ...d, correctedText: e.target.value }))}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Quality Status</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QUALITY_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setDraft((d) => ({ ...d, qualityStatus: st }))}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium text-left ${
                      qualityStatus === st
                        ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {qualityStatus === 'Clean' && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold">Assign Shoonya Domain</label>
                  {effectiveRole === 'Administrator' && (
                    <Link to="/settings" className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline">
                      Manage Domain Options
                    </Link>
                  )}
                </div>
                <select
                  disabled={readOnly}
                  value={domain}
                  onChange={(e) => setDraft((d) => ({ ...d, domain: e.target.value }))}
                  className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">Select domain classification...</option>
                  {domainOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        );
      }}
    />
  );
};

// C. Contextual Translation Editing
export const TranslationEditingPage: React.FC = () => (
  <AnnotationWorkbenchShell
    annotationType="ContextualTranslationEditing"
    renderEditor={({ task, record, draft, setDraft, readOnly }) => {
      const inputText = String(record.payload.inputText || '');
      const mt = String(record.payload.machineTranslation || '');
      const context = String(record.payload.context || '');
      const outputText =
        typeof draft.outputText === 'string'
          ? draft.outputText
          : String(record.payload.outputText || mt);

      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Source Language</div>
              <div className="font-semibold mt-0.5">{task.sourceLanguage}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Target Language</div>
              <div className="font-semibold mt-0.5">{task.targetLanguage || record.targetLanguage || 'Hindi'}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Context</div>
              <div className="mt-0.5">{context || 'General corpus'}</div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Original Source Text</label>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm min-h-[120px]">
                {inputText}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Machine Translation Reference</label>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm min-h-[120px]">
                {mt || 'No machine translation baseline available.'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold">Target Translation Editor</label>
              <div className="flex gap-2">
                {mt && (
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => setDraft((d) => ({ ...d, outputText: mt, replacedMachineTranslation: false }))}
                    className="text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                  >
                    Copy MT Baseline
                  </button>
                )}
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => setDraft((d) => ({ ...d, outputText: '', replacedMachineTranslation: true }))}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Replace MT Completely</span>
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              disabled={readOnly}
              value={outputText}
              onChange={(e) => setDraft((d) => ({ ...d, outputText: e.target.value }))}
              placeholder="Write or post-edit the target translation..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>
      );
    }}
  />
);

// D. Semantic Textual Similarity (Scale 5: integers 0..4)
export const SemanticSimilarityPage: React.FC = () => {
  const scaleLabels = [
    { value: 0, label: '0 — Completely dissimilar / unrelated meaning' },
    { value: 1, label: '1 — Minimal overlap, major semantic loss' },
    { value: 2, label: '2 — Partial equivalence, key nuances missing' },
    { value: 3, label: '3 — Mostly equivalent with minor phrasing drift' },
    { value: 4, label: '4 — Completely equivalent in meaning & intent' },
  ];

  return (
    <AnnotationWorkbenchShell
      annotationType="SemanticTextualSimilarity"
      renderEditor={({ record, draft, setDraft, readOnly }) => {
        const sourceText = String(record.payload.inputText || '');
        const targetText = String(
          record.payload.outputText || record.payload.machineTranslation || ''
        );
        const rating =
          typeof draft.similarityRating === 'number'
            ? draft.similarityRating
            : Number(record.payload.rating ?? 0);
        const notes = String(draft.notes || '');

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">
                  Source Sentence ({record.language})
                </div>
                <p className="text-sm leading-relaxed">{sourceText}</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">
                  Translated Sentence ({record.targetLanguage || 'Target'})
                </div>
                <p className="text-sm leading-relaxed">{targetText}</p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold">
                Semantic Textual Similarity Rating (Integer 0–4)
              </label>
              <div className="space-y-2">
                {scaleLabels.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setDraft((d) => ({ ...d, similarityRating: item.value }))}
                    className={`w-full text-left px-4 py-2.5 rounded-lg border text-xs font-medium transition-colors flex items-center justify-between ${
                      rating === item.value
                        ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono font-bold text-sm">{item.value}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">Evaluator Justification Notes</label>
              <textarea
                rows={3}
                disabled={readOnly}
                value={notes}
                onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Document any lexical gaps, omissions, or cultural shifts..."
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>
        );
      }}
    />
  );
};

// E. Conversation Translation Editing
export const ConversationTranslationPage: React.FC = () => (
  <AnnotationWorkbenchShell
    annotationType="ConversationTranslationEditing"
    renderEditor={({ record, draft, setDraft, readOnly }) => {
      const topic = String(record.payload.topic || '');
      const scenario = String(record.payload.scenario || '');
      const messages = (Array.isArray(draft.conversationDetails)
        ? draft.conversationDetails
        : Array.isArray(record.payload.conversationDetails)
        ? record.payload.conversationDetails
        : []) as ConversationMessage[];

      const updateTurn = (idx: number, translatedText: string) => {
        const next = messages.map((m, i) => (i === idx ? { ...m, translatedText } : m));
        setDraft((d) => ({ ...d, conversationDetails: next }));
      };

      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <div><span className="font-semibold">Topic:</span> {topic}</div>
            <div><span className="font-semibold">Scenario:</span> {scenario}</div>
          </div>

          <div className="space-y-3">
            {messages.map((msg, idx) => (
              <div
                key={msg.id || idx}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-700 dark:text-blue-400">
                    {msg.speakerName} ({msg.speakerId})
                  </span>
                  <span className="font-mono text-slate-400">Turn #{idx + 1}</span>
                </div>
                <div className="text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
                  {msg.text}
                </div>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={msg.translatedText || ''}
                  onChange={(e) => updateTurn(idx, e.target.value)}
                  placeholder={`Translate ${msg.speakerName}'s message...`}
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            ))}
          </div>
        </div>
      );
    }}
  />
);

// F. Conversation Verification
export const ConversationVerificationPage: React.FC = () => (
  <AnnotationWorkbenchShell
    annotationType="ConversationVerification"
    renderEditor={({ record, draft, setDraft, readOnly }) => {
      const topic = String(record.payload.topic || '');
      const scenario = String(record.payload.scenario || '');
      const speakers = (Array.isArray(record.payload.speakersDetails)
        ? record.payload.speakersDetails
        : []) as Array<{ id: string; name: string; role?: string }>;
      const messages = (Array.isArray(record.payload.conversationDetails)
        ? record.payload.conversationDetails
        : []) as ConversationMessage[];

      const status = String(draft.conversationQualityStatus || 'Clean');
      const comment = String(draft.verificationComment || '');

      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <div><span className="font-semibold">Topic:</span> {topic}</div>
            <div><span className="font-semibold">Scenario:</span> {scenario}</div>
            <div>
              <span className="font-semibold">Speakers ({speakers.length}): </span>
              {speakers.map((s) => `${s.name} [${s.id}]`).join(' · ')}
            </div>
          </div>

          <div className="space-y-2">
            {messages.map((msg, idx) => (
              <div key={msg.id || idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  {msg.speakerName} ({msg.speakerId})
                </div>
                <div className="text-sm text-slate-900 dark:text-white">{msg.text}</div>
                {msg.translatedText && (
                  <div className="text-xs text-slate-500 italic">{msg.translatedText}</div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {['Clean', 'Corrupt'].map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={readOnly}
                onClick={() => setDraft((d) => ({ ...d, conversationQualityStatus: opt }))}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold ${
                  status === opt
                    ? opt === 'Clean'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Mark as {opt}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            disabled={readOnly}
            value={comment}
            onChange={(e) => setDraft((d) => ({ ...d, verificationComment: e.target.value }))}
            placeholder="Add conversation verification notes..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        </div>
      );
    }}
  />
);
