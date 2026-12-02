import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  Form,
  ListGroup,
  Spinner,
} from "react-bootstrap";
import { ChecklistForm } from "../components/ChecklistForm";
import { normalizeArabic } from "../lib/arabic";
import {
  fetchMembers,
  fetchNextUpcomingEvent,
  fetchOpenEvent,
  fetchSingleAttendance,
  submitOnlineAttendance,
} from "../lib/attendanceService";
import { formatArabicDate, getNextFridayIso } from "../lib/events";
import {
  createEmptyChecks,
  GRADE_META,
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

interface OnlineCheckInPageProps {
  gradeId: GradeId;
}

export function OnlineCheckInPage({ gradeId }: OnlineCheckInPageProps) {
  const grade = GRADE_META[gradeId];

  const [loading, setLoading] = useState(true);
  const [openEvent, setOpenEvent] = useState<EventItem | null>(null);
  const [nextEvent, setNextEvent] = useState<EventItem | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [searchText, setSearchText] = useState("");
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [existingRecord, setExistingRecord] =
    useState<AttendanceRecord | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);

  const [checks, setChecks] = useState<CheckState>(createEmptyChecks);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      setSelectedMember(null);
      setExistingRecord(null);
      setSearchText("");
      setChecks(createEmptyChecks());
      setSuccessMessage("");
      try {
        const [ev, upcoming, list] = await Promise.all([
          fetchOpenEvent(gradeId),
          fetchNextUpcomingEvent(gradeId),
          fetchMembers(gradeId),
        ]);
        if (cancelled) return;
        setOpenEvent(ev);
        setNextEvent(upcoming);
        setMembers(list.filter((m) => m.active));
      } catch (err) {
        if (!cancelled) {
          setError(
            `تعذر تحميل بيانات المرحلة: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [gradeId]);

  const filteredMembers = useMemo(() => {
    const q = normalizeArabic(searchText);
    if (!q) return members.slice(0, 20);
    return members.filter((m) => m.normalizedName.includes(q)).slice(0, 20);
  }, [members, searchText]);

  const handleSelectMember = async (member: Member) => {
    setSelectedMember(member);
    setSearchText(member.name);
    setSuccessMessage("");
    setError("");
    if (!openEvent) return;

    setLoadingExisting(true);
    try {
      const existing = await fetchSingleAttendance(
        gradeId,
        openEvent.id,
        member.id
      );
      setExistingRecord(existing);
      setChecks(existing ? { ...existing.checks } : createEmptyChecks());
    } catch {
      setExistingRecord(null);
      setChecks(createEmptyChecks());
    } finally {
      setLoadingExisting(false);
    }
  };

  const handleCheckChange = (key: CheckKey, checked: boolean) => {
    setChecks((prev) => ({ ...prev, [key]: checked }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openEvent || !selectedMember) return;
    if (!navigator.onLine) {
      setError("التسجيل الأونلاين يحتاج إلى اتصال بالإنترنت.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccessMessage("");
    try {
      const saved = await submitOnlineAttendance(
        gradeId,
        openEvent,
        selectedMember,
        checks
      );
      setExistingRecord(saved);
      setSuccessMessage(
        isPresentByQr(saved)
          ? `تم تحديث بياناتك بنجاح يا ${selectedMember.name} (مسجل حضور بالـ QR).`
          : `تم تسجيل متابعتك أونلاين بنجاح يا ${selectedMember.name}.`
      );
    } catch (err) {
      setError(
        `حدث خطأ أثناء الحفظ: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container className="py-4" style={{ maxWidth: 680 }}>
      <Card className="shadow-sm border-0">
        <Card.Body className="p-4">
          <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <div>
              <Badge bg={grade.badgeVariant} className="mb-2">
                {grade.label}
              </Badge>
              <h2 className="h4 fw-bold mb-0">تسجيل المتابعة الأسبوعية أونلاين</h2>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-5">
              <Spinner animation="border" />
              <p className="text-muted mt-2 mb-0">جاري التحميل...</p>
            </div>
          ) : !openEvent ? (
            <Alert variant="warning" className="mb-0">
              {nextEvent ? (
                <>
                  التسجيل الأونلاين لـ {grade.label} سيبدأ تلقائياً يوم الجمعة{" "}
                  <strong>{formatArabicDate(nextEvent.date)}</strong> الساعة
                  12:00 صباحاً.
                </>
              ) : (
                <>
                  لا يوجد يوم متابعة مفتوح للتسجيل الأونلاين حالياً لـ{" "}
                  {grade.label}.
                </>
              )}
            </Alert>
          ) : (
            <>
              <Alert variant="info" className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div>
                  <div>
                    <strong>الحدث المفتوح:</strong> {openEvent.title}
                  </div>
                  {openEvent.isFriday && (
                    <div className="small text-muted mt-1">
                      مفتوح من الجمعة {formatArabicDate(openEvent.date)} (12:00 ص) حتى الجمعة{" "}
                      {formatArabicDate(getNextFridayIso(openEvent.date))} (12:00 ص)
                    </div>
                  )}
                </div>
                <Badge bg="success">متاح للتسجيل</Badge>
              </Alert>

              {error && <Alert variant="danger">{error}</Alert>}
              {successMessage && <Alert variant="success">{successMessage}</Alert>}

              <Form onSubmit={handleSubmit}>
                <Form.Group className="mb-3">
                  <Form.Label className="fw-semibold">
                    ابحث واختر اسمك:
                  </Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="اكتب اسمك للبحث..."
                    value={searchText}
                    onChange={(e) => {
                      setSearchText(e.target.value);
                      if (selectedMember && e.target.value !== selectedMember.name) {
                        setSelectedMember(null);
                        setExistingRecord(null);
                      }
                    }}
                  />
                  {!selectedMember && members.length > 0 && (
                    <ListGroup className="mt-2" style={{ maxHeight: 220, overflowY: "auto" }}>
                      {filteredMembers.length > 0 ? (
                        filteredMembers.map((member) => (
                          <ListGroup.Item
                            key={member.id}
                            action
                            type="button"
                            onClick={() => void handleSelectMember(member)}
                          >
                            {member.name}
                          </ListGroup.Item>
                        ))
                      ) : (
                        <ListGroup.Item disabled className="text-muted">
                          لا يوجد اسم مطابق
                        </ListGroup.Item>
                      )}
                    </ListGroup>
                  )}
                  {members.length === 0 && (
                    <Form.Text className="text-danger">
                      لم يتم إضافة أسماء لهذه المرحلة بعد.
                    </Form.Text>
                  )}
                </Form.Group>

                {selectedMember && (
                  <>
                    <div className="d-flex justify-content-between align-items-center mb-3 p-2 bg-light rounded border flex-wrap gap-2">
                      <div>
                        <strong>الاسم المختار:</strong> {selectedMember.name}
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        {existingRecord && (
                          <Badge
                            bg={
                              isPresentByQr(existingRecord)
                                ? "success"
                                : "secondary"
                            }
                          >
                            {isPresentByQr(existingRecord)
                              ? "تم المسح بالـ QR (حاضر) — يمكنك تعديل البنود"
                              : "مسجل أونلاين (بدون حضور QR) — يمكنك التعديل"}
                          </Badge>
                        )}
                        <Button
                          variant="outline-secondary"
                          size="sm"
                          type="button"
                          onClick={() => {
                            setSelectedMember(null);
                            setExistingRecord(null);
                            setSearchText("");
                            setChecks(createEmptyChecks());
                          }}
                        >
                          تغيير الاسم
                        </Button>
                      </div>
                    </div>

                    {loadingExisting ? (
                      <div className="text-center py-3">
                        <Spinner animation="border" size="sm" />
                      </div>
                    ) : (
                      <Form.Group className="mb-4">
                        <Form.Label className="fw-semibold mb-2">
                          اختر البنود:
                        </Form.Label>
                        <ChecklistForm
                          checks={checks}
                          onChange={handleCheckChange}
                          idPrefix="online"
                        />
                      </Form.Group>
                    )}

                    <div className="d-grid">
                      <Button
                        type="submit"
                        variant={grade.badgeVariant}
                        size="lg"
                        disabled={submitting || loadingExisting}
                      >
                        {submitting
                          ? "جاري الحفظ..."
                          : existingRecord
                            ? "تحديث التسجيل"
                            : "حفظ التسجيل"}
                      </Button>
                    </div>
                  </>
                )}
              </Form>
            </>
          )}
        </Card.Body>
      </Card>
    </Container>
  );
}
