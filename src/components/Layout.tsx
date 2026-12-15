import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Languages,
  ScanText,
  Mic,
  Volume2,
  AudioWaveform,
  Film,
  CheckSquare,
  FolderKanban,
  ClipboardList,
  ShieldCheck,
  Award,
  Users,
  Globe2,
  BarChart3,
  FolderOpen,
  Settings,
  Database,
  Bell,
  Search,
  Sun,
  Moon,
  LogOut,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  BookA,
  Bot,
  GraduationCap,
  Compass,
  Archive,
  Image,
  Bookmark,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import type { UserRole } from '../types/platform.ts';

interface NavGroup {
  label: string;
  items: Array<{ label: string; to: string; icon: React.FC<{ className?: string }> }>;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    profile,
    effectiveRole,
    previewRole,
    setPreviewRole,
    logout,
    projects,
    notifications,
    darkMode,
    toggleDarkMode,
    refreshSharedData,
  } = useAuth();

  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'Language Tools': true,
    'Community & Learning': true,
    'Annotation Modules': false,
    'Dataset Schemas': false,
  });

  const toggleGroup = (name: string) => {
    setOpenGroups((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const navGroups: NavGroup[] = [
    {
      label: 'Language Tools',
      items: [
        { label: 'Text Translation', to: '/tools/text-to-text', icon: Languages },
        { label: 'OCR Extraction', to: '/tools/ocr', icon: ScanText },
        { label: 'Speech-to-Text', to: '/tools/speech-to-text', icon: Mic },
        { label: 'Speech-to-Speech', to: '/tools/speech-to-speech', icon: AudioWaveform },
        { label: 'Text-to-Speech', to: '/tools/text-to-speech', icon: Volume2 },
        { label: 'Video Subtitles', to: '/tools/video-subtitle', icon: Film },
        { label: 'Dictionary', to: '/tools/dictionary', icon: BookA },
        { label: 'Jago AI Assistant', to: '/tools/jago-assistant', icon: Bot },
      ],
    },
    {
      label: 'Community & Learning',
      items: [
        { label: 'Learn Languages', to: '/learn', icon: GraduationCap },
        { label: 'Explore Languages', to: '/explore', icon: Compass },
        { label: 'Preserve Archive', to: '/preserve', icon: Archive },
        { label: 'Media Gallery', to: '/gallery', icon: Image },
        { label: 'Saved Phrases', to: '/saved-phrases', icon: Bookmark },
      ],
    },
    {
      label: 'Annotation Modules',
      items: [
        { label: 'Sentence Verification', to: '/annotate/sentence-verification', icon: CheckSquare },
        { label: 'Sentence & Domain', to: '/annotate/sentence-verification-domain', icon: CheckSquare },
        { label: 'Translation Editing', to: '/annotate/translation-editing', icon: CheckSquare },
        { label: 'Similarity (0–4)', to: '/annotate/semantic-similarity', icon: CheckSquare },
        { label: 'Dialogue Translation', to: '/annotate/conversation-translation', icon: CheckSquare },
        { label: 'Dialogue Verification', to: '/annotate/conversation-verification', icon: CheckSquare },
        { label: 'Single Speaker Audio', to: '/annotate/single-speaker-asr', icon: CheckSquare },
        { label: 'Audio Segmentation', to: '/annotate/audio-segmentation', icon: CheckSquare },
        { label: 'Audio Transcription', to: '/annotate/audio-transcription', icon: CheckSquare },
        { label: 'Acoustic Normalised', to: '/annotate/acoustic-normalised', icon: CheckSquare },
      ],
    },
    {
      label: 'Dataset Schemas',
      items: [
        { label: 'SentenceText', to: '/datasets?type=SentenceText', icon: Database },
        { label: 'TranslationPair', to: '/datasets?type=TranslationPair', icon: Database },
        { label: 'OCRDocument', to: '/datasets?type=OCRDocument', icon: Database },
        { label: 'BlockText', to: '/datasets?type=BlockText', icon: Database },
        { label: 'Conversation', to: '/datasets?type=Conversation', icon: Database },
        { label: 'SpeechConversation', to: '/datasets?type=SpeechConversation', icon: Database },
      ],
    },
  ];

  const workflowLinks = [
    { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Projects', to: '/projects', icon: FolderKanban },
    { label: 'Task Queue', to: '/tasks', icon: ClipboardList },
    { label: 'Review Queue', to: '/reviews', icon: ShieldCheck },
    { label: 'Supercheck', to: '/supercheck', icon: Award },
  ];

  const adminLinks = [
    { label: 'Reports & Export', to: '/reports', icon: BarChart3 },
    { label: 'Team & Roles', to: '/users', icon: Users },
    { label: 'Languages', to: '/languages', icon: Globe2 },
    { label: 'Files', to: '/files', icon: FolderOpen },
    { label: 'Settings', to: '/settings', icon: Settings },
  ];

  const allSearchableItems = [
    ...workflowLinks,
    ...navGroups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label }))),
    ...adminLinks,
    ...projects.map((p) => ({ label: `Project: ${p.title}`, to: `/projects?id=${p.id}`, icon: FolderKanban })),
  ];

  const filteredSearch = searchTerm.trim()
    ? allSearchableItems.filter((item) =>
        item.label.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : allSearchableItems.slice(0, 8);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markRead = async (id: string, linkPath?: string) => {
    try {
      await dbService.markNotificationRead(id);
      await refreshSharedData();
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    } finally {
      setShowNotifs(false);
      if (linkPath) navigate(linkPath);
    }
  };

  const breadcrumbTitle = (() => {
    const p = location.pathname;
    if (p.startsWith('/dashboard')) return 'Executive Overview';
    if (p.startsWith('/tools/dictionary')) return 'Tribal Dictionary';
    if (p.startsWith('/tools/jago-assistant')) return 'Jago AI Assistant';
    if (p.startsWith('/tools/')) return 'Language Tools';
    if (p.startsWith('/learn')) return 'Learn Languages';
    if (p.startsWith('/explore')) return 'Explore Languages';
    if (p.startsWith('/preserve')) return 'Preserve Archive';
    if (p.startsWith('/gallery')) return 'Media Gallery';
    if (p.startsWith('/saved-phrases')) return 'Saved Phrases';
    if (p.startsWith('/annotate/')) return 'Annotation Workbench';
    if (p.startsWith('/datasets')) return 'Datasets';
    if (p.startsWith('/projects')) return 'Projects';
    if (p.startsWith('/tasks')) return 'Task Queue';
    if (p.startsWith('/reviews')) return 'Review Queue';
    if (p.startsWith('/supercheck')) return 'Supercheck';
    if (p.startsWith('/users')) return 'Team & Roles';
    if (p.startsWith('/languages')) return 'Language Registry';
    if (p.startsWith('/reports')) return 'Reports & Export';
    if (p.startsWith('/files')) return 'Files';
    if (p.startsWith('/settings')) return 'Settings';
    return 'Workspace';
  })();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate ${
      isActive
        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-60 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <NavLink to="/dashboard" className="flex items-center gap-2.5 whitespace-nowrap">
            <div className="w-7 h-7 rounded-md bg-blue-700 text-white flex items-center justify-center font-display font-bold text-xs">
              AS
            </div>
            <span className="font-display font-semibold text-sm tracking-tight text-slate-900 dark:text-white">
              Adivaani Shoonya
            </span>
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {/* Core Workflow */}
          <div className="space-y-0.5">
            {workflowLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={linkClass}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>

          {/* Collapsible Feature Groups */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            {navGroups.map((group) => {
              const isOpen = !!openGroups[group.label];
              return (
                <div key={group.label} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    <span className="truncate">{group.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] text-slate-400">{group.items.length}</span>
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </button>
                  {isOpen && (
                    <div className="space-y-0.5 pl-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const activeCustom =
                          location.pathname + location.search === item.to;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setMobileOpen(false)}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate ${
                                (item.to.includes('?') ? activeCustom : isActive)
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                              }`
                            }
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Administration */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Administration
            </div>
            {adminLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={linkClass}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>

        {/* Bottom Role Indicator */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Role</span>
            <span className="font-semibold text-slate-900 dark:text-white">{effectiveRole}</span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
              {breadcrumbTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Search trigger */}
            <button
              type="button"
              onClick={() => setShowSearchModal(true)}
              className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Quick Jump...</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setShowNotifs((v) => !v);
                  setShowProfileMenu(false);
                }}
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-blue-700 text-white text-[10px] font-mono flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold">Notifications</span>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {unreadCount} unread
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1.5">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => markRead(n.id, n.linkPath)}
                          className={`w-full text-left p-2 rounded-lg text-xs transition-colors ${
                            n.read
                              ? 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                              : 'bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 hover:bg-blue-50'
                          }`}
                        >
                          <div className="font-semibold">{n.title}</div>
                          <div className="text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {n.message}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleDarkMode}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowNotifs(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs transition-colors whitespace-nowrap"
              >
                <span className="font-medium max-w-[120px] truncate">
                  {profile?.displayName || 'Account'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-50 space-y-3">
                  <div className="pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold truncate">{profile?.displayName}</div>
                    <div className="text-xs text-slate-500 truncate">{profile?.email}</div>
                    <div className="text-xs text-blue-700 dark:text-blue-400 mt-1 font-medium">
                      Account Role: {profile?.role}
                    </div>
                  </div>

                  {profile?.role === 'Administrator' && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-slate-500">
                        Preview Workspace As Role
                      </label>
                      <select
                        value={previewRole || 'Administrator'}
                        onChange={(e) => {
                          const v = e.target.value as UserRole;
                          setPreviewRole(v === 'Administrator' ? null : v);
                        }}
                        className="w-full text-xs px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="Administrator">Administrator (Full)</option>
                        <option value="Annotator">Annotator</option>
                        <option value="Reviewer">Reviewer</option>
                        <option value="Superchecker">Superchecker</option>
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1380px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Search Modal */}
      {showSearchModal && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center pt-20 p-4"
          onClick={() => setShowSearchModal(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Jump to any language tool, annotation module, or project..."
                className="w-full bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowSearchModal(false)}
                className="text-xs text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {filteredSearch.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.to + item.label}
                    type="button"
                    onClick={() => {
                      navigate(item.to);
                      setShowSearchModal(false);
                      setSearchTerm('');
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span className="font-medium truncate">{item.label}</span>
                  </button>
                );
              })}
              {filteredSearch.length === 0 && (
                <p className="text-xs text-slate-500 py-6 text-center">No matching modules or projects.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
