import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ToastProvider, useToast } from "./components/Toast";
import AdminLayout from "./layout/AdminLayout";
import Analytics from "./pages/Analytics";
import Conversations from "./pages/Conversations";
import CrawlSettings from "./pages/CrawlSettings";
import Dashboard from "./pages/Dashboard";
import Feedback from "./pages/Feedback";
import KnowledgeBase from "./pages/KnowledgeBase";
import Login from "./pages/Login";
import ModelCost from "./pages/ModelCost";
import PromptTone from "./pages/PromptTone";
import WidgetSettings from "./pages/WidgetSettings";
import * as api from "./services/adminApi";

/* Pages after sign-in need a valid token; without one (or when the server says 401) the sign-in page opens. */
function RequireAuth({ signedIn, children }) {
  const location = useLocation();
  return signedIn ? children : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function AdminRoutes() {
  const [signedIn, setSignedIn] = useState(api.isSignedIn);
  const navigate = useNavigate();
  const showToast = useToast();

  useEffect(() => {
    const onUnauthorized = () => {
      setSignedIn(false);
      showToast("Your session has ended. Please sign in again.");
    };
    const onError = (e) => showToast(e.detail);
    window.addEventListener("afm:unauthorized", onUnauthorized);
    window.addEventListener("afm:api-error", onError);
    return () => {
      window.removeEventListener("afm:unauthorized", onUnauthorized);
      window.removeEventListener("afm:api-error", onError);
    };
  }, [showToast]);

  function signIn(to) {
    setSignedIn(true);
    navigate(to || "/dashboard", { replace: true });
  }

  async function signOut() {
    await api.logout();
    setSignedIn(false);
    navigate("/login", { replace: true });
  }

  return (
    <Routes>
      <Route path="/login" element={signedIn ? <Navigate to="/dashboard" replace /> : <Login onSignIn={signIn} />} />
      <Route
        element={
          <RequireAuth signedIn={signedIn}>
            <AdminLayout onSignOut={signOut} />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/conversations" element={<Conversations />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/knowledge" element={<KnowledgeBase />} />
        <Route path="/crawl" element={<CrawlSettings />} />
        <Route path="/prompt" element={<PromptTone />} />
        <Route path="/model" element={<ModelCost />} />
        <Route path="/widget" element={<WidgetSettings />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
      <ToastProvider>
        <AdminRoutes />
      </ToastProvider>
    </BrowserRouter>
  );
}
