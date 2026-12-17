import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { storageProvider } from './server/services/storageService.ts';
import {
  verifySupabaseJwt,
  bridgeFirebaseUserToSupabaseSession,
} from './server/services/supabaseService.ts';
import {
  translateText,
  transliterateText,
  extractOcrFromDocument,
  transcribeAudioBuffer,
  synthesizeSpeechAudio,
  generateVideoSubtitles,
  jagoAssistantChat,
  inferMimeFromFilename,
} from './server/services/aiService.ts';

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const adminAuth = getAuth();

interface AuthRequest extends Request {
  user?: { uid: string; email?: string; provider: 'firebase' | 'supabase' };
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded: DecodedIdToken = await adminAuth.verifyIdToken(token);
    req.user = { uid: decoded.uid, email: decoded.email, provider: 'firebase' };
    next();
    return;
  } catch {
    // Fall through to Supabase JWT verification when configured
  }

  const sbUser = await verifySupabaseJwt(token);
  if (sbUser) {
    req.user = { uid: sbUser.uid, email: sbUser.email, provider: 'supabase' };
    next();
    return;
  }

  res.status(401).json({ error: 'Invalid or expired authentication token.' });
};

// Multer setup: up to 120MB in memory for direct validation & processing
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 120 * 1024 * 1024 },
});

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/samples', express.static(path.resolve(process.cwd(), 'public/samples')));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'adivaani-shoonya-api' });
});

// Serve the idempotent Supabase migration SQL so users can copy it into Supabase SQL Editor
app.get('/api/supabase/setup-sql', async (_req, res) => {
  try {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/202612150001_initial_schema.sql');
    const sql = await fs.promises.readFile(sqlPath, 'utf8');
    const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const match = sbUrl.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
    res.json({ sql, projectRef: match ? match[1] : null });
  } catch (err) {
    console.error('Failed to read Supabase setup SQL:', err);
    res.status(500).json({ error: 'Unable to load Supabase migration SQL.' });
  }
});

// Verify Firebase Google ID token and bridge to a Supabase session when SUPABASE_SERVICE_ROLE_KEY is set
app.post('/api/auth/supabase-bridge', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    const bodyToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : bodyToken;

    if (!token) {
      res.status(400).json({ error: 'Missing Firebase ID token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || !decoded.email_verified) {
      res.status(403).json({ error: 'A verified Google email address is required.' });
      return;
    }

    const result = await bridgeFirebaseUserToSupabaseSession({
      email: decoded.email,
      displayName: decoded.name || decoded.email.split('@')[0],
    });
    res.json(result);
  } catch (err) {
    console.error('Supabase auth bridge error:', err);
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unable to verify Google identity.',
    });
  }
});

// API documentation endpoint
app.get('/api/docs', (_req, res) => {
  res.json({
    platform: 'Adivaani Shoonya Tribal Language Platform API',
    version: '1.0.0',
    auth: 'Firebase ID Token or Supabase JWT via Authorization: Bearer <token>',
    endpoints: [
      { method: 'GET', path: '/api/health', auth: false, description: 'Service liveness probe' },
      { method: 'GET', path: '/api/docs', auth: false, description: 'REST API documentation' },
      { method: 'POST', path: '/api/files/upload', auth: true, description: 'Upload file (image/pdf/zip/audio/video) with size/type validation' },
      { method: 'GET', path: '/api/files/:storageKey', auth: false, description: 'Stream uploaded asset by storageKey' },
      { method: 'DELETE', path: '/api/files/:storageKey', auth: true, description: 'Delete uploaded file from storage' },
      { method: 'POST', path: '/api/ai/translate', auth: true, description: 'Text-to-Text translation (Gemini 4 Hydrogen)' },
      { method: 'POST', path: '/api/ai/transliterate', auth: true, description: 'Cross-script transliteration' },
      { method: 'POST', path: '/api/ai/ocr', auth: true, description: 'OCR text extraction for images/PDFs/scans' },
      { method: 'POST', path: '/api/ai/stt', auth: true, description: 'Speech-to-Text transcription and translation' },
      { method: 'POST', path: '/api/ai/tts', auth: true, description: 'Text-to-Speech synthesis (WAV 24kHz)' },
      { method: 'POST', path: '/api/ai/s2s', auth: true, description: 'End-to-end Speech-to-Speech translation' },
      { method: 'POST', path: '/api/ai/video-subtitles', auth: true, description: 'Video audio extraction & timestamped subtitle generation' },
      { method: 'POST', path: '/api/ai/jago-chat', auth: true, description: 'Jago multilingual tribal-language conversational assistant' },
    ],
  });
});

// Secure File Upload
app.post('/api/files/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }
    const maxMb = Number(req.body?.maxSizeMb || 100);
    if (file.size > maxMb * 1024 * 1024) {
      res.status(413).json({ error: `File exceeds configured upload limit of ${maxMb} MB.` });
      return;
    }

    const inferredMime = inferMimeFromFilename(file.mimetype, file.originalname);
    const stored = await storageProvider.saveFile({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: inferredMime,
    });
    res.json(stored);
  } catch (err: unknown) {
    console.error('Upload failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed' });
  }
});

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name || 'download').replace(/[\r\n"\\/:*?<>|]+/g, '_').trim();
  return (base || 'download').slice(0, 180);
}

// File Download / Stream (supports ?download=1, ?name=..., and HTTP Range seeking)
app.get('/api/files/:storageKey', async (req: Request, res: Response) => {
  const storageKey = String(req.params.storageKey || '');
  const forceDownload = req.query.download === '1' || req.query.download === 'true';
  const requestedName = typeof req.query.name === 'string' && req.query.name.trim()
    ? sanitizeDownloadFilename(req.query.name)
    : sanitizeDownloadFilename(storageKey);

  const found = storageProvider.getFileStream(storageKey);
  const ext = path.extname(storageKey).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.txt': 'text/plain; charset=utf-8',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
  };

  if (found) {
    const contentType = mimeMap[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    if (forceDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${requestedName}"`);
    }

    const stat = fs.statSync(found.fullPath);
    const totalSize = stat.size;
    const rangeHeader = req.headers.range;

    if (rangeHeader && totalSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
        if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < totalSize) {
          found.stream.destroy();
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(found.fullPath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(totalSize));
    found.stream.pipe(res);
    return;
  }

  const remote = await storageProvider.getRemoteBuffer(storageKey);
  if (remote) {
    res.setHeader('Content-Type', mimeMap[ext] || remote.mimeType || 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(remote.buffer.length));
    if (forceDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${requestedName}"`);
    }
    res.send(remote.buffer);
    return;
  }

  res.status(404).json({ error: 'File not found.' });
});

// File Delete
app.delete('/api/files/:storageKey', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const storageKey = String(req.params.storageKey || '');
    const deleted = await storageProvider.deleteFile(storageKey);
    res.json({ deleted });
  } catch (err: unknown) {
    console.error('Delete file failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

// AI: Text-to-Text Translation
app.post('/api/ai/translate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { text, sourceLanguage, targetLanguage, maxChars } = req.body || {};
    if (!text || !sourceLanguage || !targetLanguage) {
      res.status(400).json({ error: 'text, sourceLanguage, and targetLanguage are required.' });
      return;
    }
    const result = await translateText({
      text: String(text),
      sourceLanguage: String(sourceLanguage),
      targetLanguage: String(targetLanguage),
      maxChars: maxChars ? Number(maxChars) : 5000,
    });
    res.json(result);
  } catch (err: unknown) {
    console.error('Translation error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Translation failed.' });
  }
});

// AI: Transliteration
app.post('/api/ai/transliterate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { text, sourceScript, targetScript, language } = req.body || {};
    if (!text || !sourceScript || !targetScript) {
      res.status(400).json({ error: 'text, sourceScript, and targetScript are required.' });
      return;
    }
    const result = await transliterateText({
      text: String(text),
      sourceScript: String(sourceScript),
      targetScript: String(targetScript),
      language: String(language || 'Hindi'),
    });
    res.json(result);
  } catch (err: unknown) {
    console.error('Transliteration error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Transliteration failed.' });
  }
});

function extractSupportedZipEntries(zipBuffer: Buffer): Array<{ name: string; buffer: Buffer; mimeType: string }> {
  const entries: Array<{ name: string; buffer: Buffer; mimeType: string }> = [];
  const eocdSig = 0x06054b50;
  const cdSig = 0x02014b50;
  const localSig = 0x04034b50;

  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries && pos + 46 <= zipBuffer.length; i++) {
    if (zipBuffer.readUInt32LE(pos) !== cdSig) break;
    const compressionMethod = zipBuffer.readUInt16LE(pos + 10);
    const compressedSize = zipBuffer.readUInt32LE(pos + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(pos + 24);
    const nameLen = zipBuffer.readUInt16LE(pos + 28);
    const extraLen = zipBuffer.readUInt16LE(pos + 30);
    const commentLen = zipBuffer.readUInt16LE(pos + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(pos + 42);
    const fileName = zipBuffer.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    const baseName = path.basename(fileName);
    if (!baseName || fileName.endsWith('/') || baseName.startsWith('._') || fileName.startsWith('__MACOSX')) {
      continue;
    }
    const lower = baseName.toLowerCase();
    if (!/\.(png|jpe?g|webp|pdf|txt|md)$/i.test(lower)) continue;
    if (uncompressedSize > 15 * 1024 * 1024) continue;
    if (totalUncompressed + uncompressedSize > 30 * 1024 * 1024) break;
    if (localHeaderOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(localHeaderOffset) !== localSig) {
      continue;
    }

    const lNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const slice = zipBuffer.subarray(dataStart, dataEnd);
    let outBuf: Buffer | null = null;
    if (compressionMethod === 0) {
      outBuf = Buffer.from(slice);
    } else if (compressionMethod === 8) {
      outBuf = zlib.inflateRawSync(slice);
    }
    if (outBuf && outBuf.length > 0) {
      totalUncompressed += outBuf.length;
      entries.push({
        name: baseName,
        buffer: outBuf,
        mimeType: inferMimeFromFilename(undefined, baseName),
      });
    }
    if (entries.length >= 10) break;
  }

  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

// AI: OCR Text Extraction
app.post('/api/ai/ocr', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    const language = String(req.body?.language || 'Hindi');
    const ocrType = String(req.body?.ocrType || 'Printed');
    const maxMb = Number(req.body?.maxSizeMb || 15);

    let buffer: Buffer | null = null;
    let mimeType = 'image/jpeg';
    let originalName = 'document.jpg';

    if (req.file) {
      if (req.file.size > maxMb * 1024 * 1024) {
        res.status(413).json({ error: `OCR upload exceeds the ${maxMb} MB limit.` });
        return;
      }
      buffer = req.file.buffer;
      originalName = req.file.originalname;
      mimeType = inferMimeFromFilename(req.file.mimetype, originalName);
    } else if (req.body?.sampleAsset === 'sample_ocr_document') {
      const samplePath = path.resolve(
        process.cwd(),
        'src/assets/images/sample_ocr_document_1795231246937.jpg'
      );
      if (fs.existsSync(samplePath)) {
        buffer = await fs.promises.readFile(samplePath);
        mimeType = 'image/jpeg';
        originalName = 'sample_ocr_document.jpg';
      }
    }

    if (!buffer) {
      res.status(400).json({ error: 'Please upload an image, PDF, or ZIP document.' });
      return;
    }

    const stored = await storageProvider.saveFile({
      buffer,
      originalName,
      mimeType,
    });

    if (mimeType === 'application/zip' || originalName.toLowerCase().endsWith('.zip')) {
      const zipEntries = extractSupportedZipEntries(buffer);
      if (zipEntries.length === 0) {
        res.status(400).json({
          file: stored,
          error:
            'ZIP archive uploaded, but it did not contain supported PNG, JPG, JPEG, WEBP, PDF, or TXT pages.',
        });
        return;
      }

      const combinedTexts: string[] = [];
      const scriptSet = new Set<string>();
      const allBlocks: Array<{ blockIndex: number; text: string; script: string; category: string }> = [];
      let totalPages = 0;
      let usedModel = 'gemini-4-hydrogen';

      for (const entry of zipEntries) {
        const pageRes = await extractOcrFromDocument({
          buffer: entry.buffer,
          mimeType: entry.mimeType,
          originalName: entry.name,
          language,
          ocrType,
        });
        usedModel = pageRes.modelUsed;
        totalPages += pageRes.pageCount || 1;
        pageRes.detectedScripts.forEach((s) => scriptSet.add(s));
        if (pageRes.extractedText) {
          combinedTexts.push(`--- ${entry.name} ---\n${pageRes.extractedText}`);
        }
        pageRes.blocks.forEach((b) => {
          allBlocks.push({ ...b, blockIndex: allBlocks.length + 1 });
        });
      }

      res.json({
        extractedText: combinedTexts.join('\n\n'),
        detectedScripts: Array.from(scriptSet),
        pageCount: totalPages || zipEntries.length,
        blocks: allBlocks,
        modelUsed: usedModel,
        file: stored,
      });
      return;
    }

    const ocrResult = await extractOcrFromDocument({
      buffer,
      mimeType,
      originalName,
      language,
      ocrType,
    });

    res.json({
      ...ocrResult,
      file: stored,
    });
  } catch (err: unknown) {
    console.error('OCR error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'OCR processing failed.' });
  }
});

// AI: Speech-to-Text + Translation
app.post('/api/ai/stt', requireAuth, upload.single('audio'), async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Audio file or recording is required.' });
      return;
    }
    const sourceLanguage = String(req.body?.sourceLanguage || 'Hindi');
    const targetLanguage = req.body?.targetLanguage ? String(req.body.targetLanguage) : undefined;

    const stored = await storageProvider.saveFile({
      buffer: file.buffer,
      originalName: file.originalname || 'recording.webm',
      mimeType: file.mimetype || 'audio/webm',
    });

    const sttResult = await transcribeAudioBuffer({
      buffer: file.buffer,
      mimeType: file.mimetype || 'audio/webm',
      sourceLanguage,
      targetLanguage,
    });

    res.json({
      ...sttResult,
      file: stored,
    });
  } catch (err: unknown) {
    console.error('STT error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Speech-to-Text failed.' });
  }
});

// AI: Text-to-Speech
app.post('/api/ai/tts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { text, language, voiceName, style } = req.body || {};
    if (!text || !language) {
      res.status(400).json({ error: 'text and language are required.' });
      return;
    }
    const ttsResult = await synthesizeSpeechAudio({
      text: String(text),
      language: String(language),
      voiceName: voiceName ? String(voiceName) : undefined,
      style: style ? String(style) : undefined,
    });

    const wavBuffer = Buffer.from(ttsResult.audioBase64, 'base64');
    const stored = await storageProvider.saveFile({
      buffer: wavBuffer,
      originalName: `tts_${language.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.wav`,
      mimeType: 'audio/wav',
    });

    res.json({
      ...ttsResult,
      file: stored,
    });
  } catch (err: unknown) {
    console.error('TTS error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Text-to-Speech failed.' });
  }
});

// AI: Speech-to-Speech Translation
app.post('/api/ai/s2s', requireAuth, upload.single('audio'), async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Audio recording or file is required.' });
      return;
    }
    const sourceLanguage = String(req.body?.sourceLanguage || 'Hindi');
    const targetLanguage = String(req.body?.targetLanguage || 'English');
    const voiceName = req.body?.voiceName ? String(req.body.voiceName) : 'Kore';

    const sourceFile = await storageProvider.saveFile({
      buffer: file.buffer,
      originalName: file.originalname || 's2s_input.webm',
      mimeType: file.mimetype || 'audio/webm',
    });

    const stt = await transcribeAudioBuffer({
      buffer: file.buffer,
      mimeType: file.mimetype || 'audio/webm',
      sourceLanguage,
      targetLanguage,
    });

    const textToSpeak = stt.translatedText || stt.transcript;
    if (!textToSpeak) {
      res.status(422).json({ error: 'Could not recognize speech in the provided audio.' });
      return;
    }

    const tts = await synthesizeSpeechAudio({
      text: textToSpeak,
      language: targetLanguage,
      voiceName,
    });

    const targetBuffer = Buffer.from(tts.audioBase64, 'base64');
    const targetFile = await storageProvider.saveFile({
      buffer: targetBuffer,
      originalName: `s2s_${targetLanguage.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.wav`,
      mimeType: 'audio/wav',
    });

    res.json({
      transcript: stt.transcript,
      translatedText: stt.translatedText,
      audioBase64: tts.audioBase64,
      mimeType: 'audio/wav',
      sourceFile,
      targetFile,
      modelsUsed: ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.8-flash-lite-tts'],
    });
  } catch (err: unknown) {
    console.error('S2S error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Speech-to-Speech failed.' });
  }
});

// AI: Video Subtitle Studio
app.post('/api/ai/video-subtitles', requireAuth, upload.single('video'), async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    const sourceLanguage = String(req.body?.sourceLanguage || 'Auto-Detect');
    const targetLanguage = String(req.body?.targetLanguage || 'English');
    const maxMb = Number(req.body?.maxSizeMb || 100);

    if (!file) {
      res.status(400).json({ error: 'Please upload an MP4, WebM, or MOV video file.' });
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      res.status(413).json({ error: `Video exceeds configured ${maxMb} MB upload limit.` });
      return;
    }

    const stored = await storageProvider.saveFile({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype || 'video/mp4',
    });

    const subResult = await generateVideoSubtitles({
      buffer: file.buffer,
      mimeType: file.mimetype || 'video/mp4',
      sourceLanguage,
      targetLanguage,
    });

    res.json({
      ...subResult,
      file: stored,
    });
  } catch (err: unknown) {
    console.error('Video subtitle error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Video subtitle generation failed.' });
  }
});

// AI: Jago Conversational Assistant
app.post('/api/ai/jago-chat', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { message, language, history } = req.body || {};
    if (!message || !String(message).trim()) {
      res.status(400).json({ error: 'message is required.' });
      return;
    }
    const result = await jagoAssistantChat({
      message: String(message),
      language: String(language || 'Gondi'),
      history: Array.isArray(history)
        ? history.map((h: { role?: unknown; text?: unknown }) => ({
            role: h?.role === 'assistant' ? 'assistant' : 'user',
            text: String(h?.text || ''),
          }))
        : [],
    });
    res.json(result);
  } catch (err: unknown) {
    console.error('Jago chat error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Jago AI Assistant failed.' });
  }
});

// Ensure Multer upload errors & unexpected API errors return JSON rather than HTML
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Uploaded file exceeds the 120 MB server upload limit.' });
      return;
    }
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error.' });
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Adivaani Shoonya server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
