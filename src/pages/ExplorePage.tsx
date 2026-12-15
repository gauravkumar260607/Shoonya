import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Search, BookA, Bot, Languages as LangIcon, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import type { DictionaryEntry, LanguageResource } from '../types/platform.ts';

export const ExplorePage: React.FC = () => {
  const { languages, setSelectedLanguage } = useAuth();
  const [search, setSearch] = useState('');
  const [capFilter, setCapFilter] = useState<'all' | 'translation' | 'asr' | 'tts' | 'ocr'>('all');
  const [dictEntries, setDictEntries] = useState<DictionaryEntry[]>([]);
  const [resources, setResources] = useState<LanguageResource[]>([]);

  useEffect(() => {
    Promise.all([dbService.listDictionaryEntries(), dbService.listLanguageResources()])
      .then(([d, r]) => {
        setDictEntries(d);
        setResources(r);
      })
      .catch(console.error);
  }, []);

  const filteredLanguages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return languages.filter((l) => {
      if (!l.active) return false;
      if (capFilter === 'translation' && !l.supportsTranslation) return false;
      if (capFilter === 'asr' && !l.supportsAsr) return false;
      if (capFilter === 'tts' && !l.supportsTts) return false;
      if (capFilter === 'ocr' && !l.supportsOcr) return false;
      if (!q) return true;
      return (
        l.englishName.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.isoCode.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
      );
    });
  }, [languages, search, capFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Explore Tribal Languages</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Discover supported tribal &amp; regional languages, scripts, dictionary depth, and launch any studio directly.
        </p>
      </div>

      {/* Search & Capability Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px] relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by language name, ISO code, or script..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['all', 'All'],
              ['translation', 'Translation'],
              ['asr', 'Speech-to-Text'],
              ['tts', 'Text-to-Speech'],
              ['ocr', 'OCR'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCapFilter(key)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                capFilter === key
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredLanguages.map((l) => {
          const dictCount = dictEntries.filter((d) => d.language === l.englishName).length;
          const resCount = resources.filter((r) => r.language === l.englishName).length;
          const caps = [
            l.supportsTranslation && 'MT',
            l.supportsAsr && 'ASR',
            l.supportsTts && 'TTS',
            l.supportsOcr && 'OCR',
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <div
              key={l.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-display font-bold">{l.englishName}</h2>
                    <div className="text-sm text-blue-700 dark:text-blue-400 font-medium">
                      {l.nativeName}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 uppercase">
                    {l.isoCode}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Script: <span className="font-medium">{l.script}</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Capabilities: {caps || 'Registry only'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {dictCount} dictionary entries · {resCount} cultural &amp; learning items
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                <Link
                  to="/tools/text-to-text"
                  onClick={() => setSelectedLanguage(l.englishName)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                >
                  <LangIcon className="w-3 h-3 text-blue-700" />
                  <span>Translate</span>
                </Link>
                <Link
                  to="/tools/dictionary"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                >
                  <BookA className="w-3 h-3 text-emerald-600" />
                  <span>Dictionary</span>
                </Link>
                <Link
                  to="/tools/jago-assistant"
                  onClick={() => setSelectedLanguage(l.englishName)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                >
                  <Bot className="w-3 h-3 text-amber-600" />
                  <span>Ask Jago</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {filteredLanguages.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Compass className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium">No languages match this filter</p>
        </div>
      )}
    </div>
  );
};
