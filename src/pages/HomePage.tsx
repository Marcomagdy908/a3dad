import { Badge, Card, Col, Container, Row } from "react-bootstrap";
import { Link } from "react-router-dom";

export function HomePage() {
  return (
    <Container className="py-5">
      <div className="text-center mb-5">
        <h1 className="fw-bold mb-2">إعداد خدام</h1>
        <p className="text-muted mb-0">
          اختر المرحلة لتسجيل المتابعة الأسبوعية أو الدخول إلى لوحة الإدارة الخاصة بها
        </p>
      </div>

      <Row className="g-4 justify-content-center">
        <Col md={5}>
          <Card className="shadow-sm h-100 border-primary">
            <Card.Body className="d-flex flex-column p-4 text-center">
              <Badge bg="primary" className="align-self-center mb-3 px-3 py-2">
                أولى
              </Badge>
              <Card.Title className="fs-4 fw-bold mb-2">
                أولى إعدادي خدام
              </Card.Title>
              <Card.Text className="text-muted mb-4">
                تسجيل المتابعة الأسبوعية بالاسم أونلاين
              </Card.Text>
              <div className="d-grid gap-2 mt-auto">
                <Link to="/grade1" className="btn btn-primary btn-lg">
                  دخول تسجيل أولى
                </Link>
                <Link
                  to="/admin/grade1/login"
                  className="btn btn-outline-primary btn-sm"
                >
                  دخول أدمن أولى (QR والملخص)
                </Link>
              </div>
            </Card.Body>
          </Card>
        </Col>

        <Col md={5}>
          <Card className="shadow-sm h-100 border-success">
            <Card.Body className="d-flex flex-column p-4 text-center">
              <Badge bg="success" className="align-self-center mb-3 px-3 py-2">
                ثانية
              </Badge>
              <Card.Title className="fs-4 fw-bold mb-2">
                ثانية إعدادي خدام
              </Card.Title>
              <Card.Text className="text-muted mb-4">
                تسجيل المتابعة الأسبوعية بالاسم أونلاين
              </Card.Text>
              <div className="d-grid gap-2 mt-auto">
                <Link to="/grade2" className="btn btn-success btn-lg">
                  دخول تسجيل ثانية
                </Link>
                <Link
                  to="/admin/grade2/login"
                  className="btn btn-outline-success btn-sm"
                >
                  دخول أدمن ثانية (QR والملخص)
                </Link>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
}
