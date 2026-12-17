import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider, testConnection } from '../lib/firebase.ts';
import {
  isSupabaseBackendActive,
  supabase,
  checkSupabaseGoogleProviderEnabled,
  setRuntimeBackendOverride,
} from '../lib/supabase.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { dbService } from '../services/dbService.ts';
import { seedPlatformIfEmpty } from '../lib/seedData.ts';
import type {
  PlatformUser,
  UserRole,
  LanguageEntry,
  PlatformSettings,
  Project,
  NotificationItem,
} from '../types/platform.ts';
import { DEFAULT_DOMAIN_OPTIONS, DEFAULT_LANGUAGES } from '../types/platform.ts';

export interface AuthSessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

interface AuthContextValue {
  firebaseUser: AuthSessionUser | null;
  profile: PlatformUser | null;
  effectiveRole: UserRole;
  setPreviewRole: (role: UserRole | null) => void;
  previewRole: UserRole | null;
  loading: boolean;
  authError: string | null;
  supabaseSchemaMissing: boolean;
  oauthRedirectUrl: string | null;
  clearAuthError: () => void;
  retryAuthInit: () => Promise<void>;
  isSupabaseMode: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  languages: LanguageEntry[];
  settings: PlatformSettings;
  projects: Project[];
  notifications: NotificationItem[];
  selectedLanguage: string;
  setSelectedLanguage: (lang: string) => void;
  selectedProjectId: string;
  setSelectedProjectId: (id: string) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  refreshSharedData: () => Promise<void>;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  id: 'platform',
  ocrMaxSizeMb: 15,
  videoMaxSizeMb: 100,
  maxTranslationChars: 5000,
  domainOptions: DEFAULT_DOMAIN_OPTIONS,
};

const AuthContext = createContext<AuthContextValue | null>(null);

function isSupabaseSchemaMissingError(err: unknown): boolean {
  const lower = formatErrorMessage(err, '').toLowerCase();
  return (
    lower.includes('public.users') ||
    lower.includes('schema cache') ||
    lower.includes('pgrst205') ||
    lower.includes('42p01') ||
    (lower.includes('relation') && lower.includes('does not exist'))
  );
}

function formatAuthError(err: unknown, fallback = 'Authentication failed. Please try again.'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const msg = formatErrorMessage(err, fallback);
  const lower = msg.toLowerCase();

  switch (code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and click Continue with Google again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in popup was closed before finishing. Please try again.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Google sign-in is not authorized for "${host}". Add this domain in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    case 'auth/operation-not-allowed':
      return 'Google sign-in is disabled in Firebase Authentication. Enable the Google provider in Firebase Console.';
    case 'auth/network-request-failed':
      return 'Network error during Google sign-in. Check your internet connection and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email under a different sign-in method.';
    default:
      break;
  }

  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Google sign-in is disabled in your Supabase project. Enable Google under Supabase Dashboard → Authentication → Providers → Google (and add this app URL to Redirect URLs), or sign in with Email & Password below.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the verification link sent to your inbox before signing in.';
  }
  if (isSupabaseSchemaMissingError(err)) {
    return 'Supabase database tables are not initialized yet. Copy and run the setup SQL in your Supabase SQL Editor, then click Retry below.';
  }
  return msg;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<AuthSessionUser | null>(null);
  const [profile, setProfile] = useState<PlatformUser | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [supabaseSchemaMissing, setSupabaseSchemaMissing] = useState(false);
  const [oauthRedirectUrl, setOauthRedirectUrl] = useState<string | null>(null);
  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setSupabaseSchemaMissing(false);
  }, []);

  const [languages, setLanguages] = useState<LanguageEntry[]>(DEFAULT_LANGUAGES);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<Project[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedLanguage, setSelectedLanguage] = useState<string>('Gondi');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const selectedProjectIdRef = useRef<string>('');
  const currentUidRef = useRef<string | null>(null);
  const hydratingKeyRef = useRef<string | null>(null);
  const hydratingPromiseRef = useRef<Promise<void> | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  useEffect(() => {
    selectedProjectIdRef.current = selectedProjectId;
  }, [selectedProjectId]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  }, []);

  const refreshSharedData = useCallback(async () => {
    const uid = currentUidRef.current || auth.currentUser?.uid || null;
    if (!uid) return;
    try {
      const [latestProfile, langs, platSettings, projs, notifs] = await Promise.all([
        dbService.getUser(uid),
        dbService.listLanguages(),
        dbService.getPlatformSettings(),
        dbService.listProjects(),
        dbService.listNotifications(uid),
      ]);
      if (latestProfile) setProfile(latestProfile);
      setLanguages(langs.length > 0 ? langs : DEFAULT_LANGUAGES);
      if (platSettings) setSettings(platSettings);
      setProjects(projs);
      setNotifications(notifs);
      if (projs.length > 0 && !selectedProjectIdRef.current) {
        setSelectedProjectId(projs[0].id);
      }
    } catch (err) {
      console.error('Failed to load shared platform data:', err);
    }
  }, []);

  const hydrateUserSession = useCallback(
    async (sessionUser: AuthSessionUser | null) => {
      setFirebaseUser(sessionUser);
      currentUidRef.current = sessionUser?.uid || null;

      if (!sessionUser) {
        hydratingKeyRef.current = null;
        hydratingPromiseRef.current = null;
        setProfile(null);
        setPreviewRole(null);
        setLoading(false);
        return;
      }

      const key = `${sessionUser.uid}:${sessionUser.email || ''}`;
      if (hydratingKeyRef.current === key && hydratingPromiseRef.current) {
        return hydratingPromiseRef.current;
      }

      const task = (async () => {
        try {
          setAuthError(null);
          setSupabaseSchemaMissing(false);
          setOauthRedirectUrl(null);

          const isBootstrapAdmin =
            sessionUser.email?.toLowerCase() === 'gauravkumar260607@gmail.com' &&
            sessionUser.emailVerified;

          const userProfile = await dbService.upsertOwnProfile({
            uid: sessionUser.uid,
            email: sessionUser.email || '',
            displayName: sessionUser.displayName || sessionUser.email?.split('@')[0] || 'Linguist',
            isBootstrapAdmin,
          });
          setProfile(userProfile);
          if (userProfile.preferredLanguage) {
            setSelectedLanguage(userProfile.preferredLanguage);
          }

          if (userProfile.role === 'Administrator' || isBootstrapAdmin) {
            try {
              await seedPlatformIfEmpty(sessionUser.uid, userProfile.displayName);
            } catch (seedErr) {
              console.warn('Non-blocking platform seed error:', seedErr);
            }
          }

          await refreshSharedData();
        } catch (err) {
          const schemaMissing = isSupabaseSchemaMissingError(err);
          if (schemaMissing) {
            console.warn('Supabase schema not initialized yet (public.users missing). Showing setup guide.');
          } else {
            console.error('Auth initialization error:', err);
          }
          setProfile(null);
          setSupabaseSchemaMissing(schemaMissing);
          setAuthError(formatAuthError(err, 'Failed to initialize your workspace profile.'));
        } finally {
          if (hydratingKeyRef.current === key) {
            hydratingKeyRef.current = null;
            hydratingPromiseRef.current = null;
          }
          setLoading(false);
        }
      })();

      hydratingKeyRef.current = key;
      hydratingPromiseRef.current = task;
      return task;
    },
    [refreshSharedData]
  );

  const retryAuthInit = useCallback(async () => {
    if (isSupabaseBackendActive && supabase && sessionStorage.getItem(FALLBACK_SESSION_KEY) !== '1') {
      const { data } = await supabase.auth.getSession();
      const u = data.session?.user;
      if (u) {
        const meta = (u.user_metadata || {}) as Record<string, unknown>;
        const name =
          typeof meta.full_name === 'string'
            ? meta.full_name
            : typeof meta.name === 'string'
              ? meta.name
              : u.email?.split('@')[0] || 'Linguist';
        await hydrateUserSession({
          uid: u.id,
          email: u.email || null,
          displayName: name,
          emailVerified: Boolean(u.email_confirmed_at || u.confirmed_at),
        });
        return;
      }
    }
    if (firebaseUser) {
      await hydrateUserSession(firebaseUser);
    }
  }, [firebaseUser, hydrateUserSession]);

  const FALLBACK_SESSION_KEY = 'adivaani_firebase_fallback';

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const urlErr =
        searchParams.get('error_description') ||
        hashParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error');
      if (urlErr) {
        setAuthError(formatAuthError(decodeURIComponent(urlErr.replace(/\+/g, ' '))));
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    if (isSupabaseBackendActive && supabase) {
      const mapSupabaseUser = (u: {
        id: string;
        email?: string;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
        user_metadata?: Record<string, unknown>;
      }): AuthSessionUser => {
        const meta = u.user_metadata || {};
        const name =
          typeof meta.full_name === 'string'
            ? meta.full_name
            : typeof meta.name === 'string'
              ? meta.name
              : u.email?.split('@')[0] || 'Linguist';
        return {
          uid: u.id,
          email: u.email || null,
          displayName: name,
          emailVerified: Boolean(u.email_confirmed_at || u.confirmed_at),
        };
      };

      if (sessionStorage.getItem(FALLBACK_SESSION_KEY) !== '1') {
        supabase.auth.getSession().then(({ data }) => {
          const u = data.session?.user;
          if (u) {
            sessionStorage.removeItem(FALLBACK_SESSION_KEY);
            setRuntimeBackendOverride(null);
            hydrateUserSession(mapSupabaseUser(u));
            return;
          }
          if (sessionStorage.getItem(FALLBACK_SESSION_KEY) !== '1') {
            hydrateUserSession(null);
          }
        });
      }

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        const u = session?.user;
        if (u) {
          sessionStorage.removeItem(FALLBACK_SESSION_KEY);
          setRuntimeBackendOverride(null);
          hydrateUserSession(mapSupabaseUser(u));
          return;
        }
        if (sessionStorage.getItem(FALLBACK_SESSION_KEY) !== '1') {
          hydrateUserSession(null);
        }
      });

      const unsubFirebaseFallback = onAuthStateChanged(auth, async (fbUser) => {
        if (sessionStorage.getItem(FALLBACK_SESSION_KEY) !== '1') {
          return;
        }
        if (!fbUser) {
          sessionStorage.removeItem(FALLBACK_SESSION_KEY);
          setRuntimeBackendOverride(null);
          await hydrateUserSession(null);
          return;
        }
        setRuntimeBackendOverride('firebase');
        await hydrateUserSession({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          emailVerified: fbUser.emailVerified,
        });
      });

      return () => {
        sub.subscription.unsubscribe();
        unsubFirebaseFallback();
      };
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        await hydrateUserSession(null);
        return;
      }
      await hydrateUserSession({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
      });
    });
    return () => unsub();
  }, [hydrateUserSession]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setOauthRedirectUrl(null);
    try {
      if (isSupabaseBackendActive && supabase) {
        const googleEnabled = await checkSupabaseGoogleProviderEnabled();
        if (googleEnabled === true) {
          sessionStorage.removeItem(FALLBACK_SESSION_KEY);
          setRuntimeBackendOverride(null);
          const inIframe = typeof window !== 'undefined' && window.self !== window.top;
          const { data, error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: window.location.origin,
              skipBrowserRedirect: inIframe,
            },
          });
          if (error) throw error;
          if (inIframe && data?.url) {
            setOauthRedirectUrl(data.url);
          }
          return;
        }

        // Supabase Google provider is disabled: authenticate via Firebase Google Popup
        // and exchange the verified token for a Supabase session via server bridge,
        // or activate the provisioned Cloud Firestore session when bridge isn't configured.
        const cred = await signInWithPopup(auth, googleAuthProvider);
        const idToken = await cred.user.getIdToken();

        let bridged = false;
        try {
          const bridgeRes = await fetch('/api/auth/supabase-bridge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          if (bridgeRes.ok) {
            const bridgeData = (await bridgeRes.json()) as {
              bridged?: boolean;
              tokenHash?: string;
              verificationType?: string;
            };
            if (bridgeData.bridged && bridgeData.tokenHash) {
              const primaryType = (bridgeData.verificationType || 'magiclink') as 'magiclink' | 'email';
              let verifyRes = await supabase.auth.verifyOtp({
                token_hash: bridgeData.tokenHash,
                type: primaryType,
              });
              if (verifyRes.error && primaryType !== 'email') {
                verifyRes = await supabase.auth.verifyOtp({
                  token_hash: bridgeData.tokenHash,
                  type: 'email',
                });
              }
              if (verifyRes.error || !verifyRes.data?.session) {
                throw verifyRes.error || new Error('Supabase OTP verification returned no session.');
              }
              sessionStorage.removeItem(FALLBACK_SESSION_KEY);
              setRuntimeBackendOverride(null);
              await signOut(auth).catch(() => {});
              bridged = true;
            }
          }
        } catch (bridgeErr) {
          console.warn('Supabase auth bridge unavailable, using Cloud Firestore session:', bridgeErr);
        }

        if (!bridged) {
          if (!auth.currentUser && cred.user) {
            await auth.updateCurrentUser(cred.user);
          }
          sessionStorage.setItem(FALLBACK_SESSION_KEY, '1');
          setRuntimeBackendOverride('firebase');
          setSupabaseSchemaMissing(false);
          await supabase.auth.signOut().catch(() => {});
          await testConnection();
          await hydrateUserSession({
            uid: cred.user.uid,
            email: cred.user.email,
            displayName: cred.user.displayName,
            emailVerified: cred.user.emailVerified,
          });
        }
        return;
      }

      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Google sign-in failed.'));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setOauthRedirectUrl(null);
    if (!isSupabaseBackendActive || !supabase) {
      setAuthError('Email sign-in is enabled when Supabase authentication is active.');
      return;
    }
    try {
      sessionStorage.removeItem(FALLBACK_SESSION_KEY);
      setRuntimeBackendOverride(null);
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (err) {
      setAuthError(formatAuthError(err, 'Sign-in failed.'));
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    setAuthError(null);
    setOauthRedirectUrl(null);
    if (!isSupabaseBackendActive || !supabase) {
      setAuthError('Email sign-up is enabled when Supabase authentication is active.');
      return;
    }
    try {
      sessionStorage.removeItem(FALLBACK_SESSION_KEY);
      setRuntimeBackendOverride(null);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: displayName },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
      if (data.user && !data.session) {
        setAuthError('Account created! Please check your email inbox to confirm your address before signing in.');
      }
    } catch (err) {
      setAuthError(formatAuthError(err, 'Account registration failed.'));
    }
  };

  const logout = async () => {
    sessionStorage.removeItem(FALLBACK_SESSION_KEY);
    setRuntimeBackendOverride(null);
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    currentUidRef.current = null;
    setFirebaseUser(null);
    setProfile(null);
    setPreviewRole(null);
    setAuthError(null);
    setSupabaseSchemaMissing(false);
  };

  const effectiveRole: UserRole =
    profile?.role === 'Administrator' && previewRole ? previewRole : profile?.role || 'Annotator';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        effectiveRole,
        previewRole,
        setPreviewRole,
        loading,
        authError,
        supabaseSchemaMissing,
        oauthRedirectUrl,
        clearAuthError,
        retryAuthInit,
        isSupabaseMode: isSupabaseBackendActive,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        logout,
        languages,
        settings,
        projects,
        notifications,
        selectedLanguage,
        setSelectedLanguage,
        selectedProjectId,
        setSelectedProjectId,
        darkMode,
        toggleDarkMode,
        refreshSharedData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
