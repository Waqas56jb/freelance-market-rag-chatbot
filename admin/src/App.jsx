import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { ToastProvider } from "./components/Toast";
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

/* Sign-in is design only for now: a flag in memory, lost on reload. Real auth comes with the server. */
function AdminRoutes() {
  const [signedIn, setSignedIn] = useState(false);
  const navigate = useNavigate();

  function signIn() {
    setSignedIn(true);
    navigate("/dashboard");
  }

  function signOut() {
    setSignedIn(false);
    navigate("/login");
  }

  return (
    <Routes>
      <Route path="/login" element={<Login onSignIn={signIn} />} />
      <Route element={signedIn ? <AdminLayout onSignOut={signOut} /> : <Navigate to="/login" replace />}>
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
    <BrowserRouter>
      <ToastProvider>
        <AdminRoutes />
      </ToastProvider>
    </BrowserRouter>
  );
}
