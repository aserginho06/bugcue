import {
  ArrowRight,
  Check,
  Code2,
  MousePointerClick,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Logo, Badge } from "../components/UI";
const plans = [
  ["Free", "$0", "1 project", "25 reports / month"],
  ["Solo", "$9", "3 projects", "300 reports / month"],
  ["Agency", "$19", "15 projects", "2,000 reports / month"],
  ["Studio", "$39", "50 projects", "10,000 reports / month"],
];
export default function Landing() {
  return (
    <div className="landing">
      <header className="topbar">
        <Link to="/">
          <Logo />
        </Link>
        <nav>
          <a href="#features">Features</a>
          <Link to="/demo">Demo</Link>
          <a href="#pricing">Pricing</a>
        </nav>
        <Link className="small-btn" to="/app">
          Open dashboard <ArrowRight size={16} />
        </Link>
      </header>
      <main>
        <section className="hero">
          <div className="hero-glow" />
          <div className="pill">
            <Sparkles size={14} />
            Built for small teams who ship fast
          </div>
          <h1>
            Bug reports that
            <br />
            <span>actually help you fix things.</span>
          </h1>
          <p>
            Let clients report bugs without explaining the technical stuff.
            BugCue captures the context you need, automatically.
          </p>
          <div className="hero-actions">
            <Link className="primary large" to="/demo">
              Try the live demo <ArrowRight size={18} />
            </Link>
            <Link className="ghost large" to="/app">
              Explore dashboard
            </Link>
          </div>
          <div className="trust">
            <span>
              <Check />
              No credit card
            </span>
            <span>
              <Check />
              No setup required
            </span>
            <span>
              <ShieldCheck />
              Privacy first
            </span>
          </div>
        </section>
        <section id="features" className="section">
          <div className="section-intro">
            <span className="eyebrow">A SHORTER PATH TO FIXED</span>
            <h2>From “it’s broken” to actionable in seconds.</h2>
            <p>
              Your client describes the problem. BugCue handles everything else.
            </p>
          </div>
          <div className="steps">
            <article>
              <span>01</span>
              <MousePointerClick />
              <h3>They click the widget</h3>
              <p>
                A simple button sits on your client’s site. No account or
                technical knowledge needed.
              </p>
            </article>
            <article>
              <span>02</span>
              <Send />
              <h3>Context is captured</h3>
              <p>
                Page, browser, screen size, console errors and an optional
                screenshot arrive together.
              </p>
            </article>
            <article>
              <span>03</span>
              <Code2 />
              <h3>You fix it faster</h3>
              <p>
                Open one useful report instead of starting another ten-message
                debugging thread.
              </p>
            </article>
          </div>
        </section>
        <section className="section comparison">
          <div className="bad-report">
            <span className="eyebrow red">THE OLD WAY</span>
            <div className="message">
              “The checkout button doesn't work. Can you fix it?”
            </div>
            <p>Which button? What browser? What happened?</p>
          </div>
          <div className="report-preview">
            <div className="preview-top">
              <div>
                <small>BC-1048</small>
                <h3>Checkout button does nothing</h3>
              </div>
              <Badge value="Critical" />
            </div>
            <p>
              “I filled in my card and clicked Pay, but the page stays here.”
            </p>
            <div className="meta-grid">
              <span>
                Page <b>/checkout</b>
              </span>
              <span>
                Browser <b>Chrome 131</b>
              </span>
              <span>
                System <b>macOS 15</b>
              </span>
              <span>
                Screen <b>1440 × 900</b>
              </span>
            </div>
            <div className="error-line">
              TypeError: paymentIntent is undefined
            </div>
          </div>
        </section>
        <section id="showcase" className="section dashboard-show">
          <div className="section-intro">
            <span className="eyebrow">ONE CALM INBOX</span>
            <h2>Every report. Full context. Zero chaos.</h2>
          </div>
          <div className="dashboard-mock">
            <div className="mock-side">
              <Logo />
              <i />
              <i />
              <i />
            </div>
            <div className="mock-main">
              <div className="mock-title" />
              <div className="mock-stats">
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="mock-table">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </section>
        <section id="pricing" className="section">
          <div className="section-intro">
            <span className="eyebrow">SIMPLE PRICING</span>
            <h2>Start free. Upgrade when bugs multiply.</h2>
          </div>
          <div className="pricing">
            {plans.map((p, i) => (
              <article className={i === 1 ? "featured" : ""} key={p[0]}>
                {i === 1 && <span className="popular">MOST POPULAR</span>}
                <h3>{p[0]}</h3>
                <div className="price">
                  {p[1]}
                  <small>{i ? "/ month" : " forever"}</small>
                </div>
                <ul>
                  <li>
                    <Check />
                    {p[2]}
                  </li>
                  <li>
                    <Check />
                    {p[3]}
                  </li>
                  <li>
                    <Check />
                    All report context
                  </li>
                </ul>
                <Link to="/demo" className={i === 1 ? "primary" : "ghost"}>
                  Try the demo
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="cta">
          <h2>Your next bug report can be useful.</h2>
          <p>Try the widget. It takes less than a minute.</p>
          <Link className="primary large" to="/demo">
            Open interactive demo <ArrowRight size={18} />
          </Link>
        </section>
      </main>
      <footer>
        <Logo />
        <p>Visual bug reporting for teams that ship.</p>
        <span>© 2026 BugCue</span>
      </footer>
    </div>
  );
}
