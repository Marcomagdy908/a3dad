import { Alert, Button, Card, Container, Spinner } from "react-bootstrap";
import { Link, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { GRADE_META, isValidGradeId } from "../types";
import { AdminNavbar } from "./AdminNavbar";

export function AdminLayout() {
  const { gradeId } = useParams();
  const { user, adminRole, loading, signOut } = useAuth();
  const location = useLocation();

  if (!isValidGradeId(gradeId)) {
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
    return <Navigate to={`/admin/${gradeId}/login?redirect=${redirect}`} replace />;
  }

  const hasAccess = adminRole === gradeId || adminRole === "all";
  if (!hasAccess) {
    const targetGrade = GRADE_META[gradeId];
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
      <AdminNavbar gradeId={gradeId} />
      <Outlet context={{ gradeId }} />
    </>
  );
}
