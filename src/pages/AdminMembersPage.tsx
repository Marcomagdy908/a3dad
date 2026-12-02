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
import { QRCodeSVG } from "qrcode.react";
import { useOutletContext } from "react-router-dom";
import { normalizeArabic } from "../lib/arabic";
import {
  bulkImportMembers,
  deleteMember,
  fetchMembers,
  upsertMember,
} from "../lib/attendanceService";
import { downloadBulkQrZip, downloadMemberQrPng } from "../lib/qrImage";
import { GRADE_META } from "../types";
import type { GradeId, Member } from "../types";

export function AdminMembersPage() {
  const { gradeId } = useOutletContext<{ gradeId: GradeId }>();
  const grade = GRADE_META[gradeId];

  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [search, setSearch] = useState("");

  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [saving, setSaving] = useState(false);

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [showPrintView, setShowPrintView] = useState(false);
  const [downloadingBulk, setDownloadingBulk] = useState(false);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await fetchMembers(gradeId);
      setMembers(list);
    } catch (err) {
      setError(
        `تعذر تحميل الأسماء: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [gradeId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const filtered = useMemo(() => {
    const q = normalizeArabic(search);
    if (!q) return members;
    return members.filter((m) => m.normalizedName.includes(q));
  }, [members, search]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError("");
    setInfo("");
    try {
      await upsertMember(gradeId, { name: newName, phone: newPhone });
      setNewName("");
      setNewPhone("");
      setInfo("تمت إضافة الاسم وتوليد كود QR بنجاح.");
      await loadMembers();
    } catch (err) {
      setError(
        `تعذر الإضافة: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async () => {
    const lines = bulkText
      .split(/[\n,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    setSaving(true);
    setError("");
    setInfo("");
    try {
      const added = await bulkImportMembers(gradeId, lines, members);
      setShowBulkModal(false);
      setBulkText("");
      setInfo(`تمت إضافة ${added} اسم جديد.`);
      await loadMembers();
    } catch (err) {
      setError(
        `تعذر الاستيراد: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: Member) => {
    try {
      await upsertMember(gradeId, {
        id: member.id,
        name: member.name,
        phone: member.phone,
        active: !member.active,
      });
      await loadMembers();
    } catch (err) {
      setError(
        `تعذر التحديث: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleDelete = async (member: Member) => {
    if (!window.confirm(`هل تريد حذف "${member.name}"؟`)) return;
    try {
      await deleteMember(gradeId, member.id);
      await loadMembers();
    } catch (err) {
      setError(
        `تعذر الحذف: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleBulkDownload = async () => {
    const activeMembers = filtered.filter((m) => m.active);
    if (activeMembers.length === 0) return;
    setDownloadingBulk(true);
    setError("");
    try {
      await downloadBulkQrZip(activeMembers, gradeId, grade.label);
    } catch (err) {
      setError(
        `تعذر تحميل الصور: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setDownloadingBulk(false);
    }
  };

  const handleDownloadSingle = async (member: Member) => {
    setError("");
    try {
      await downloadMemberQrPng(member, grade.label);
    } catch (err) {
      setError(
        `تعذر تحميل الصورة: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  return (
    <Container fluid="lg" className="py-4">
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2 no-print">
        <div>
          <h2 className="h4 fw-bold mb-1">
            أسماء وأكواد QR — {grade.label}
          </h2>
          <p className="text-muted small mb-0">
            إجمالي المسجلين: {members.length} ({members.filter((m) => m.active).length} نشط)
          </p>
        </div>
        <div className="d-flex gap-2 flex-wrap">
          <Button
            variant="outline-primary"
            onClick={() => setShowBulkModal(true)}
          >
            إضافة قائمة أسماء
          </Button>
          <Button
            variant="primary"
            disabled={downloadingBulk || filtered.filter((m) => m.active).length === 0}
            onClick={() => void handleBulkDownload()}
          >
            {downloadingBulk ? "جاري تجهيز الصور..." : "تحميل الكل كصور (ZIP)"}
          </Button>
          <Button
            variant={showPrintView ? "secondary" : "success"}
            onClick={() => setShowPrintView((prev) => !prev)}
          >
            {showPrintView ? "العودة للجدول" : "عرض وطباعة كروت QR"}
          </Button>
          {showPrintView && (
            <Button variant="outline-dark" onClick={() => window.print()}>
              طباعة مباشرة
            </Button>
          )}
        </div>
      </div>

      {error && <Alert variant="danger" className="no-print">{error}</Alert>}
      {info && <Alert variant="success" className="no-print">{info}</Alert>}

      {!showPrintView && (
        <Card className="mb-4 shadow-sm border-0 no-print">
          <Card.Body>
            <Form onSubmit={handleAddMember}>
              <Row className="g-2 align-items-end">
                <Col md={5}>
                  <Form.Label>الاسم</Form.Label>
                  <Form.Control
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="الاسم ثلاثي..."
                  />
                </Col>
                <Col md={4}>
                  <Form.Label>رقم الهاتف (اختياري)</Form.Label>
                  <Form.Control
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                  />
                </Col>
                <Col md={3} className="d-grid">
                  <Button type="submit" variant="primary" disabled={saving}>
                    {saving ? "جاري الحفظ..." : "إضافة + توليد QR"}
                  </Button>
                </Col>
              </Row>
            </Form>
          </Card.Body>
        </Card>
      )}

      <div className="mb-3 no-print">
        <Form.Control
          placeholder="ابحث بالاسم..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : showPrintView ? (
        <div className="qr-print-grid">
          {filtered
            .filter((m) => m.active)
            .map((member) => (
              <Card
                key={member.id}
                className="text-center p-3 qr-print-card shadow-sm"
              >
                <div className="mb-1">
                  <Badge bg={grade.badgeVariant}>{grade.label}</Badge>
                </div>
                <div className="fw-bold my-2">{member.name}</div>
                <div className="d-flex justify-content-center my-2">
                  <QRCodeSVG value={member.qrPayload} size={150} />
                </div>
                <Button
                  size="sm"
                  variant="outline-primary"
                  className="mt-2 no-print"
                  onClick={() => void handleDownloadSingle(member)}
                >
                  تحميل الصورة
                </Button>
              </Card>
            ))}
        </div>
      ) : (
        <Card className="shadow-sm border-0">
          <Table responsive hover className="mb-0 align-middle">
            <thead className="table-light">
              <tr>
                <th>#</th>
                <th>الاسم</th>
                <th>الهاتف</th>
                <th>كود QR</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((member, idx) => (
                <tr key={member.id}>
                  <td>{idx + 1}</td>
                  <td className="fw-semibold">{member.name}</td>
                  <td>{member.phone || "—"}</td>
                  <td>
                    <QRCodeSVG value={member.qrPayload} size={44} />
                  </td>
                  <td>
                    <Badge bg={member.active ? "success" : "secondary"}>
                      {member.active ? "نشط" : "غير نشط"}
                    </Badge>
                  </td>
                  <td>
                    <div className="d-flex gap-1 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline-primary"
                        onClick={() => void handleDownloadSingle(member)}
                      >
                        تحميل QR
                      </Button>
                      <Button
                        size="sm"
                        variant="outline-secondary"
                        onClick={() => void handleToggleActive(member)}
                      >
                        {member.active ? "تعطيل" : "تفعيل"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline-danger"
                        onClick={() => void handleDelete(member)}
                      >
                        حذف
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-muted py-4">
                    لا توجد أسماء مسجلة
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      )}

      <Modal show={showBulkModal} onHide={() => setShowBulkModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>إضافة قائمة أسماء دفعة واحدة</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Label>اكتب كل اسم في سطر منفصل:</Form.Label>
          <Form.Control
            as="textarea"
            rows={8}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"مينا جرجس\nمارينا عادل\n..."}
          />
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowBulkModal(false)}>
            إلغاء
          </Button>
          <Button
            variant="primary"
            disabled={saving}
            onClick={() => void handleBulkImport()}
          >
            استيراد الأسماء
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
}
