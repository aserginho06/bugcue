import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Logo } from "../components/UI";
import { useAuth } from "../auth/AuthContext";

export default function Auth({ mode }: { mode: "login" | "register" }) {
  const { user, loading, error: sessionError, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="auth-page">Loading...</div>;
  if (user) return <Navigate to="/app" replace />;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    const data = new FormData(event.currentTarget);
    try {
      if (mode === "register") {
        await register(
          String(data.get("name")),
          String(data.get("email")),
          String(data.get("password")),
        );
      } else {
        await login(String(data.get("email")), String(data.get("password")));
      }
      const target =
        (location.state as { from?: string } | null)?.from ?? "/app";
      navigate(target, { replace: true });
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Authentication failed.",
      );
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
        <span className="eyebrow">
          {mode === "login" ? "WELCOME BACK" : "GET STARTED"}
        </span>
        <h1>
          {mode === "login" ? "Sign in to BugCue" : "Create your account"}
        </h1>
        <form className="form" onSubmit={submit}>
          {mode === "register" && (
            <label>
              Full name
              <input name="name" required />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
          {mode === "login" && (
            <Link className="auth-help" to="/forgot-password">
              Forgot password?
            </Link>
          )}
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
            />
          </label>
          {(error || sessionError) && (
            <p className="auth-error" role="alert">
              {error ?? sessionError}
            </p>
          )}
          <button className="primary" type="submit" disabled={busy}>
            {busy
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
        <p className="auth-switch">
          {mode === "login" ? "No account yet?" : "Already have an account?"}{" "}
          <Link to={mode === "login" ? "/register" : "/login"}>
            {mode === "login" ? "Create one" : "Sign in"}
          </Link>
        </p>
      </section>
    </main>
  );
}
