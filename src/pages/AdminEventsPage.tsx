import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Container,
  Form,
  Modal,
  Row,
  Spinner,
  Table,
} from "react-bootstrap";
import { useOutletContext } from "react-router-dom";
import {
  createCustomEvent,
  fetchEventAttendance,
  fetchEvents,
  fetchMembers,
  generateAndSaveYearEvents,
  setEventStatus,
  updateEventFields,
} from "../lib/attendanceService";
import { downloadCsv } from "../lib/csv";
import {
  formatArabicDate,
  formatLocalTodayIso,
  getCurrentActiveFridayIso,
  getDefaultAcademicStartYear,
  getYearId,
  isEventCurrentlyOpenForOnline,
} from "../lib/events";
import {
  CHECK_ITEMS,
  GRADE_META,
  hasOnlineLog,
  isPresentByQr,
} from "../types";
import type {
  AttendanceRecord,
  EventItem,
  EventStatus,
  GradeId,
  Member,
} from "../types";

const STATUS_BADGE: Record<EventStatus, { label: string; bg: string }> = {
  open: { label: "مفتوح للأونلاين", bg: "success" },
  upcoming: { label: "قادم", bg: "primary" },
  closed: { label: "مغلق", bg: "secondary" },
  cancelled: { label: "ملغى / إجازة", bg: "danger" },
};

export function AdminEventsPage() {
  const { gradeId } = useOutletContext<{ gradeId: GradeId }>();
  const grade = GRADE_META[gradeId];

  const defaultStartYear = getDefaultAcademicStartYear();
  const [startYear, setStartYear] = useState<number>(defaultStartYear);
  const yearId = getYearId(startYear);

  const [events, setEvents] = useState<EventItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [eventAttendance, setEventAttendance] = useState<AttendanceRecord[]>([]);
  const [loadingLog, setLoadingLog] = useState(false);

  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customDate, setCustomDate] = useState(formatLocalTodayIso());
  const [customTitle, setCustomTitle] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [evList, memList] = await Promise.all([
        fetchEvents(gradeId),
        fetchMembers(gradeId),
      ]);
      setEvents(evList);
      setMembers(memList);
    } catch (err) {
      setError(
        `تعذر تحميل الأحداث: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [gradeId]);

  useEffect(() => {
    void loadAll();
    setSelectedEvent(null);
  }, [loadAll]);

  const yearEvents = useMemo(
    () => events.filter((e) => e.yearId === yearId),
    [events, yearId]
  );

  const handleGenerateFridays = async () => {
    setGenerating(true);
    setError("");
    setInfo("");
    try {
      const count = await generateAndSaveYearEvents(gradeId, startYear);
      setInfo(
        count > 0
          ? `تم إنشاء ${count} يوم جمعة من 1 سبتمبر ${startYear} حتى 30 سبتمبر ${startYear + 1}.`
          : "جميع أيام الجمعة لهذه السنة موجودة بالفعل."
      );
      await loadAll();
    } catch (err) {
      setError(
        `تعذر إنشاء الجدول: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleStatusChange = async (event: EventItem, status: EventStatus) => {
    try {
      await setEventStatus(gradeId, event.id, status, events);
      await loadAll();
    } catch (err) {
      setError(
        `تعذر تحديث الحالة: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleRename = async (event: EventItem) => {
    const nextTitle = window.prompt("اسم الحدث الجديد:", event.title);
    if (!nextTitle || nextTitle.trim() === event.title) return;
    try {
      await updateEventFields(gradeId, event.id, { title: nextTitle.trim() });
      await loadAll();
    } catch (err) {
      setError(
        `تعذر تعديل الاسم: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || !customDate) return;
    try {
      await createCustomEvent(gradeId, {
        date: customDate,
        title: customTitle,
        yearId,
      });
      setShowCustomModal(false);
      setCustomTitle("");
      await loadAll();
    } catch (err) {
      setError(
        `تعذر إضافة الحدث: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleOpenLog = async (event: EventItem) => {
    setSelectedEvent(event);
    setLoadingLog(true);
    try {
      const list = await fetchEventAttendance(gradeId, event.id);
      setEventAttendance(list);
    } catch (err) {
      setError(
        `تعذر تحميل سجل الحدث: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoadingLog(false);
    }
  };

  const eventLogRows = useMemo(() => {
    const byMember = new Map(eventAttendance.map((r) => [r.memberId, r]));
    const activeMembers = members.filter((m) => m.active);
    const extraRecords = eventAttendance.filter(
      (r) => !activeMembers.some((m) => m.id === r.memberId)
    );

    const rows = activeMembers.map((member) => {
      const record = byMember.get(member.id) ?? null;
      return { memberId: member.id, memberName: member.name, record };
    });
    for (const r of extraRecords) {
      rows.push({
        memberId: r.memberId,
        memberName: r.memberName,
        record: r,
      });
    }
    return rows;
  }, [eventAttendance, members]);

  const handleExportEventLog = () => {
    if (!selectedEvent) return;
    const headers = [
      "الاسم",
      "الحضور",
      "طريقة التسجيل",
      ...CHECK_ITEMS.map((c) => c.label),
    ];
    const rows = eventLogRows.map(({ memberName, record }) => {
      const present = isPresentByQr(record);
      const online = hasOnlineLog(record);
      const sourceText =
        present && online
          ? "QR + أونلاين"
          : present
            ? "QR"
            : online
              ? "أونلاين فقط"
              : "لم يسجل";
      return [
        memberName,
        present ? "حاضر" : "غائب",
        sourceText,
        ...CHECK_ITEMS.map((c) => (record?.checks[c.key] ? "نعم" : "لا")),
      ];
    });
    downloadCsv(`event_${gradeId}_${selectedEvent.date}.csv`, headers, rows);
  };

  return (
    <Container fluid="lg" className="py-4">
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <div>
          <h2 className="h4 fw-bold mb-1">
            جدول الجمع والأحداث — {grade.label}
          </h2>
          <p className="text-muted small mb-0">
            كل جمعة من 1 سبتمبر {startYear} إلى 30 سبتمبر {startYear + 1}
          </p>
        </div>

        <div className="d-flex gap-2 flex-wrap align-items-center">
          <Form.Select
            style={{ width: "auto" }}
            value={startYear}
            onChange={(e) => setStartYear(Number(e.target.value))}
          >
            {[defaultStartYear - 1, defaultStartYear, defaultStartYear + 1].map(
              (yr) => (
                <option key={yr} value={yr}>
                  سنة {yr}–{yr + 1}
                </option>
              )
            )}
          </Form.Select>

          <Button
            variant="primary"
            disabled={generating}
            onClick={() => void handleGenerateFridays()}
          >
            {generating ? "جاري الإنشاء..." : "إنشاء جمع السنة"}
          </Button>

          <Button
            variant="outline-success"
            onClick={() => setShowCustomModal(true)}
          >
            + حدث خاص
          </Button>
        </div>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}
      {info && <Alert variant="success">{info}</Alert>}

      {selectedEvent && (
        <Card className="mb-4 shadow-sm border-primary">
          <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2 bg-primary bg-opacity-10">
            <div>
              <strong>سجل الحدث:</strong> {selectedEvent.title} (
              {formatArabicDate(selectedEvent.date)})
            </div>
            <div className="d-flex gap-2">
              <Button
                size="sm"
                variant="success"
                onClick={handleExportEventLog}
                disabled={loadingLog}
              >
                تصدير Excel (CSV)
              </Button>
              <Button
                size="sm"
                variant="outline-secondary"
                onClick={() => setSelectedEvent(null)}
              >
                إغلاق السجل
              </Button>
            </div>
          </Card.Header>
          <Card.Body className="p-0">
            {loadingLog ? (
              <div className="text-center py-4">
                <Spinner animation="border" />
              </div>
            ) : (
              <Table responsive striped hover className="mb-0 align-middle">
                <thead className="table-light">
                  <tr>
                    <th>الاسم</th>
                    <th>الحالة</th>
                    <th>المصدر</th>
                    {CHECK_ITEMS.map((c) => (
                      <th key={c.key}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {eventLogRows.map(({ memberId, memberName, record }) => {
                    const present = isPresentByQr(record);
                    const online = hasOnlineLog(record);
                    return (
                      <tr key={memberId}>
                        <td className="fw-semibold">{memberName}</td>
                        <td>
                          <Badge bg={present ? "success" : "danger"}>
                            {present ? "حاضر" : "غائب"}
                          </Badge>
                        </td>
                        <td>
                          {present && online ? (
                            <Badge bg="info">QR + أونلاين</Badge>
                          ) : present ? (
                            <Badge bg="primary">QR</Badge>
                          ) : online ? (
                            <Badge bg="warning" text="dark">
                              أونلاين فقط
                            </Badge>
                          ) : (
                            <span className="text-muted small">لم يسجل</span>
                          )}
                        </td>
                        {CHECK_ITEMS.map((c) => (
                          <td key={c.key}>
                            {record?.checks[c.key] ? "✔️" : "—"}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card.Body>
        </Card>
      )}

      {loading ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : (
        <Card className="shadow-sm border-0">
          <Table responsive hover className="mb-0 align-middle">
            <thead className="table-light">
              <tr>
                <th>#</th>
                <th>التاريخ</th>
                <th>العنوان</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {yearEvents.map((ev, idx) => {
                const autoOpen = isEventCurrentlyOpenForOnline(ev);
                const activeFridayIso = getCurrentActiveFridayIso();
                const isPastFriday =
                  ev.status === "upcoming" &&
                  ev.isFriday &&
                  ev.date < activeFridayIso;
                const badge =
                  autoOpen && ev.status === "upcoming"
                    ? { label: "مفتوح تلقائياً هذا الأسبوع", bg: "success" }
                    : isPastFriday
                      ? { label: "منتهي", bg: "secondary" }
                      : STATUS_BADGE[ev.status];
                return (
                  <tr key={ev.id}>
                    <td>{idx + 1}</td>
                    <td dir="ltr" className="text-end">
                      {ev.date}
                    </td>
                    <td>
                      <span className="fw-semibold">{ev.title}</span>
                      {!ev.isFriday && (
                        <Badge bg="info" className="ms-2">
                          حدث خاص
                        </Badge>
                      )}
                    </td>
                    <td>
                      <Badge bg={badge.bg}>{badge.label}</Badge>
                    </td>
                    <td>
                      <div className="d-flex gap-1 flex-wrap">
                        <Button
                          size="sm"
                          variant="outline-primary"
                          onClick={() => void handleOpenLog(ev)}
                        >
                          السجل
                        </Button>
                        {ev.status !== "open" && ev.status !== "cancelled" && (
                          <Button
                            size="sm"
                            variant="outline-success"
                            onClick={() => void handleStatusChange(ev, "open")}
                          >
                            فتح للأونلاين
                          </Button>
                        )}
                        {ev.status === "open" && (
                          <Button
                            size="sm"
                            variant="outline-secondary"
                            onClick={() => void handleStatusChange(ev, "closed")}
                          >
                            إغلاق
                          </Button>
                        )}
                        {ev.status !== "cancelled" ? (
                          <Button
                            size="sm"
                            variant="outline-danger"
                            onClick={() =>
                              void handleStatusChange(ev, "cancelled")
                            }
                          >
                            إلغاء
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline-warning"
                            onClick={() =>
                              void handleStatusChange(ev, "upcoming")
                            }
                          >
                            استعادة
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline-dark"
                          onClick={() => void handleRename(ev)}
                        >
                          تعديل
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {yearEvents.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-4">
                    لا توجد أحداث لهذه السنة. اضغط على "إنشاء جمع السنة" بالأعلى.
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      )}

      <Modal
        show={showCustomModal}
        onHide={() => setShowCustomModal(false)}
        centered
      >
        <Modal.Header closeButton>
          <Modal.Title>إضافة حدث خاص</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleCreateCustom}>
          <Modal.Body>
            <Row className="g-3">
              <Col xs={12}>
                <Form.Label>عنوان الحدث</Form.Label>
                <Form.Control
                  required
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="مثال: يوم روحي / مؤتمر"
                />
              </Col>
              <Col xs={12}>
                <Form.Label>التاريخ</Form.Label>
                <Form.Control
                  type="date"
                  required
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button
              variant="secondary"
              onClick={() => setShowCustomModal(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" variant="primary">
              إضافة
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </Container>
  );
}
