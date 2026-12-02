import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "./components/AdminLayout";
import { AdminEventsPage } from "./pages/AdminEventsPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminMembersPage } from "./pages/AdminMembersPage";
import { AdminScanPage } from "./pages/AdminScanPage";
import { AdminSummaryPage } from "./pages/AdminSummaryPage";
import { HomePage } from "./pages/HomePage";
import { OnlineCheckInPage } from "./pages/OnlineCheckInPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />

        {/* Dedicated public online check-in routes per grade */}
        <Route
          path="/grade1"
          element={<OnlineCheckInPage gradeId="grade1" />}
        />
        <Route
          path="/grade1/checkin"
          element={<OnlineCheckInPage gradeId="grade1" />}
        />
        <Route
          path="/grade2"
          element={<OnlineCheckInPage gradeId="grade2" />}
        />
        <Route
          path="/grade2/checkin"
          element={<OnlineCheckInPage gradeId="grade2" />}
        />

        {/* Separate admin login routes per grade */}
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route
          path="/admin/grade1/login"
          element={<AdminLoginPage gradeId="grade1" />}
        />
        <Route
          path="/admin/grade2/login"
          element={<AdminLoginPage gradeId="grade2" />}
        />
        <Route path="/admin" element={<Navigate to="/" replace />} />

        <Route path="/admin/:gradeId" element={<AdminLayout />}>
          <Route index element={<Navigate to="scan" replace />} />
          <Route path="scan" element={<AdminScanPage />} />
          <Route path="summary" element={<AdminSummaryPage />} />
          <Route path="events" element={<AdminEventsPage />} />
          <Route path="members" element={<AdminMembersPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
