import { useEffect, useState } from "react";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { QRCodeSVG } from "qrcode.react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import "./App.css";
import Home from "./pages/Home";
import StandardsPage from "./pages/StandardsPage";
import StandardFoldersPage from "./pages/StandardFoldersPage";
import FolderPage from "./pages/FolderPage";
import SubjectPage from "./pages/SubjectPage";
import WhiteboardPage from "./pages/WhiteboardPage";

const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const api = async (path, options = {}) => {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Request failed");
  return body;
};

function LoginPage() {
  const navigate = useNavigate();
  const [qr, setQr] = useState(null);
  const [status, setStatus] = useState("starting");
  const [error, setError] = useState("");
  const [enrollmentAvailable, setEnrollmentAvailable] = useState(false);
  useEffect(() => { api("/api/auth/enrollment-status").then((result) => setEnrollmentAvailable(!result.enrolled)).catch(() => {}); }, []);
  const createQr = async () => {
    try {
      setError("");
      setStatus("starting");
      const next = await api("/api/auth/qr/create", {
        method: "POST",
        body: "{}",
      });
      setQr(next);
      setStatus("waiting");
    } catch (e) {
      setError(e.message);
      setStatus("failed");
    }
  };
  useEffect(() => {
    createQr();
  }, []);
  useEffect(() => {
    if (!qr || !["waiting", "connected"].includes(status)) return undefined;
    const timer = setInterval(async () => {
      if (Date.now() >= qr.expiresAt) {
        setStatus("expired");
        clearInterval(timer);
        return;
      }
      try {
        const result = await api(
          `/api/auth/qr/${qr.sessionId}?pollToken=${encodeURIComponent(qr.pollToken)}`,
        );
        setStatus(result.status);
        if (result.status === "approved") {
          clearInterval(timer);
          window.location.assign(result.completeUrl);
        }
      } catch (e) {
        setError(e.message);
        setStatus("failed");
        clearInterval(timer);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [qr, status, navigate]);
  const remaining = qr
    ? Math.max(0, Math.ceil((qr.expiresAt - Date.now()) / 1000))
    : 0;
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-mark">TP</div>
        <p className="eyebrow">PRIVATE TEACHER ACCESS</p>
        <h1>Welcome back</h1>
        <p className="muted">
          Use your registered phone to unlock the teacher dashboard.
        </p>
        {qr && status !== "failed" && status !== "expired" ? (
          <>
            <div className="qr-frame">
              <QRCodeSVG value={qr.qrUrl} size={230} includeMargin />
            </div>
            <p className="instruction">
              Scan with your registered phone to authenticate.
            </p>
            <p className="timer">
              QR expires in <strong>{remaining}s</strong>
            </p>
            <Status status={status} />
          </>
        ) : (
          <div className="notice error">
            {error || "This QR code has expired."}
          </div>
        )}{" "}
        {(status === "expired" || status === "failed") && (
          <button className="primary" onClick={createQr}>
            Generate new QR
          </button>
        )}
        {enrollmentAvailable && <Link className="quiet-link" to="/enroll">Owner enrollment</Link>}
      </section>
    </main>
  );
}

function Status({ status }) {
  const labels = {
    waiting: "Waiting for scan",
    connected: "Phone connected · waiting for biometric verification",
    starting: "Preparing secure session",
    approved: "Authentication successful",
  };
  return (
    <div className={`status ${status}`}>
      <span className="status-dot" />
      {labels[status] || status}
    </div>
  );
}

function MobileAuthenticationPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState("ready");
  const [message, setMessage] = useState(
    "Tap below to authenticate with your registered phone passkey.",
  );
  const authenticate = async () => {
    try {
      setState("working");
      setMessage("Your phone will now request biometric verification.");
      const sessionId = params.get("session");
      const token = params.get("token");
      const { options } = await api(
        `/api/auth/qr/${encodeURIComponent(sessionId)}/mobile?token=${encodeURIComponent(token)}`,
      );
      const response = await startAuthentication({ optionsJSON: options });
      await api(`/api/auth/qr/${encodeURIComponent(sessionId)}/verify`, {
        method: "POST",
        body: JSON.stringify({ token, response }),
      });
      setState("success");
      setMessage("Verified. You can return to your computer.");
    } catch (e) {
      setState("error");
      setMessage(
        e.message.includes("cancel")
          ? "Authentication was cancelled."
          : e.message,
      );
    }
  };
  return (
    <main className="auth-shell mobile">
      <section className="auth-card">
        <div className="brand-mark">TP</div>
        <p className="eyebrow">SECURE PHONE VERIFICATION</p>
        <h1>Verify your identity</h1>
        <p className="muted">
          Use the registered owner passkey. Your biometric data stays on this
          device.
        </p>
        <div className={`phone-icon ${state}`}>
          {state === "success" ? "✓" : "⌁"}
        </div>
        <p className="instruction">{message}</p>
        {state === "ready" && (
          <button className="primary" onClick={authenticate}>
            Authenticate with passkey
          </button>
        )}
        {state === "working" && (
          <div className="status connected">
            Waiting for your phone’s verification…
          </div>
        )}
        {state === "success" && (
          <div className="notice success">Computer access approved.</div>
        )}
        {state === "error" && (
          <>
            <div className="notice error">{message}</div>
            <button className="primary" onClick={authenticate}>
              Try again
            </button>
          </>
        )}
      </section>
    </main>
  );
}

function EnrollPage() {
  const [secret, setSecret] = useState("");
  const [state, setState] = useState("idle");
  const [message, setMessage] = useState("");
  const enroll = async (e) => {
    e.preventDefault();
    try {
      setState("working");
      const options = await api("/api/auth/enroll/options", {
        method: "POST",
        body: JSON.stringify({ enrollmentSecret: secret }),
      });
      const response = await startRegistration({ optionsJSON: options });
      await api("/api/auth/enroll/verify", {
        method: "POST",
        body: JSON.stringify({
          enrollmentSecret: secret,
          registrationToken: options.registrationToken,
          response,
        }),
      });
      setState("success");
      setMessage(
        "Owner passkey registered. Public enrollment is now disabled.",
      );
    } catch (err) {
      setState("error");
      setMessage(err.message);
    }
  };
  return (
    <main className="auth-shell">
      <section className="auth-card narrow">
        <Link className="back-link" to="/">
          ← Back to login
        </Link>
        <p className="eyebrow">ONE-TIME SETUP</p>
        <h1>Register owner passkey</h1>
        <p className="muted">
          Enter the enrollment secret configured on the server, then complete
          the phone’s passkey prompt.
        </p>
        {state === "success" ? (
          <div className="notice success">{message}</div>
        ) : (
          <form onSubmit={enroll}>
            <label>
              Enrollment secret
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                required
                autoComplete="off"
              />
            </label>
            <button className="primary" disabled={state === "working"}>
              {state === "working"
                ? "Waiting for passkey…"
                : "Register this phone"}
            </button>
            {state === "error" && <div className="notice error">{message}</div>}
          </form>
        )}
      </section>
    </main>
  );
}

function ProtectedRoute({ children }) {
  const [auth, setAuth] = useState(null);
  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await api("/api/auth/me");
          if (active) setAuth(true);
          return;
        } catch (error) {
          if (error.message !== "Authentication required" || attempt === 4) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      if (active) setAuth(false);
    };
    checkSession();
    return () => { active = false; };
  }, []);
  if (auth === null)
    return (
      <main className="auth-shell">
        <div className="status">Checking session…</div>
      </main>
    );
  return auth ? children : <Navigate to="/" replace />;
}
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/mobile-auth" element={<MobileAuthenticationPage />} />
        <Route path="/enroll" element={<EnrollPage />} />
        <Route
          path="/home"
          element={
            <ProtectedRoute>
              <Home />
            </ProtectedRoute>
          }
        />
        <Route path="/whiteboard" element={<ProtectedRoute><WhiteboardPage /></ProtectedRoute>} />
        <Route path="/ssc" element={<ProtectedRoute><StandardsPage board="SSC" /></ProtectedRoute>} />
        <Route path="/ssc/:standard" element={<ProtectedRoute><SubjectPage board="SSC" /></ProtectedRoute>} />
        <Route path="/ssc/:standard/subject/:subject" element={<ProtectedRoute><StandardFoldersPage board="SSC" /></ProtectedRoute>} />
        <Route path="/ssc/:standard/subject/:subject/folder/:folderId" element={<ProtectedRoute><FolderPage board="SSC" /></ProtectedRoute>} />
        <Route path="/icse" element={<ProtectedRoute><StandardsPage board="ICSE" /></ProtectedRoute>} />
        <Route path="/icse/:standard" element={<ProtectedRoute><SubjectPage board="ICSE" /></ProtectedRoute>} />
        <Route path="/icse/:standard/subject/:subject" element={<ProtectedRoute><StandardFoldersPage board="ICSE" /></ProtectedRoute>} />
        <Route path="/icse/:standard/subject/:subject/folder/:folderId" element={<ProtectedRoute><FolderPage board="ICSE" /></ProtectedRoute>} />
        <Route path="/dashboard" element={<Navigate to="/home" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
