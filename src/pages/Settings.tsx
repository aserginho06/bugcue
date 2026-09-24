import { useState } from "react";
import { Check, Globe2, ShieldCheck } from "lucide-react";
import { PageHead } from "../components/UI";
import { useLocale } from "../i18n";
export default function Settings() {
  const { language, setLanguage, dashboard } = useLocale();
  const [lang, setLang] = useState(language);
  const [saved, setSaved] = useState(false);
  const save = () => {
    setLanguage(lang);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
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
