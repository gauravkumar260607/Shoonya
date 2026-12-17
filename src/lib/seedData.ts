import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import { isEffectiveSupabaseBackend, supabase } from './supabase.ts';
import { handleFirestoreError, OperationType } from './firestoreError.ts';
import { DEFAULT_DOMAIN_OPTIONS } from '../types/platform.ts';

let seedingPromise: Promise<void> | null = null;

function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

function toSupabaseRow(data: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === 'createdAt' || k === 'updatedAt' || v === undefined) continue;
    row[camelToSnake(k)] = v;
  }
  return row;
}

async function ensureDoc(col: string, id: string, data: Record<string, unknown>) {
  if (isEffectiveSupabaseBackend() && supabase) {
    const conflictCol = col === 'user_directory' ? 'uid' : 'id';
    const row = toSupabaseRow(data);
    const { error } = await supabase
      .from(col)
      .upsert(row, { onConflict: conflictCol, ignoreDuplicates: true });
    if (error) {
      const msg = error.message || '';
      const lower = msg.toLowerCase();
      if (
        error.code === '42501' ||
        error.code === '42P01' ||
        lower.includes('row-level security') ||
        lower.includes('permission denied') ||
        lower.includes('schema cache')
      ) {
        throw new Error(`Supabase seed permission/schema error (${col}/${id}): ${msg}`);
      }
      console.warn(`Supabase seed skipped (${col}/${id}):`, msg);
    }
    return;
  }

  const ref = doc(db, col, id);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${col}/${id}`);
  }
  if (!snap.exists()) {
    try {
      await setDoc(ref, data);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `${col}/${id}`);
    }
  }
}

export async function seedPlatformIfEmpty(
  adminUid: string,
  adminName: string,
  forceBackfill = false
) {
  if (forceBackfill) {
    seedingPromise = null;
  } else if (seedingPromise) {
    return seedingPromise;
  }

  const run = async () => {
    let effectiveAdminUid = adminUid;
    if (isEffectiveSupabaseBackend() && supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      if (userRes?.user?.id) {
        effectiveAdminUid = userRes.user.id;
      }
    }

    // Fast exit if core settings, v2 demo tasks, dictionary, AND language resources already exist
    if (!forceBackfill) {
      if (isEffectiveSupabaseBackend() && supabase) {
        const [settingsRes, taskRes, dictRes, resRes] = await Promise.all([
          supabase.from('settings').select('id').eq('id', 'platform').maybeSingle(),
          supabase.from('tasks').select('id').eq('id', 'task-14').maybeSingle(),
          supabase.from('dictionary_entries').select('id').eq('id', 'dict-seed-01').maybeSingle(),
          supabase.from('language_resources').select('id').eq('id', 'res-seed-01').maybeSingle(),
        ]);
        const firstErr =
          settingsRes.error || taskRes.error || dictRes.error || resRes.error;
        if (firstErr) {
          throw new Error(`Supabase seed precheck failed: ${firstErr.message}`);
        }
        if (settingsRes.data && taskRes.data && dictRes.data && resRes.data) {
          return;
        }
      } else {
        const [settingsSnap, markerTaskSnap, markerDictSnap, markerResSnap] = await Promise.all([
          getDoc(doc(db, 'settings', 'platform')),
          getDoc(doc(db, 'tasks', 'task-14')),
          getDoc(doc(db, 'dictionary_entries', 'dict-seed-01')),
          getDoc(doc(db, 'language_resources', 'res-seed-01')),
        ]);
        if (
          settingsSnap.exists() &&
          markerTaskSnap.exists() &&
          markerDictSnap.exists() &&
          markerResSnap.exists()
        ) {
          return;
        }
      }
    }

    // Ensure variables stay aligned with active session owner when seeding Supabase
    adminUid = effectiveAdminUid;

    // 1. Languages (11 tribal & regional languages)
    let langsEmpty = true;
    if (isEffectiveSupabaseBackend() && supabase) {
      const { data, error } = await supabase.from('languages').select('id').limit(1);
      if (error) {
        throw new Error(`Supabase languages check failed: ${error.message}`);
      }
      langsEmpty = !data || data.length === 0;
    } else {
      try {
        const existingLangs = await getDocs(
          query(collection(db, 'languages'), where('active', 'in', [true, false]))
        );
        langsEmpty = existingLangs.empty;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'languages');
      }
    }
    if (langsEmpty || forceBackfill) {
      const languages = [
        {
          id: 'lang-hi',
          englishName: 'Hindi',
          nativeName: 'हिन्दी',
          isoCode: 'hin',
          script: 'Devanagari',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: true,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-en',
          englishName: 'English',
          nativeName: 'English',
          isoCode: 'eng',
          script: 'Latin',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: true,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-gon',
          englishName: 'Gondi',
          nativeName: 'गोंडी / 𑴎𑴽𑴘𑴳',
          isoCode: 'gon',
          script: 'Devanagari / Gunjala Gondi',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-sat',
          englishName: 'Santali',
          nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ',
          isoCode: 'sat',
          script: 'Ol Chiki / Devanagari',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: true,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-unr',
          englishName: 'Mundari',
          nativeName: 'मुंडारी / 𑓐𑓑',
          isoCode: 'unr',
          script: 'Devanagari / Mundari Bani',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: true,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-bhb',
          englishName: 'Bhili',
          nativeName: 'भीली',
          isoCode: 'bhb',
          script: 'Devanagari',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: true,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-xub',
          englishName: 'Bettakuruba',
          nativeName: 'ಬೆಟ್ಟಕುರುಬ',
          isoCode: 'xub',
          script: 'Kannada',
          supportsTranslation: true,
          supportsAsr: false,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-grt',
          englishName: 'Garo',
          nativeName: 'A·chik',
          isoCode: 'grt',
          script: 'Latin',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-trp',
          englishName: 'Kokborok',
          nativeName: 'ককবরক',
          isoCode: 'trp',
          script: 'Bengali / Latin',
          supportsTranslation: true,
          supportsAsr: true,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-kff',
          englishName: 'Koya',
          nativeName: 'కోయ',
          isoCode: 'kff',
          script: 'Telugu / Odia',
          supportsTranslation: true,
          supportsAsr: false,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
        {
          id: 'lang-kxu',
          englishName: 'Kui',
          nativeName: 'କୁଇ',
          isoCode: 'kxu',
          script: 'Odia',
          supportsTranslation: true,
          supportsAsr: false,
          supportsTts: false,
          supportsOcr: true,
          active: true,
        },
      ];

      for (const l of languages) {
        await ensureDoc('languages', l.id, {
          ...l,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 2. Platform Settings
    await ensureDoc('settings', 'platform', {
      id: 'platform',
      ocrMaxSizeMb: 15,
      videoMaxSizeMb: 100,
      maxTranslationChars: 5000,
      domainOptions: DEFAULT_DOMAIN_OPTIONS,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });

    // 3. Organizations & Workspaces
    await ensureDoc('organizations', 'org-tribal-consortium', {
      id: 'org-tribal-consortium',
      name: 'National Tribal Linguistic Consortium',
      description:
        'Collaborative preservation, translation, and corpus curation for Indian tribal languages.',
      ownerId: adminUid,
      isShared: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await ensureDoc('organizations', 'org-northeast-archive', {
      id: 'org-northeast-archive',
      name: 'Northeast & Himalayan Speech Archive',
      description: 'Regional community speech collection and acoustic normalization hub.',
      ownerId: adminUid,
      isShared: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await ensureDoc('workspaces', 'ws-central-ne', {
      id: 'ws-central-ne',
      name: 'Central India & Northeast Corpus Lab',
      organizationId: 'org-tribal-consortium',
      description:
        'Active Shoonya & Adivaani workspace for Gondi, Santali, Mundari, Bhili, and Kokborok datasets.',
      ownerId: adminUid,
      isShared: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await ensureDoc('workspaces', 'ws-deccan-odisha', {
      id: 'ws-deccan-odisha',
      name: 'Eastern Ghats & Deccan Field Unit',
      organizationId: 'org-tribal-consortium',
      description: 'Bettakuruba, Koya, and Kui community literacy and dialogue preservation.',
      ownerId: adminUid,
      isShared: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4. Realistic Team Directory Members
    const demoDirectory = [
      {
        uid: 'uid-ananya-verma',
        displayName: 'Dr. Ananya Verma',
        role: 'Reviewer',
        active: true,
      },
      {
        uid: 'uid-raju-mandavi',
        displayName: 'Raju Mandavi',
        role: 'Annotator',
        active: true,
      },
      {
        uid: 'uid-sukhmati-munda',
        displayName: 'Sukhmati Munda',
        role: 'Annotator',
        active: true,
      },
      {
        uid: 'uid-devendra-kujur',
        displayName: 'Devendra Kujur',
        role: 'Superchecker',
        active: true,
      },
    ];
    for (const member of demoDirectory) {
      await ensureDoc('user_directory', member.uid, {
        ...member,
        updatedAt: serverTimestamp(),
      });
    }

    // 5. All 6 Shoonya Datasets
    const datasets = [
      {
        id: 'ds-sentence-gondi',
        name: 'Gondi Community Oral & Civic Sentences',
        datasetType: 'SentenceText',
        language: 'Gondi',
        description:
          'Sentence verification & domain taxonomy corpus collected across Bastar and Mandla.',
        recordCount: 3,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'ds-transpair-santali',
        name: 'Santali–Hindi Parallel Healthcare & Agri Corpus',
        datasetType: 'TranslationPair',
        language: 'Santali',
        targetLanguage: 'Hindi',
        description:
          'Parallel sentences with machine translation baselines and LaBSE similarity scores.',
        recordCount: 3,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'ds-ocr-forest-archives',
        name: 'Bilingual Forest Rights & Tribal Archival Scans',
        datasetType: 'OCRDocument',
        language: 'Hindi',
        description:
          'Printed and handwritten archival sheets with structured block predictions.',
        recordCount: 2,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'ds-blocktext-bhili',
        name: 'Bhili Folk Narrative Paragraph Blocks',
        datasetType: 'BlockText',
        language: 'Bhili',
        description: 'Paragraph-level text blocks for sentence segmentation verification.',
        recordCount: 2,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'ds-conv-mundari',
        name: 'Mundari Gram Sabha Multi-Speaker Dialogues',
        datasetType: 'Conversation',
        language: 'Mundari',
        targetLanguage: 'English',
        description:
          'Multi-turn village council conversations for dialogue translation and verification.',
        recordCount: 2,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'ds-speech-kokborok',
        name: 'Kokborok & Gondi Field Audio Corpus',
        datasetType: 'SpeechConversation',
        language: 'Kokborok',
        description:
          'Segmented field recordings for ASR transcription, speaker tagging, and normalized transcripts.',
        recordCount: 2,
        workspaceId: 'ws-central-ne',
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const ds of datasets) {
      await ensureDoc('datasets', ds.id, {
        ...ds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 6. Rich Dataset Records across all 6 schemas (14 records)
    const records = [
      {
        id: 'rec-sent-01',
        datasetId: 'ds-sentence-gondi',
        datasetType: 'SentenceText',
        language: 'Gondi',
        domain: 'Agriculture',
        qualityStatus: 'Unchecked',
        payload: {
          text: 'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर.',
          context:
            'Community agricultural extension bulletin discussing millet cultivation in tribal uplands.',
          correctedText: '',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-sent-02',
        datasetId: 'ds-sentence-gondi',
        datasetType: 'SentenceText',
        language: 'Gondi',
        domain: 'Art and Culture',
        qualityStatus: 'Clean',
        payload: {
          text: 'गोंडवाना ना पारंपरिक पेन-करसाड़ उत्सव ते सबू सगा समाज एकठ्ठा आंतोर.',
          context: 'Cultural documentation of seasonal community gathering.',
          correctedText:
            'गोंडवाना ना पारंपरिक पेन-करसाड़ उत्सव ते सबू सगा समाज एकठ्ठा आंतोर।',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-sent-03',
        datasetId: 'ds-sentence-gondi',
        datasetType: 'SentenceText',
        language: 'Gondi',
        domain: 'Healthcare',
        qualityStatus: 'Ambiguous sentence',
        payload: {
          text: 'गांव ना दवाखाना ते जच्चा बच्चा जांच हर मंगर के होयंता।',
          context: 'Maternal and child clinic weekly schedule announcement.',
          correctedText: 'गांव ना दवाखाना ते जच्चा-बच्चा जांच हर मंगलवार के होयंता।',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-tp-01',
        datasetId: 'ds-transpair-santali',
        datasetType: 'TranslationPair',
        language: 'Santali',
        targetLanguage: 'Hindi',
        domain: 'Healthcare',
        qualityStatus: 'Unchecked',
        payload: {
          inputText: 'ᱟᱛᱳ ᱨᱮᱱ ᱦᱚᱲ ᱠᱚ ᱞᱟᱹᱜᱤᱫ ᱥᱟᱯᱷᱟ ᱫᱟᱜ ᱧᱩ ᱟᱹᱰᱤ ᱞᱟᱹᱠᱛᱤ ᱠᱟᱱᱟ᱾',
          machineTranslation: 'गाँव के लोगों के लिए साफ पानी पीना बहुत आवश्यक है।',
          outputText: 'गाँव के लोगों के लिए स्वच्छ पेयजल पीना अत्यंत आवश्यक है।',
          context: 'Primary health centre awareness poster for rural sanitation.',
          labseScore: 0.89,
          rating: 4,
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-tp-02',
        datasetId: 'ds-transpair-santali',
        datasetType: 'TranslationPair',
        language: 'Santali',
        targetLanguage: 'Hindi',
        domain: 'Education',
        qualityStatus: 'Clean',
        payload: {
          inputText: 'ᱜᱤᱫᱽᱨᱟᱹ ᱠᱚ ᱟᱠᱚᱣᱟᱜ ᱟᱭᱳ ᱟᱲᱟᱝ ᱛᱮ ᱯᱟᱲᱦᱟᱣ ᱞᱮᱠᱷᱟᱱ ᱟᱹᱰᱤ ᱩᱥᱟᱹᱨᱟ ᱠᱚ ᱵᱩᱡᱷᱟᱹᱣᱟ᱾',
          machineTranslation: 'बच्चे अपनी मातृभाषा में पढ़ने से बहुत जल्दी समझते हैं।',
          outputText: 'बच्चे अपनी मातृभाषा में पढ़ने पर अवधारणाएँ बहुत जल्दी समझते हैं।',
          context: 'Mother-tongue foundational literacy initiative note.',
          labseScore: 0.91,
          rating: 4,
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-tp-03',
        datasetId: 'ds-transpair-santali',
        datasetType: 'TranslationPair',
        language: 'Santali',
        targetLanguage: 'Hindi',
        domain: 'Agriculture',
        qualityStatus: 'Unchecked',
        payload: {
          inputText: 'ᱥᱟᱱᱟᱢ ᱪᱟᱹᱥᱤ ᱠᱚ ᱱᱟᱣᱟ ᱛᱮ ᱡৈᱵᱤᱠ ᱥᱟᱨ ᱵᱮᱵᱷᱟᱨ ᱞᱟᱹᱜᱤᱫ ᱠᱚ ᱥᱮᱪᱮᱫᱚᱜ ᱠᱟᱱᱟ᱾',
          machineTranslation: 'सभी किसान नए जैविक खाद का उपयोग करने के लिए सीख रहे हैं।',
          outputText: '',
          context: 'Krishi Vigyan Kendra training bulletin on organic compost.',
          labseScore: 0.84,
          rating: 3,
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-ocr-01',
        datasetId: 'ds-ocr-forest-archives',
        datasetType: 'OCRDocument',
        language: 'Hindi',
        domain: 'Agriculture',
        qualityStatus: 'Clean',
        payload: {
          fileType: 'image/jpeg',
          fileUrl: '/samples/sample_ocr_document.jpg',
          imageUrl: '/samples/sample_ocr_document.jpg',
          pageNumber: 1,
          ocrType: 'Printed',
          ocrDomain: 'Agriculture',
          ocrTranscribedJson: {
            title: 'वन संरक्षण और ग्रामीण कृषि: एक सतत भविष्य',
            paragraphs: [
              'वन हमारे पर्यावरण का आधार हैं। वे मिट्टी की उर्वरता को बनाए रखते हैं, स्वच्छ हवा प्रदान करते हैं और जल चक्र को नियंत्रित करते हैं।',
              'Forests form the cornerstone of our environment. They maintain soil fertility, provide clean air, and regulate the water cycle.',
            ],
          },
          ocrPredictionJson: { confidence: 0.96, scripts: ['Devanagari', 'Latin'] },
          imageDetailsJson: { width: 1200, height: 900, dpi: 300 },
          boundingBoxesRelationJson: { blocks: 4 },
          boundingBoxesRelationPredictionJson: { readingOrder: [1, 2, 3, 4] },
          annotatedDocumentDetailsJson: { verifiedBy: adminName },
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-ocr-02',
        datasetId: 'ds-ocr-forest-archives',
        datasetType: 'OCRDocument',
        language: 'Gondi',
        domain: 'Government Press Release',
        qualityStatus: 'Unchecked',
        payload: {
          fileType: 'image/jpeg',
          fileUrl: '/samples/sample_ocr_document.jpg',
          imageUrl: '/samples/sample_ocr_document.jpg',
          pageNumber: 2,
          ocrType: 'Dense Text',
          ocrDomain: 'Government Press Release',
          ocrTranscribedJson: {
            title: 'सामुदायिक वन अधिकार अभिलेख पुस्तिका',
            paragraphs: [
              'ग्राम सभा समिति ने पारंपरिक वन उपज संग्रहण एवं संरक्षण योजना की वार्षिक समीक्षा पूर्ण की।',
            ],
          },
          ocrPredictionJson: { confidence: 0.91, scripts: ['Devanagari'] },
          imageDetailsJson: { width: 1200, height: 900, dpi: 300 },
          boundingBoxesRelationJson: { blocks: 2 },
          boundingBoxesRelationPredictionJson: { readingOrder: [1, 2] },
          annotatedDocumentDetailsJson: {},
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-block-01',
        datasetId: 'ds-blocktext-bhili',
        datasetType: 'BlockText',
        language: 'Bhili',
        domain: 'History',
        qualityStatus: 'Unchecked',
        payload: {
          text: 'अमारा डूंगर मा रेवा वाला पूर्वजो ये जंगल ने बचाव्यो। वरसाद आवे तारे खेत मा जुवार अने मक्का वावीये छीये।',
          splittedTextPrediction: [
            'अमारा डूंगर मा रेवा वाला पूर्वजो ये जंगल ने बचाव्यो।',
            'वरसाद आवे तारे खेत मा जुवार अने मक्का वावीये छीये।',
          ],
          splittedText: [
            'अमारा डूंगर मा रेवा वाला पूर्वजो ये जंगल ने बचाव्यो।',
            'वरसाद आवे तारे खेत मा जुवार अने मक्का वावीये छीये।',
          ],
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-block-02',
        datasetId: 'ds-blocktext-bhili',
        datasetType: 'BlockText',
        language: 'Bhili',
        domain: 'Culture',
        qualityStatus: 'Clean',
        payload: {
          text: 'भगोरिया हाट मा बधा गाम ना मानखो ढोल अने मांदल वगाड़ी ने आनंद करे छे।',
          splittedTextPrediction: [
            'भगोरिया हाट मा बधा गाम ना मानखो ढोल अने मांदल वगाड़ी ने आनंद करे छे।',
          ],
          splittedText: [
            'भगोरिया हाट मा बधा गाम ना मानखो ढोल अने मांदल वगाड़ी ने आनंद करे छे।',
          ],
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-conv-01',
        datasetId: 'ds-conv-mundari',
        datasetType: 'Conversation',
        language: 'Mundari',
        targetLanguage: 'English',
        domain: 'Government Press Release',
        qualityStatus: 'Unchecked',
        payload: {
          topic: 'Community Seed Bank Coordination',
          scenario:
            'Two village seed custodians discussing seasonal paddy preservation in Khunti.',
          prompt:
            'Translate each speaker utterance accurately while keeping agricultural terminology consistent.',
          speakerCount: 2,
          speakersDetails: [
            { id: 'S1', name: 'Birsa Munda (Custodian)', role: 'Elder Farmer' },
            { id: 'S2', name: 'Sukhmati Devi (Coordinator)', role: 'SHG Lead' },
          ],
          conversationDetails: [
            {
              id: 'm1',
              speakerId: 'S1',
              speakerName: 'Birsa Munda',
              text: 'ने सिरमा अलेयाः हातु रे ढेर बावा दोहो कना।',
              translatedText:
                'This year our village has stored plenty of traditional paddy seeds.',
            },
            {
              id: 'm2',
              speakerId: 'S2',
              speakerName: 'Sukhmati Devi',
              text: 'हें, एटाः हातु रेन होड़ को हो आबोह ताते बावा को आसिया।',
              translatedText: '',
            },
          ],
          machineTranslatedConversation: [
            {
              id: 'm1',
              translatedText:
                'This year our village has stored plenty of traditional paddy seeds.',
            },
            {
              id: 'm2',
              translatedText:
                'Yes, farmers from neighboring villages are also requesting seeds from us.',
            },
          ],
          unverifiedConversation: true,
          conversationQualityStatus: 'Unchecked',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-conv-02',
        datasetId: 'ds-conv-mundari',
        datasetType: 'Conversation',
        language: 'Garo',
        targetLanguage: 'English',
        domain: 'Tourism',
        qualityStatus: 'Unchecked',
        payload: {
          topic: 'Nokrek Biosphere Eco-Tourism Briefing',
          scenario:
            'Community eco-guide briefing visitors on Garo Hills forest trails and citrus reserves.',
          prompt:
            'Verify whether the conversation turns are culturally accurate, fluent, and Clean or Corrupt.',
          speakerCount: 2,
          speakersDetails: [
            { id: 'S1', name: 'Marak (Eco-Guide)', role: 'Forest Guide' },
            { id: 'S2', name: 'Sangma (Coordinator)', role: 'Trail Lead' },
          ],
          conversationDetails: [
            {
              id: 'g1',
              speakerId: 'S1',
              speakerName: 'Marak',
              text: 'Nokrek bolgrimo memanggipa Citrus indica minggipa biterangko daoba rakia.',
              translatedText:
                'The wild Citrus indica variety is still conserved inside the Nokrek reserve.',
            },
            {
              id: 'g2',
              speakerId: 'S2',
              speakerName: 'Sangma',
              text: 'Rebagipa manderangna chinga bolgrimni niamrangko skang agana.',
              translatedText:
                'We brief visiting guests on the forest conservation guidelines beforehand.',
            },
          ],
          machineTranslatedConversation: [],
          unverifiedConversation: true,
          conversationQualityStatus: 'Unchecked',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-speech-01',
        datasetId: 'ds-speech-kokborok',
        datasetType: 'SpeechConversation',
        language: 'Kokborok',
        domain: 'Culture',
        qualityStatus: 'Unchecked',
        payload: {
          audioUrl: '/samples/kokborok_field_sample.wav',
          audioDuration: 12.2,
          speakerCount: 2,
          speakersDetails: [
            { id: 'SPK_01', label: 'Speaker 1 (Storyteller)', gender: 'F' },
            { id: 'SPK_02', label: 'Speaker 2 (Interviewer)', gender: 'M' },
          ],
          segments: [
            {
              id: 'seg-1',
              startTime: 0.4,
              endTime: 5.8,
              speaker: 'Speaker 1',
              transcript: 'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
              verbatimTranscript:
                'Umm chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
              normalizedTranscript:
                'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
            },
            {
              id: 'seg-2',
              startTime: 6.1,
              endTime: 11.8,
              speaker: 'Speaker 2',
              transcript: 'Nwng bahaikhe o rwchapmung swrwngkha?',
              verbatimTranscript: 'Nwng bahaikhe o rwchapmung swrwngkha?',
              normalizedTranscript: 'Nwng bahaikhe o rwchapmung swrwngkha?',
            },
          ],
          transcription:
            'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o. Nwng bahaikhe o rwchapmung swrwngkha?',
        },
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'rec-speech-02',
        datasetId: 'ds-speech-kokborok',
        datasetType: 'SpeechConversation',
        language: 'Gondi',
        domain: 'Culture',
        qualityStatus: 'Unchecked',
        payload: {
          audioUrl: '/samples/gondi_folk_sample.wav',
          audioDuration: 10.0,
          speakerCount: 1,
          speakersDetails: [{ id: 'SPK_01', label: 'Speaker 1 (Narrator)', gender: 'M' }],
          segments: [
            {
              id: 'seg-g1',
              startTime: 0.5,
              endTime: 4.5,
              speaker: 'Speaker 1',
              transcript: 'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर।',
              verbatimTranscript: 'आं... मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर।',
              normalizedTranscript: 'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर।',
            },
            {
              id: 'seg-g2',
              startTime: 5.0,
              endTime: 9.4,
              speaker: 'Speaker 1',
              transcript: 'सबू किसान भाई मिलिसी बीज संरक्षण अभियान चलांतोर।',
              verbatimTranscript: 'सबू किसान भाई मिलिसी बीज संरक्षण अभियान चलांतोर।',
              normalizedTranscript: 'सबू किसान भाई मिलिसी बीज संरक्षण अभियान चलांतोर।',
            },
          ],
          transcription:
            'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर। सबू किसान भाई मिलिसी बीज संरक्षण अभियान चलांतोर।',
        },
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const r of records) {
      await ensureDoc('dataset_records', r.id, {
        ...r,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 7. 10 Projects covering ALL 10 Shoonya Annotation Types
    const projects = [
      {
        id: 'proj-gondi-sent-plain',
        title: 'Gondi Sentence Grammar & Spelling Check',
        description:
          'Verify sentence spelling, grammar, and cleanliness flags across Gondi health bulletins.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-sentence-gondi',
        annotationType: 'ContextualSentenceVerification',
        sourceLanguage: 'Gondi',
        taskCount: 2,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-raju-mandavi'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-gondi-verify',
        title: 'Gondi Sentence Verification & Domain Tagging',
        description:
          'Quality verification and Shoonya 27-domain taxonomy assignment for Gondi community sentences.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-sentence-gondi',
        annotationType: 'ContextualSentenceVerificationDomain',
        sourceLanguage: 'Gondi',
        taskCount: 2,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-raju-mandavi'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-santali-trans',
        title: 'Santali–Hindi Healthcare & Education Translation',
        description:
          'Post-editing Santali to Hindi machine translations with contextual register verification.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-transpair-santali',
        annotationType: 'ContextualTranslationEditing',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        taskCount: 2,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-sukhmati-munda'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-santali-sts',
        title: 'Santali–Hindi Semantic Similarity Scoring (0–4)',
        description:
          'Evaluate parallel sentence equivalence on the 5-point integer similarity scale.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-transpair-santali',
        annotationType: 'SemanticTextualSimilarity',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        taskCount: 2,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-sukhmati-munda'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-mundari-conv',
        title: 'Mundari Village Council Conversation Translation',
        description: 'Speaker-preserving multi-turn dialogue translation from Mundari to English.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-conv-mundari',
        annotationType: 'ConversationTranslationEditing',
        sourceLanguage: 'Mundari',
        targetLanguage: 'English',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-sukhmati-munda'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-garo-conv-verify',
        title: 'Garo Eco-Tourism Conversation Quality Check',
        description:
          'Inspect multi-speaker Garo dialogues for context completeness and Clean/Corrupt flags.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-conv-mundari',
        annotationType: 'ConversationVerification',
        sourceLanguage: 'Garo',
        targetLanguage: 'English',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-raju-mandavi'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-gondi-single-asr',
        title: 'Gondi Single-Speaker Oral Narrative Transcription',
        description: 'Mark speech segments on waveform and transcribe single-speaker Gondi audio.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-speech-kokborok',
        annotationType: 'SingleSpeakerAudioTranscription',
        sourceLanguage: 'Gondi',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-raju-mandavi'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-kokborok-seg',
        title: 'Kokborok Multi-Speaker Audio Segmentation',
        description: 'Diarize speech regions and assign speaker identities across field recordings.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-speech-kokborok',
        annotationType: 'AudioSegmentation',
        sourceLanguage: 'Kokborok',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-sukhmati-munda'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-kokborok-asr-edit',
        title: 'Kokborok Pre-Segmented Audio Transcription',
        description: 'Play locked speaker segments and verify text transcripts.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-speech-kokborok',
        annotationType: 'AudioTranscriptionEditing',
        sourceLanguage: 'Kokborok',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid, 'uid-raju-mandavi'],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'proj-kokborok-asr',
        title: 'Kokborok Acoustic Normalised Transcription',
        description:
          'Dual verbatim acoustic and normalized orthographic transcription for Kokborok recordings.',
        workspaceId: 'ws-central-ne',
        datasetId: 'ds-speech-kokborok',
        annotationType: 'AcousticNormalisedTranscription',
        sourceLanguage: 'Kokborok',
        taskCount: 1,
        status: 'Published',
        annotatorIds: [adminUid],
        reviewerIds: [adminUid, 'uid-ananya-verma'],
        supercheckerIds: [adminUid, 'uid-devendra-kujur'],
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const p of projects) {
      await ensureDoc('projects', p.id, {
        ...p,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 8. 14 Tasks spanning ALL 10 Annotation Modules and ALL lifecycle states
    const tasks = [
      {
        id: 'task-01',
        projectId: 'proj-gondi-verify',
        datasetId: 'ds-sentence-gondi',
        recordId: 'rec-sent-01',
        annotationType: 'ContextualSentenceVerificationDomain',
        sourceLanguage: 'Gondi',
        status: 'Assigned',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-02',
        projectId: 'proj-gondi-verify',
        datasetId: 'ds-sentence-gondi',
        recordId: 'rec-sent-02',
        annotationType: 'ContextualSentenceVerificationDomain',
        sourceLanguage: 'Gondi',
        status: 'Approved',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        submittedData: {
          correctedText: 'गोंडवाना ना पारंपरिक पेन-करसाड़ उत्सव ते सबू सगा समाज एकठ्ठा आंतोर।',
          qualityStatus: 'Clean',
          domain: 'Art and Culture',
        },
        reviewData: { decision: 'Approved', comment: 'Verified orthography and cultural domain.' },
        supercheckData: { decision: 'Approved', comment: 'Ready for final Gondi corpus release.' },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-03',
        projectId: 'proj-santali-trans',
        datasetId: 'ds-transpair-santali',
        recordId: 'rec-tp-01',
        annotationType: 'ContextualTranslationEditing',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        status: 'Submitted',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        submittedData: {
          outputText: 'गाँव के लोगों के लिए स्वच्छ पेयजल पीना अत्यंत आवश्यक है।',
          replacedMachineTranslation: true,
          notes: 'Refined lexical register for public health banner.',
        },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-04',
        projectId: 'proj-santali-sts',
        datasetId: 'ds-transpair-santali',
        recordId: 'rec-tp-02',
        annotationType: 'SemanticTextualSimilarity',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        status: 'Under Review',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        submittedData: {
          similarityRating: 4,
          notes: 'Meaning and educational nuance fully preserved.',
        },
        reviewData: {
          decision: 'Approved',
          finalRating: 4,
          comment: 'Confirmed 4/4 semantic equivalence.',
        },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-05',
        projectId: 'proj-mundari-conv',
        datasetId: 'ds-conv-mundari',
        recordId: 'rec-conv-01',
        annotationType: 'ConversationTranslationEditing',
        sourceLanguage: 'Mundari',
        targetLanguage: 'English',
        status: 'Pending',
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-06',
        projectId: 'proj-kokborok-asr',
        datasetId: 'ds-speech-kokborok',
        recordId: 'rec-speech-01',
        annotationType: 'AcousticNormalisedTranscription',
        sourceLanguage: 'Kokborok',
        status: 'Assigned',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-07',
        projectId: 'proj-gondi-sent-plain',
        datasetId: 'ds-sentence-gondi',
        recordId: 'rec-sent-03',
        annotationType: 'ContextualSentenceVerification',
        sourceLanguage: 'Gondi',
        status: 'Revision Required',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        draftData: {
          correctedText: 'गांव ना दवाखाना ते जच्चा-बच्चा जांच हर मंगलवार के होयंता।',
          qualityStatus: 'Clean',
        },
        reviewData: {
          decision: 'Revision Required',
          comment: 'Please standardize hyphenation in जच्चा-बच्चा and confirm weekday spelling.',
        },
        revisionCount: 1,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-08',
        projectId: 'proj-gondi-sent-plain',
        datasetId: 'ds-sentence-gondi',
        recordId: 'rec-sent-01',
        annotationType: 'ContextualSentenceVerification',
        sourceLanguage: 'Gondi',
        status: 'Assigned',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-09',
        projectId: 'proj-santali-trans',
        datasetId: 'ds-transpair-santali',
        recordId: 'rec-tp-03',
        annotationType: 'ContextualTranslationEditing',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        status: 'In Progress',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        draftData: {
          outputText: 'सभी किसान जैविक खाद का उपयोग करने के लिए प्रशिक्षण ले रहे हैं।',
          replacedMachineTranslation: true,
        },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-10',
        projectId: 'proj-santali-sts',
        datasetId: 'ds-transpair-santali',
        recordId: 'rec-tp-01',
        annotationType: 'SemanticTextualSimilarity',
        sourceLanguage: 'Santali',
        targetLanguage: 'Hindi',
        status: 'Assigned',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-11',
        projectId: 'proj-garo-conv-verify',
        datasetId: 'ds-conv-mundari',
        recordId: 'rec-conv-02',
        annotationType: 'ConversationVerification',
        sourceLanguage: 'Garo',
        targetLanguage: 'English',
        status: 'Submitted',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        submittedData: {
          conversationQualityStatus: 'Clean',
          reviewerComments: 'Both speaker turns match Nokrek eco-tourism terminology.',
        },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-12',
        projectId: 'proj-gondi-single-asr',
        datasetId: 'ds-speech-kokborok',
        recordId: 'rec-speech-02',
        annotationType: 'SingleSpeakerAudioTranscription',
        sourceLanguage: 'Gondi',
        status: 'Assigned',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-13',
        projectId: 'proj-kokborok-seg',
        datasetId: 'ds-speech-kokborok',
        recordId: 'rec-speech-01',
        annotationType: 'AudioSegmentation',
        sourceLanguage: 'Kokborok',
        status: 'In Progress',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'task-14',
        projectId: 'proj-kokborok-asr-edit',
        datasetId: 'ds-speech-kokborok',
        recordId: 'rec-speech-01',
        annotationType: 'AudioTranscriptionEditing',
        sourceLanguage: 'Kokborok',
        status: 'Submitted',
        assignedTo: adminUid,
        reviewerId: adminUid,
        supercheckerId: adminUid,
        submittedData: {
          audioUrl: '/samples/kokborok_field_sample.wav',
          segments: [
            {
              id: 'seg-1',
              startTime: 0.4,
              endTime: 5.8,
              speaker: 'Speaker 1',
              transcript: 'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
            },
            {
              id: 'seg-2',
              startTime: 6.1,
              endTime: 11.8,
              speaker: 'Speaker 2',
              transcript: 'Nwng bahaikhe o rwchapmung swrwngkha?',
            },
          ],
        },
        revisionCount: 0,
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const t of tasks) {
      await ensureDoc('tasks', t.id, {
        ...t,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 9. Sample Annotations History
    const annotations = [
      {
        id: 'ann-seed-01',
        taskId: 'task-02',
        projectId: 'proj-gondi-verify',
        recordId: 'rec-sent-02',
        annotationType: 'ContextualSentenceVerificationDomain',
        authorId: adminUid,
        authorName: adminName,
        version: 1,
        payload: {
          correctedText: 'गोंडवाना ना पारंपरिक पेन-करसाड़ उत्सव ते सबू सगा समाज एकठ्ठा आंतोर।',
          qualityStatus: 'Clean',
          domain: 'Art and Culture',
        },
        status: 'Approved',
        isShared: true,
      },
      {
        id: 'ann-seed-02',
        taskId: 'task-03',
        projectId: 'proj-santali-trans',
        recordId: 'rec-tp-01',
        annotationType: 'ContextualTranslationEditing',
        authorId: adminUid,
        authorName: adminName,
        version: 1,
        payload: {
          outputText: 'गाँव के लोगों के लिए स्वच्छ पेयजल पीना अत्यंत आवश्यक है।',
          replacedMachineTranslation: true,
        },
        status: 'Submitted',
        isShared: true,
      },
      {
        id: 'ann-seed-03',
        taskId: 'task-07',
        projectId: 'proj-gondi-sent-plain',
        recordId: 'rec-sent-03',
        annotationType: 'ContextualSentenceVerification',
        authorId: adminUid,
        authorName: adminName,
        version: 1,
        payload: {
          correctedText: 'गांव ना दवाखाना ते जच्चा बच्चा जांच हर मंगलवार के होयंता।',
          qualityStatus: 'Clean',
        },
        status: 'Revision Required',
        isShared: true,
      },
    ];

    for (const a of annotations) {
      await ensureDoc('annotations', a.id, {
        ...a,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 10. Sample Reviews & Superchecks
    await ensureDoc('reviews', 'rev-seed-01', {
      id: 'rev-seed-01',
      taskId: 'task-04',
      projectId: 'proj-santali-sts',
      reviewerId: adminUid,
      reviewerName: adminName,
      decision: 'Approved',
      comment: 'Confirmed 4/4 semantic equivalence between Santali source and Hindi translation.',
      finalRating: 4,
      isShared: true,
      createdAt: serverTimestamp(),
    });

    await ensureDoc('reviews', 'rev-seed-02', {
      id: 'rev-seed-02',
      taskId: 'task-07',
      projectId: 'proj-gondi-sent-plain',
      reviewerId: adminUid,
      reviewerName: adminName,
      decision: 'Revision Required',
      comment: 'Please standardize hyphenation in जच्चा-बच्चा and confirm weekday spelling.',
      finalRating: 3,
      isShared: true,
      createdAt: serverTimestamp(),
    });

    await ensureDoc('superchecks', 'sup-seed-01', {
      id: 'sup-seed-01',
      taskId: 'task-02',
      projectId: 'proj-gondi-verify',
      supercheckerId: adminUid,
      supercheckerName: adminName,
      decision: 'Approved',
      comment: 'Final audit complete. Ready for gold-standard Gondi release.',
      isShared: true,
      createdAt: serverTimestamp(),
    });

    // 11. Sample Processing Jobs across Adivaani Tools
    const sampleJobs = [
      {
        id: 'job-seed-01',
        toolType: 'text-to-text',
        userId: adminUid,
        sourceLanguage: 'Santali',
        targetLanguage: 'English',
        status: 'Completed',
        inputSummary: 'ᱟᱛᱳ ᱨᱮᱱ ᱦᱚᱲ ᱠᱚ ᱞᱟᱹᱜᱤᱫ ᱥᱟᱯᱷᱟ ᱫᱟᱜ ᱧᱩ ᱟᱹᱰᱤ ᱞᱟᱹᱠᱛᱤ ᱠᱟᱱᱟ᱾',
        outputSummary: 'Clean drinking water is essential for the people of the village.',
        resultPayload: { modelUsed: 'gemini-4-hydrogen' },
      },
      {
        id: 'job-seed-02',
        toolType: 'text-to-text',
        userId: adminUid,
        sourceLanguage: 'Gondi',
        targetLanguage: 'Hindi',
        status: 'Completed',
        inputSummary: 'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर।',
        outputSummary: 'हमारे गाँव में कोदो-कुटकी (मिलेट) की खेती बड़े स्तर पर की जाती है।',
        resultPayload: { modelUsed: 'gemini-4-hydrogen' },
      },
      {
        id: 'job-seed-03',
        toolType: 'ocr',
        userId: adminUid,
        sourceLanguage: 'Hindi',
        status: 'Completed',
        inputSummary: 'sample_ocr_document.jpg',
        outputSummary:
          'वन संरक्षण और ग्रामीण कृषि: एक सतत भविष्य — Forests form the cornerstone of our environment.',
        resultPayload: { ocrType: 'Printed', pageCount: 1 },
      },
      {
        id: 'job-seed-04',
        toolType: 'speech-to-text',
        userId: adminUid,
        sourceLanguage: 'Kokborok',
        targetLanguage: 'English',
        status: 'Completed',
        inputSummary: 'kokborok_field_sample.wav',
        outputSummary: 'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
      },
      {
        id: 'job-seed-05',
        toolType: 'video-subtitle',
        userId: adminUid,
        sourceLanguage: 'Hindi',
        targetLanguage: 'English',
        status: 'Completed',
        inputSummary: 'tribal_seed_conservation_brief.mp4',
        outputSummary: '4 synchronized subtitle cues exported to SRT/VTT',
      },
    ];

    for (const j of sampleJobs) {
      await ensureDoc('processing_jobs', j.id, {
        ...j,
        createdAt: serverTimestamp(),
      });
    }

    // 12. Sample File Registry Entries
    const sampleFiles = [
      {
        id: 'file-seed-ocr-01',
        fileName: 'sample_ocr_document.jpg',
        originalName: 'sample_ocr_document_bilingual.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 248320,
        category: 'image',
        storageKey: 'sample_ocr_document_1795231246937.jpg',
        downloadUrl: '/samples/sample_ocr_document.jpg',
        datasetId: 'ds-ocr-forest-archives',
        uploadedBy: adminUid,
        isShared: true,
      },
      {
        id: 'file-seed-audio-01',
        fileName: 'kokborok_field_sample.wav',
        originalName: 'kokborok_field_sample.wav',
        mimeType: 'audio/wav',
        sizeBytes: 390444,
        category: 'audio',
        storageKey: 'kokborok_field_sample.wav',
        downloadUrl: '/samples/kokborok_field_sample.wav',
        datasetId: 'ds-speech-kokborok',
        uploadedBy: adminUid,
        isShared: true,
      },
      {
        id: 'file-seed-audio-02',
        fileName: 'gondi_folk_sample.wav',
        originalName: 'gondi_folk_sample.wav',
        mimeType: 'audio/wav',
        sizeBytes: 320044,
        category: 'audio',
        storageKey: 'gondi_folk_sample.wav',
        downloadUrl: '/samples/gondi_folk_sample.wav',
        datasetId: 'ds-speech-kokborok',
        uploadedBy: adminUid,
        isShared: true,
      },
    ];

    for (const f of sampleFiles) {
      await ensureDoc('files', f.id, {
        ...f,
        createdAt: serverTimestamp(),
      });
    }

    // 13. Sample Audit Logs
    const audits = [
      {
        id: 'audit-seed-01',
        actorId: adminUid,
        actorName: adminName,
        actorRole: 'Administrator',
        action: 'Published 10 Shoonya Annotation Projects',
        entityType: 'project',
        entityId: 'proj-gondi-verify',
        details: 'Initialized Gondi, Santali, Mundari, Garo, and Kokborok pipelines',
      },
      {
        id: 'audit-seed-02',
        actorId: adminUid,
        actorName: adminName,
        actorRole: 'Superchecker',
        action: 'Supercheck Approved',
        entityType: 'task',
        entityId: 'task-02',
        details: 'Gondi cultural corpus sentence finalized',
      },
      {
        id: 'audit-seed-03',
        actorId: adminUid,
        actorName: adminName,
        actorRole: 'Reviewer',
        action: 'Reviewer Approved (4/4)',
        entityType: 'task',
        entityId: 'task-04',
        details: 'Santali-Hindi STS pair promoted to Supercheck queue',
      },
      {
        id: 'audit-seed-04',
        actorId: adminUid,
        actorName: adminName,
        actorRole: 'Reviewer',
        action: 'Reviewer Revision Required',
        entityType: 'task',
        entityId: 'task-07',
        details: 'Requested hyphenation normalization in Gondi bulletin',
      },
    ];

    for (const log of audits) {
      await ensureDoc('audit_logs', log.id, {
        ...log,
        createdAt: serverTimestamp(),
      });
    }

    // 14. Notifications
    const notifs = [
      {
        id: 'notif-welcome',
        userId: adminUid,
        title: 'Demo Corpus Ready',
        message:
          '11 languages, 6 datasets, 10 annotation workbenches, and 14 realistic tasks are populated.',
        category: 'system',
        read: false,
        linkPath: '/dashboard',
      },
      {
        id: 'notif-review-ready',
        userId: adminUid,
        title: '3 Tasks Ready for Review',
        message: 'Santali translation, Garo dialogue check, and Kokborok ASR await reviewer inspection.',
        category: 'review',
        read: false,
        linkPath: '/reviews',
      },
      {
        id: 'notif-supercheck-ready',
        userId: adminUid,
        title: '1 Task Ready for Supercheck',
        message: 'Task task-04 (Santali–Hindi Similarity) passed review and awaits final approval.',
        category: 'supercheck',
        read: false,
        linkPath: '/supercheck',
      },
    ];

    for (const n of notifs) {
      await ensureDoc('notifications', n.id, {
        ...n,
        createdAt: serverTimestamp(),
      });
    }

    // 15. Initial Dataset Version Snapshots
    const datasetVersions = [
      {
        id: 'ver-ds-sentence-gondi-1',
        datasetId: 'ds-sentence-gondi',
        versionNumber: 1,
        summary: 'Initial verified Gondi health & forest corpus snapshot (3 sentences).',
        recordCount: 3,
        actorId: adminUid,
        actorName: adminName,
        isShared: true,
      },
      {
        id: 'ver-ds-transpair-santali-1',
        datasetId: 'ds-transpair-santali',
        versionNumber: 1,
        summary: 'Baseline Santali–Hindi parallel pairs from district outreach circulars.',
        recordCount: 3,
        actorId: adminUid,
        actorName: adminName,
        isShared: true,
      },
      {
        id: 'ver-ds-speech-kokborok-1',
        datasetId: 'ds-speech-kokborok',
        versionNumber: 1,
        summary: 'Seeded Kokborok and Gondi field audio recordings with initial speaker turns.',
        recordCount: 2,
        actorId: adminUid,
        actorName: adminName,
        isShared: true,
      },
    ];

    for (const dv of datasetVersions) {
      await ensureDoc('dataset_versions', dv.id, {
        ...dv,
        createdAt: serverTimestamp(),
      });
    }

    // 16. Tribal Language Dictionary Entries
    const dictEntries = [
      {
        id: 'dict-seed-01',
        word: 'ᱥᱟᱹᱜᱩᱱ (Sagun)',
        language: 'Santali',
        targetLanguage: 'English',
        partOfSpeech: 'Noun / Greeting',
        meaning: 'Auspiciousness, blessing, or respectful morning welcome in Santali.',
        translation: 'Auspicious / Welcome (शुभ / स्वागत)',
        exampleSentence: 'ᱥᱟᱹᱜᱩᱱ ᱥᱮᱛᱟᱜ! (Sagun setak!) — Good morning!',
        domain: 'Culture',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-02',
        word: 'बिर / ᱵᱤᱨ (Bir)',
        language: 'Santali',
        targetLanguage: 'Hindi',
        partOfSpeech: 'Noun',
        meaning: 'Dense forest, sacred woodland, or community forest reserve.',
        translation: 'जंगल / वन (Forest)',
        exampleSentence: 'ᱵᱤᱨ ᱟᱨ ᱫᱟᱜ ᱥᱟᱧᱪᱟᱣ ᱫᱚ ᱟᱵᱚᱣᱟᱜ ᱫᱟᱹᱭᱛᱚ ᱠᱟᱱᱟ᱾',
        domain: 'Agriculture',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-03',
        word: 'कोया पुनेम (Koya Punem)',
        language: 'Gondi',
        targetLanguage: 'English',
        partOfSpeech: 'Noun Phrase',
        meaning: 'Traditional ethical, ecological, and spiritual code of the Gond community.',
        translation: 'Way of the Gond people / Ancestral harmony with nature',
        exampleSentence: 'मावा नाटे तगा कोया पुनेम रच्छा कियना मन्ताल।',
        domain: 'Art and Culture',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-04',
        word: 'नाटे (Nate)',
        language: 'Gondi',
        targetLanguage: 'Hindi',
        partOfSpeech: 'Noun',
        meaning: 'Village settlement or ancestral hamlet.',
        translation: 'गाँव (Village)',
        exampleSentence: 'मावा नाटेते कोदो कुटकी ना खेती बड़का स्तर ते कियंतोर।',
        domain: 'General',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-05',
        word: 'हातु (Hatu)',
        language: 'Mundari',
        targetLanguage: 'English',
        partOfSpeech: 'Noun',
        meaning: 'Traditional Mundari village community and council jurisdiction.',
        translation: 'Village / Settlement (गाँव)',
        exampleSentence: 'ने हातु रे दारू रोपा रेयाः बुगिन कामी होबाओ ताना।',
        domain: 'General',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-06',
        word: 'Kwbangma',
        language: 'Kokborok',
        targetLanguage: 'English',
        partOfSpeech: 'Adjective / Adverb',
        meaning: 'Many, abundant, or plentiful; widely used across Tripura Kokborok speech.',
        translation: 'Many / Abundant (बहुत सारा)',
        exampleSentence: 'Chini kami-o Garia puja kwbangma rangchak bai khwlaijak-o.',
        domain: 'Culture',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-07',
        word: 'निशाल (Nishal)',
        language: 'Bhili',
        targetLanguage: 'Hindi',
        partOfSpeech: 'Noun',
        meaning: 'Primary or community school where children gather to learn.',
        translation: 'विद्यालय / स्कूल (School)',
        exampleSentence: 'गाम नी निशाल मा छोरा छोरी ने स्थानीय बोली मा पण सिखाडवू जोइए।',
        domain: 'Education',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'dict-seed-08',
        word: 'Bolgrim',
        language: 'Garo',
        targetLanguage: 'English',
        partOfSpeech: 'Noun',
        meaning: 'Deep forest or sacred grove managed under Garo Hills customary law.',
        translation: 'Forest reserve / Sacred woodland',
        exampleSentence: 'Rebagipa manderangna chinga bolgrimni niamrangko skang agana.',
        domain: 'Geography',
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const d of dictEntries) {
      await ensureDoc('dictionary_entries', d.id, {
        ...d,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 17. Community Learning Primers & Cultural Preservation Archive
    const languageResources = [
      {
        id: 'res-seed-01',
        title: 'Ol Chiki Alphabet & Everyday Santali Greetings',
        category: 'primer',
        language: 'Santali',
        script: 'Ol Chiki',
        content:
          'Ol Chiki (ᱚᱞ ᱪᱤᱠᱤ), devised by Pandit Raghunath Murmu in 1925, has 30 letters representing the six core vowels and 24 consonants of Santali.\n\nEssential Phrases:\n• ᱡᱚᱦᱟᱨ (Johar) — Respectful greeting\n• ᱥᱟᱹᱜᱩᱱ ᱥᱮᱛᱟᱜ (Sagun setak) — Good morning\n• ᱟᱢᱟᱜ ᱧᱩᱛᱩᱢ ᱪᱮᱫ? (Amak nyutum ched?) — What is your name?',
        translation:
          'Beginner bilingual primer covering Ol Chiki phonetics and everyday village greetings.',
        authorName: 'Sukhmati Munda',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'res-seed-02',
        title: 'Gondi Millet Harvest Song (Kodo-Kutki Geet)',
        category: 'song',
        language: 'Gondi',
        script: 'Devanagari / Gunjala Gondi',
        content:
          'मावा नाटेते कोदो कुटकी, हरा भरा खेत लहराए।\nसबू सगा भाई मिलिसी, धरती माता के गोहार लगाए॥\nबीज सहेजी राखी लेवा, आवे वाला पीढ़ी बर बचाए॥',
        translation:
          'In our village, the kodo and kutki millet fields sway green and vibrant. Gathering together, all kin offer gratitude to Mother Earth and pledge to safeguard heirloom seeds for coming generations.',
        authorName: 'Raju Mandavi',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'res-seed-03',
        title: 'Mundari Proverb on Collective Forest Stewardship',
        category: 'proverb',
        language: 'Mundari',
        script: 'Devanagari / Mundari Bani',
        content: 'दारू बानरे, जीवन बानोःआ — अतोरे सिंगी दारू जगर तना।',
        translation:
          'Where there are no trees, life cannot flourish — the village breathes through the canopy of its sal groves.',
        authorName: 'Sukhmati Munda',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'res-seed-04',
        title: 'Garia Festival Oral Tradition of Tripura',
        category: 'folklore',
        language: 'Kokborok',
        script: 'Latin / Bengali',
        content:
          'During Garia Puja in the month of Baisakh, households plant a symbolic bamboo pole adorned with cotton thread and flowers, thanking Baba Garia for healthy livestock, rich jhum harvests, and community peace.',
        translation:
          'Bilingual archival record collected alongside Kokborok multi-speaker field audio recordings.',
        mediaUrl: '/samples/kokborok_field_sample.wav',
        authorName: 'Field Documentation Unit',
        ownerId: adminUid,
        isShared: true,
      },
      {
        id: 'res-seed-05',
        title: 'Gunjala Gondi Script & Vowel Harmonies Guide',
        category: 'grammar',
        language: 'Gondi',
        script: 'Gunjala Gondi',
        content:
          'Gondi exhibits rich agglutinative verb morphology marking person, number, and inclusive vs. exclusive plural ("mavat" vs "aplo"). Preserving dialectal distinction between Northern/Madhya Pradesh Gondi and Telangana Gunjala traditions improves MT and ASR alignment.',
        translation:
          'Linguistic morphology reference for translators and Shoonya annotation teams.',
        authorName: 'Dr. Ananya Verma',
        ownerId: adminUid,
        isShared: true,
      },
    ];

    for (const r of languageResources) {
      await ensureDoc('language_resources', r.id, {
        ...r,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const promise = run().finally(() => {
    seedingPromise = null;
  });
  seedingPromise = promise;
  return promise;
}
