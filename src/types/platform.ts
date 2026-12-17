export type UserRole = 'Administrator' | 'Annotator' | 'Reviewer' | 'Superchecker';

export type DatasetType =
  | 'SentenceText'
  | 'TranslationPair'
  | 'OCRDocument'
  | 'BlockText'
  | 'Conversation'
  | 'SpeechConversation';

export type AnnotationType =
  | 'ContextualSentenceVerification'
  | 'ContextualSentenceVerificationDomain'
  | 'ContextualTranslationEditing'
  | 'SemanticTextualSimilarity'
  | 'ConversationTranslationEditing'
  | 'ConversationVerification'
  | 'SingleSpeakerAudioTranscription'
  | 'AudioSegmentation'
  | 'AudioTranscriptionEditing'
  | 'AcousticNormalisedTranscription';

export type QualityStatus =
  | 'Unchecked'
  | 'Clean'
  | 'Profane'
  | 'Difficult vocabulary'
  | 'Ambiguous sentence'
  | 'Context incomplete'
  | 'Corrupt';

export type TaskStatus =
  | 'Pending'
  | 'Assigned'
  | 'In Progress'
  | 'Submitted'
  | 'Under Review'
  | 'Revision Required'
  | 'Approved'
  | 'Rejected';

export type ProjectStatus = 'Draft' | 'Published' | 'Archived';

export type OcrType = 'Scenic Text' | 'Dense Text' | 'Printed' | 'Handwritten';

export interface PlatformUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organizationId?: string;
  preferredLanguage?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  updatedAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Workspace {
  id: string;
  name: string;
  organizationId: string;
  description?: string;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LanguageEntry {
  id: string;
  englishName: string;
  nativeName: string;
  isoCode: string;
  script: string;
  supportsTranslation: boolean;
  supportsAsr: boolean;
  supportsTts: boolean;
  supportsOcr: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Dataset {
  id: string;
  name: string;
  datasetType: DatasetType;
  language: string;
  targetLanguage?: string;
  description?: string;
  recordCount: number;
  workspaceId?: string;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AudioSegment {
  id: string;
  startTime: number;
  endTime: number;
  speaker?: string;
  transcript?: string;
  verbatimTranscript?: string;
  normalizedTranscript?: string;
}

export interface ConversationMessage {
  id: string;
  speakerId: string;
  speakerName: string;
  text: string;
  translatedText?: string;
  timestamp?: string;
}

export interface DatasetRecord {
  id: string;
  datasetId: string;
  datasetType: DatasetType;
  language: string;
  targetLanguage?: string;
  domain?: string;
  qualityStatus?: string;
  payload: Record<string, unknown>;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Project {
  id: string;
  title: string;
  description?: string;
  workspaceId: string;
  datasetId: string;
  annotationType: AnnotationType;
  sourceLanguage: string;
  targetLanguage?: string;
  taskCount: number;
  status: ProjectStatus;
  annotatorIds?: string[];
  reviewerIds?: string[];
  supercheckerIds?: string[];
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Task {
  id: string;
  projectId: string;
  datasetId: string;
  recordId: string;
  annotationType: AnnotationType;
  sourceLanguage: string;
  targetLanguage?: string;
  status: TaskStatus;
  assignedTo?: string;
  reviewerId?: string;
  supercheckerId?: string;
  draftData?: Record<string, unknown>;
  submittedData?: Record<string, unknown>;
  reviewData?: Record<string, unknown>;
  supercheckData?: Record<string, unknown>;
  revisionCount: number;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnotationEntry {
  id: string;
  taskId: string;
  projectId: string;
  recordId: string;
  annotationType: AnnotationType;
  authorId: string;
  authorName?: string;
  version: number;
  payload: Record<string, unknown>;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Revision Required';
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewEntry {
  id: string;
  taskId: string;
  projectId: string;
  annotationId?: string;
  reviewerId: string;
  reviewerName?: string;
  decision: 'Approved' | 'Rejected' | 'Revision Required';
  comment?: string;
  finalRating?: number;
  isShared: boolean;
  createdAt?: unknown;
}

export interface SupercheckEntry {
  id: string;
  taskId: string;
  projectId: string;
  supercheckerId: string;
  supercheckerName?: string;
  decision: 'Approved' | 'Rejected';
  comment?: string;
  isShared: boolean;
  createdAt?: unknown;
}

export interface ProcessingJob {
  id: string;
  toolType:
    | 'text-to-text'
    | 'ocr'
    | 'speech-to-text'
    | 'speech-to-speech'
    | 'text-to-speech'
    | 'video-subtitle'
    | 'transliteration';
  userId: string;
  sourceLanguage: string;
  targetLanguage?: string;
  status: 'Completed' | 'Failed';
  inputSummary?: string;
  outputSummary?: string;
  resultPayload?: Record<string, unknown>;
  fileId?: string;
  errorMessage?: string;
  createdAt?: unknown;
}

export interface FileMetadata {
  id: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: 'image' | 'pdf' | 'zip' | 'audio' | 'video' | 'other';
  storageKey: string;
  downloadUrl: string;
  datasetId?: string;
  uploadedBy: string;
  isShared: boolean;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  category?: string;
  read: boolean;
  linkPath?: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName?: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: string;
  createdAt?: unknown;
}

export interface PlatformSettings {
  id: string;
  ocrMaxSizeMb: number;
  videoMaxSizeMb: number;
  maxTranslationChars: number;
  domainOptions: string[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface DictionaryEntry {
  id: string;
  word: string;
  language: string;
  targetLanguage?: string;
  partOfSpeech: string;
  meaning: string;
  translation?: string;
  exampleSentence?: string;
  domain?: string;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedPhrase {
  id: string;
  userId: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  category?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ResourceCategory = 'primer' | 'folklore' | 'song' | 'proverb' | 'grammar' | 'other';

export interface LanguageResource {
  id: string;
  title: string;
  category: ResourceCategory;
  language: string;
  script?: string;
  content: string;
  translation?: string;
  mediaUrl?: string;
  authorName?: string;
  ownerId: string;
  isShared: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JagoMessage {
  id: string;
  sessionId: string;
  userId: string;
  language: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: unknown;
}

export interface DatasetVersion {
  id: string;
  datasetId: string;
  versionNumber: number;
  summary: string;
  recordCount: number;
  actorId: string;
  actorName?: string;
  isShared: boolean;
  createdAt?: unknown;
}

export const ANNOTATION_TYPE_META: Record<
  AnnotationType,
  { label: string; route: string; datasetType: DatasetType; summary: string }
> = {
  ContextualSentenceVerification: {
    label: 'Sentence Verification',
    route: '/annotate/sentence-verification',
    datasetType: 'SentenceText',
    summary: 'Verify individual sentences for grammar, spelling, and quality status.',
  },
  ContextualSentenceVerificationDomain: {
    label: 'Sentence Verification & Domain Classification',
    route: '/annotate/sentence-verification-domain',
    datasetType: 'SentenceText',
    summary: 'Verify sentence quality and assign a Shoonya domain taxonomy label.',
  },
  ContextualTranslationEditing: {
    label: 'Translation Editing',
    route: '/annotate/translation-editing',
    datasetType: 'TranslationPair',
    summary: 'Review, post-edit, or replace machine-generated translations with context.',
  },
  SemanticTextualSimilarity: {
    label: 'Translation Similarity Rating',
    route: '/annotate/semantic-similarity',
    datasetType: 'TranslationPair',
    summary: 'Evaluate translation equivalence on an integer 0–4 semantic similarity scale.',
  },
  ConversationTranslationEditing: {
    label: 'Conversation Translation',
    route: '/annotate/conversation-translation',
    datasetType: 'Conversation',
    summary: 'Translate multi-speaker dialogue turns while preserving speaker IDs and order.',
  },
  ConversationVerification: {
    label: 'Conversation Verification',
    route: '/annotate/conversation-verification',
    datasetType: 'Conversation',
    summary: 'Verify multi-speaker dialogue context, language fidelity, and Clean/Corrupt state.',
  },
  SingleSpeakerAudioTranscription: {
    label: 'Single Speaker Audio Transcription',
    route: '/annotate/single-speaker-asr',
    datasetType: 'SpeechConversation',
    summary: 'Inspect waveform, mark speech segments with timestamps, and transcribe.',
  },
  AudioSegmentation: {
    label: 'Audio Segmentation',
    route: '/annotate/audio-segmentation',
    datasetType: 'SpeechConversation',
    summary: 'Divide multi-speaker audio into timestamped regions and assign speaker tags.',
  },
  AudioTranscriptionEditing: {
    label: 'Audio Transcription Editing',
    route: '/annotate/audio-transcription',
    datasetType: 'SpeechConversation',
    summary: 'Play pre-segmented speaker regions and transcribe preserving timestamps.',
  },
  AcousticNormalisedTranscription: {
    label: 'Acoustic Normalised Transcription',
    route: '/annotate/acoustic-normalised',
    datasetType: 'SpeechConversation',
    summary: 'Produce paired verbatim acoustic and normalized orthographic transcripts.',
  },
};

export const QUALITY_STATUSES: QualityStatus[] = [
  'Unchecked',
  'Clean',
  'Profane',
  'Difficult vocabulary',
  'Ambiguous sentence',
  'Context incomplete',
  'Corrupt',
];

export const DEFAULT_DOMAIN_OPTIONS: string[] = [
  'Business',
  'Culture',
  'General',
  'News',
  'Education',
  'Legal',
  'Government Press Release',
  'Healthcare',
  'Agriculture',
  'Automobile',
  'Tourism',
  'Financial',
  'Movies',
  'Subtitles',
  'Sports',
  'Technology',
  'Lifestyle',
  'Entertainment',
  'Parliamentary',
  'Art and Culture',
  'Economy',
  'History',
  'Philosophy',
  'Religion',
  'National Security and Defence',
  'Literature',
  'Geography',
];

export const DEFAULT_LANGUAGES: LanguageEntry[] = [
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
