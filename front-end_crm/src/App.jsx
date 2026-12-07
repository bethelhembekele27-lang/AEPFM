import { useState, useEffect, useCallback } from "react";
import { canAccessPage, getDefaultPage } from "./data";
import "./styles.css";
import Login from "./components/Login";
import Header from "./components/Header";
import InvoiceDetailModal from "./components/InvoiceDetailModal";
import AccountSettingsModal from "./components/AccountSettingsModal";

import Dashboard from "./pages/Dashboard";
import ImportBatches from "./pages/ImportBatches";
import Operations from "./pages/Operations";
import Queues from "./pages/Queues";
import Reports from "./pages/Reports";
import AuditTrail from "./pages/AuditTrail";
import CallCenter from "./pages/CallCenter";
import Employees from "./pages/Employees";
import SendSms from "./pages/SendSms";
import ManagerReview from "./pages/ManagerReview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
});

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [session, setSession] = useState(() => {
    const sessionToken = sessionStorage.getItem("authToken");
    const localToken = localStorage.getItem("authToken");
    const localUser = localStorage.getItem("authUser");
    const loginTime = localStorage.getItem("authLoginTime");

    // Check if session has expired (6 hours = 21600000 ms)
    const SESSION_EXPIRY_MS = 6 * 60 * 60 * 1000;
    if (loginTime && Date.now() - parseInt(loginTime) > SESSION_EXPIRY_MS) {
      // Session expired, clear localStorage
      localStorage.removeItem("authToken");
      localStorage.removeItem("authUser");
      localStorage.removeItem("authLoginTime");
      return null;
    }

    // sessionStorage always wins — it reflects the most recent login in
    // this tab. localStorage is only a fallback for "remember me" across
    // fresh sessions/reloads when sessionStorage is empty.
    if (sessionToken && localToken === sessionToken && localUser) {
      try {
        const parsed = JSON.parse(localUser);
        return { ...parsed, token: sessionToken };
      } catch {
        return null;
      }
    }

    if (localToken && localUser) {
      try {
        const parsed = JSON.parse(localUser);
        return { ...parsed, token: localToken };
      } catch {
        return null;
      }
    }

    return null;
  });
  // localStorage, not sessionStorage: a display preference shouldn't behave
// like a credential and disappear when the tab or session closes. Shared
// across accounts on the same browser, matching how PublicInvoice.jsx
// already persists the language toggle.
const [theme, setTheme] = useState(() => {
  try {
    return localStorage.getItem("theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";  // storage blocked (private mode, etc.)
  }
});

useEffect(() => {
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // storage unavailable — theme just won't survive a refresh
  }
}, [theme]);
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [detailInvoiceId, setDetailInvoiceId] = useState(null);
  const [smsInvoiceId, setSmsInvoiceId] = useState(null);

  const handleLogout = useCallback(() => {
    queryClient.clear();
    sessionStorage.removeItem("authToken");
    localStorage.removeItem("authToken");
    localStorage.removeItem("authUser");
    localStorage.removeItem("authLoginTime");

    setSession(null);
    setPage("dashboard");
    setDetailInvoiceId(null);
  }, []);

  // Check session expiration periodically
  useEffect(() => {
    if (!session) return;

    const SESSION_EXPIRY_MS = 6 * 60 * 60 * 1000; // 6 hours
    const loginTime = localStorage.getItem("authLoginTime");

    if (!loginTime) return;

    const checkExpiration = () => {
      if (Date.now() - parseInt(loginTime) > SESSION_EXPIRY_MS) {
        handleLogout();
      }
    };

    // Check immediately
    checkExpiration();

    // Check every minute
    const interval = setInterval(checkExpiration, 60000);

    return () => clearInterval(interval);
  }, [session, handleLogout]);

  useEffect(() => {
    if (session && !canAccessPage(page, session.privileges)) {
      setPage(getDefaultPage(session.privileges));
    }
  }, [session]);

  function handleLogin(role, username, token, remember, privileges) {
    sessionStorage.setItem("authToken", token);
    localStorage.setItem("authToken", token);
    localStorage.setItem("authUser", JSON.stringify({ username, role, privileges: privileges || [] }));
    localStorage.setItem("authLoginTime", Date.now().toString());
    setSession({ role, username, token, privileges: privileges || [] });
    setPage(getDefaultPage(privileges || []));
  }
  function handleSaveProfile(newUsername) {
    setSession((s) => ({ ...s, username: newUsername }));
  }

  if (!session) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
    <div className="app" data-theme={theme}>
      <Header
        page={page}
        setPage={(p) => { setSmsInvoiceId(null); setPage(p); }}
        role={session.role}
        privileges={session.privileges}
        username={session.username}
        theme={theme}
        setTheme={setTheme}
        onLogout={handleLogout}
        onOpenAccountSettings={() => setShowAccountSettings(true)}
      />
      <div className="main">
        <div className="page active">
          
          {page === "import" && (
            <ImportBatches
              role={session.role}
              token={session.token}
              privileges={session.privileges}
            />
            )}
          {page === "operations" && !smsInvoiceId && (
            <Operations
              role={session.role}
              privileges={session.privileges}
              token={session.token}
              onOpenDetail={setDetailInvoiceId}
              onOpenSms={setSmsInvoiceId}
            />
          )}
          {page === "operations" && smsInvoiceId && (
            <SendSms invoiceId={smsInvoiceId} onBack={() => setSmsInvoiceId(null)} />
          )}
          {page === "dashboard" && <Dashboard role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "queues" && <Queues role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "reports" && <Reports role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "callcenter" && <CallCenter role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "receipts" && <ManagerReview role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "audit" && <AuditTrail role={session.role} privileges={session.privileges} token={session.token} />}
          {page === "employees" && <Employees role={session.role} privileges={session.privileges} token={session.token} />}
        </div>  
      </div>
      <InvoiceDetailModal
          invoiceId={detailInvoiceId}
          role={session.role}
          token={session.token}
          privileges={session.privileges}
          onClose={() => setDetailInvoiceId(null)}
        />
      {showAccountSettings && (
        <AccountSettingsModal
          username={session.username}
          token={session.token}
          onSave={handleSaveProfile}
          onClose={() => setShowAccountSettings(false)}
        />
      )}
    </div>
    </QueryClientProvider>
  );
}
