import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, Subscription, User } from '@supabase/supabase-js';
import { clearSupabaseAuthStorage, isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signingOut: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  signUp: (email: string, password: string, displayName: string) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function stripAuthHashFromUrl(): void {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash;
  if (hash && /access_token=|refresh_token=|type=recovery|error_description=/i.test(hash)) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Request timed out')), ms);
    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [signingOut, setSigningOut] = useState<boolean>(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  const subscriptionRef = useRef<Subscription | null>(null);
  const isSigningOutRef = useRef<boolean>(false);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    // Ensure no duplicate auth listener remains active
    if (subscriptionRef.current) {
      subscriptionRef.current.unsubscribe();
      subscriptionRef.current = null;
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted || isSigningOutRef.current) return;
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT') {
        setSession(null);
        setUser(null);
        setIsPasswordRecovery(false);
        setLoading(false);
        return;
      }

      if (isSigningOutRef.current) {
        return;
      }

      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_IN') {
        stripAuthHashFromUrl();
      }
      setLoading(false);
    });

    subscriptionRef.current = listener.subscription;

    return () => {
      mounted = false;
      if (subscriptionRef.current) {
        subscriptionRef.current.unsubscribe();
        subscriptionRef.current = null;
      }
    };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    isSigningOutRef.current = false;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: displayName.trim() || email.split('@')[0] || 'Friend' },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) return { error: error.message };
    const needsEmailConfirmation = Boolean(data.user && !data.session);
    return { error: null, needsEmailConfirmation };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    isSigningOutRef.current = false;
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message };
    if (data.session) {
      setSession(data.session);
      setUser(data.session.user);
    }
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setSigningOut(true);

    try {
      if (supabase) {
        try {
          await withTimeout(supabase.auth.signOut({ scope: 'global' }), 5000);
        } catch {
          try {
            await withTimeout(supabase.auth.signOut({ scope: 'local' }), 3000);
          } catch {
            clearSupabaseAuthStorage();
          }
        }
      }
      // Guarantee no stale Supabase auth token remains in storage
      clearSupabaseAuthStorage();
      stripAuthHashFromUrl();
    } finally {
      setSession(null);
      setUser(null);
      setIsPasswordRecovery(false);
      setLoading(false);
      setSigningOut(false);
      isSigningOutRef.current = false;
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    setIsPasswordRecovery(false);
    stripAuthHashFromUrl();
    return { error: null };
  }, []);

  const clearPasswordRecovery = useCallback(() => setIsPasswordRecovery(false), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        signingOut,
        isConfigured: isSupabaseConfigured,
        isPasswordRecovery,
        clearPasswordRecovery,
        signUp,
        signIn,
        signOut,
        requestPasswordReset,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
