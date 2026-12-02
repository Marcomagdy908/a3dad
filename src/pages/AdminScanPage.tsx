import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Container,
  Form,
  ListGroup,
  Row,
  Spinner,
} from "react-bootstrap";
import { Link, useOutletContext } from "react-router-dom";
import { ChecklistForm } from "../components/ChecklistForm";
import { notifySyncUpdated, useSyncStatus } from "../hooks/useSyncStatus";
import { normalizeArabic, resolveMemberFromQr } from "../lib/arabic";
import {
  fetchEventAttendance,
  fetchEvents,
  fetchMembers,
  saveQrAttendance,
} from "../lib/attendanceService";
import {
  formatArabicDate,
  isEventCurrentlyOpenForOnline,
  pickDefaultEventId,
} from "../lib/events";
import {
  createEmptyChecks,
  GRADE_META,
  hasOnlineLog,
  isPresentByQr,
} from "../types";
import type {
  AttendanceRecord,
  CheckKey,
  CheckState,
  EventItem,
  GradeId,
  Member,
} from "../types";

export function AdminScanPage() {
  const { gradeId } = useOutletContext<{ gradeId: GradeId }>();
  const grade = GRADE_META[gradeId];
  const { isOnline } = useSyncStatus(gradeId);

  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [attendanceMap, setAttendanceMap] = useState<
    Map<string, AttendanceRecord>
  >(new Map());

  const [scannedMember, setScannedMember] = useState<Member | null>(null);
  const [checks, setChecks] = useState<CheckState>(createEmptyChecks);
  const [manualSearch, setManualSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [statusBanner, setStatusBanner] = useState<{
    variant: "success" | "warning";
    text: string;
  } | null>(null);

  const scannerId = "html5qr-code-full-region";
  const membersRef = useRef<Member[]>(members);
  membersRef.current = members;

  const attendanceRef = useRef<Map<string, AttendanceRecord>>(attendanceMap);
  attendanceRef.current = attendanceMap;

  const loadBaseData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [evList, memList] = await Promise.all([
        fetchEvents(gradeId),
        fetchMembers(gradeId),
      ]);
      const activeEvents = evList.filter(
        (e) => e.status !== "cancelled" && (!e.isFriday || e.date >= "2026-12-04")
      );
      setEvents(activeEvents);
      setMembers(memList.filter((m) => m.active));
      setSelectedEventId((prev) =>
        prev && activeEvents.some((e) => e.id === prev)
          ? prev
          : pickDefaultEventId(activeEvents)
      );
    } catch (err) {
      setError(
        `تعذر تحميل البيانات: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [gradeId]);

  useEffect(() => {
    setScannedMember(null);
    setStatusBanner(null);
    setSelectedEventId("");
    void loadBaseData();
  }, [loadBaseData]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId]
  );

  useEffect(() => {
    if (!selectedEventId) return;
    let cancelled = false;
    async function loadEventAttendance() {
      try {
        const list = await fetchEventAttendance(gradeId, selectedEventId);
        if (cancelled) return;
        setAttendanceMap(new Map(list.map((r) => [r.memberId, r])));
      } catch {
        // Keep current map if offline cache empty
      }
    }
    void loadEventAttendance();
    return () => {
      cancelled = true;
    };
  }, [gradeId, selectedEventId]);

  const selectMemberForChecks = useCallback((member: Member) => {
    const existing = attendanceRef.current.get(member.id);
    setScannedMember(member);
    setChecks(existing ? { ...existing.checks } : createEmptyChecks());
    setError("");
    setStatusBanner(null);
  }, []);

  useEffect(() => {
    if (loading || !selectedEventId || scannedMember) return;

    let active = true;
    const scanner = new Html5Qrcode(scannerId, false);

    const onScanSuccess = async (decodedText: string) => {
      if (!active) return;
      try {
        if (scanner.isScanning) {
          await scanner.stop();
        }
      } catch {
        // Ignore stop errors
      }
      if (!active) return;

      const resolved = resolveMemberFromQr(
        decodedText,
        membersRef.current,
        gradeId
      );

      if (resolved.wrongGradeId) {
        setError(
          `هذا الكود خاص بمرحلة "${GRADE_META[resolved.wrongGradeId].label}" وليس "${grade.label}".`
        );
        return;
      }

      if (!resolved.member) {
        setError(`كود غير معروف في قائمة ${grade.label}: ${decodedText}`);
        return;
      }

      selectMemberForChecks(resolved.member);
    };

    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          void onScanSuccess(text);
        },
        () => {
          // Ignore per-frame decode misses
        }
      )
      .catch((err) => {
        if (active) {
          setError(`تعذر تشغيل الكاميرا: ${String(err)}`);
        }
      });

    return () => {
      active = false;
      if (scanner.isScanning) {
        scanner.stop().catch(() => {});
      }
    };
  }, [grade.label, gradeId, loading, scannedMember, selectedEventId, selectMemberForChecks]);

  const handleCheckChange = (key: CheckKey, checked: boolean) => {
    setChecks((prev) => ({ ...prev, [key]: checked }));
  };

  const handleSaveAndNext = async () => {
    if (!selectedEvent || !scannedMember) return;
    setSaving(true);
    setError("");
    try {
      const result = await saveQrAttendance(
        gradeId,
        selectedEvent,
        scannedMember,
        checks
      );
      setAttendanceMap((prev) => {
        const next = new Map(prev);
        next.set(scannedMember.id, result.record);
        return next;
      });
      notifySyncUpdated();
      setStatusBanner({
        variant: result.synced ? "success" : "warning",
        text: result.synced
          ? `تم حفظ ومزامنة "${scannedMember.name}" بنجاح.`
          : `تم حفظ "${scannedMember.name}" أوفلاين — ستتم المزامنة تلقائياً عند الاتصال.`,
      });
      setScannedMember(null);
      setChecks(createEmptyChecks());
      setManualSearch("");
    } catch (err) {
      setError(
        `تعذر الحفظ: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  const manualMatches = useMemo(() => {
    const q = normalizeArabic(manualSearch);
    if (!q) return [];
    return members.filter((m) => m.normalizedName.includes(q)).slice(0, 8);
  }, [manualSearch, members]);

  const scannedCount = useMemo(
    () => Array.from(attendanceMap.values()).filter(isPresentByQr).length,
    [attendanceMap]
  );

  return (
    <Container fluid="lg" className="py-4" style={{ maxWidth: 820 }}>
      <Card className="shadow-sm border-0 mb-3">
        <Card.Body>
          <Row className="g-3 align-items-center">
            <Col md={7}>
              <div className="small text-muted mb-1">
                الحدث الحالي للمسح ({grade.label}):
              </div>
              {selectedEvent ? (
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <span className="fs-5 fw-bold">{selectedEvent.title}</span>
                  <Badge
                    bg={
                      isEventCurrentlyOpenForOnline(selectedEvent)
                        ? "success"
                        : "primary"
                    }
                  >
                    {isEventCurrentlyOpenForOnline(selectedEvent)
                      ? "مفتوح الآن"
                      : "الحدث القادم"}
                  </Badge>
                </div>
              ) : (
                <div className="text-muted">لا يوجد حدث متاح حالياً</div>
              )}
            </Col>
            <Col md={5} className="text-md-end">
              <div className="small text-muted mb-1">
                حالة الاتصال:{" "}
                <Badge bg={isOnline ? "success" : "warning"} text={isOnline ? "light" : "dark"}>
                  {isOnline ? "متصل" : "وضع الأوفلاين"}
                </Badge>
              </div>
              <div className="fw-semibold">
                تم مسحهم في هذا الحدث: {scannedCount} / {members.length}
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {error && <Alert variant="danger">{error}</Alert>}
      {statusBanner && (
        <Alert variant={statusBanner.variant}>{statusBanner.text}</Alert>
      )}

      {loading ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : events.length === 0 ? (
        <Alert variant="warning">
          لا توجد أحداث لهذه المرحلة بعد.{" "}
          <Link to={`/admin/${gradeId}/events`}>
            اضغط هنا لإنشاء جدول الجمع
          </Link>
        </Alert>
      ) : scannedMember ? (
        <Card className="shadow-sm border-success">
          <Card.Body className="p-4">
            <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
              <div>
                <Badge bg="success" className="mb-2">
                  تم التعرف على الكود
                </Badge>
                <h3 className="h4 fw-bold mb-1">{scannedMember.name}</h3>
                {selectedEvent && (
                  <div className="text-muted small">
                    {selectedEvent.title} — {formatArabicDate(selectedEvent.date)}
                  </div>
                )}
              </div>

              {hasOnlineLog(attendanceMap.get(scannedMember.id)) && (
                <Badge bg="info">
                  مسجل مسبقاً أونلاين (تم تحميل اختياراته)
                </Badge>
              )}
            </div>

            <div className="mb-4">
              <Form.Label className="fw-semibold mb-2">
                البنود:
              </Form.Label>
              <ChecklistForm
                checks={checks}
                onChange={handleCheckChange}
                idPrefix="qr"
              />
            </div>

            <div className="d-flex gap-2 flex-wrap">
              <Button
                variant="success"
                size="lg"
                disabled={saving}
                onClick={() => void handleSaveAndNext()}
              >
                {saving ? "جاري الحفظ..." : "حفظ ومسح التالي"}
              </Button>
              <Button
                variant="outline-secondary"
                size="lg"
                disabled={saving}
                onClick={() => {
                  setScannedMember(null);
                  setChecks(createEmptyChecks());
                }}
              >
                إلغاء
              </Button>
            </div>
          </Card.Body>
        </Card>
      ) : (
        <Row className="g-3">
          <Col md={7}>
            <Card className="shadow-sm border-0">
              <Card.Body>
                <h3 className="h5 fw-bold mb-2">ماسح كود QR</h3>
                <p className="text-muted small mb-3">
                  وجّه الكاميرا نحو كود الشخص. يعمل المسح حتى بدون إنترنت.
                </p>
                <div
                  id={scannerId}
                  style={{ width: "100%", maxWidth: "460px", margin: "0 auto" }}
                />
              </Card.Body>
            </Card>
          </Col>

          <Col md={5}>
            <Card className="shadow-sm border-0 h-100">
              <Card.Body>
                <h3 className="h6 fw-bold mb-2">بحث يدوي (احتياطي)</h3>
                <p className="text-muted small mb-2">
                  في حال عدم توفر الكود مع الشخص، يمكنك اختيار اسمه يدوياً لتسجيل حضوره:
                </p>
                <Form.Control
                  type="text"
                  placeholder="اكتب الاسم..."
                  value={manualSearch}
                  onChange={(e) => setManualSearch(e.target.value)}
                />
                {manualMatches.length > 0 && (
                  <ListGroup className="mt-2">
                    {manualMatches.map((m) => (
                      <ListGroup.Item
                        key={m.id}
                        action
                        onClick={() => selectMemberForChecks(m)}
                        className="d-flex justify-content-between align-items-center"
                      >
                        <span>{m.name}</span>
                        {isPresentByQr(attendanceMap.get(m.id)) && (
                          <Badge bg="success">تم مسحه</Badge>
                        )}
                      </ListGroup.Item>
                    ))}
                  </ListGroup>
                )}
              </Card.Body>
            </Card>
          </Col>
        </Row>
      )}
    </Container>
  );
}
