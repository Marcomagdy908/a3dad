export type GradeId = "grade1" | "grade2";

export const GRADE_META: Record<
  GradeId,
  { id: GradeId; label: string; shortLabel: string; badgeVariant: string }
> = {
  grade1: {
    id: "grade1",
    label: "أولى إعدادي خدام",
    shortLabel: "أولى",
    badgeVariant: "primary",
  },
  grade2: {
    id: "grade2",
    label: "ثانية إعدادي خدام",
    shortLabel: "ثانية",
    badgeVariant: "success",
  },
};

export function isValidGradeId(value: string | undefined): value is GradeId {
  return value === "grade1" || value === "grade2";
}

export type CheckKey = "قداس" | "تناول" | "اعتراف" | "ادوات" | "صلاة" | "صوم";

export type CheckState = Record<CheckKey, boolean>;

export const CHECK_ITEMS: { key: CheckKey; label: string }[] = [
  { key: "قداس", label: "القداس" },
  { key: "تناول", label: "التناول" },
  { key: "اعتراف", label: "اعتراف" },
  { key: "ادوات", label: "الأدوات" },
  { key: "صلاة", label: "الصلاة" },
  { key: "صوم", label: "الصوم" },
];

export function createEmptyChecks(): CheckState {
  return {
    قداس: false,
    تناول: false,
    اعتراف: false,
    ادوات: false,
    صلاة: false,
    صوم: false,
  };
}

export type AttendanceSource = "qr" | "online";

export type EventStatus = "upcoming" | "open" | "closed" | "cancelled";

export interface Member {
  id: string;
  name: string;
  normalizedName: string;
  phone?: string;
  active: boolean;
  qrPayload: string;
  createdAt: number;
}

export interface EventItem {
  id: string;
  yearId: string;
  date: string; // YYYY-MM-DD
  title: string;
  isFriday: boolean;
  status: EventStatus;
  opensAt?: number;
  closesAt?: number;
  createdAt: number;
}

export interface AttendanceRecord {
  id: string; // `${eventId}_${memberId}`
  eventId: string;
  memberId: string;
  memberName: string;
  yearId: string;
  checks: CheckState;
  sources: AttendanceSource[];
  qrScannedAt?: number;
  onlineSubmittedAt?: number;
  updatedAt: number;
}

export interface PendingQrMutation {
  id: string; // `${gradeId}__${eventId}__${memberId}`
  gradeId: GradeId;
  eventId: string;
  yearId: string;
  memberId: string;
  memberName: string;
  checks: CheckState;
  timestamp: number;
}

export function isPresentByQr(record?: Pick<AttendanceRecord, "sources"> | null): boolean {
  return Boolean(record?.sources?.includes("qr"));
}

export function hasOnlineLog(record?: Pick<AttendanceRecord, "sources"> | null): boolean {
  return Boolean(record?.sources?.includes("online"));
}
