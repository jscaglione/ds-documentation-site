import { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured, initialAuthCallback, Profile, UserRole, ApprovalStatus } from "../lib/supabase";
import { authPermissions } from "../lib/accountApproval";
import { brandingPreviewActive } from "../lib/brandingPreview";

const RECOVERY_KEY = "ds-password-recovery";

function readRecoveryFlag(): boolean {
  try {
    return sessionStorage.getItem(RECOVERY_KEY) === "1";
  } catch {
    return false;
  }
}

function writeRecoveryFlag(on: boolean) {
  try {
    if (on) sessionStorage.setItem(RECOVERY_KEY, "1");
    else sessionStorage.removeItem(RECOVERY_KEY);
  } catch {
    // sessionStorage can throw in private mode; the in-memory flag still applies.
  }
}

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  role: UserRole | null;
  /** True until the initial session + profile fetch settles. */
  loading: boolean;
  canEdit: boolean;
  isAdmin: boolean;
  approvalStatus: ApprovalStatus | null;
  isApproved: boolean;
  /**
   * True while a password-recovery session still needs a new password.
   * Login must not send this session into the app.
   */
  passwordRecovery: boolean;
  clearPasswordRecovery: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue>({
  session: null,
  profile: null,
  role: null,
  loading: true,
  canEdit: false,
  isAdmin: false,
  approvalStatus: null,
  isApproved: false,
  passwordRecovery: false,
  clearPasswordRecovery: () => {},
  signIn: async () => {},
  signUp: async () => ({ needsConfirmation: false }),
  signOut: async () => {},
});

async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const full = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at, approval_status, approved_at, approved_by")
    .eq("id", userId)
    .single();
  if (!full.error && full.data) {
    const row = full.data as Profile;
    return {
      ...row,
      approval_status: row.approval_status ?? "approved",
    };
  }

  // Column missing until the approval migration is applied.
  const legacy = await supabase
    .from("profiles")
    .select("id, email, name, role, created_at")
    .eq("id", userId)
    .single();
  if (!legacy.data) return null;
  return { ...(legacy.data as Omit<Profile, "approval_status">), approval_status: "approved" };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const previewAdmin = brandingPreviewActive();
  const [session, setSession] = useState<Session | null>(previewAdmin ? PREVIEW_SESSION : null);
  const [profile, setProfile] = useState<Profile | null>(previewAdmin ? PREVIEW_PROFILE : null);
  const [loading, setLoading] = useState(previewAdmin ? false : isSupabaseConfigured);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const landingChecked = useRef(false);

  const clearPasswordRecovery = useCallback(() => {
    writeRecoveryFlag(false);
    setPasswordRecovery(false);
  }, []);

  const applyRecovery = useCallback((event: string, hasSession: boolean) => {
    if (event === "PASSWORD_RECOVERY" && hasSession) {
      landingChecked.current = true;
      writeRecoveryFlag(true);
      setPasswordRecovery(true);
      return;
    }
    if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !hasSession)) {
      landingChecked.current = true;
      writeRecoveryFlag(false);
      setPasswordRecovery(false);
      return;
    }
    if (!hasSession) return;
    // Decide once from the URL snapshot. Later events (USER_UPDATED, token
    // refresh) must not turn the flag back on after the password is saved.
    if (!landingChecked.current) {
      landingChecked.current = true;
      const fromHash =
        initialAuthCallback.type === "recovery" &&
        !initialAuthCallback.error &&
        !initialAuthCallback.errorDescription;
      if (fromHash || readRecoveryFlag()) {
        writeRecoveryFlag(true);
        setPasswordRecovery(true);
        return;
      }
    }
    if (readRecoveryFlag()) setPasswordRecovery(true);
  }, []);

  useEffect(() => {
    if (previewAdmin) return;
    if (!supabase) return;
    const client = supabase;
    let cancelled = false;

    client.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      applyRecovery("INITIAL_SESSION", Boolean(data.session));
      setSession(data.session);
      setProfile(data.session ? await fetchProfile(data.session.user.id) : null);
      if (!cancelled) setLoading(false);
    });

    const { data: sub } = client.auth.onAuthStateChange(async (event, next) => {
      if (cancelled) return;
      applyRecovery(event, Boolean(next));
      setSession(next);
      setProfile(next ? await fetchProfile(next.user.id) : null);
      setLoading(false);
    });

    function refreshProfile() {
      client.auth.getSession().then(async ({ data }) => {
        if (cancelled || !data.session) return;
        setProfile(await fetchProfile(data.session.user.id));
      });
    }
    if (typeof window !== "undefined") window.addEventListener("focus", refreshProfile);

    return () => {
      cancelled = true;
      if (typeof window !== "undefined") window.removeEventListener("focus", refreshProfile);
      sub.subscription.unsubscribe();
    };
  }, [applyRecovery, previewAdmin]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error("Supabase is not configured");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    if (!supabase) throw new Error("Supabase is not configured");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name },
        emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}login`,
      },
    });
    if (error) throw new Error(error.message);
    // With email confirmation on, signUp returns a user but no session.
    return { needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    clearPasswordRecovery();
    await supabase.auth.signOut();
    setProfile(null);
  }, [clearPasswordRecovery]);

  const role = profile?.role ?? null;
  const permissions = authPermissions(profile);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        role,
        loading,
        canEdit: permissions.canEdit,
        isAdmin: permissions.isAdmin,
        approvalStatus: permissions.approvalStatus,
        isApproved: permissions.isApproved,
        passwordRecovery,
        clearPasswordRecovery,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const PREVIEW_PROFILE: Profile = {
  id: "preview-admin",
  email: "preview-admin@localhost",
  name: "Preview Admin",
  role: "admin",
  created_at: "2026-12-30T00:00:00.000Z",
  approval_status: "approved",
};

const PREVIEW_SESSION = {
  access_token: "preview",
  refresh_token: "preview",
  expires_in: 3600,
  token_type: "bearer",
  user: { id: "preview-admin" },
} as Session;

export function useAuth() {
  return useContext(AuthContext);
}
