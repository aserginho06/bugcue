import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Logo } from "../components/UI";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [requested, setRequested] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const requestCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const response = await api.auth.requestRecovery(email);
      setMessage(response.message);
      setRequested(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    const data = new FormData(event.currentTarget);
    try {
      const response = await api.auth.resetPassword({
        email,
        code: String(data.get("code")),
        password: String(data.get("password")),
      });
      setMessage(response.message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Reset failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <Link to="/" className="auth-brand">
        <Logo />
      </Link>
      <section className="panel auth-card">
        <span className="eyebrow">ACCOUNT RECOVERY</span>
        <h1>Reset your password</h1>
        {!requested ? (
          <form className="form" onSubmit={requestCode}>
            <label>
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Please wait..." : "Send recovery code"}
            </button>
          </form>
        ) : (
          <form className="form" onSubmit={reset}>
            <p>{message}</p>
            <label>
              Six-digit code
              <input
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
              />
            </label>
            <label>
              New password
              <input
                name="password"
                type="password"
                minLength={8}
                required
                autoComplete="new-password"
              />
            </label>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Please wait..." : "Reset password"}
            </button>
          </form>
        )}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <p className="auth-switch">
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
