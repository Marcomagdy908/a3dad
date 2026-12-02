import { useCallback, useEffect, useState } from "react";
import { syncPendingQrQueue } from "../lib/attendanceService";
import { getPendingMutations } from "../lib/offlineQueue";
import type { GradeId } from "../types";

export const SYNC_EVENT_NAME = "a3dad-sync-updated";

export function notifySyncUpdated() {
  window.dispatchEvent(new Event(SYNC_EVENT_NAME));
}

export function useSyncStatus(gradeId?: GradeId) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);

  const refreshPending = useCallback(async () => {
    const items = await getPendingMutations(gradeId);
    setPendingCount(items.length);
  }, [gradeId]);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncing(true);
    try {
      await syncPendingQrQueue(gradeId);
    } finally {
      await refreshPending();
      setSyncing(false);
    }
  }, [gradeId, refreshPending]);

  useEffect(() => {
    void refreshPending();
    if (typeof navigator !== "undefined" && navigator.onLine) {
      void syncNow();
    }

    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => setIsOnline(false);
    const handleUpdated = () => void refreshPending();

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(SYNC_EVENT_NAME, handleUpdated);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(SYNC_EVENT_NAME, handleUpdated);
    };
  }, [refreshPending, syncNow]);

  return { isOnline, pendingCount, syncing, syncNow, refreshPending };
}
