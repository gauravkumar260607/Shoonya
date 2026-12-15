import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Layout } from './components/Layout.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { TextToTextPage } from './pages/tools/TextToTextPage.tsx';
import { OcrPage } from './pages/tools/OcrPage.tsx';
import { SpeechToTextPage } from './pages/tools/SpeechToTextPage.tsx';
import { SpeechToSpeechPage } from './pages/tools/SpeechToSpeechPage.tsx';
import { TextToSpeechPage } from './pages/tools/TextToSpeechPage.tsx';
import { VideoSubtitleStudioPage } from './pages/tools/VideoSubtitleStudioPage.tsx';
import { DictionaryPage } from './pages/tools/DictionaryPage.tsx';
import { JagoAssistantPage } from './pages/tools/JagoAssistantPage.tsx';
import { LearnPage } from './pages/LearnPage.tsx';
import { ExplorePage } from './pages/ExplorePage.tsx';
import { PreservePage } from './pages/PreservePage.tsx';
import { GalleryPage } from './pages/GalleryPage.tsx';
import { SavedPhrasesPage } from './pages/SavedPhrasesPage.tsx';
import {
  SentenceVerificationPage,
  SentenceVerificationDomainPage,
  TranslationEditingPage,
  SemanticSimilarityPage,
  ConversationTranslationPage,
  ConversationVerificationPage,
} from './pages/annotate/TextAnnotationWorkspaces.tsx';
import {
  SingleSpeakerAudioPage,
  AudioSegmentationPage,
  AudioTranscriptionEditingPage,
  AcousticNormalisedPage,
} from './pages/annotate/AudioAnnotationWorkspaces.tsx';
import { DatasetsPage } from './pages/DatasetsPage.tsx';
import { ProjectsPage } from './pages/ProjectsPage.tsx';
import { TasksPage } from './pages/TasksPage.tsx';
import { ReviewsPage } from './pages/ReviewsPage.tsx';
import { SupercheckPage } from './pages/SupercheckPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { LanguagesPage } from './pages/LanguagesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { FilesPage } from './pages/FilesPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const AppRoutes: React.FC = () => {
  const { firebaseUser, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
        <div className="w-8 h-8 rounded-full border-2 border-blue-700 border-t-transparent animate-spin" />
        <p className="text-xs font-medium">Initializing Adivaani Shoonya workspace...</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />

        {/* Adivaani Language Processing Tools */}
        <Route path="/tools/text-to-text" element={<TextToTextPage />} />
        <Route path="/tools/ocr" element={<OcrPage />} />
        <Route path="/tools/speech-to-text" element={<SpeechToTextPage />} />
        <Route path="/tools/speech-to-speech" element={<SpeechToSpeechPage />} />
        <Route path="/tools/text-to-speech" element={<TextToSpeechPage />} />
        <Route path="/tools/video-subtitle" element={<VideoSubtitleStudioPage />} />
        <Route path="/tools/dictionary" element={<DictionaryPage />} />
        <Route path="/tools/jago-assistant" element={<JagoAssistantPage />} />

        {/* Community, Learning & Preservation */}
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/preserve" element={<PreservePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/saved-phrases" element={<SavedPhrasesPage />} />

        {/* Shoonya 10 Annotation Modules */}
        <Route path="/annotate/sentence-verification" element={<SentenceVerificationPage />} />
        <Route path="/annotate/sentence-verification/:taskId" element={<SentenceVerificationPage />} />
        <Route path="/annotate/sentence-verification-domain" element={<SentenceVerificationDomainPage />} />
        <Route path="/annotate/sentence-verification-domain/:taskId" element={<SentenceVerificationDomainPage />} />
        <Route path="/annotate/translation-editing" element={<TranslationEditingPage />} />
        <Route path="/annotate/translation-editing/:taskId" element={<TranslationEditingPage />} />
        <Route path="/annotate/semantic-similarity" element={<SemanticSimilarityPage />} />
        <Route path="/annotate/semantic-similarity/:taskId" element={<SemanticSimilarityPage />} />
        <Route path="/annotate/conversation-translation" element={<ConversationTranslationPage />} />
        <Route path="/annotate/conversation-translation/:taskId" element={<ConversationTranslationPage />} />
        <Route path="/annotate/conversation-verification" element={<ConversationVerificationPage />} />
        <Route path="/annotate/conversation-verification/:taskId" element={<ConversationVerificationPage />} />
        <Route path="/annotate/single-speaker-asr" element={<SingleSpeakerAudioPage />} />
        <Route path="/annotate/single-speaker-asr/:taskId" element={<SingleSpeakerAudioPage />} />
        <Route path="/annotate/audio-segmentation" element={<AudioSegmentationPage />} />
        <Route path="/annotate/audio-segmentation/:taskId" element={<AudioSegmentationPage />} />
        <Route path="/annotate/audio-transcription" element={<AudioTranscriptionEditingPage />} />
        <Route path="/annotate/audio-transcription/:taskId" element={<AudioTranscriptionEditingPage />} />
        <Route path="/annotate/acoustic-normalised" element={<AcousticNormalisedPage />} />
        <Route path="/annotate/acoustic-normalised/:taskId" element={<AcousticNormalisedPage />} />

        {/* Shoonya Data, QA & Governance */}
        <Route path="/datasets" element={<DatasetsPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/reviews" element={<ReviewsPage />} />
        <Route path="/supercheck" element={<SupercheckPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/languages" element={<LanguagesPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/files" element={<FilesPage />} />
        <Route path="/settings" element={<SettingsPage />} />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Layout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
