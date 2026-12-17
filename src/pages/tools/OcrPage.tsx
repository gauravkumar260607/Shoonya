import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Camera,
  ScanText,
  Copy,
  Check,
  Download,
  Save,
  Loader2,
  FileImage,
  FileText,
  Archive,
  X,
  FileJson,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient, buildFileDownloadUrl } from '../../services/apiClient.ts';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { downloadBlob, downloadText } from '../../lib/download.ts';
import { DEFAULT_LANGUAGES, type Dataset, type OcrType } from '../../types/platform.ts';
import sampleOcrImg from '../../assets/images/sample_ocr_document_1795231246937.jpg';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const OcrPage: React.FC = () => {
  const { firebaseUser, profile, languages, settings } = useAuth();
  const ocrLanguages = useMemo(() => {
    const active = languages.filter((l) => l.active && l.supportsOcr);
    return active.length > 0 ? active : DEFAULT_LANGUAGES.filter((l) => l.active && l.supportsOcr);
  }, [languages]);

  const [language, setLanguage] = useState('Hindi');
  const [ocrType, setOcrType] = useState<OcrType>('Printed');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [useSample, setUseSample] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewKind, setPreviewKind] = useState<'none' | 'image' | 'pdf' | 'zip'>('none');
  const [dragOver, setDragOver] = useState(false);

  const [extractedText, setExtractedText] = useState('');
  const [detectedScripts, setDetectedScripts] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState(1);
  const [blocks, setBlocks] = useState<Array<{ blockIndex: number; text: string; script: string; category: string }>>([]);
  const [modelUsed, setModelUsed] = useState('');
  const [uploadedFileUrl, setUploadedFileUrl] = useState('');
  const [uploadedOriginalName, setUploadedOriginalName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [ocrDatasets, setOcrDatasets] = useState<Dataset[]>([]);
  const [saveDatasetId, setSaveDatasetId] = useState('');

  const maxMb = settings.ocrMaxSizeMb || 15;

  useEffect(() => {
    if (ocrLanguages.length > 0 && !ocrLanguages.some((l) => l.englishName === language)) {
      setLanguage(ocrLanguages[0].englishName);
    }
  }, [ocrLanguages, language]);

  useEffect(() => {
    dbService
      .listDatasets()
      .then((ds) => {
        const ocrs = ds.filter((d) => d.datasetType === 'OCRDocument');
        setOcrDatasets(ocrs);
        if (ocrs.length > 0) setSaveDatasetId(ocrs[0].id);
      })
      .catch(console.error);
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const clearSelection = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setSelectedFile(null);
    setUseSample(false);
    setPreviewUrl('');
    setPreviewKind('none');
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSuccess(null);

    if (file.size > maxMb * 1024 * 1024) {
      setError(`"${file.name}" exceeds the configured ${maxMb} MB upload limit.`);
      return;
    }

    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isZip = file.type === 'application/zip' || file.type === 'application/x-zip-compressed' || lower.endsWith('.zip');
    const isImage =
      file.type.startsWith('image/') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp');

    if (!isPdf && !isZip && !isImage) {
      setError('Unsupported format. Please upload PNG, JPG, JPEG, WEBP, PDF, or ZIP.');
      return;
    }

    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    setSelectedFile(file);
    setUseSample(false);
    setUploadedFileUrl('');
    setUploadedOriginalName('');

    if (isImage || isPdf) {
      const url = URL.createObjectURL(file);
      blobUrlRef.current = url;
      setPreviewUrl(url);
      setPreviewKind(isPdf ? 'pdf' : 'image');
    } else {
      setPreviewUrl('');
      setPreviewKind('zip');
    }
  };

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch {
      setError('Camera permission denied or unavailable on this device.');
    }
  };

  const captureFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
        handleFileChange(file);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        setCameraOpen(false);
      },
      'image/jpeg',
      0.92
    );
  };

  const loadSampleSheet = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setSelectedFile(null);
    setUseSample(true);
    setPreviewUrl(sampleOcrImg);
    setPreviewKind('image');
    setError(null);
    setSuccess(null);
  };

  const handleExtract = async () => {
    setError(null);
    setSuccess(null);
    if (!selectedFile && !useSample) {
      setError('Upload an image, PDF, or ZIP file, capture via camera, or load the sample sheet.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.runOcr({
        file: selectedFile || undefined,
        sampleAsset: useSample ? 'sample_ocr_document' : undefined,
        language,
        ocrType,
        maxSizeMb: maxMb,
      });

      const cleanedText = (res.extractedText || '').trim();
      setExtractedText(cleanedText);
      setDetectedScripts(res.detectedScripts || []);
      setPageCount(res.pageCount || 1);
      setBlocks(res.blocks || []);
      setModelUsed(res.modelUsed || '');
      setUploadedFileUrl(res.file.downloadUrl);
      setUploadedOriginalName(res.file.originalName);

      if (!cleanedText) {
        setError(
          'No readable text was detected in this document. Try switching OCR Mode (e.g., Handwritten or Dense Text) or uploading a clearer scan.'
        );
      } else {
        setSuccess(
          `Extracted ${cleanedText.length.toLocaleString()} characters across ${res.pageCount || 1} page${
            (res.pageCount || 1) === 1 ? '' : 's'
          } from ${res.file.originalName}.`
        );
      }

      if (firebaseUser) {
        try {
          await dbService.createFileMetadata({
            id: res.file.fileId,
            fileName: res.file.fileName,
            originalName: res.file.originalName,
            mimeType: res.file.mimeType,
            sizeBytes: res.file.sizeBytes,
            category: res.file.category,
            storageKey: res.file.storageKey,
            downloadUrl: res.file.downloadUrl,
            uploadedBy: firebaseUser.uid,
            isShared: true,
          });

          await dbService.createProcessingJob({
            id: makeId('job'),
            toolType: 'ocr',
            userId: firebaseUser.uid,
            sourceLanguage: language,
            status: 'Completed',
            inputSummary: res.file.originalName,
            outputSummary: cleanedText.slice(0, 8000),
            fileId: res.file.fileId,
            resultPayload: {
              ocrType,
              pageCount: res.pageCount,
              scripts: res.detectedScripts,
            },
          });
        } catch (dbErr) {
          console.warn('Non-blocking OCR metadata persistence warning:', dbErr);
        }
      }
    } catch (err) {
      setError(formatErrorMessage(err, 'OCR extraction failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveOcr = async () => {
    if (!firebaseUser || !saveDatasetId || !extractedText.trim()) return;
    setError(null);
    setSuccess(null);
    try {
      const recId = makeId('ocr');
      await dbService.addDatasetRecord({
        id: recId,
        datasetId: saveDatasetId,
        datasetType: 'OCRDocument',
        language,
        domain: 'General',
        qualityStatus: 'Unchecked',
        payload: {
          fileType: selectedFile?.type || 'image/jpeg',
          fileUrl: uploadedFileUrl || previewUrl,
          imageUrl: uploadedFileUrl || previewUrl,
          pageNumber: pageCount,
          ocrType,
          ocrDomain: 'General',
          ocrTranscribedJson: { text: extractedText, scripts: detectedScripts },
          ocrPredictionJson: { text: extractedText },
          imageDetailsJson: { originalName: uploadedOriginalName || selectedFile?.name || 'sample_ocr_document.jpg' },
          boundingBoxesRelationJson: {},
          boundingBoxesRelationPredictionJson: {},
          annotatedDocumentDetailsJson: { savedBy: profile?.displayName || firebaseUser.uid },
        },
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      setSuccess(`Saved OCR document (${recId}) to OCRDocument dataset.`);
    } catch (err) {
      setError(formatErrorMessage(err, 'Failed to save OCR result.'));
    }
  };

  const handleDownloadTxt = () => {
    const baseName = (uploadedOriginalName || selectedFile?.name || `ocr_${language}`).replace(/\.[^/.]+$/, '');
    downloadText(extractedText, `${baseName}_ocr.txt`);
  };

  const handleDownloadJson = () => {
    const baseName = (uploadedOriginalName || selectedFile?.name || `ocr_${language}`).replace(/\.[^/.]+$/, '');
    const payload = {
      sourceFile: uploadedOriginalName || selectedFile?.name || 'sample_ocr_document.jpg',
      language,
      ocrType,
      pageCount,
      detectedScripts,
      modelUsed,
      extractedText,
      blocks,
      exportedAt: new Date().toISOString(),
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
      `${baseName}_ocr.json`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">OCR — Text Extraction</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Extract printed, handwritten, scanned, and mixed-script text from PNG, JPG, JPEG, WEBP, PDF, or ZIP uploads.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums">Max upload: {maxMb} MB</span>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload & Document Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Document Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ocrLanguages.map((l) => (
                  <option key={l.id} value={l.englishName}>
                    {l.englishName} ({l.script})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">OCR Mode</label>
              <select
                value={ocrType}
                onChange={(e) => setOcrType(e.target.value as OcrType)}
                className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Printed">Printed</option>
                <option value="Handwritten">Handwritten</option>
                <option value="Dense Text">Dense Text</option>
                <option value="Scenic Text">Scenic Text</option>
              </select>
            </div>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFileChange(e.dataTransfer.files?.[0]);
            }}
            className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              dragOver
                ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 hover:border-blue-600'
            }`}
          >
            <Upload className="w-6 h-6 mx-auto text-slate-400 mb-2" />
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 break-all">
              {selectedFile
                ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                : useSample
                ? 'Sample Document Loaded (sample_ocr_document.jpg)'
                : 'Click or drag & drop PNG, JPG, JPEG, WEBP, PDF, or ZIP'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Up to {maxMb} MB per document
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,.zip"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera Capture</span>
            </button>
            <button
              type="button"
              onClick={loadSampleSheet}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileImage className="w-3.5 h-3.5" />
              <span>Load Sample Sheet</span>
            </button>
            {(selectedFile || useSample) && (
              <button
                type="button"
                onClick={clearSelection}
                className="ml-auto inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {cameraOpen && (
            <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <video ref={videoRef} className="w-full rounded-lg bg-black aspect-video" playsInline muted />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={captureFrame}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                >
                  Capture Photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    streamRef.current?.getTracks().forEach((t) => t.stop());
                    setCameraOpen(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {previewKind === 'image' && previewUrl && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950">
              <img
                src={previewUrl}
                alt="OCR input document preview"
                referrerPolicy="no-referrer"
                className="w-full max-h-64 object-contain"
              />
            </div>
          )}

          {previewKind === 'pdf' && previewUrl && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950">
              <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                  <FileText className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{selectedFile?.name}</span>
                </span>
                <span className="font-mono shrink-0">PDF Preview</span>
              </div>
              <iframe title="PDF document preview" src={previewUrl} className="w-full h-64 bg-white" />
            </div>
          )}

          {previewKind === 'zip' && selectedFile && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <Archive className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>
                ZIP archive ready ({formatBytes(selectedFile.size)}). Up to 10 supported document pages inside will be extracted and merged.
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleExtract}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanText className="w-4 h-4" />}
            <span>{loading ? 'Extracting Text...' : 'Extract Text'}</span>
          </button>
        </div>

        {/* Extracted Output & Editing */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Extracted Text (Editable)</span>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono">
                {modelUsed && <span>Model: {modelUsed}</span>}
                {detectedScripts.length > 0 && <span>Scripts: {detectedScripts.join(', ')}</span>}
                <span>Pages: {pageCount}</span>
              </div>
            </div>

            <textarea
              rows={14}
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder="Extracted text across printed, handwritten, and mixed scripts will appear here..."
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-sans leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!extractedText}
                onClick={() => {
                  navigator.clipboard.writeText(extractedText);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={!extractedText}
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download TXT</span>
              </button>
              <button
                type="button"
                disabled={!extractedText}
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>Download JSON</span>
              </button>
              {uploadedFileUrl && (
                <a
                  href={buildFileDownloadUrl(uploadedFileUrl, uploadedOriginalName || selectedFile?.name)}
                  download={uploadedOriginalName || selectedFile?.name || 'ocr_source'}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Source</span>
                </a>
              )}
            </div>

            {ocrDatasets.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={saveDatasetId}
                  onChange={(e) => setSaveDatasetId(e.target.value)}
                  className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ocrDatasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!extractedText}
                  onClick={handleSaveOcr}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save OCR Result</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
