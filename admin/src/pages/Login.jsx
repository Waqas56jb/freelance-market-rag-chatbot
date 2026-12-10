import { useState } from "react";
import { useLocation } from "react-router-dom";
import AssistantPortrait from "../components/AssistantPortrait";
import { login } from "../services/adminApi";

/* Sign-in against the server. The password is checked there against a bcrypt hash; only a session token comes back. */
export default function Login({ onSignIn }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const location = useLocation();

  async function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your e-mail and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      onSignIn(location.state?.from);
    } catch (err) {
      setError(err.status === 401 || err.status === 400 ? "The e-mail or password is not correct." : err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login__card">
        <div className="login__cover">
          <AssistantPortrait />
          <h1>Assistant admin</h1>
          <p>Australia Freelance Market</p>
        </div>
        <form className="login__form" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span>Email</span>
            <input
              className="input"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(error)}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(error)}
            />
          </label>
          {error && <p className="login__error" role="alert">{error}</p>}
          <button className="btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="hint" style={{ textAlign: "center" }}>Forgot your password? Ask the site owner to reset it.</p>
        </form>
      </div>
    </div>
  );
}
