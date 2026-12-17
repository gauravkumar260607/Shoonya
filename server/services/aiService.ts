import { GoogleGenAI } from '@google/genai';

let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;

function requireGeminiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Language processing service is not configured yet. Set GEMINI_API_KEY on the server to enable live processing.'
    );
  }
  return apiKey;
}

function getAiClient(): GoogleGenAI {
  const apiKey = requireGeminiKey();
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function getAudioAiClient(): GoogleGenAI {
  const apiKey = requireGeminiKey();
  if (!cachedAudioAi) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

function isTransientHighDemandError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null
      ? Number((err as { status?: number; statusCode?: number }).status || (err as { statusCode?: number }).statusCode || 0)
      : 0;
  if (status === 429 || status === 503 || status === 504 || status === 500) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('service_unavailable') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('overloaded')
  );
}

type InteractionCreateParams = Parameters<GoogleGenAI['interactions']['create']>[0];
type InteractionResult = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { output_text?: unknown }
>;

async function runInteractionWithFallback(
  params: Omit<InteractionCreateParams, 'model' | 'stream'> & {
    primaryModel?: string;
    fallbackModel?: string;
  }
): Promise<{ interaction: InteractionResult; modelUsed: string }> {
  const ai = getAiClient();
  const primaryModel = params.primaryModel || 'gemini-4-hydrogen';
  const fallbackModel = params.fallbackModel || 'gemini-3.5-flash-lite';
  const { primaryModel: _p, fallbackModel: _f, ...rest } = params;
  const payloadBase = { ...rest, stream: false as const, store: false };

  try {
    const interaction = (await ai.interactions.create(
      { ...payloadBase, model: primaryModel } as InteractionCreateParams,
      { maxRetries: 0, timeout: 22000 }
    )) as InteractionResult;
    return { interaction, modelUsed: primaryModel };
  } catch (err) {
    if (!isTransientHighDemandError(err) || primaryModel === fallbackModel) {
      throw err;
    }
    console.warn(
      `${primaryModel} transiently unavailable (${err instanceof Error ? err.message : err}); falling back to ${fallbackModel}.`
    );
    const interaction = (await ai.interactions.create(
      { ...payloadBase, model: fallbackModel } as InteractionCreateParams,
      { maxRetries: 1, timeout: 45000 }
    )) as InteractionResult;
    return { interaction, modelUsed: fallbackModel };
  }
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export function inferMimeFromFilename(mimeType: string | undefined, originalName: string): string {
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (
    cleanMime &&
    cleanMime !== 'application/octet-stream' &&
    cleanMime !== 'binary/octet-stream'
  ) {
    return cleanMime;
  }
  const lower = originalName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) return 'text/plain';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'application/octet-stream';
}

export async function translateText(params: {
  text: string;
  sourceLanguage: string;
  targetLanguage: string;
  maxChars?: number;
}) {
  const maxChars = params.maxChars || 5000;
  if (!params.text || !params.text.trim()) {
    throw new Error('Source text is required.');
  }
  if (params.text.length > maxChars) {
    throw new Error(`Input exceeds the configured limit of ${maxChars} characters.`);
  }

  const { interaction, modelUsed } = await runInteractionWithFallback({
    system_instruction:
      'You are an expert Indian and tribal-language translator for Adivaani & AI4Bharat linguistic preservation workflows. Return accurate, natural translations without adding commentary inside the translated text.',
    input: `Translate the following text accurately from ${params.sourceLanguage} to ${params.targetLanguage}. Preserve cultural and tribal linguistic nuance, idioms, and meaning.\n\nSource Text:\n${params.text}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          translatedText: {
            type: 'string',
            description: 'The translated text in the target language.',
          },
          detectedSourceLanguage: {
            type: 'string',
            description: 'Detected source language name.',
          },
          linguisticNotes: {
            type: 'string',
            description: 'Brief note on script, dialect, or lexical choices.',
          },
        },
        required: ['translatedText', 'detectedSourceLanguage'],
      },
    },
  });

  const parsed = parseJsonSafe<{
    translatedText?: string;
    detectedSourceLanguage?: string;
    linguisticNotes?: string;
  }>(interaction.output_text, {
    translatedText: (interaction.output_text || '').trim(),
    detectedSourceLanguage: params.sourceLanguage,
  });

  return {
    translatedText: parsed.translatedText || '',
    detectedSourceLanguage: parsed.detectedSourceLanguage || params.sourceLanguage,
    linguisticNotes: parsed.linguisticNotes || '',
    modelUsed,
  };
}

export async function transliterateText(params: {
  text: string;
  sourceScript: string;
  targetScript: string;
  language: string;
}) {
  if (!params.text || !params.text.trim()) {
    throw new Error('Source text is required.');
  }

  const { interaction, modelUsed } = await runInteractionWithFallback({
    input: `Transliterate the following ${params.language} text phonetically from ${params.sourceScript} script to ${params.targetScript} script without translating its meaning:\n\n${params.text}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          transliteratedText: { type: 'string' },
        },
        required: ['transliteratedText'],
      },
    },
  });

  const parsed = parseJsonSafe<{ transliteratedText?: string }>(interaction.output_text, {
    transliteratedText: (interaction.output_text || '').trim(),
  });

  return {
    transliteratedText: parsed.transliteratedText || '',
    modelUsed,
  };
}

export async function extractOcrFromDocument(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  language: string;
  ocrType: string;
}) {
  if (!params.buffer || params.buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }

  const resolvedMime = inferMimeFromFilename(params.mimeType, params.originalName);

  // Plain text files (e.g. from text docs or ZIP entries)
  if (resolvedMime.startsWith('text/')) {
    const rawText = params.buffer.toString('utf8').trim();
    return {
      extractedText: rawText,
      detectedScripts: [params.language || 'Text'],
      pageCount: 1,
      blocks: rawText
        ? [{ blockIndex: 1, text: rawText, script: params.language || 'Text', category: 'Text' }]
        : [],
      modelUsed: 'direct-text',
    };
  }

  const isPdf = resolvedMime === 'application/pdf';
  const isImage = resolvedMime.startsWith('image/');
  if (!isPdf && !isImage) {
    throw new Error(
      `Unsupported OCR file format (${resolvedMime}). Upload PNG, JPG, JPEG, WEBP, PDF, or ZIP.`
    );
  }

  const base64Data = params.buffer.toString('base64');
  const mediaBlock = isPdf
    ? {
        type: 'document' as const,
        mime_type: 'application/pdf',
        data: base64Data,
      }
    : {
        type: 'image' as const,
        mime_type: resolvedMime,
        data: base64Data,
      };

  const { interaction, modelUsed } = await runInteractionWithFallback({
    input: [
      mediaBlock,
      {
        type: 'text',
        text: `Perform high-accuracy ${params.ocrType} OCR text extraction on this ${isPdf ? 'PDF document' : 'image'} (${params.originalName}). Primary expected language: ${params.language}. Extract all visible printed, handwritten, and mixed-script text faithfully across every section/page, preserving line breaks and headings.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          extractedText: {
            type: 'string',
            description: 'Complete extracted text preserving line breaks and paragraphs.',
          },
          detectedScripts: {
            type: 'array',
            items: { type: 'string' },
          },
          pageCount: {
            type: 'integer',
          },
          blocks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                blockIndex: { type: 'integer' },
                text: { type: 'string' },
                script: { type: 'string' },
                category: { type: 'string' },
              },
            },
          },
        },
        required: ['extractedText', 'detectedScripts', 'pageCount'],
      },
    },
  });

  const parsed = parseJsonSafe<{
    extractedText?: string;
    detectedScripts?: string[];
    pageCount?: number;
    blocks?: Array<{ blockIndex: number; text: string; script: string; category: string }>;
  }>(interaction.output_text, {
    extractedText: (interaction.output_text || '').trim(),
    detectedScripts: [],
    pageCount: 1,
    blocks: [],
  });

  const extractedText = (parsed.extractedText || '').trim();
  return {
    extractedText,
    detectedScripts: Array.isArray(parsed.detectedScripts) ? parsed.detectedScripts : [],
    pageCount: Number(parsed.pageCount) > 0 ? Number(parsed.pageCount) : 1,
    blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
    modelUsed,
  };
}

export async function transcribeAudioBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  sourceLanguage: string;
  targetLanguage?: string;
}) {
  const audioAi = getAudioAiClient();
  const base64Audio = params.buffer.toString('base64');
  const cleanMime = (params.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';

  const transcribeResp = await audioAi.interactions.create(
    {
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          mime_type: cleanMime,
          data: base64Audio,
        },
        {
          type: 'text',
          text: `Transcribe this ${params.sourceLanguage} speech accurately. Preserve natural wording and punctuation.`,
        },
      ],
      store: false,
    },
    { maxRetries: 1, timeout: 45000 }
  );

  const transcript = (transcribeResp.output_text ?? '').trim();
  let translatedText = '';

  if (
    transcript &&
    params.targetLanguage &&
    params.targetLanguage !== params.sourceLanguage
  ) {
    const tr = await translateText({
      text: transcript,
      sourceLanguage: params.sourceLanguage,
      targetLanguage: params.targetLanguage,
    });
    translatedText = tr.translatedText;
  } else if (transcript && params.targetLanguage === params.sourceLanguage) {
    translatedText = transcript;
  }

  return {
    transcript,
    translatedText,
    modelUsed: 'gemini-3.5-transcribe',
  };
}

export async function synthesizeSpeechAudio(params: {
  text: string;
  language: string;
  voiceName?: string;
  style?: string;
}) {
  const audioAi = getAudioAiClient();
  const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
  const selectedVoice = allowedVoices.includes(params.voiceName || '')
    ? (params.voiceName as string)
    : 'Kore';

  const interaction = await audioAi.interactions.create(
    {
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: params.text,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                params.style ||
                `Clear, natural ${params.language} speech pronunciation`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice: selectedVoice }],
      },
      store: false,
    },
    { maxRetries: 1, timeout: 45000 }
  );

  const base64Audio = interaction.output_audio?.data;
  if (!base64Audio) {
    throw new Error('Speech synthesis did not return audio data.');
  }

  return {
    audioBase64: base64Audio,
    mimeType: interaction.output_audio?.mime_type || 'audio/wav',
    voiceName: selectedVoice,
    modelUsed: 'gemini-3.8-flash-lite-tts',
  };
}

export async function generateVideoSubtitles(params: {
  buffer?: Buffer;
  mimeType?: string;
  sourceLanguage: string;
  targetLanguage: string;
}) {
  if (!params.buffer || !params.mimeType) {
    throw new Error('Video file buffer is required for subtitle extraction.');
  }

  const base64Video = params.buffer.toString('base64');
  const cleanMime = params.mimeType.split(';')[0] || 'video/mp4';

  const { interaction, modelUsed } = await runInteractionWithFallback({
    input: [
      {
        type: 'video',
        mime_type: cleanMime,
        data: base64Video,
      },
      {
        type: 'text',
        text: `Listen carefully to the speech in this video. Source language hint: ${params.sourceLanguage} (if "Auto-Detect", detect the spoken language automatically). Target translation language: ${params.targetLanguage}. Produce accurate timestamped subtitle cues with startSeconds, endSeconds, sourceText, and translatedText.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          detectedLanguage: { type: 'string' },
          cues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                index: { type: 'integer' },
                startSeconds: { type: 'number' },
                endSeconds: { type: 'number' },
                sourceText: { type: 'string' },
                translatedText: { type: 'string' },
              },
              required: [
                'index',
                'startSeconds',
                'endSeconds',
                'sourceText',
                'translatedText',
              ],
            },
          },
        },
        required: ['detectedLanguage', 'cues'],
      },
    },
  });

  const parsed = parseJsonSafe<{
    detectedLanguage?: string;
    cues?: Array<{
      index: number;
      startSeconds: number;
      endSeconds: number;
      sourceText: string;
      translatedText: string;
    }>;
  }>(interaction.output_text, {
    detectedLanguage: params.sourceLanguage,
    cues: [],
  });

  return {
    detectedLanguage: parsed.detectedLanguage || params.sourceLanguage,
    cues: Array.isArray(parsed.cues) ? parsed.cues : [],
    modelUsed,
  };
}

export async function jagoAssistantChat(params: {
  message: string;
  language: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  if (!params.message || !params.message.trim()) {
    throw new Error('Message is required.');
  }

  const systemInstruction = `You are Jago, the Adivaani AI cultural & linguistic assistant dedicated to Indian tribal and regional languages (such as Gondi, Santali, Mundari, Bhili, Kokborok, Garo, Kurukh, Ho, Kui, Bettakuruba, Hindi, and English).
Primary conversation language: ${params.language}.
Respond clearly, respectfully, and helpfully. When the user selects a tribal language, include authentic phrases, script guidance (Ol Chiki, Devanagari, Warang Citi, Gunjala Gondi, Latin where applicable), phonetic/English glosses, and cultural context.`;

  const turns = (params.history || []).slice(-12);
  const inputSteps =
    turns.length > 0
      ? [
          ...turns.map((turn) =>
            turn.role === 'user'
              ? {
                  type: 'user_input' as const,
                  content: [{ type: 'text' as const, text: turn.text }],
                }
              : {
                  type: 'model_output' as const,
                  content: [{ type: 'text' as const, text: turn.text }],
                }
          ),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: params.message }],
          },
        ]
      : params.message;

  const { interaction, modelUsed } = await runInteractionWithFallback({
    input: inputSteps,
    system_instruction: systemInstruction,
  });

  const reply = (interaction.output_text ?? '').trim();
  if (!reply) {
    throw new Error('Jago AI assistant did not return a response.');
  }

  return {
    reply,
    language: params.language,
    modelUsed,
  };
}
