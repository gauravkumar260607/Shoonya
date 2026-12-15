import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, Download, Trash2, Database, Search, Edit3, History } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import { QUALITY_STATUSES } from '../types/platform.ts';
import type { Dataset, DatasetRecord, DatasetType, DatasetVersion } from '../types/platform.ts';

const DATASET_TYPES: DatasetType[] = [
  'SentenceText',
  'TranslationPair',
  'OCRDocument',
  'BlockText',
  'Conversation',
  'SpeechConversation',
];

const SCHEMA_FIELDS: Record<DatasetType, string[]> = {
  SentenceText: ['Language', 'Text', 'Context', 'Corrected Text', 'Domain', 'Quality Status'],
  TranslationPair: ['Input Language', 'Output Language', 'Input Text', 'Output Text', 'Machine Translation', 'Context', 'LaBSE Score', 'Rating', 'Domain'],
  OCRDocument: ['File Type', 'File URL', 'Image URL', 'Page Number', 'Language', 'OCR Type', 'OCR Domain', 'OCR Transcribed JSON', 'OCR Prediction JSON', 'Image Details JSON', 'Bounding Boxes Relation JSON', 'Annotated Document Details JSON'],
  BlockText: ['Language', 'Text', 'Splitted Text Prediction', 'Splitted Text', 'Domain'],
  Conversation: ['Domain', 'Topic', 'Scenario', 'Prompt', 'Speaker Count', 'Speakers Details', 'Language', 'Conversation Details', 'Machine Translated Conversation', 'Unverified Conversation', 'Conversation Quality Status'],
  SpeechConversation: ['Audio File Reference', 'Language', 'Audio Duration', 'Speaker Details', 'Speaker Count', 'Segments', 'Segment Timestamps', 'Transcription', 'Quality Information'],
};

function parseCsvLines(raw: string): Record<string, string>[] {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitRow = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitRow(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export const DatasetsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTypeParam = (searchParams.get('type') as DatasetType) || 'SentenceText';
  const { firebaseUser, profile, languages, settings, effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [records, setRecords] = useState<DatasetRecord[]>([]);
  const [versions, setVersions] = useState<DatasetVersion[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const selectedDatasetIdRef = useRef<string>('');
  const [defaultWorkspaceId, setDefaultWorkspaceId] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [showCreateDs, setShowCreateDs] = useState(false);
  const [newDsName, setNewDsName] = useState('');
  const [newDsType, setNewDsType] = useState<DatasetType>(activeTypeParam);
  const [newDsLang, setNewDsLang] = useState('Gondi');
  const [newDsTargetLang, setNewDsTargetLang] = useState('Hindi');
  const [newDsDesc, setNewDsDesc] = useState('');

  const [editingDs, setEditingDs] = useState<Dataset | null>(null);
  const [editDsName, setEditDsName] = useState('');
  const [editDsLang, setEditDsLang] = useState('');
  const [editDsTargetLang, setEditDsTargetLang] = useState('');
  const [editDsDesc, setEditDsDesc] = useState('');

  const [showAddRec, setShowAddRec] = useState(false);
  const [recDomain, setRecDomain] = useState('General');
  const [recText, setRecText] = useState('');
  const [recContext, setRecContext] = useState('');
  const [recOutputText, setRecOutputText] = useState('');
  const [recMtText, setRecMtText] = useState('');
  const [recLabse, setRecLabse] = useState('0.85');
  const [recOcrType, setRecOcrType] = useState('Printed');
  const [recTopic, setRecTopic] = useState('');
  const [recScenario, setRecScenario] = useState('');
  const [recAudioUrl, setRecAudioUrl] = useState('');

  const [editingRecord, setEditingRecord] = useState<DatasetRecord | null>(null);
  const [editRecDomain, setEditRecDomain] = useState('General');
  const [editRecQuality, setEditRecQuality] = useState('Unchecked');
  const [editRecText, setEditRecText] = useState('');
  const [editRecOutput, setEditRecOutput] = useState('');
  const [editRecContext, setEditRecContext] = useState('');

  const [showVersions, setShowVersions] = useState(false);
  const [deleteDsTarget, setDeleteDsTarget] = useState<Dataset | null>(null);
  const [deleteRecTarget, setDeleteRecTarget] = useState<DatasetRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    selectedDatasetIdRef.current = selectedDatasetId;
  }, [selectedDatasetId]);

  const loadRecordsAndVersions = useCallback(async (dsId: string) => {
    if (!dsId) {
      setRecords([]);
      setVersions([]);
      return;
    }
    try {
      const [recs, vers] = await Promise.all([
        dbService.listDatasetRecords(dsId),
        dbService.listDatasetVersions(dsId),
      ]);
      setRecords(recs);
      setVersions(vers);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to load dataset records.'));
    }
  }, []);

  const loadAll = useCallback(
    async (preferredId?: string) => {
      try {
        const [ds, ws] = await Promise.all([dbService.listDatasets(), dbService.listWorkspaces()]);
        setDatasets(ds);
        if (ws.length > 0) setDefaultWorkspaceId(ws[0].id);
        const matching = ds.filter((d) => d.datasetType === activeTypeParam);
        const currentPref = preferredId || selectedDatasetIdRef.current;
        const targetId = matching.find((d) => d.id === currentPref)?.id || matching[0]?.id || '';
        setSelectedDatasetId(targetId);
        await loadRecordsAndVersions(targetId);
      } catch (err) {
        setError(formatErrorMessage(err, 'Failed to load datasets.'));
      }
    },
    [activeTypeParam, loadRecordsAndVersions]
  );

  useEffect(() => {
    loadAll();
    setNewDsType(activeTypeParam);
    setPage(1);
  }, [activeTypeParam, loadAll]);

  const recordVersionSnapshot = async (dsId: string, summary: string, recordCount: number) => {
    if (!firebaseUser) return;
    const existingVers = await dbService.listDatasetVersions(dsId);
    const nextNum = existingVers.length > 0 ? Math.max(...existingVers.map((v) => v.versionNumber)) + 1 : 1;
    await dbService.createDatasetVersion({
      id: makeId('ver'),
      datasetId: dsId,
      versionNumber: nextNum,
      summary: summary.slice(0, 480),
      recordCount: Math.max(0, recordCount),
      actorId: firebaseUser.uid,
      actorName: profile?.displayName,
      isShared: true,
    });
  };

  const handleSelectDataset = async (dsId: string) => {
    setSelectedDatasetId(dsId);
    setPage(1);
    await loadRecordsAndVersions(dsId);
  };

  const filteredDatasets = datasets.filter((d) => d.datasetType === activeTypeParam);
  const activeDataset = datasets.find((d) => d.id === selectedDatasetId) || null;

  const filteredRecords = records.filter((r) => {
    if (!searchQuery.trim()) return true;
    return JSON.stringify(r).toLowerCase().includes(searchQuery.toLowerCase());
  });
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const pagedRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize);

  const handleCreateDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newDsName.trim()) return;
    setError(null);
    setFeedback(null);
    try {
      const id = makeId('ds');
      await dbService.createDataset({
        id,
        name: newDsName.trim(),
        datasetType: newDsType,
        language: newDsLang,
        targetLanguage:
          newDsType === 'TranslationPair' || newDsType === 'Conversation' ? newDsTargetLang : undefined,
        description: newDsDesc.trim(),
        recordCount: 0,
        workspaceId: defaultWorkspaceId,
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      await recordVersionSnapshot(id, `Created ${newDsType} dataset "${newDsName.trim()}"`, 0);
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Created Dataset',
        entityType: 'dataset',
        entityId: id,
        details: `${newDsName} (${newDsType})`,
      });
      setNewDsName('');
      setNewDsDesc('');
      setShowCreateDs(false);
      setSearchParams({ type: newDsType });
      setSelectedDatasetId(id);
      setFeedback(`Dataset ${newDsName} created.`);
      showToast(`Dataset "${newDsName}" created.`, 'success');
      await loadAll(id);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to create dataset.'));
    }
  };

  const openEditDataset = (ds: Dataset) => {
    setEditingDs(ds);
    setEditDsName(ds.name);
    setEditDsLang(ds.language);
    setEditDsTargetLang(ds.targetLanguage || '');
    setEditDsDesc(ds.description || '');
  };

  const handleSaveDatasetEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDs || !editDsName.trim()) return;
    try {
      await dbService.updateDataset(editingDs.id, {
        name: editDsName.trim(),
        language: editDsLang,
        targetLanguage: editDsTargetLang || undefined,
        description: editDsDesc.trim(),
      });
      await recordVersionSnapshot(
        editingDs.id,
        `Updated metadata (${editDsName.trim()} · ${editDsLang})`,
        editingDs.recordCount
      );
      showToast('Dataset metadata updated.', 'success');
      setEditingDs(null);
      await loadAll(editingDs.id);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to update dataset metadata.'));
    }
  };

  const handleDeleteDatasetConfirm = async () => {
    if (!deleteDsTarget) return;
    setDeleting(true);
    try {
      const dsRecs = await dbService.listDatasetRecords(deleteDsTarget.id);
      for (const r of dsRecs) {
        await dbService.deleteDatasetRecord(r.id, deleteDsTarget.id);
      }
      await dbService.deleteDataset(deleteDsTarget.id);
      showToast(`Deleted dataset "${deleteDsTarget.name}".`, 'success');
      setDeleteDsTarget(null);
      setSelectedDatasetId('');
      await loadAll();
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to delete dataset.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeDataset) return;
    setError(null);

    let payload: Record<string, unknown> = {};
    if (activeDataset.datasetType === 'SentenceText') {
      payload = { text: recText, context: recContext, correctedText: '' };
    } else if (activeDataset.datasetType === 'TranslationPair') {
      payload = {
        inputText: recText,
        outputText: recOutputText,
        machineTranslation: recMtText,
        context: recContext,
        labseScore: Number(recLabse) || 0,
        rating: 0,
      };
    } else if (activeDataset.datasetType === 'OCRDocument') {
      payload = {
        fileType: 'image/jpeg',
        fileUrl: recAudioUrl,
        imageUrl: recAudioUrl,
        pageNumber: 1,
        ocrType: recOcrType,
        ocrDomain: recDomain,
        ocrTranscribedJson: { text: recText },
        ocrPredictionJson: {},
        imageDetailsJson: {},
        boundingBoxesRelationJson: {},
        boundingBoxesRelationPredictionJson: {},
        annotatedDocumentDetailsJson: {},
      };
    } else if (activeDataset.datasetType === 'BlockText') {
      const lines = recText.split(/(?<=[।.!?])\s+/).filter(Boolean);
      payload = {
        text: recText,
        splittedTextPrediction: lines,
        splittedText: lines,
      };
    } else if (activeDataset.datasetType === 'Conversation') {
      payload = {
        topic: recTopic || 'Community Dialogue',
        scenario: recScenario || recContext,
        prompt: 'Translate each turn faithfully.',
        speakerCount: 2,
        speakersDetails: [
          { id: 'S1', name: 'Speaker 1' },
          { id: 'S2', name: 'Speaker 2' },
        ],
        conversationDetails: [
          { id: 'm1', speakerId: 'S1', speakerName: 'Speaker 1', text: recText, translatedText: recOutputText },
        ],
        machineTranslatedConversation: [],
        unverifiedConversation: true,
        conversationQualityStatus: 'Unchecked',
      };
    } else if (activeDataset.datasetType === 'SpeechConversation') {
      payload = {
        audioUrl: recAudioUrl,
        audioDuration: 10,
        speakerCount: 1,
        speakersDetails: [{ id: 'SPK_01', label: 'Speaker 1' }],
        segments: [
          { id: makeId('seg'), startTime: 0, endTime: 10, speaker: 'Speaker 1', transcript: recText },
        ],
        transcription: recText,
      };
    }

    try {
      const recId = makeId('rec');
      await dbService.addDatasetRecord({
        id: recId,
        datasetId: activeDataset.id,
        datasetType: activeDataset.datasetType,
        language: activeDataset.language,
        targetLanguage: activeDataset.targetLanguage,
        domain: recDomain,
        qualityStatus: 'Unchecked',
        payload,
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      await recordVersionSnapshot(
        activeDataset.id,
        `Added record ${recId}`,
        activeDataset.recordCount + 1
      );
      setRecText('');
      setRecContext('');
      setRecOutputText('');
      setRecMtText('');
      setShowAddRec(false);
      setFeedback(`Added record ${recId} to ${activeDataset.name}.`);
      showToast(`Added record ${recId}.`, 'success');
      await loadAll();
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to add record.'));
    }
  };

  const openEditRecord = (rec: DatasetRecord) => {
    setEditingRecord(rec);
    setEditRecDomain(rec.domain || 'General');
    setEditRecQuality(rec.qualityStatus || 'Unchecked');
    setEditRecText(
      String(
        rec.payload.text ||
          rec.payload.inputText ||
          rec.payload.transcription ||
          rec.payload.topic ||
          ''
      )
    );
    setEditRecOutput(String(rec.payload.outputText || rec.payload.correctedText || ''));
    setEditRecContext(String(rec.payload.context || rec.payload.scenario || ''));
  };

  const handleSaveRecordEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    try {
      const nextPayload = { ...editingRecord.payload };
      if (editingRecord.datasetType === 'SentenceText') {
        nextPayload.text = editRecText;
        nextPayload.correctedText = editRecOutput;
        nextPayload.context = editRecContext;
      } else if (editingRecord.datasetType === 'TranslationPair') {
        nextPayload.inputText = editRecText;
        nextPayload.outputText = editRecOutput;
        nextPayload.context = editRecContext;
      } else if (editingRecord.datasetType === 'BlockText') {
        nextPayload.text = editRecText;
      } else if (editingRecord.datasetType === 'SpeechConversation') {
        nextPayload.transcription = editRecText;
      } else if (editingRecord.datasetType === 'Conversation') {
        nextPayload.topic = editRecText;
        nextPayload.scenario = editRecContext;
      }

      await dbService.updateDatasetRecord(editingRecord.id, {
        domain: editRecDomain,
        qualityStatus: editRecQuality,
        payload: nextPayload,
      });
      if (activeDataset) {
        await recordVersionSnapshot(
          activeDataset.id,
          `Edited record ${editingRecord.id}`,
          activeDataset.recordCount
        );
      }
      showToast(`Updated record ${editingRecord.id}.`, 'success');
      setEditingRecord(null);
      await loadAll();
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to update record.'));
    }
  };

  const handleDeleteRecordConfirm = async () => {
    if (!deleteRecTarget) return;
    setDeleting(true);
    try {
      await dbService.deleteDatasetRecord(deleteRecTarget.id, deleteRecTarget.datasetId);
      if (activeDataset) {
        await recordVersionSnapshot(
          activeDataset.id,
          `Removed record ${deleteRecTarget.id}`,
          Math.max(0, activeDataset.recordCount - 1)
        );
      }
      showToast(`Removed record ${deleteRecTarget.id}.`, 'success');
      setDeleteRecTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to delete record.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkUpload = async (file: File | undefined) => {
    if (!file || !firebaseUser || !activeDataset) return;
    setError(null);
    try {
      const text = await file.text();
      const ext = file.name.split('.').pop()?.toLowerCase();
      let itemsToImport: Array<{
        language?: string;
        targetLanguage?: string;
        domain?: string;
        qualityStatus?: string;
        payload: Record<string, unknown>;
      }> = [];

      if (ext === 'json') {
        const parsed = JSON.parse(text);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        itemsToImport = arr.slice(0, 50).map((item) => ({
          language: item.language,
          targetLanguage: item.targetLanguage,
          domain: item.domain,
          qualityStatus: item.qualityStatus,
          payload: item.payload || item,
        }));
      } else if (ext === 'csv') {
        const rows = parseCsvLines(text).slice(0, 50);
        itemsToImport = rows.map((row) => {
          let payload: Record<string, unknown> = row;
          if (row.payloadJson) {
            try {
              payload = JSON.parse(row.payloadJson);
            } catch {
              payload = row;
            }
          } else if (activeDataset.datasetType === 'SentenceText') {
            payload = {
              text: row.text || row.Text || Object.values(row)[0] || '',
              context: row.context || row.Context || '',
              correctedText: row.correctedText || '',
            };
          } else if (activeDataset.datasetType === 'TranslationPair') {
            payload = {
              inputText: row.inputText || row.source || Object.values(row)[0] || '',
              outputText: row.outputText || row.target || Object.values(row)[1] || '',
              machineTranslation: row.machineTranslation || '',
              context: row.context || '',
              labseScore: Number(row.labseScore) || 0,
              rating: 0,
            };
          }
          return {
            language: row.language || activeDataset.language,
            targetLanguage: row.targetLanguage || activeDataset.targetLanguage,
            domain: row.domain || 'General',
            qualityStatus: row.qualityStatus || 'Unchecked',
            payload,
          };
        });
      } else {
        // TXT line-by-line import (supports tab-separated source\ttarget for TranslationPair)
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 50);
        itemsToImport = lines.map((line) => {
          const [col1, col2] = line.split('\t');
          return {
            language: activeDataset.language,
            targetLanguage: activeDataset.targetLanguage,
            domain: 'General',
            qualityStatus: 'Unchecked',
            payload:
              activeDataset.datasetType === 'TranslationPair'
                ? {
                    inputText: col1 || line,
                    outputText: col2 || '',
                    machineTranslation: col2 || '',
                    context: 'Imported from TXT',
                    labseScore: 0,
                    rating: 0,
                  }
                : {
                    text: line,
                    context: 'Imported from TXT',
                    correctedText: '',
                  },
          };
        });
      }

      if (itemsToImport.length === 0) {
        setError('No valid records found in the uploaded file.');
        return;
      }

      let count = 0;
      for (const item of itemsToImport) {
        await dbService.addDatasetRecord({
          id: makeId('rec'),
          datasetId: activeDataset.id,
          datasetType: activeDataset.datasetType,
          language: item.language || activeDataset.language,
          targetLanguage: item.targetLanguage || activeDataset.targetLanguage,
          domain: item.domain || 'General',
          qualityStatus: item.qualityStatus || 'Unchecked',
          payload: item.payload,
          ownerId: firebaseUser.uid,
          isShared: true,
        });
        count++;
      }

      await recordVersionSnapshot(
        activeDataset.id,
        `Bulk imported ${count} records from ${file.name}`,
        activeDataset.recordCount + count
      );
      setFeedback(`Imported ${count} records from ${file.name} into ${activeDataset.name}.`);
      showToast(`Imported ${count} records.`, 'success');
      await loadAll();
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to parse uploaded file. Use JSON, CSV, or TXT.'));
    }
  };

  const exportRecords = (fmt: 'json' | 'csv') => {
    if (!activeDataset) return;
    if (fmt === 'json') {
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDataset.id}_${activeDataset.datasetType}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const headers = ['id', 'datasetType', 'language', 'targetLanguage', 'domain', 'qualityStatus', 'payloadJson'];
      const rows = records.map((r) => [
        r.id,
        r.datasetType,
        r.language,
        r.targetLanguage || '',
        r.domain || '',
        r.qualityStatus || '',
        `"${JSON.stringify(r.payload).replace(/"/g, '""')}"`,
      ]);
      const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDataset.id}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Shoonya Dataset Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage all 6 normalized Shoonya dataset schemas with JSON/CSV/TXT import, record editing, version history, and exports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateDs((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Dataset</span>
        </button>
      </div>

      {/* 6 Dataset Type Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        {DATASET_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setSearchParams({ type })}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTypeParam === type
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      {/* Schema Fields Reference */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">{activeTypeParam} Schema Fields: </span>
        <span className="text-slate-500 dark:text-slate-400">
          {SCHEMA_FIELDS[activeTypeParam].join(' · ')}
        </span>
      </div>

      {showCreateDs && (
        <form
          onSubmit={handleCreateDataset}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold">Create New {newDsType} Dataset</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              type="text"
              value={newDsName}
              onChange={(e) => setNewDsName(e.target.value)}
              placeholder="Dataset Name"
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={newDsType}
              onChange={(e) => setNewDsType(e.target.value as DatasetType)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {DATASET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={newDsLang}
              onChange={(e) => setNewDsLang(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {languages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  Source: {l.englishName}
                </option>
              ))}
            </select>
            {(newDsType === 'TranslationPair' || newDsType === 'Conversation') && (
              <select
                value={newDsTargetLang}
                onChange={(e) => setNewDsTargetLang(e.target.value)}
                className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {languages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    Target: {l.englishName}
                  </option>
                ))}
              </select>
            )}
          </div>
          <input
            type="text"
            value={newDsDesc}
            onChange={(e) => setNewDsDesc(e.target.value)}
            placeholder="Dataset description & provenance..."
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreateDs(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs rounded-lg bg-blue-700 text-white font-semibold">
              Create Dataset
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Dataset Selector List */}
        <div className="lg:col-span-4 space-y-2.5">
          {filteredDatasets.map((ds) => {
            const canModifyDs = effectiveRole === 'Administrator' || ds.ownerId === firebaseUser?.uid;
            return (
              <div
                key={ds.id}
                onClick={() => handleSelectDataset(ds.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  ds.id === selectedDatasetId
                    ? 'border-blue-700 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>{ds.name}</span>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                    {ds.recordCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5">
                  <span className="text-[11px] text-slate-500 truncate">
                    {ds.language}{ds.targetLanguage ? ` → ${ds.targetLanguage}` : ''} · {ds.id}
                  </span>
                  {canModifyDs && (
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        title="Edit dataset metadata"
                        onClick={() => openEditDataset(ds)}
                        className="p-1 text-slate-400 hover:text-blue-700"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete dataset"
                        onClick={() => setDeleteDsTarget(ds)}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {filteredDatasets.length === 0 && (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 text-center">
              No {activeTypeParam} datasets yet. Create one above.
            </div>
          )}
        </div>

        {/* Records Table & Actions */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {activeDataset ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">{activeDataset.name}</h2>
                  <p className="text-xs text-slate-500">{activeDataset.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddRec((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Record</span>
                  </button>
                  <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import JSON/CSV/TXT</span>
                    <input
                      type="file"
                      accept=".json,.csv,.txt"
                      onChange={(e) => {
                        handleBulkUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowVersions((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Versions ({versions.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRecords('csv')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRecords('json')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                </div>
              </div>

              {/* Version History Drawer */}
              {showVersions && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Dataset Version History</span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await recordVersionSnapshot(
                            activeDataset.id,
                            `Manual snapshot (${records.length} records)`,
                            records.length
                          );
                          await loadRecordsAndVersions(activeDataset.id);
                          showToast('Saved dataset version snapshot.', 'success');
                        } catch (e) {
                          setError(formatErrorMessage(e, 'Failed to create version snapshot.'));
                        }
                      }}
                      className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      + Create Snapshot
                    </button>
                  </div>
                  {versions.length === 0 ? (
                    <p className="text-xs text-slate-500">No version history entries recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-48 overflow-y-auto">
                      {versions.map((v) => (
                        <div key={v.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 mr-2">
                              v{v.versionNumber}
                            </span>
                            <span>{v.summary}</span>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {v.actorName || 'User'} · {v.recordCount} recs
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {showAddRec && (
                <form
                  onSubmit={handleAddRecord}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="grid sm:grid-cols-2 gap-3">
                    <select
                      value={recDomain}
                      onChange={(e) => setRecDomain(e.target.value)}
                      className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {settings.domainOptions.map((d) => (
                        <option key={d} value={d}>
                          Domain: {d}
                        </option>
                      ))}
                    </select>
                    {activeDataset.datasetType === 'OCRDocument' && (
                      <select
                        value={recOcrType}
                        onChange={(e) => setRecOcrType(e.target.value)}
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="Printed">Printed</option>
                        <option value="Handwritten">Handwritten</option>
                        <option value="Dense Text">Dense Text</option>
                        <option value="Scenic Text">Scenic Text</option>
                      </select>
                    )}
                    {activeDataset.datasetType === 'TranslationPair' && (
                      <input
                        type="number"
                        step="0.01"
                        value={recLabse}
                        onChange={(e) => setRecLabse(e.target.value)}
                        placeholder="LaBSE Score (0-1)"
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    )}
                  </div>

                  {activeDataset.datasetType === 'Conversation' && (
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={recTopic}
                        onChange={(e) => setRecTopic(e.target.value)}
                        placeholder="Conversation Topic"
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={recScenario}
                        onChange={(e) => setRecScenario(e.target.value)}
                        placeholder="Scenario"
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  )}

                  {(activeDataset.datasetType === 'OCRDocument' ||
                    activeDataset.datasetType === 'SpeechConversation') && (
                    <input
                      type="text"
                      value={recAudioUrl}
                      onChange={(e) => setRecAudioUrl(e.target.value)}
                      placeholder={
                        activeDataset.datasetType === 'OCRDocument'
                          ? 'Image / Document URL'
                          : 'Audio File Reference URL'
                      }
                      className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  )}

                  <textarea
                    required
                    rows={2}
                    value={recText}
                    onChange={(e) => setRecText(e.target.value)}
                    placeholder="Primary text / input text / transcript..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />

                  {(activeDataset.datasetType === 'TranslationPair' ||
                    activeDataset.datasetType === 'Conversation') && (
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={recMtText}
                        onChange={(e) => setRecMtText(e.target.value)}
                        placeholder="Machine Translation (if any)"
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={recOutputText}
                        onChange={(e) => setRecOutputText(e.target.value)}
                        placeholder="Reference / Output Translation"
                        className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={recContext}
                    onChange={(e) => setRecContext(e.target.value)}
                    placeholder="Context note"
                    className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />

                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowAddRec(false)} className="px-3 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700">
                      Cancel
                    </button>
                    <button type="submit" className="px-4 py-1.5 text-xs rounded bg-blue-700 text-white font-semibold">
                      Save Record
                    </button>
                  </div>
                </form>
              )}

              {/* Search */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search records..."
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>

              {/* Records List */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRecords.map((rec) => {
                  const preview =
                    String(
                      rec.payload.text ||
                        rec.payload.inputText ||
                        rec.payload.topic ||
                        rec.payload.transcription ||
                        rec.payload.ocrType ||
                        rec.id
                    );
                  const canModifyRec = effectiveRole === 'Administrator' || rec.ownerId === firebaseUser?.uid;
                  return (
                    <div key={rec.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold">{rec.id}</span>
                          <span className="text-slate-400">·</span>
                          <span>{rec.language}{rec.targetLanguage ? ` → ${rec.targetLanguage}` : ''}</span>
                          {rec.domain && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-slate-300">{rec.domain}</span>
                            </>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-200 line-clamp-2">{preview}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusText status={rec.qualityStatus || 'Unchecked'} />
                        {canModifyRec && (
                          <>
                            <button
                              type="button"
                              title="Edit record"
                              onClick={() => openEditRecord(rec)}
                              className="p-1 text-slate-400 hover:text-blue-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete record"
                              onClick={() => setDeleteRecTarget(rec)}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                {pagedRecords.length === 0 && (
                  <p className="text-xs text-slate-500 py-6 text-center">No records match this filter.</p>
                )}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <span className="text-slate-500 font-mono tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Select or create a {activeTypeParam} dataset on the left.
            </div>
          )}
        </div>
      </div>

      {/* Edit Dataset Metadata Modal */}
      {editingDs && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDatasetEdit}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xl"
          >
            <h2 className="text-sm font-display font-bold">Edit Dataset Metadata</h2>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Dataset Name</label>
              <input
                required
                value={editDsName}
                onChange={(e) => setEditDsName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Source Language</label>
                <select
                  value={editDsLang}
                  onChange={(e) => setEditDsLang(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {languages.map((l) => (
                    <option key={l.id} value={l.englishName}>
                      {l.englishName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Target Language</label>
                <select
                  value={editDsTargetLang}
                  onChange={(e) => setEditDsTargetLang(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">None</option>
                  {languages.map((l) => (
                    <option key={l.id} value={l.englishName}>
                      {l.englishName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Description</label>
              <textarea
                rows={2}
                value={editDsDesc}
                onChange={(e) => setEditDsDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDs(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
              >
                Save Metadata
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Record Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRecordEdit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xl"
          >
            <h2 className="text-sm font-display font-bold">Edit Record ({editingRecord.id})</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Domain</label>
                <select
                  value={editRecDomain}
                  onChange={(e) => setEditRecDomain(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {settings.domainOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Quality Status</label>
                <select
                  value={editRecQuality}
                  onChange={(e) => setEditRecQuality(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {QUALITY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Primary Content</label>
              <textarea
                rows={3}
                value={editRecText}
                onChange={(e) => setEditRecText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            {(editingRecord.datasetType === 'TranslationPair' ||
              editingRecord.datasetType === 'SentenceText') && (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {editingRecord.datasetType === 'TranslationPair' ? 'Target Translation' : 'Corrected Text'}
                </label>
                <textarea
                  rows={2}
                  value={editRecOutput}
                  onChange={(e) => setEditRecOutput(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Context / Scenario</label>
              <input
                value={editRecContext}
                onChange={(e) => setEditRecContext(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white"
              >
                Save Record
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteDsTarget}
        title="Delete dataset?"
        message={`Delete "${deleteDsTarget?.name}" and all ${deleteDsTarget?.recordCount || 0} linked records?`}
        confirmLabel="Delete Dataset"
        danger
        loading={deleting}
        onCancel={() => setDeleteDsTarget(null)}
        onConfirm={handleDeleteDatasetConfirm}
      />

      <ConfirmModal
        open={!!deleteRecTarget}
        title="Remove dataset record?"
        message={`Remove record "${deleteRecTarget?.id}" from this dataset?`}
        confirmLabel="Delete Record"
        danger
        loading={deleting}
        onCancel={() => setDeleteRecTarget(null)}
        onConfirm={handleDeleteRecordConfirm}
      />
    </div>
  );
};
