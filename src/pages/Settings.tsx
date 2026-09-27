import { useState } from "react";
import { Check, Globe2, ShieldCheck } from "lucide-react";
import { PageHead } from "../components/UI";
import { useLocale } from "../i18n";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
export default function Settings() {
  const { language, setLanguage, dashboard } = useLocale();
  const [lang, setLang] = useState(language);
  const [saved, setSaved] = useState(false);
  const { user, refresh } = useAuth();
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationMessage, setVerificationMessage] = useState<string>();
  const [verificationBusy, setVerificationBusy] = useState(false);
  const save = () => {
    setLanguage(lang);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };
  const sendVerification = async () => {
    setVerificationBusy(true);
    setVerificationMessage(undefined);
    try {
      const response = await api.account.requestVerification();
      setVerificationMessage(response.message);
      setVerificationSent(true);
    } catch (failure) {
      setVerificationMessage(
        failure instanceof Error ? failure.message : "Unable to send code.",
      );
    } finally {
      setVerificationBusy(false);
    }
  };
  const confirmVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    setVerificationBusy(true);
    setVerificationMessage(undefined);
    try {
      await api.account.confirmVerification(verificationCode);
      await refresh();
      setVerificationMessage("Email verified.");
      setVerificationSent(false);
    } catch (failure) {
      setVerificationMessage(
        failure instanceof Error ? failure.message : "Unable to verify email.",
      );
    } finally {
      setVerificationBusy(false);
    }
  };
  return (
    <div className="page">
      <PageHead
        eyebrow="SETTINGS"
        title={dashboard.settingsTitle}
        description={dashboard.settingsDescription}
      />
      <section className="panel settings-panel">
        <div className="setting-row">
          <span className="setting-icon">
            <Globe2 />
          </span>
          <div>
            <h3>{dashboard.interfaceLanguage}</h3>
            <p>{dashboard.languageDescription}</p>
            <select
              aria-label="Interface language"
              value={lang}
              onChange={(e) => setLang(e.target.value as "en" | "pt")}
            >
              <option value="en">English</option>
              <option value="pt">Português</option>
            </select>
          </div>
        </div>
        <div className="setting-row">
          <span className="setting-icon">
            <ShieldCheck />
          </span>
          <div>
            <h3>Email</h3>
            <p>
              {user?.email} ·{" "}
              {user?.emailVerifiedAt ? "Verified" : "Unverified"}
            </p>
            {!user?.emailVerifiedAt && !verificationSent && (
              <button
                type="button"
                className="ghost"
                disabled={verificationBusy}
                onClick={() => void sendVerification()}
              >
                Verify email
              </button>
            )}
            {!user?.emailVerifiedAt && verificationSent && (
              <form
                className="verification-form"
                onSubmit={confirmVerification}
              >
                <input
                  aria-label="Verification code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  value={verificationCode}
                  onChange={(event) => setVerificationCode(event.target.value)}
                />
                <button
                  className="ghost"
                  type="submit"
                  disabled={verificationBusy}
                >
                  Confirm code
                </button>
              </form>
            )}
            {verificationMessage && <p role="status">{verificationMessage}</p>}
          </div>
        </div>
        <div className="setting-row">
          <span className="setting-icon">
            <ShieldCheck />
          </span>
          <div>
            <h3>{dashboard.privacyDefaults}</h3>
            <p>{dashboard.privacyDescription}</p>
          </div>
        </div>
        <button type="button" className="primary" onClick={save}>
          {saved ? <Check /> : null}
          {saved ? dashboard.saved : dashboard.savePreferences}
        </button>
      </section>
    </div>
  );
}
