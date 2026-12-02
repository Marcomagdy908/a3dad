import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { buildQrPayload, normalizeArabic } from "./arabic";
import {
  formatLocalTodayIso,
  generateAcademicYearFridays,
  getDefaultAcademicStartYear,
  getYearId,
  isEventCurrentlyOpenForOnline,
} from "./events";
import {
  cacheEventAttendanceLocally,
  cacheEventsLocally,
  cacheMembersLocally,
  enqueueQrMutation,
  getCachedEventAttendance,
  getCachedEvents,
  getCachedMembers,
  getPendingMutations,
  makeMutationId,
  removePendingMutation,
} from "./offlineQueue";
import type {
  AttendanceRecord,
  AttendanceSource,
  CheckState,
  EventItem,
  EventStatus,
  GradeId,
  Member,
  PendingQrMutation,
} from "../types";

export function makeAttendanceId(eventId: string, memberId: string): string {
  return `${eventId}_${memberId}`;
}

function membersCol(gradeId: GradeId) {
  return collection(db, "grades", gradeId, "members");
}

function eventsCol(gradeId: GradeId) {
  return collection(db, "grades", gradeId, "events");
}

function attendanceCol(gradeId: GradeId) {
  return collection(db, "grades", gradeId, "attendance");
}

export async function fetchMembers(gradeId: GradeId): Promise<Member[]> {
  try {
    const q = query(membersCol(gradeId), orderBy("name", "asc"));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Member);
    await cacheMembersLocally(gradeId, list);
    return list;
  } catch (err) {
    const cached = await getCachedMembers(gradeId);
    if (cached.length > 0) return cached;
    throw err;
  }
}

export async function upsertMember(
  gradeId: GradeId,
  input: { id?: string; name: string; phone?: string; active?: boolean }
): Promise<Member> {
  const id = input.id || doc(membersCol(gradeId)).id;
  const member: Member = {
    id,
    name: input.name.trim(),
    normalizedName: normalizeArabic(input.name),
    phone: input.phone?.trim() || "",
    active: input.active ?? true,
    qrPayload: buildQrPayload(gradeId, id),
    createdAt: Date.now(),
  };
  if (input.id) {
    const existing = await getDoc(doc(membersCol(gradeId), id));
    if (existing.exists()) {
      const prev = existing.data() as Member;
      member.createdAt = prev.createdAt;
    }
  }
  await setDoc(doc(membersCol(gradeId), id), member);
  return member;
}

export async function bulkImportMembers(
  gradeId: GradeId,
  rawNames: string[],
  existingMembers: Member[]
): Promise<number> {
  const existingNormalized = new Set(
    existingMembers.map((m) => m.normalizedName)
  );
  const toCreate: Member[] = [];
  const now = Date.now();

  for (const raw of rawNames) {
    const name = raw.trim();
    if (!name) continue;
    const normalized = normalizeArabic(name);
    if (existingNormalized.has(normalized)) continue;
    existingNormalized.add(normalized);

    const ref = doc(membersCol(gradeId));
    toCreate.push({
      id: ref.id,
      name,
      normalizedName: normalized,
      phone: "",
      active: true,
      qrPayload: buildQrPayload(gradeId, ref.id),
      createdAt: now,
    });
  }

  for (let i = 0; i < toCreate.length; i += 400) {
    const batch = writeBatch(db);
    for (const member of toCreate.slice(i, i + 400)) {
      batch.set(doc(membersCol(gradeId), member.id), member);
    }
    await batch.commit();
  }
  return toCreate.length;
}

export async function deleteMember(
  gradeId: GradeId,
  memberId: string
): Promise<void> {
  await deleteDoc(doc(membersCol(gradeId), memberId));
}

export async function fetchEvents(gradeId: GradeId): Promise<EventItem[]> {
  try {
    const q = query(eventsCol(gradeId), orderBy("date", "asc"));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EventItem);
    await cacheEventsLocally(gradeId, list);
    return list;
  } catch (err) {
    const cached = await getCachedEvents(gradeId);
    if (cached.length > 0) return cached;
    throw err;
  }
}

export async function generateAndSaveYearEvents(
  gradeId: GradeId,
  startYear: number
): Promise<number> {
  const yearId = getYearId(startYear);
  const generated = generateAcademicYearFridays(startYear);
  const existing = await fetchEvents(gradeId).catch(() => [] as EventItem[]);
  const existingById = new Map(existing.map((e) => [e.id, e]));

  await setDoc(
    doc(db, "years", yearId),
    {
      label: `${startYear}–${startYear + 1}`,
      startDate: `${startYear}-09-01`,
      endDate: `${startYear + 1}-09-30`,
      active: true,
    },
    { merge: true }
  );

  // Only clean up pre-launch Fridays before 2026-12-04; never delete active/completed weeks from 2026-12-04 onward
  const pastFridaysToDelete = existing.filter(
    (e) => e.yearId === yearId && e.isFriday && e.date < "2026-12-04"
  );

  const missing = generated.filter((e) => !existingById.has(e.id));
  const needsWindowBackfill = generated.filter((e) => {
    const prev = existingById.get(e.id);
    return (
      prev &&
      (typeof prev.opensAt !== "number" || typeof prev.closesAt !== "number")
    );
  });

  if (
    missing.length === 0 &&
    needsWindowBackfill.length === 0 &&
    pastFridaysToDelete.length === 0
  ) {
    return 0;
  }

  const batch = writeBatch(db);
  for (const event of pastFridaysToDelete) {
    batch.delete(doc(eventsCol(gradeId), event.id));
  }
  for (const event of missing) {
    batch.set(doc(eventsCol(gradeId), event.id), event);
  }
  for (const event of needsWindowBackfill) {
    batch.update(doc(eventsCol(gradeId), event.id), {
      opensAt: event.opensAt,
      closesAt: event.closesAt,
    });
  }
  await batch.commit();
  return missing.length;
}

const ensuredGradesThisSession = new Set<GradeId>();

export async function ensureCurrentYearEvents(gradeId: GradeId): Promise<void> {
  if (ensuredGradesThisSession.has(gradeId)) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    const startYear = getDefaultAcademicStartYear();
    await generateAndSaveYearEvents(gradeId, startYear);
    ensuredGradesThisSession.add(gradeId);
  } catch {
    // Ignore transient offline errors during auto-seed
  }
}

export async function createCustomEvent(
  gradeId: GradeId,
  input: { date: string; title: string; yearId: string }
): Promise<EventItem> {
  const id = `custom_${input.date}_${Date.now()}`;
  const event: EventItem = {
    id,
    yearId: input.yearId,
    date: input.date,
    title: input.title.trim(),
    isFriday: false,
    status: "upcoming",
    createdAt: Date.now(),
  };
  await setDoc(doc(eventsCol(gradeId), id), event);
  return event;
}

export async function updateEventFields(
  gradeId: GradeId,
  eventId: string,
  updates: Partial<Pick<EventItem, "title" | "status" | "date">>
): Promise<void> {
  await updateDoc(doc(eventsCol(gradeId), eventId), updates);
}

export async function setEventStatus(
  gradeId: GradeId,
  eventId: string,
  status: EventStatus,
  allEvents: EventItem[]
): Promise<void> {
  const batch = writeBatch(db);
  if (status === "open") {
    for (const ev of allEvents) {
      if (ev.id !== eventId && ev.status === "open") {
        batch.update(doc(eventsCol(gradeId), ev.id), { status: "closed" });
      }
    }
  }
  batch.update(doc(eventsCol(gradeId), eventId), { status });
  await batch.commit();
}

export async function fetchOpenEvent(
  gradeId: GradeId
): Promise<EventItem | null> {
  const events = await fetchEvents(gradeId);
  const now = Date.now();

  // Prefer manually opened events first, then the current automated Friday window
  const manualOpen = events.find((e) => e.status === "open");
  if (manualOpen) return manualOpen;

  const activeAuto = events.find((e) => isEventCurrentlyOpenForOnline(e, now));
  return activeAuto ?? null;
}

export async function fetchNextUpcomingEvent(
  gradeId: GradeId
): Promise<EventItem | null> {
  const events = await fetchEvents(gradeId);
  const today = formatLocalTodayIso();
  return (
    events.find((e) => e.status !== "cancelled" && e.date >= today) ?? null
  );
}

export async function fetchSingleAttendance(
  gradeId: GradeId,
  eventId: string,
  memberId: string
): Promise<AttendanceRecord | null> {
  const ref = doc(attendanceCol(gradeId), makeAttendanceId(eventId, memberId));
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as AttendanceRecord;
}

export async function submitOnlineAttendance(
  gradeId: GradeId,
  event: EventItem,
  member: Member,
  checks: CheckState
): Promise<AttendanceRecord> {
  const attId = makeAttendanceId(event.id, member.id);
  const ref = doc(attendanceCol(gradeId), attId);
  const now = Date.now();

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.exists() ? (snap.data() as AttendanceRecord) : null;
    const sourcesSet = new Set<AttendanceSource>(existing?.sources ?? []);
    sourcesSet.add("online");

    const record: AttendanceRecord = {
      id: attId,
      eventId: event.id,
      memberId: member.id,
      memberName: member.name,
      yearId: event.yearId,
      checks: { ...checks },
      sources: Array.from(sourcesSet),
      ...(existing?.qrScannedAt ? { qrScannedAt: existing.qrScannedAt } : {}),
      onlineSubmittedAt: now,
      updatedAt: now,
    };
    tx.set(ref, record);
    return record;
  });
}

async function syncQrMutationToFirestore(
  mutation: PendingQrMutation
): Promise<AttendanceRecord> {
  const attId = makeAttendanceId(mutation.eventId, mutation.memberId);
  const ref = doc(attendanceCol(mutation.gradeId), attId);
  const now = Date.now();

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.exists() ? (snap.data() as AttendanceRecord) : null;
    const sourcesSet = new Set<AttendanceSource>(existing?.sources ?? []);
    sourcesSet.add("qr");

    // Preserve online check edits if the member edited online after this QR scan
    const onlineIsNewer =
      typeof existing?.onlineSubmittedAt === "number" &&
      existing.onlineSubmittedAt > mutation.timestamp;

    const record: AttendanceRecord = {
      id: attId,
      eventId: mutation.eventId,
      memberId: mutation.memberId,
      memberName: mutation.memberName,
      yearId: mutation.yearId,
      checks: onlineIsNewer && existing ? existing.checks : { ...mutation.checks },
      sources: Array.from(sourcesSet),
      qrScannedAt: mutation.timestamp,
      ...(existing?.onlineSubmittedAt
        ? { onlineSubmittedAt: existing.onlineSubmittedAt }
        : {}),
      updatedAt: now,
    };

    tx.set(ref, record);
    return record;
  });
}

function mergePendingIntoRecord(
  existing: AttendanceRecord | undefined,
  mutation: PendingQrMutation
): AttendanceRecord {
  const sourcesSet = new Set<AttendanceSource>(existing?.sources ?? []);
  sourcesSet.add("qr");
  const onlineIsNewer =
    typeof existing?.onlineSubmittedAt === "number" &&
    existing.onlineSubmittedAt > mutation.timestamp;

  return {
    id: makeAttendanceId(mutation.eventId, mutation.memberId),
    eventId: mutation.eventId,
    memberId: mutation.memberId,
    memberName: mutation.memberName,
    yearId: mutation.yearId,
    checks: onlineIsNewer && existing ? existing.checks : { ...mutation.checks },
    sources: Array.from(sourcesSet),
    qrScannedAt: mutation.timestamp,
    ...(existing?.onlineSubmittedAt
      ? { onlineSubmittedAt: existing.onlineSubmittedAt }
      : {}),
    updatedAt: mutation.timestamp,
  };
}

export async function saveQrAttendance(
  gradeId: GradeId,
  event: EventItem,
  member: Member,
  checks: CheckState
): Promise<{ synced: boolean; record: AttendanceRecord }> {
  const mutation: PendingQrMutation = {
    id: makeMutationId(gradeId, event.id, member.id),
    gradeId,
    eventId: event.id,
    yearId: event.yearId,
    memberId: member.id,
    memberName: member.name,
    checks: { ...checks },
    timestamp: Date.now(),
  };

  // Persist locally first so offline never loses a scan
  await enqueueQrMutation(mutation);

  const cached = await getCachedEventAttendance(gradeId, event.id);
  const attId = makeAttendanceId(event.id, member.id);
  const existingLocal = cached.find((r) => r.id === attId);
  const optimistic = mergePendingIntoRecord(existingLocal, mutation);
  const updatedCache = [
    ...cached.filter((r) => r.id !== attId),
    optimistic,
  ];
  await cacheEventAttendanceLocally(gradeId, event.id, updatedCache);

  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      const syncedRecord = await syncQrMutationToFirestore(mutation);
      await removePendingMutation(mutation.id);
      return { synced: true, record: syncedRecord };
    } catch {
      // Fall through to offline pending state
    }
  }

  return { synced: false, record: optimistic };
}

export async function syncPendingQrQueue(
  gradeId?: GradeId
): Promise<{ syncedCount: number; remainingCount: number }> {
  const pending = await getPendingMutations(gradeId);
  if (pending.length === 0) return { syncedCount: 0, remainingCount: 0 };

  let syncedCount = 0;
  for (const item of pending) {
    try {
      await syncQrMutationToFirestore(item);
      await removePendingMutation(item.id);
      syncedCount += 1;
    } catch {
      // Stop early if network drops again
      break;
    }
  }
  const remaining = await getPendingMutations(gradeId);
  return { syncedCount, remainingCount: remaining.length };
}

export async function fetchEventAttendance(
  gradeId: GradeId,
  eventId: string
): Promise<AttendanceRecord[]> {
  let remote: AttendanceRecord[] = [];
  try {
    const q = query(attendanceCol(gradeId), where("eventId", "==", eventId));
    const snap = await getDocs(q);
    remote = snap.docs.map(
      (d) => ({ id: d.id, ...d.data() }) as AttendanceRecord
    );
    await cacheEventAttendanceLocally(gradeId, eventId, remote);
  } catch {
    remote = await getCachedEventAttendance(gradeId, eventId);
  }

  const pending = (await getPendingMutations(gradeId)).filter(
    (p) => p.eventId === eventId
  );
  if (pending.length === 0) return remote;

  const byId = new Map(remote.map((r) => [r.id, r]));
  for (const mut of pending) {
    const attId = makeAttendanceId(mut.eventId, mut.memberId);
    byId.set(attId, mergePendingIntoRecord(byId.get(attId), mut));
  }
  return Array.from(byId.values());
}

export async function fetchYearAttendance(
  gradeId: GradeId,
  yearId: string
): Promise<AttendanceRecord[]> {
  let remote: AttendanceRecord[] = [];
  try {
    const q = query(attendanceCol(gradeId), where("yearId", "==", yearId));
    const snap = await getDocs(q);
    remote = snap.docs.map(
      (d) => ({ id: d.id, ...d.data() }) as AttendanceRecord
    );
  } catch {
    remote = [];
  }

  const pending = (await getPendingMutations(gradeId)).filter(
    (p) => p.yearId === yearId
  );
  if (pending.length === 0) return remote;

  const byId = new Map(remote.map((r) => [r.id, r]));
  for (const mut of pending) {
    const attId = makeAttendanceId(mut.eventId, mut.memberId);
    byId.set(attId, mergePendingIntoRecord(byId.get(attId), mut));
  }
  return Array.from(byId.values());
}
