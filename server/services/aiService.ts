import { GoogleGenAI, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY in Settings > Secrets to enable live language processing.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Translate the following text accurately from ${params.sourceLanguage} to ${params.targetLanguage}. Preserve cultural and tribal linguistic nuance, idioms, and meaning.
    
Source Text:
${params.text}`,
    config: {
      systemInstruction:
        'You are an expert Indian and tribal-language translator for Adivaani & AI4Bharat linguistic preservation workflows. Return accurate, natural translations without adding commentary inside the translated text.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          translatedText: {
            type: Type.STRING,
            description: 'The translated text in the target language.',
          },
          detectedSourceLanguage: {
            type: Type.STRING,
            description: 'Detected source language name.',
          },
          linguisticNotes: {
            type: Type.STRING,
            description: 'Brief note on script, dialect, or lexical choices.',
          },
        },
        required: ['translatedText', 'detectedSourceLanguage'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    translatedText: parsed.translatedText || '',
    detectedSourceLanguage: parsed.detectedSourceLanguage || params.sourceLanguage,
    linguisticNotes: parsed.linguisticNotes || '',
    modelUsed: 'gemini-4-hydrogen',
  };
}

export async function transliterateText(params: {
  text: string;
  sourceScript: string;
  targetScript: string;
  language: string;
}) {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Transliterate the following ${params.language} text phonetically from ${params.sourceScript} script to ${params.targetScript} script without translating its meaning:\n\n${params.text}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          transliteratedText: { type: Type.STRING },
        },
        required: ['transliteratedText'],
      },
    },
  });
  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    transliteratedText: parsed.transliteratedText || '',
    modelUsed: 'gemini-4-hydrogen',
  };
}

export async function extractOcrFromDocument(params: {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  language: string;
  ocrType: string;
}) {
  const ai = getAiClient();
  const base64Data = params.buffer.toString('base64');

  // Supports PNG, JPG, JPEG, WEBP, and PDF natively via Gemini multimodal inlineData
  const supportedMime =
    params.mimeType === 'application/pdf' ||
    params.mimeType.startsWith('image/')
      ? params.mimeType
      : 'image/jpeg';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: supportedMime,
            data: base64Data,
          },
        },
        {
          text: `Perform high-accuracy ${params.ocrType} OCR text extraction on this document. Primary expected language: ${params.language}. Extract printed, handwritten, and mixed-script text faithfully across all visible sections/pages.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extractedText: {
            type: Type.STRING,
            description: 'Complete extracted text preserving line breaks and paragraphs.',
          },
          detectedScripts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          pageCount: {
            type: Type.INTEGER,
          },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                blockIndex: { type: Type.INTEGER },
                text: { type: Type.STRING },
                script: { type: Type.STRING },
                category: { type: Type.STRING },
              },
            },
          },
        },
        required: ['extractedText', 'detectedScripts', 'pageCount'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    extractedText: parsed.extractedText || '',
    detectedScripts: parsed.detectedScripts || [],
    pageCount: parsed.pageCount || 1,
    blocks: parsed.blocks || [],
    modelUsed: 'gemini-4-hydrogen',
  };
}

export async function transcribeAudioBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  sourceLanguage: string;
  targetLanguage?: string;
}) {
  const ai = getAiClient();
  const base64Audio = params.buffer.toString('base64');
  const cleanMime = params.mimeType.split(';')[0] || 'audio/webm';

  const transcribeResp = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: base64Audio,
          },
        },
        {
          text: `Transcribe this ${params.sourceLanguage} speech accurately. Preserve natural wording and punctuation.`,
        },
      ],
    },
  });

  const transcript = (transcribeResp.text ?? '').trim();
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
  const ai = getAiClient();
  const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
  const selectedVoice = allowedVoices.includes(params.voiceName || '')
    ? (params.voiceName as string)
    : 'Kore';

  const promptText = params.style
    ? `${params.text}`
    : params.text;

  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: promptText,
            speechMetadata: {
              style:
                params.style ||
                `Clear, natural ${params.language} speech pronunciation`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: selectedVoice },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

  if (!base64Audio) {
    throw new Error('Speech synthesis did not return audio data.');
  }

  return {
    audioBase64: base64Audio,
    mimeType: 'audio/wav',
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
  const ai = getAiClient();
  if (!params.buffer || !params.mimeType) {
    throw new Error('Video file buffer is required for subtitle extraction.');
  }

  const base64Video = params.buffer.toString('base64');
  const cleanMime = params.mimeType.split(';')[0] || 'video/mp4';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: base64Video,
          },
        },
        {
          text: `Listen carefully to the speech in this video. Source language hint: ${params.sourceLanguage} (if "Auto-Detect", detect the spoken language automatically). Target translation language: ${params.targetLanguage}. Produce accurate timestamped subtitle cues with startSeconds, endSeconds, sourceText, and translatedText.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          cues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                startSeconds: { type: Type.NUMBER },
                endSeconds: { type: Type.NUMBER },
                sourceText: { type: Type.STRING },
                translatedText: { type: Type.STRING },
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

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    detectedLanguage: parsed.detectedLanguage || params.sourceLanguage,
    cues: Array.isArray(parsed.cues) ? parsed.cues : [],
    modelUsed: 'gemini-4-hydrogen',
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

  const ai = getAiClient();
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

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: inputSteps,
    system_instruction: systemInstruction,
    store: false,
  });

  const reply = (interaction.output_text ?? '').trim();
  if (!reply) {
    throw new Error('Jago AI assistant did not return a response.');
  }

  return {
    reply,
    language: params.language,
    modelUsed: 'gemini-4-hydrogen',
  };
}
