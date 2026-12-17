import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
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

    const stored = await storageProvider.saveFile({
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });
    res.json(stored);
  } catch (err: unknown) {
    console.error('Upload failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed' });
  }
});

// File Download / Stream
app.get('/api/files/:storageKey', async (req: Request, res: Response) => {
  const storageKey = String(req.params.storageKey || '');
  const found = storageProvider.getFileStream(storageKey);
  const ext = path.extname(storageKey).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
  };

  if (found) {
    if (mimeMap[ext]) {
      res.setHeader('Content-Type', mimeMap[ext]);
    }
    res.setHeader('Accept-Ranges', 'bytes');
    found.stream.pipe(res);
    return;
  }

  const remote = await storageProvider.getRemoteBuffer(storageKey);
  if (remote) {
    res.setHeader('Content-Type', mimeMap[ext] || remote.mimeType || 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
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
      mimeType = req.file.mimetype;
      originalName = req.file.originalname;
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

    if (mimeType === 'application/zip' || originalName.toLowerCase().endsWith('.zip')) {
      const storedZip = await storageProvider.saveFile({
        buffer,
        originalName,
        mimeType,
      });
      res.status(400).json({
        file: storedZip,
        error:
          'ZIP archive uploaded and stored. Direct inline OCR supports PNG, JPG, JPEG, WEBP, and PDF files; extract individual pages from the archive or upload a multi-page PDF.',
      });
      return;
    }

    const stored = await storageProvider.saveFile({
      buffer,
      originalName,
      mimeType,
    });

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
