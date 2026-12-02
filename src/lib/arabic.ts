import { isValidGradeId } from "../types";
import type { GradeId, Member } from "../types";

export function normalizeArabic(input: string): string {
  return input
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, "") // Remove tashkeel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function buildQrPayload(gradeId: GradeId, memberId: string): string {
  return `a3dad:v1:${gradeId}:${memberId}`;
}

export interface ParsedQr {
  gradeId?: GradeId;
  memberId?: string;
  raw: string;
}

export function parseQrPayload(rawText: string): ParsedQr {
  const raw = rawText.trim();
  const parts = raw.split(":");
  if (parts.length === 4 && parts[0] === "a3dad" && parts[1] === "v1") {
    const gradeId = isValidGradeId(parts[2]) ? parts[2] : undefined;
    const memberId = parts[3] || undefined;
    return { gradeId, memberId, raw };
  }
  return { raw };
}

export function resolveMemberFromQr(
  rawText: string,
  members: Member[],
  expectedGradeId: GradeId
): { member?: Member; wrongGradeId?: GradeId } {
  const parsed = parseQrPayload(rawText);
  if (parsed.gradeId && parsed.gradeId !== expectedGradeId) {
    return { wrongGradeId: parsed.gradeId };
  }
  if (parsed.memberId) {
    const byId = members.find((m) => m.id === parsed.memberId);
    if (byId) return { member: byId };
  }
  const byExact = members.find(
    (m) => m.id === parsed.raw || m.qrPayload === parsed.raw
  );
  if (byExact) return { member: byExact };

  const normalized = normalizeArabic(parsed.raw);
  const byName = members.find((m) => m.normalizedName === normalized);
  return { member: byName };
}
