import { useState } from "react";
import { Alert, Badge, Button, Card, Container, Form, Spinner } from "react-bootstrap";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { GRADE_META } from "../types";
import type { GradeId } from "../types";

interface AdminLoginPageProps {
  gradeId?: GradeId;
}

export function AdminLoginPage({ gradeId }: AdminLoginPageProps) {
  const { user, adminRole, loading, signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const grade = gradeId ? GRADE_META[gradeId] : null;
  const fallbackGrade: GradeId =
    gradeId ?? (adminRole === "grade2" ? "grade2" : "grade1");
  const redirect =
    searchParams.get("redirect") || `/admin/${fallbackGrade}/scan`;

  if (!loading && user) {
    return <Navigate to={redirect} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(
        `فشل تسجيل الدخول: ${err instanceof Error ? err.message : "تأكد من البريد وكلمة المرور"}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container className="py-5" style={{ maxWidth: 440 }}>
      <Card
        className={`shadow-sm ${
          grade ? `border-${grade.badgeVariant}` : "border-0"
        }`}
      >
        <Card.Body className="p-4">
          <div className="text-center mb-3">
            {grade && (
              <Badge bg={grade.badgeVariant} className="mb-2 px-3 py-2">
                {grade.label}
              </Badge>
            )}
            <h2 className="h4 fw-bold mb-1">
              {grade ? `دخول إدارة ${grade.shortLabel}` : "تسجيل دخول الإدارة"}
            </h2>
            <p className="text-muted small mb-0">
              بعد تسجيل الدخول مرة واحدة، يعمل ماسح الـ QR بدون إنترنت.
            </p>
          </div>

          {error && <Alert variant="danger">{error}</Alert>}

          {loading ? (
            <div className="text-center py-4">
              <Spinner animation="border" />
            </div>
          ) : (
            <Form onSubmit={handleSubmit}>
              <Form.Group className="mb-3">
                <Form.Label>البريد الإلكتروني</Form.Label>
                <Form.Control
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                />
              </Form.Group>

              <Form.Group className="mb-4">
                <Form.Label>كلمة المرور</Form.Label>
                <Form.Control
                  type="password"
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Form.Group>

              <div className="d-grid gap-2">
                <Button
                  type="submit"
                  variant={grade ? grade.badgeVariant : "primary"}
                  disabled={submitting}
                >
                  {submitting ? "جاري الدخول..." : "دخول"}
                </Button>
                <Link
                  to={grade ? `/${grade.id}` : "/"}
                  className="btn btn-outline-secondary"
                >
                  {grade
                    ? `الذهاب لتسجيل ${grade.shortLabel} أونلاين`
                    : "العودة للصفحة الرئيسية"}
                </Link>
              </div>
            </Form>
          )}
        </Card.Body>
      </Card>
    </Container>
  );
}
