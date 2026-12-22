import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  authApi,
  getApiErrorMessage,
  isUnauthorizedError,
  type AuthUser,
} from "./auth.api";
import { isAgeRestrictedError } from "./age";
import type { LoginFormValues, RegisterFormValues } from "./auth.schemas";
import { AuthContext } from "./auth.context";

const BROADCAST_CHANNEL_NAME = "social-session-sync";
const TAB_ID_STORAGE_KEY = "social_tab_id";
const SESSION_CHECK_INTERVAL_MS = 30_000;

interface SessionSyncMessage {
  type: "LOGIN" | "LOGOUT" | "SESSION_INVALIDATED";
  tabId: string;
  userId?: string;
  timestamp: number;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [ageRestricted, setAgeRestricted] = useState(false);
  const [initializationError, setInitializationError] = useState<string | null>(
    null
  );
  const [retryCount, setRetryCount] = useState(0);

  const tabIdRef = useRef<string | null>(null);
  if (!tabIdRef.current) {
    const existing = sessionStorage.getItem(TAB_ID_STORAGE_KEY);
    if (existing) {
      tabIdRef.current = existing;
    } else {
      const newId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      sessionStorage.setItem(TAB_ID_STORAGE_KEY, newId);
      tabIdRef.current = newId;
    }
  }

  const tabId = tabIdRef.current!;

  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const sessionCheckTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const lastSyncedUserIdRef = useRef<string | null>(null);

  // Initialize BroadcastChannel for inter-tab session synchronization
  useEffect(() => {
    if (typeof window === "undefined" || !(window as any).BroadcastChannel) {
      return;
    }

    try {
      broadcastChannelRef.current = new BroadcastChannel(
        BROADCAST_CHANNEL_NAME
      );

      broadcastChannelRef.current.onmessage = (event: MessageEvent) => {
        const msg: SessionSyncMessage = event.data || {};
        if (!msg.type || msg.tabId === tabIdRef.current) {
          return; // Ignore our own messages or malformed ones
        }

        switch (msg.type) {
          case "LOGIN": {
            // Another tab logged in. If it's a different user, reload to sync.
            if (msg.userId && user && msg.userId !== user.id) {
              window.location.reload();
            } else if (msg.userId && !user) {
              // Another tab logged in while we're unauthenticated - check session
              void checkSessionStatus();
            }
            break;
          }
          case "LOGOUT": {
            // Another tab logged out. If it was our user, invalidate our session.
            if (msg.userId && user && msg.userId === user.id) {
              window.location.reload();
            }
            break;
          }
          case "SESSION_INVALIDATED": {
            // Our session was invalidated in another tab - reload to clear state
            if (user) {
              window.location.reload();
            }
            break;
          }
        }
      };

      return () => {
        broadcastChannelRef.current?.close();
        broadcastChannelRef.current = null;
      };
    } catch {
      // BroadcastChannel may not be available in all environments
    }
  }, []);

  // Initial session check on mount
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    authApi
      .me(controller.signal)
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
          setAgeRestricted(false);
          setInitializationError(null);
          lastSyncedUserIdRef.current = currentUser.id;
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isUnauthorizedError(error)) {
          setUser(null);
          setAgeRestricted(false);
          setInitializationError(null);
          return;
        }
        if (isAgeRestrictedError(error)) {
          setUser(null);
          setAgeRestricted(true);
          setInitializationError(null);
          return;
        }
        setInitializationError(getApiErrorMessage(error));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [retryCount]);

  // Periodic session status check to detect invalidation from other tabs
  useEffect(() => {
    if (!user) return;

    sessionCheckTimerRef.current = setInterval(() => {
      void checkSessionStatus();
    }, SESSION_CHECK_INTERVAL_MS);

    return () => {
      if (sessionCheckTimerRef.current) {
        clearInterval(sessionCheckTimerRef.current);
        sessionCheckTimerRef.current = null;
      }
    };
  }, [user]);

  const checkSessionStatus = useCallback(async () => {
    try {
      const status = await authApi.sessionStatus();
      if (!status.sessionValid && user) {
        // Session was invalidated (e.g., by another tab's login)
        setUser(null);
        setAgeRestricted(false);
        setInitializationError(null);
        // Broadcast to other tabs that our session is invalidated
        void broadcastSessionInvalidated();
        // Reload to ensure clean state
        window.location.reload();
      }
    } catch {
      // If session check fails with 401, clear user
      if (user) {
        setUser(null);
        setAgeRestricted(false);
        setInitializationError(null);
      }
    }
  }, [user]);

  const broadcastMessage = useCallback(
    (msg: Omit<SessionSyncMessage, "tabId" | "timestamp">) => {
      if (!broadcastChannelRef.current) return;
      try {
        broadcastChannelRef.current.postMessage({
          ...msg,
          tabId: tabId,
          timestamp: Date.now(),
        });
      } catch {
        // Ignore broadcast errors
      }
    },
    []
  );

  const broadcastSessionInvalidated = useCallback(async () => {
    broadcastMessage({
      type: "SESSION_INVALIDATED",
      userId: user?.id,
    });
  }, [user?.id, broadcastMessage]);

  const register = useCallback(async (input: RegisterFormValues) => {
    await authApi.register(input);
  }, []);

  const login = useCallback(async (input: LoginFormValues) => {
    const authenticatedUser = await authApi.login({
      ...input,
      tabId: tabId,
    });
    setUser(authenticatedUser);
    setAgeRestricted(false);
    setInitializationError(null);
    lastSyncedUserIdRef.current = authenticatedUser.id;

    // Notify other tabs that this user has logged in
    broadcastMessage({
      type: "LOGIN",
      userId: authenticatedUser.id,
    });
  }, [broadcastMessage]);

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
    setAgeRestricted(false);
    lastSyncedUserIdRef.current = null;

    // Notify other tabs that this user has logged out
    broadcastMessage({
      type: "LOGOUT",
      userId: user?.id,
    });
  }, [user?.id, broadcastMessage]);

  const updateUser = useCallback((updates: Partial<AuthUser>) => {
    setUser((currentUser) => currentUser ? { ...currentUser, ...updates } : currentUser);
  }, []);

  const retrySessionCheck = useCallback(() => {
    setIsLoading(true);
    setInitializationError(null);
    setRetryCount((count) => count + 1);
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      ageRestricted,
      initializationError,
      retrySessionCheck,
      register,
      login,
      logout,
      updateUser,
      tabId,
    }),
    [
      user,
      isLoading,
      ageRestricted,
      initializationError,
      retrySessionCheck,
      register,
      login,
      logout,
      updateUser,
      tabId,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export type AuthContextValue = {
  user: AuthUser | null;
  isLoading: boolean;
  ageRestricted: boolean;
  initializationError: string | null;
  retrySessionCheck: () => void;
  register: (input: RegisterFormValues) => Promise<void>;
  login: (input: LoginFormValues) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<AuthUser>) => void;
  tabId: string;
};
