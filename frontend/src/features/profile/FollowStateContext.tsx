import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { profileService } from "./services/profileService";

interface FollowStateContextValue {
  followingByUserId: ReadonlyMap<string, boolean>;
  busyUserIds: ReadonlySet<string>;
  ensureFollowing: (userId: string, initialValue?: boolean) => Promise<boolean>;
  setFollowing: (userId: string, isFollowing: boolean) => void;
  setBusy: (userId: string, busy: boolean) => void;
}

const FollowStateContext = createContext<FollowStateContextValue | null>(null);

export function FollowStateProvider({ children }: { children: ReactNode }) {
  const [followingByUserId, setFollowingByUserId] = useState<Map<string, boolean>>(
    () => new Map()
  );
  const followingRef = useRef(new Map<string, boolean>());
  const actionVersions = useRef(new Map<string, number>());
  const statusRequests = useRef(new Map<string, Promise<boolean>>());
  const [busyUserIds, setBusyUserIds] = useState<Set<string>>(() => new Set());
  const busyRef = useRef(new Set<string>());

  const cacheFollowing = useCallback((userId: string, isFollowing: boolean) => {
    followingRef.current.set(userId, isFollowing);
    setFollowingByUserId(new Map(followingRef.current));
  }, []);

  const setFollowing = useCallback((userId: string, isFollowing: boolean) => {
    actionVersions.current.set(
      userId,
      (actionVersions.current.get(userId) ?? 0) + 1
    );
    cacheFollowing(userId, isFollowing);
  }, [cacheFollowing]);

  const ensureFollowing = useCallback((
    userId: string,
    initialValue?: boolean
  ): Promise<boolean> => {
    if (followingRef.current.has(userId)) {
      return Promise.resolve(followingRef.current.get(userId)!);
    }
    if (initialValue !== undefined) {
      cacheFollowing(userId, initialValue);
      return Promise.resolve(initialValue);
    }

    const pendingRequest = statusRequests.current.get(userId);
    if (pendingRequest) return pendingRequest;

    const version = actionVersions.current.get(userId) ?? 0;
    const request = profileService.getFollowStatus(userId)
      .then(({ isFollowing }) => {
        if (
          (actionVersions.current.get(userId) ?? 0) === version &&
          !followingRef.current.has(userId)
        ) {
          cacheFollowing(userId, isFollowing);
        }
        return followingRef.current.get(userId) ?? isFollowing;
      })
      .finally(() => {
        if (statusRequests.current.get(userId) === request) {
          statusRequests.current.delete(userId);
        }
      });

    statusRequests.current.set(userId, request);
    return request;
  }, [cacheFollowing]);

  const setBusy = useCallback((userId: string, busy: boolean) => {
    const next = new Set(busyRef.current);
    if (busy) next.add(userId);
    else next.delete(userId);
    busyRef.current = next;
    setBusyUserIds(next);
  }, []);

  return (
    <FollowStateContext.Provider
      value={{ followingByUserId, busyUserIds, ensureFollowing, setFollowing, setBusy }}
    >
      {children}
    </FollowStateContext.Provider>
  );
}

// This hook is intentionally exported alongside the provider for this context.
// eslint-disable-next-line react-refresh/only-export-components
export function useFollowState() {
  const context = useContext(FollowStateContext);
  if (!context) {
    throw new Error("useFollowState must be used inside FollowStateProvider");
  }
  return context;
}
