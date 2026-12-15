# Adivaani Shoonya — Tribal Language Processing & Data Annotation Platform

An integrated, production-ready web platform combining **Adivaani**'s public Indian tribal and regional language-processing tools with **AI4Bharat Shoonya**'s multi-stage dataset management, annotation, review, supercheck, and corpus export workflows.

---

## 1. Architecture Overview

- **Frontend**: React 19 + TypeScript + React Router v7 + Tailwind CSS v4 + Recharts + Lucide icons (`src/`).
- **Backend Server (`server.ts`)**: Express + Vite middleware (development) / static bundle server (production) on port `3000`.
  - Verifies Firebase ID tokens on all protected endpoints via `firebase-admin/auth` (`verifyIdToken`).
  - Handles multipart uploads (`multer`) with configurable size validation (`ocrMaxSizeMb`, `videoMaxSizeMb`) and path-confined local disk storage (`server/services/storageService.ts`, pluggable `StorageProvider` interface for future S3/MinIO adapters).
  - Executes all Gemini AI operations exclusively server-side (`server/services/aiService.ts`) using `process.env.GEMINI_API_KEY`.
- **Database & Authentication**: Firebase Authentication (Google Sign-In) + Cloud Firestore (`firebase-applet-config.json`), hardened by `firestore.rules` and schema-documented in `firebase-blueprint.json`.

---

## 2. Persistence Schema (22 Firestore Collections)

| Collection | Purpose |
| :--- | :--- |
| `users` | Private user profiles (`uid`, `email`, `displayName`, `role`, `preferredLanguage`, `active`, `organizationId`). |
| `user_directory` | Non-PII directory (`uid`, `displayName`, `role`, `active`) for task assignment dropdowns. |
| `organizations` | Top-level institutional entities. |
| `workspaces` | Organizational sub-workspaces grouping projects. |
| `languages` | Tribal & regional language registry (ISO 639-3, native script, Translation/ASR/TTS/OCR flags). |
| `datasets` | Typed Shoonya datasets (`SentenceText`, `TranslationPair`, `OCRDocument`, `BlockText`, `Conversation`, `SpeechConversation`). |
| `dataset_records` | Structured source items, domain/quality tags, audio URLs, and conversation payloads. |
| `dataset_versions` | Snapshot history recording dataset edits, imports, and record count milestones. |
| `projects` | Annotation projects binding datasets, annotation modules, team assignments, and publication state. |
| `tasks` | Task lifecycle (`Pending` → `Assigned` → `In Progress` → `Submitted` → `Under Review` → `Revision Required` / `Approved` / `Rejected`). |
| `annotations` | Versioned annotator submissions and drafts linked to `tasks`. |
| `reviews` | Immutable reviewer decisions, comments, and verified STS ratings (`0–4`). |
| `superchecks` | Immutable superchecker final verification locks. |
| `processing_jobs` | History of Adivaani tool runs (`text-to-text`, `ocr`, `speech-to-text`, `speech-to-speech`, `text-to-speech`, `video-subtitle`, `transliteration`). |
| `files` | Metadata for uploaded images, PDFs, ZIP archives, audio recordings, TTS WAV outputs, and videos. |
| `notifications` | User-scoped alerts for task assignments, review feedback, and system updates. |
| `audit_logs` | Immutable action trail across projects, datasets, tasks, users, and settings. |
| `settings` | Platform-wide configuration (`ocrMaxSizeMb`, `videoMaxSizeMb`, `maxTranslationChars`, editable `domainOptions`). |
| `dictionary_entries` | Shared multilingual tribal lexicon with parts of speech, definitions, translations, and examples. |
| `saved_phrases` | User-scoped personal phrasebook saved from Translation, Dictionary, Learn, and Jago AI. |
| `language_resources` | Curated language primers, grammar guides, oral folklore, songs, and proverbs for Learn & Preserve. |
| `jago_messages` | Per-user conversational history with Jago AI Assistant across sessions and tribal languages. |

---

## 3. REST API Endpoints (`server.ts`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness health check |
| `GET` | `/api/docs` | Public | Machine-readable endpoint directory |
| `POST` | `/api/files/upload` | Bearer Token | Upload image, PDF, ZIP, audio, or video asset |
| `GET` | `/api/files/:storageKey` | Public | Stream/download stored asset with byte-range support |
| `DELETE` | `/api/files/:storageKey` | Bearer Token | Remove stored asset from storage provider |
| `POST` | `/api/ai/translate` | Bearer Token | Text-to-Text translation (`gemini-4-hydrogen`) |
| `POST` | `/api/ai/transliterate` | Bearer Token | Cross-script transliteration (`gemini-4-hydrogen`) |
| `POST` | `/api/ai/ocr` | Bearer Token | Multilingual OCR extraction (`gemini-4-hydrogen`) |
| `POST` | `/api/ai/stt` | Bearer Token | Speech-to-Text transcription & optional translation (`gemini-3.5-transcribe`) |
| `POST` | `/api/ai/tts` | Bearer Token | Text-to-Speech 24kHz WAV synthesis (`gemini-3.8-flash-lite-tts`) |
| `POST` | `/api/ai/s2s` | Bearer Token | End-to-end Speech-to-Speech translation pipeline |
| `POST` | `/api/ai/video-subtitles` | Bearer Token | Video speech recognition & timestamped cue generation |
| `POST` | `/api/ai/jago-chat` | Bearer Token | Multi-turn Jago AI Assistant conversational endpoint (`gemini-4-hydrogen`) |

---

## 4. Environment Variables & Local Setup

1. Configure `.env` based on `.env.example`:
   - `GEMINI_API_KEY`: Required server-side Gemini API key.
   - `APP_URL`: Public URL of the running application.
2. Install dependencies & start development server:
   ```bash
   npm install
   npm run dev
   ```
3. Build and run in production mode:
   ```bash
   npm run build
   npm start
   ```
4. **Authentication & Bootstrap Admin**:
   Sign in on the login screen via Google OAuth (Firebase Authentication or Supabase Auth). Seeded sample data (11 tribal & regional languages including Gondi, Santali, Mundari, Bhili, Bettakuruba, Garo, Kokborok, Koya, Kui, Hindi, and English; 6 datasets; 4 projects; 6 tasks) initializes automatically on first Administrator sign-in.

5. **Supabase Setup & Migration (`supabase/`)**:
   The repository includes `supabase/config.toml` and `supabase/migrations/202612150001_initial_schema.sql` (22 PostgreSQL tables, RLS policies for all 4 roles, auth sync triggers, and the `adivaani-media` Storage bucket):
   ```bash
   supabase login
   supabase link --project-ref mwgxbkzxxoppriwiernu
   supabase db push
   ```
   Configure `VITE_DATA_BACKEND="supabase"`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in your deployment secrets to activate Supabase Auth, PostgreSQL, and Storage.

---

## 5. Implemented Features & External Weight Integration Notes

- **Adivaani Language Tools (8 Full-Stack Modules) & Community Hub**:
  - Text-to-Text Translation & Cross-Script Transliteration (character counter, swap, copy, save phrasebook, download, history)
  - OCR Extraction (Printed, Handwritten, Scenic Text, Dense Text; PNG/JPG/WEBP/PDF upload + sample bilingual test sheet)
  - Speech-to-Text & Speech-to-Speech (browser microphone recording + file upload + transcription + target speech WAV synthesis)
  - Text-to-Speech (multi-speaker voice selection + speaking style instructions + WAV waveform playback)
  - Video Subtitle Studio (MP4/WebM/MOV upload, synced video overlay preview, inline cue editing, `.srt` and `.vtt` export)
  - Multilingual Tribal Dictionary (word search, POS & language filters, TTS pronunciation, CSV export, phrasebook saving)
  - Jago AI Assistant (conversational multilingual assistant with persistent Firestore session history)
  - Community & Preservation Hub (`Learn Languages`, `Explore Languages`, `Preserve Archive` with audio playback, `Media Gallery`, and `Saved Phrases`)
- **Shoonya Data Management & 10 Annotation Workbenches**:
  - All 6 Dataset schemas with manual record creation/editing, dataset metadata editing, version snapshots, JSON/CSV/TXT bulk import, and JSON/CSV export
  - All 10 Workbenches: Sentence Verification, Sentence Verification & Domain Classification (27 editable domains), Translation Editing, Semantic Textual Similarity (`0–4` integer scale), Conversation Translation, Conversation Verification (`Clean` / `Corrupt`), Single Speaker Audio Transcription, Audio Segmentation, Audio Transcription Editing, and Acoustic Normalised Transcription (paired verbatim + orthographic views with interactive Web Audio waveform canvas)
  - Project Management (create, edit, publish, archive, generate tasks), Task Pool & Assignment, Review Management, Supercheck Verification, User/Org/Workspace RBAC, Language Registry, Multi-Axis Reports & CSV/Excel Export, File Management, Audit Logs, and Settings.
- **External Model Weights Note**:
  - Currently all live inference runs through the server-side Gemini AI adapters in `server/services/aiService.ts`. If you later deploy self-hosted AI4Bharat open-source model weights (`IndicTrans2`, `IndicConformer`/`IndicASR`, `IndicXlit`, `IndicParler-TTS`) or external S3/MinIO object storage, swap the function implementations inside `server/services/aiService.ts` and `server/services/storageService.ts` without modifying frontend workflows.
