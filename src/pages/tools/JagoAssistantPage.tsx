import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Plus,
  Trash2,
  BookmarkPlus,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import { apiClient } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import type { JagoMessage } from '../../types/platform.ts';

export const JagoAssistantPage: React.FC = () => {
  const { firebaseUser, languages, selectedLanguage, profile } = useAuth();
  const { showToast } = useToast();

  const activeLanguages = languages.filter((l) => l.active);
  const [chatLanguage, setChatLanguage] = useState(selectedLanguage || 'Gondi');
  const [messages, setMessages] = useState<JagoMessage[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => makeId('sess'));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [deleteSessionTarget, setDeleteSessionTarget] = useState<string | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadMessages = async () => {
    if (!firebaseUser) return;
    setLoadingHistory(true);
    try {
      const all = await dbService.listJagoMessages(firebaseUser.uid);
      setMessages(all);
      if (all.length > 0) {
        const latestSession = all[all.length - 1].sessionId;
        setActiveSessionId((prev) =>
          all.some((m) => m.sessionId === prev) ? prev : latestSession
        );
      }
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load chat history.'), 'error');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const sessions = useMemo(() => {
    const map = new Map<string, { sessionId: string; language: string; preview: string; count: number }>();
    for (const m of messages) {
      const existing = map.get(m.sessionId);
      if (!existing) {
        map.set(m.sessionId, {
          sessionId: m.sessionId,
          language: m.language,
          preview: m.text.slice(0, 60),
          count: 1,
        });
      } else {
        existing.count += 1;
      }
    }
    return Array.from(map.values()).reverse();
  }, [messages]);

  const currentMessages = useMemo(
    () => messages.filter((m) => m.sessionId === activeSessionId),
    [messages, activeSessionId]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length]);

  const startNewSession = () => {
    setActiveSessionId(makeId('sess'));
    setInput('');
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || !firebaseUser || sending) return;

    setSending(true);
    if (!promptOverride) setInput('');

    const userMsg: Omit<JagoMessage, 'createdAt'> = {
      id: makeId('msg'),
      sessionId: activeSessionId,
      userId: firebaseUser.uid,
      language: chatLanguage,
      role: 'user',
      text,
    };

    try {
      await dbService.createJagoMessage(userMsg);
      setMessages((prev) => [...prev, userMsg]);

      const historyPayload = currentMessages.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await apiClient.jagoChat({
        message: text,
        language: chatLanguage,
        history: historyPayload,
      });

      const assistantMsg: Omit<JagoMessage, 'createdAt'> = {
        id: makeId('msg'),
        sessionId: activeSessionId,
        userId: firebaseUser.uid,
        language: chatLanguage,
        role: 'assistant',
        text: res.reply,
      };
      await dbService.createJagoMessage(assistantMsg);
      setMessages((prev) => [...prev, assistantMsg]);

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: profile?.role || 'Annotator',
        action: 'Jago AI Assistant Turn',
        entityType: 'jago_message',
        entityId: assistantMsg.id,
        details: `${chatLanguage}: ${text.slice(0, 80)}`,
      });
    } catch (err) {
      showToast(formatErrorMessage(err, 'Jago AI Assistant request failed.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSaveReplyToPhrasebook = async (msg: JagoMessage) => {
    if (!firebaseUser) return;
    try {
      await dbService.createSavedPhrase({
        id: makeId('phr'),
        userId: firebaseUser.uid,
        sourceLanguage: msg.language,
        targetLanguage: 'English',
        sourceText: msg.text.slice(0, 300),
        translatedText: msg.text.slice(0, 600),
        category: 'Jago AI',
        notes: 'Saved from Jago AI Assistant session',
      });
      showToast('Saved assistant response to Saved Phrases.', 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save phrase.'), 'error');
    }
  };

  const handleDeleteSessionConfirm = async () => {
    if (!deleteSessionTarget) return;
    setDeletingSession(true);
    try {
      const toDelete = messages.filter((m) => m.sessionId === deleteSessionTarget);
      await Promise.all(toDelete.map((m) => dbService.deleteJagoMessage(m.id)));
      setMessages((prev) => prev.filter((m) => m.sessionId !== deleteSessionTarget));
      if (activeSessionId === deleteSessionTarget) {
        setActiveSessionId(makeId('sess'));
      }
      showToast('Conversation cleared.', 'success');
      setDeleteSessionTarget(null);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to clear conversation.'), 'error');
    } finally {
      setDeletingSession(false);
    }
  };

  const starterPrompts = [
    `Teach me 5 everyday greetings in ${chatLanguage} with pronunciation.`,
    `Translate "Protect our village forest and clean water" into ${chatLanguage}.`,
    `Explain the script and sentence structure of ${chatLanguage}.`,
    `Share a traditional proverb or harvest expression from ${chatLanguage} culture.`,
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold">Jago AI Assistant</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Conversational tribal-language assistant with script guidance, translations, and saved chat history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Conversation language"
            value={chatLanguage}
            onChange={(e) => setChatLanguage(e.target.value)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {activeLanguages.map((l) => (
              <option key={l.id} value={l.englishName}>
                {l.englishName} ({l.nativeName})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={startNewSession}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Session History Sidebar */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
            Chat History ({sessions.length})
          </div>
          {loadingHistory ? (
            <div className="py-4 text-xs text-slate-500 px-1">Loading sessions...</div>
          ) : sessions.length === 0 ? (
            <div className="py-4 text-xs text-slate-500 px-1">
              Start a conversation to store your session history.
            </div>
          ) : (
            <div className="space-y-1 max-h-[460px] overflow-y-auto">
              {sessions.map((s) => (
                <div
                  key={s.sessionId}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                    s.sessionId === activeSessionId
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(s.sessionId);
                      setChatLanguage(s.language);
                    }}
                    className="flex-1 text-left truncate"
                  >
                    <div className="truncate">{s.preview}</div>
                    <div className="text-[10px] text-slate-400">
                      {s.language} · {s.count} msgs
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Delete session"
                    onClick={() => setDeleteSessionTarget(s.sessionId)}
                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Main Chat Area */}
        <div className="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[580px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {currentMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold">Ask Jago about {chatLanguage}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Explore grammar, bilingual phrases, script usage, and community terminology.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 w-full">
                  {starterPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSend(p)}
                      className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              currentMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <div>{msg.text}</div>
                    {msg.role === 'assistant' && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-3 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          {msg.language}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSaveReplyToPhrasebook(msg)}
                          className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>Save Phrase</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex justify-start">
                <div className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Jago is composing a {chatLanguage} response...</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask Jago anything in or about ${chatLanguage}...`}
              className="flex-1 px-3 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>

      <ConfirmModal
        open={!!deleteSessionTarget}
        title="Delete chat session?"
        message="This will permanently delete all messages in this Jago AI conversation."
        confirmLabel="Delete Chat"
        danger
        loading={deletingSession}
        onCancel={() => setDeleteSessionTarget(null)}
        onConfirm={handleDeleteSessionConfirm}
      />
    </div>
  );
};
