import { openDB } from "idb";
import type { DBSchema, IDBPDatabase } from "idb";
import type {
  AttendanceRecord,
  EventItem,
  GradeId,
  Member,
  PendingQrMutation,
} from "../types";

interface A3dadOfflineDB extends DBSchema {
  outbox: {
    key: string;
    value: PendingQrMutation;
    indexes: { "by-grade": GradeId };
  };
  cache: {
    key: string;
    value: {
      key: string;
      data: unknown;
      updatedAt: number;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<A3dadOfflineDB>> | null = null;

function getOfflineDb(): Promise<IDBPDatabase<A3dadOfflineDB>> {
  if (!dbPromise) {
    dbPromise = openDB<A3dadOfflineDB>("a3dad-offline-db", 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("outbox")) {
          const outbox = db.createObjectStore("outbox", { keyPath: "id" });
          outbox.createIndex("by-grade", "gradeId");
        }
        if (!db.objectStoreNames.contains("cache")) {
          db.createObjectStore("cache", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export function makeMutationId(
  gradeId: GradeId,
  eventId: string,
  memberId: string
): string {
  return `${gradeId}__${eventId}__${memberId}`;
}

export async function enqueueQrMutation(
  mutation: PendingQrMutation
): Promise<void> {
  const db = await getOfflineDb();
  await db.put("outbox", mutation);
}

export async function getPendingMutations(
  gradeId?: GradeId
): Promise<PendingQrMutation[]> {
  const db = await getOfflineDb();
  const items = gradeId
    ? await db.getAllFromIndex("outbox", "by-grade", gradeId)
    : await db.getAll("outbox");
  return items.sort((a, b) => a.timestamp - b.timestamp);
}

export async function removePendingMutation(id: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete("outbox", id);
}

export async function cacheMembersLocally(
  gradeId: GradeId,
  members: Member[]
): Promise<void> {
  const db = await getOfflineDb();
  await db.put("cache", {
    key: `members_${gradeId}`,
    data: members,
    updatedAt: Date.now(),
  });
}

export async function getCachedMembers(gradeId: GradeId): Promise<Member[]> {
  const db = await getOfflineDb();
  const entry = await db.get("cache", `members_${gradeId}`);
  return Array.isArray(entry?.data) ? (entry.data as Member[]) : [];
}

export async function cacheEventsLocally(
  gradeId: GradeId,
  events: EventItem[]
): Promise<void> {
  const db = await getOfflineDb();
  await db.put("cache", {
    key: `events_${gradeId}`,
    data: events,
    updatedAt: Date.now(),
  });
}

export async function getCachedEvents(gradeId: GradeId): Promise<EventItem[]> {
  const db = await getOfflineDb();
  const entry = await db.get("cache", `events_${gradeId}`);
  return Array.isArray(entry?.data) ? (entry.data as EventItem[]) : [];
}

export async function cacheEventAttendanceLocally(
  gradeId: GradeId,
  eventId: string,
  records: AttendanceRecord[]
): Promise<void> {
  const db = await getOfflineDb();
  await db.put("cache", {
    key: `attendance_${gradeId}_${eventId}`,
    data: records,
    updatedAt: Date.now(),
  });
}

export async function getCachedEventAttendance(
  gradeId: GradeId,
  eventId: string
): Promise<AttendanceRecord[]> {
  const db = await getOfflineDb();
  const entry = await db.get("cache", `attendance_${gradeId}_${eventId}`);
  return Array.isArray(entry?.data) ? (entry.data as AttendanceRecord[]) : [];
}

export async function cacheAdminRoleLocally(
  uid: string,
  gradeId: GradeId | "all"
): Promise<void> {
  const db = await getOfflineDb();
  await db.put("cache", {
    key: `admin_role_${uid}`,
    data: gradeId,
    updatedAt: Date.now(),
  });
}

export async function getCachedAdminRole(
  uid: string
): Promise<GradeId | "all" | null> {
  const db = await getOfflineDb();
  const entry = await db.get("cache", `admin_role_${uid}`);
  const val = entry?.data;
  return val === "grade1" || val === "grade2" || val === "all" ? val : null;
}
