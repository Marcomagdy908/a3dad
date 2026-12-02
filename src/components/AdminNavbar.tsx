import { useState } from "react";
import { Badge, Button, Container, Nav, Navbar } from "react-bootstrap";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useSyncStatus } from "../hooks/useSyncStatus";
import { GRADE_META } from "../types";
import type { GradeId } from "../types";

interface AdminNavbarProps {
  gradeId: GradeId;
}

export function AdminNavbar({ gradeId }: AdminNavbarProps) {
  const grade = GRADE_META[gradeId];

  const { signOut } = useAuth();
  const { isOnline, pendingCount, syncing, syncNow } = useSyncStatus(gradeId);
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const handleCopyPublicLink = async () => {
    const url = `${window.location.origin}/${gradeId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("انسخ رابط التسجيل الأونلاين:", url);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate(`/admin/${gradeId}/login`);
  };

  const borderClass =
    gradeId === "grade1" ? "border-primary border-3" : "border-success border-3";

  return (
    <Navbar
      bg="white"
      expand="lg"
      className={`border-bottom ${borderClass} shadow-sm no-print`}
    >
      <Container fluid="lg">
        <Navbar.Brand
          as={Link}
          to={`/admin/${gradeId}/scan`}
          className="d-flex align-items-center gap-2 fw-bold"
        >
          <span>إدارة {grade.label}</span>
          <Badge bg={grade.badgeVariant}>{grade.shortLabel}</Badge>
        </Navbar.Brand>

        <Navbar.Toggle aria-controls="admin-navbar-nav" />
        <Navbar.Collapse id="admin-navbar-nav">
          <Nav className="me-auto gap-1">
            <Nav.Link as={NavLink} to={`/admin/${gradeId}/scan`}>
              ماسح QR
            </Nav.Link>
            <Nav.Link as={NavLink} to={`/admin/${gradeId}/summary`}>
              ملخص الأشخاص
            </Nav.Link>
            <Nav.Link as={NavLink} to={`/admin/${gradeId}/events`}>
              الجمع والأحداث
            </Nav.Link>
            <Nav.Link as={NavLink} to={`/admin/${gradeId}/members`}>
              الأسماء والـ QR
            </Nav.Link>
          </Nav>

          <div className="d-flex align-items-center gap-2 flex-wrap mt-2 mt-lg-0">
            <Badge
              bg={isOnline ? "success" : "warning"}
              text={isOnline ? "light" : "dark"}
            >
              {isOnline ? "متصل" : "أوفلاين"}
            </Badge>

            {pendingCount > 0 && (
              <Button
                variant="outline-warning"
                size="sm"
                disabled={!isOnline || syncing}
                onClick={() => void syncNow()}
              >
                {syncing
                  ? "جاري المزامنة..."
                  : `معلق للمزامنة: ${pendingCount} (مزامنة الآن)`}
              </Button>
            )}

            <Button
              variant={`outline-${grade.badgeVariant}`}
              size="sm"
              onClick={() => void handleCopyPublicLink()}
            >
              {copied ? "تم نسخ رابط الأونلاين" : `نسخ رابط ${grade.shortLabel}`}
            </Button>

            <Button
              variant="outline-danger"
              size="sm"
              onClick={() => void handleSignOut()}
            >
              خروج
            </Button>
          </div>
        </Navbar.Collapse>
      </Container>
    </Navbar>
  );
}
