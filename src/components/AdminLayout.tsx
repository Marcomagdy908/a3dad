import { useEffect } from "react";
import { Alert, Button, Card, Container, Spinner } from "react-bootstrap";
import { Link, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ensureCurrentYearEvents } from "../lib/attendanceService";
import { GRADE_META, isValidGradeId } from "../types";
import { AdminNavbar } from "./AdminNavbar";

export function AdminLayout() {
  const { gradeId } = useParams();
  const { user, adminRole, loading, signOut } = useAuth();
  const location = useLocation();

  const validGrade = isValidGradeId(gradeId) ? gradeId : null;
  const hasAccess = Boolean(
    validGrade && user && (adminRole === validGrade || adminRole === "all")
  );

  useEffect(() => {
    if (validGrade && hasAccess) {
      void ensureCurrentYearEvents(validGrade);
    }
  }, [validGrade, hasAccess]);

  if (!validGrade) {
    return <Navigate to="/admin/grade1/scan" replace />;
  }

  if (loading) {
    return (
      <Container className="py-5 text-center">
        <Spinner animation="border" />
      </Container>
    );
  }

  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return (
      <Navigate to={`/admin/${validGrade}/login?redirect=${redirect}`} replace />
    );
  }

  if (!hasAccess) {
    const targetGrade = GRADE_META[validGrade];
    const assignedGrade =
      adminRole === "grade1" || adminRole === "grade2"
        ? GRADE_META[adminRole]
        : null;

    return (
      <Container className="py-5" style={{ maxWidth: 520 }}>
        <Card className="shadow-sm border-danger">
          <Card.Body className="p-4 text-center">
            <h2 className="h4 fw-bold text-danger mb-3">غير مصرح بالدخول</h2>
            <Alert variant="warning" className="text-start">
              {assignedGrade ? (
                <>
                  هذا الحساب مخصص لـ <strong>{assignedGrade.label}</strong>{" "}
                  فقط، ولا يمكنه فتح لوحة <strong>{targetGrade.label}</strong>.
                </>
              ) : (
                <>
                  لم يتم ربط هذا الحساب (<code>{user.uid}</code>) بمرحلة في
                  قاعدة البيانات (<code>admins/{user.uid}</code>).
                </>
              )}
            </Alert>

            <div className="d-flex justify-content-center gap-2 flex-wrap">
              {assignedGrade && (
                <Link
                  to={`/admin/${assignedGrade.id}/scan`}
                  className="btn btn-primary"
                >
                  الانتقال إلى لوحة {assignedGrade.shortLabel}
                </Link>
              )}
              <Button variant="outline-danger" onClick={() => void signOut()}>
                تسجيل الخروج
              </Button>
            </div>
          </Card.Body>
        </Card>
      </Container>
    );
  }

  return (
    <>
      <AdminNavbar gradeId={validGrade} />
      <Outlet context={{ gradeId: validGrade }} />
    </>
  );
}
