import { auth } from '../lib/firebase.ts';
import { isEffectiveSupabaseBackend, supabase } from '../lib/supabase.ts';

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (isEffectiveSupabaseBackend() && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      return {
        Authorization: `Bearer ${token}`,
      };
    }
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 90000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'The server request timed out before finishing. Please try again with a smaller file or retry in a moment.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed with status ${res.status}` };
  }
  if (!res.ok) {
    throw new Error(String(data.error || `Request failed (${res.status})`));
  }
  return data as T;
}

export { buildFileDownloadUrl } from '../lib/download.ts';

export const apiClient = {
  async translate(payload: {
    text: string;
    sourceLanguage: string;
    targetLanguage: string;
    maxChars?: number;
  }) {
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(
      '/api/ai/translate',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      60000
    );
    return handleApiResponse<{
      translatedText: string;
      detectedSourceLanguage: string;
      linguisticNotes?: string;
      modelUsed: string;
    }>(res);
  },

  async transliterate(payload: {
    text: string;
    sourceScript: string;
    targetScript: string;
    language: string;
  }) {
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(
      '/api/ai/transliterate',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      60000
    );
    return handleApiResponse<{ transliteratedText: string; modelUsed: string }>(res);
  },

  async runOcr(params: {
    file?: File;
    sampleAsset?: string;
    language: string;
    ocrType: string;
    maxSizeMb: number;
  }) {
    const headers = await getAuthHeaders();
    const form = new FormData();
    if (params.file) form.append('file', params.file);
    if (params.sampleAsset) form.append('sampleAsset', params.sampleAsset);
    form.append('language', params.language);
    form.append('ocrType', params.ocrType);
    form.append('maxSizeMb', String(params.maxSizeMb));

    const res = await fetchWithTimeout(
      '/api/ai/ocr',
      {
        method: 'POST',
        headers,
        body: form,
      },
      120000
    );
    return handleApiResponse<{
      extractedText: string;
      detectedScripts: string[];
      pageCount: number;
      blocks: Array<{ blockIndex: number; text: string; script: string; category: string }>;
      modelUsed: string;
      file: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'image' | 'pdf' | 'zip' | 'audio' | 'video' | 'other';
        downloadUrl: string;
      };
    }>(res);
  },

  async speechToText(params: {
    audio: Blob;
    fileName: string;
    sourceLanguage: string;
    targetLanguage?: string;
  }) {
    const headers = await getAuthHeaders();
    const form = new FormData();
    form.append('audio', params.audio, params.fileName);
    form.append('sourceLanguage', params.sourceLanguage);
    if (params.targetLanguage) form.append('targetLanguage', params.targetLanguage);

    const res = await fetchWithTimeout(
      '/api/ai/stt',
      {
        method: 'POST',
        headers,
        body: form,
      },
      90000
    );
    return handleApiResponse<{
      transcript: string;
      translatedText: string;
      modelUsed: string;
      file: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'audio' | 'other';
        downloadUrl: string;
      };
    }>(res);
  },

  async textToSpeech(params: {
    text: string;
    language: string;
    voiceName?: string;
    style?: string;
  }) {
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(
      '/api/ai/tts',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      60000
    );
    return handleApiResponse<{
      audioBase64: string;
      mimeType: string;
      voiceName: string;
      modelUsed: string;
      file: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'audio';
        downloadUrl: string;
      };
    }>(res);
  },

  async speechToSpeech(params: {
    audio: Blob;
    fileName: string;
    sourceLanguage: string;
    targetLanguage: string;
    voiceName?: string;
  }) {
    const headers = await getAuthHeaders();
    const form = new FormData();
    form.append('audio', params.audio, params.fileName);
    form.append('sourceLanguage', params.sourceLanguage);
    form.append('targetLanguage', params.targetLanguage);
    if (params.voiceName) form.append('voiceName', params.voiceName);

    const res = await fetchWithTimeout(
      '/api/ai/s2s',
      {
        method: 'POST',
        headers,
        body: form,
      },
      120000
    );
    return handleApiResponse<{
      transcript: string;
      translatedText: string;
      audioBase64: string;
      mimeType: string;
      sourceFile: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'audio';
        downloadUrl: string;
      };
      targetFile: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'audio';
        downloadUrl: string;
      };
      modelsUsed: string[];
    }>(res);
  },

  async generateVideoSubtitles(params: {
    video: File;
    sourceLanguage: string;
    targetLanguage: string;
    maxSizeMb: number;
  }) {
    const headers = await getAuthHeaders();
    const form = new FormData();
    form.append('video', params.video);
    form.append('sourceLanguage', params.sourceLanguage);
    form.append('targetLanguage', params.targetLanguage);
    form.append('maxSizeMb', String(params.maxSizeMb));

    const res = await fetchWithTimeout(
      '/api/ai/video-subtitles',
      {
        method: 'POST',
        headers,
        body: form,
      },
      120000
    );
    return handleApiResponse<{
      detectedLanguage: string;
      cues: Array<{
        index: number;
        startSeconds: number;
        endSeconds: number;
        sourceText: string;
        translatedText: string;
      }>;
      modelUsed: string;
      file: {
        fileId: string;
        storageKey: string;
        fileName: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        category: 'video';
        downloadUrl: string;
      };
    }>(res);
  },

  async uploadFile(file: File, maxSizeMb = 100) {
    const headers = await getAuthHeaders();
    const form = new FormData();
    form.append('file', file);
    form.append('maxSizeMb', String(maxSizeMb));
    const res = await fetchWithTimeout(
      '/api/files/upload',
      {
        method: 'POST',
        headers,
        body: form,
      },
      90000
    );
    return handleApiResponse<{
      fileId: string;
      storageKey: string;
      fileName: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      category: 'image' | 'pdf' | 'zip' | 'audio' | 'video' | 'other';
      downloadUrl: string;
    }>(res);
  },

  async deleteStoredFile(storageKey: string) {
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(
      `/api/files/${encodeURIComponent(storageKey)}`,
      {
        method: 'DELETE',
        headers,
      },
      30000
    );
    return handleApiResponse<{ deleted: boolean }>(res);
  },

  async fetchApiDocs() {
    const res = await fetchWithTimeout('/api/docs', {}, 20000);
    return handleApiResponse<{
      platform: string;
      version: string;
      auth: string;
      endpoints: Array<{ method: string; path: string; auth: boolean; description: string }>;
    }>(res);
  },

  async jagoChat(payload: {
    message: string;
    language: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) {
    const headers = await getAuthHeaders();
    const res = await fetchWithTimeout(
      '/api/ai/jago-chat',
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      60000
    );
    return handleApiResponse<{
      reply: string;
      language: string;
      modelUsed: string;
    }>(res);
  },
};
