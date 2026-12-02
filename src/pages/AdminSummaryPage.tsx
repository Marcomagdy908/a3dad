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
  fetchEvents,
  fetchMembers,
  fetchYearAttendance,
} from "../lib/attendanceService";
import { downloadCsv } from "../lib/csv";
import { normalizeArabic } from "../lib/arabic";
import {
  formatArabicDate,
  formatLocalTodayIso,
  getDefaultAcademicStartYear,
  getYearId,
} from "../lib/events";
import {
  CHECK_ITEMS,
  GRADE_META,
  hasOnlineLog,
  isPresentByQr,
} from "../types";
import type {
  AttendanceRecord,
  CheckKey,
  EventItem,
  GradeId,
  Member,
} from "../types";

interface PersonSummary {
  member: Member;
  qrPresentCount: number;
  onlineOnlyCount: number;
  totalEvents: number;
  attendancePct: number;
  checkCounts: Record<CheckKey, number>;
  recordsByEvent: Map<string, AttendanceRecord>;
}

export function AdminSummaryPage() {
  const { gradeId } = useOutletContext<{ gradeId: GradeId }>();
  const grade = GRADE_META[gradeId];

  const defaultStartYear = getDefaultAcademicStartYear();
  const [startYear, setStartYear] = useState<number>(defaultStartYear);
  const yearId = getYearId(startYear);

  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [scopeMode, setScopeMode] = useState<"held" | "all">("held");
  const [onlyLowAttendance, setOnlyLowAttendance] = useState(false);

  const [detailPerson, setDetailPerson] = useState<PersonSummary | null>(null);

  const loadSummaryData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [memList, evList, attList] = await Promise.all([
        fetchMembers(gradeId),
        fetchEvents(gradeId),
        fetchYearAttendance(gradeId, yearId),
      ]);
      setMembers(memList);
      setEvents(evList);
      setAttendance(attList);
    } catch (err) {
      setError(
        `تعذر تحميل الملخص: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [gradeId, yearId]);

  useEffect(() => {
    setDetailPerson(null);
    void loadSummaryData();
  }, [loadSummaryData]);

  const relevantEvents = useMemo(() => {
    const today = formatLocalTodayIso();
    const eventsWithAttendance = new Set(attendance.map((a) => a.eventId));

    return events.filter((ev) => {
      if (ev.yearId !== yearId || ev.status === "cancelled") return false;
      if (fromDate && ev.date < fromDate) return false;
      if (toDate && ev.date > toDate) return false;
      if (scopeMode === "held") {
        return (
          ev.date <= today ||
          ev.status === "open" ||
          ev.status === "closed" ||
          eventsWithAttendance.has(ev.id)
        );
      }
      return true;
    });
  }, [attendance, events, fromDate, scopeMode, toDate, yearId]);

  const summaries = useMemo<PersonSummary[]>(() => {
    const relevantEventIds = new Set(relevantEvents.map((e) => e.id));
    const byMember = new Map<string, Map<string, AttendanceRecord>>();

    for (const rec of attendance) {
      if (!relevantEventIds.has(rec.eventId)) continue;
      let map = byMember.get(rec.memberId);
      if (!map) {
        map = new Map();
        byMember.set(rec.memberId, map);
      }
      map.set(rec.eventId, rec);
    }

    const totalEvents = relevantEvents.length;
    const activeMembers = members.filter((m) => m.active);

    return activeMembers.map((member) => {
      const recordsByEvent = byMember.get(member.id) ?? new Map();
      let qrPresentCount = 0;
      let onlineOnlyCount = 0;
      const checkCounts: Record<CheckKey, number> = {
        قداس: 0,
        تناول: 0,
        اعتراف: 0,
        ادوات: 0,
        صلاة: 0,
        صوم: 0,
      };

      for (const rec of recordsByEvent.values()) {
        if (isPresentByQr(rec)) {
          qrPresentCount += 1;
        } else if (hasOnlineLog(rec)) {
          onlineOnlyCount += 1;
        }
        for (const { key } of CHECK_ITEMS) {
          if (rec.checks[key]) checkCounts[key] += 1;
        }
      }

      const attendancePct =
        totalEvents > 0 ? Math.round((qrPresentCount / totalEvents) * 100) : 0;

      return {
        member,
        qrPresentCount,
        onlineOnlyCount,
        totalEvents,
        attendancePct,
        checkCounts,
        recordsByEvent,
      };
    });
  }, [attendance, members, relevantEvents]);

  const filteredSummaries = useMemo(() => {
    const q = normalizeArabic(search);
    return summaries.filter((s) => {
      if (q && !s.member.normalizedName.includes(q)) return false;
      if (onlyLowAttendance && s.attendancePct >= 50) return false;
      return true;
    });
  }, [onlyLowAttendance, search, summaries]);

  const handleExportSummary = () => {
    const headers = [
      "الاسم",
      "حضور (QR)",
      "إجمالي الأحداث",
      "نسبة الحضور %",
      "أونلاين فقط (غائب)",
      ...CHECK_ITEMS.map((c) => c.label),
    ];
    const rows = filteredSummaries.map((s) => [
      s.member.name,
      s.qrPresentCount,
      s.totalEvents,
      `${s.attendancePct}%`,
      s.onlineOnlyCount,
      ...CHECK_ITEMS.map((c) => s.checkCounts[c.key]),
    ]);
    downloadCsv(`summary_${gradeId}_${yearId}.csv`, headers, rows);
  };

  return (
    <Container fluid="lg" className="py-4">
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <div>
          <h2 className="h4 fw-bold mb-1">
            ملخص الأشخاص — {grade.label}
          </h2>
          <p className="text-muted small mb-0">
            عدد الأحداث المحتسبة: {relevantEvents.length} | عدد الأشخاص:{" "}
            {filteredSummaries.length}
          </p>
        </div>

        <Button
          variant="success"
          onClick={handleExportSummary}
          disabled={filteredSummaries.length === 0}
        >
          تصدير الملخص إلى Excel (CSV)
        </Button>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}

      <Card className="mb-3 shadow-sm border-0">
        <Card.Body>
          <Row className="g-2 align-items-end">
            <Col md={2} sm={6}>
              <Form.Label className="small">السنة</Form.Label>
              <Form.Select
                value={startYear}
                onChange={(e) => setStartYear(Number(e.target.value))}
              >
                {[
                  defaultStartYear - 1,
                  defaultStartYear,
                  defaultStartYear + 1,
                ].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}–{yr + 1}
                  </option>
                ))}
              </Form.Select>
            </Col>

            <Col md={2} sm={6}>
              <Form.Label className="small">نطاق الأحداث</Form.Label>
              <Form.Select
                value={scopeMode}
                onChange={(e) =>
                  setScopeMode(e.target.value as "held" | "all")
                }
              >
                <option value="held">الأحداث التي تمت حتى الآن</option>
                <option value="all">كل جمع السنة المجدولة</option>
              </Form.Select>
            </Col>

            <Col md={2} sm={6}>
              <Form.Label className="small">من تاريخ</Form.Label>
              <Form.Control
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </Col>

            <Col md={2} sm={6}>
              <Form.Label className="small">إلى تاريخ</Form.Label>
              <Form.Control
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </Col>

            <Col md={2} sm={6}>
              <Form.Label className="small">بحث بالاسم</Form.Label>
              <Form.Control
                placeholder="الاسم..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Col>

            <Col md={2} sm={6}>
              <Form.Check
                type="switch"
                id="low-attendance-switch"
                label="حضور أقل من 50%"
                checked={onlyLowAttendance}
                onChange={(e) => setOnlyLowAttendance(e.target.checked)}
              />
            </Col>
          </Row>
        </Card.Body>
      </Card>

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
                <th>الاسم</th>
                <th>الحضور (QR)</th>
                <th>النسبة</th>
                <th>أونلاين فقط (غائب)</th>
                {CHECK_ITEMS.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
                <th>التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {filteredSummaries.map((s, idx) => (
                <tr key={s.member.id}>
                  <td>{idx + 1}</td>
                  <td className="fw-semibold">{s.member.name}</td>
                  <td>
                    {s.qrPresentCount} / {s.totalEvents}
                  </td>
                  <td>
                    <Badge
                      bg={
                        s.attendancePct >= 75
                          ? "success"
                          : s.attendancePct >= 50
                            ? "warning"
                            : "danger"
                      }
                      text={
                        s.attendancePct >= 50 && s.attendancePct < 75
                          ? "dark"
                          : "light"
                      }
                    >
                      {s.attendancePct}%
                    </Badge>
                  </td>
                  <td>{s.onlineOnlyCount}</td>
                  {CHECK_ITEMS.map((c) => (
                    <td key={c.key}>{s.checkCounts[c.key]}</td>
                  ))}
                  <td>
                    <Button
                      size="sm"
                      variant="outline-primary"
                      onClick={() => setDetailPerson(s)}
                    >
                      الأحداث
                    </Button>
                  </td>
                </tr>
              ))}
              {filteredSummaries.length === 0 && (
                <tr>
                  <td colSpan={12} className="text-center text-muted py-4">
                    لا توجد بيانات مطابقة
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      )}

      <Modal
        show={Boolean(detailPerson)}
        onHide={() => setDetailPerson(null)}
        size="lg"
        centered
      >
        <Modal.Header closeButton>
          <Modal.Title>
            سجل كل الأحداث — {detailPerson?.member.name}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0">
          {detailPerson && (
            <Table responsive striped hover className="mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>التاريخ</th>
                  <th>الحدث</th>
                  <th>الحالة</th>
                  {CHECK_ITEMS.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {relevantEvents.map((ev) => {
                  const rec = detailPerson.recordsByEvent.get(ev.id) ?? null;
                  const present = isPresentByQr(rec);
                  const online = hasOnlineLog(rec);
                  return (
                    <tr key={ev.id}>
                      <td dir="ltr" className="text-end small">
                        {ev.date}
                      </td>
                      <td>{formatArabicDate(ev.date)}</td>
                      <td>
                        {present && online ? (
                          <Badge bg="success">حاضر (QR + أونلاين)</Badge>
                        ) : present ? (
                          <Badge bg="success">حاضر (QR)</Badge>
                        ) : online ? (
                          <Badge bg="warning" text="dark">
                            غائب (أونلاين فقط)
                          </Badge>
                        ) : (
                          <Badge bg="secondary">غائب</Badge>
                        )}
                      </td>
                      {CHECK_ITEMS.map((c) => (
                        <td key={c.key}>
                          {rec?.checks[c.key] ? "✔️" : "—"}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {relevantEvents.length === 0 && (
                  <tr>
                    <td colSpan={9} className="text-center text-muted py-4">
                      لا توجد أحداث محتسبة بعد
                    </td>
                  </tr>
                )}
              </tbody>
            </Table>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setDetailPerson(null)}>
            إغلاق
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
}
