import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  ShoppingBag,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import Widget from "../components/Widget";
import { Logo } from "../components/UI";
import { useData } from "../data/DataContext";
import type { Project } from "../types";
export default function Demo() {
  const inside = useLocation().pathname.startsWith("/app/");
  const publicDemoProject: Project = {
    id: "prj_bugcue_demo",
    name: "BugCue Interactive Demo",
    url: `${location.origin}/demo`,
    publicKey: "pk_demo_bugcue",
    language: "en",
    position: "bottom-right",
    color: "#7c5cff",
    collectConsole: true,
    collectNetwork: true,
    active: true,
    createdAt: "",
  };
  return (
    <div className={inside ? "embedded-demo" : "demo-page"}>
      {!inside && (
        <header className="topbar">
          <Link to="/">
            <Logo />
          </Link>
          <Link className="small-btn" to="/app">
            Open dashboard <ChevronRight size={16} />
          </Link>
        </header>
      )}
      <div className="demo-banner">
        <AlertCircle />
        This is a safe demo storefront. Click <b>Report a problem</b> to create
        a test report.
      </div>
      <div className="store">
        <nav>
          <span className="store-logo">NORTH/FORM</span>
          <div>New arrivals &nbsp; Essentials &nbsp; Journal</div>
          <ShoppingBag />
        </nav>
        <div className="crumb">Home / Essentials / Everyday Backpack</div>
        <main>
          <div className="product-visual">
            <div className="bag-shape">
              <div className="bag-top" />
              <div className="bag-pocket" />
            </div>
            <span>Recycled ripstop · 22L</span>
          </div>
          <div className="product-info">
            <span className="store-kicker">NORTH/FORM ESSENTIALS</span>
            <h1>
              Everyday
              <br />
              Backpack
            </h1>
            <div className="rating">
              ★★★★★ <span>4.8 · 128 reviews</span>
            </div>
            <p>
              Designed for the daily commute and built for everywhere after.
              Weather-resistant, quietly organized, ready for years.
            </p>
            <div className="price-row">
              <b>$128</b>
              <span>Free shipping</span>
            </div>
            <label>
              Color — <b>Graphite</b>
            </label>
            <div className="swatches">
              <button aria-label="Graphite" className="selected" />
              <button aria-label="Sand" />
              <button aria-label="Forest" />
            </div>
            <button className="buy-btn" type="button">
              Add to bag <CreditCard />
            </button>
            <div className="product-note">
              <CheckCircle2 />
              Lifetime repair guarantee
            </div>
            <input
              type="password"
              value="never-captured"
              readOnly
              aria-label="Private demo password"
              className="hidden-private"
            />
            <div data-bugcue-private className="private-marker">
              Private customer data
            </div>
          </div>
        </main>
      </div>
      {inside && (
        <div className="inside-note">
          The widget below writes directly to Reports in this dashboard.
        </div>
      )}
      {inside && <DashboardWidget />}
      {!inside && <Widget project={publicDemoProject} demoMode />}
    </div>
  );
}

function DashboardWidget() {
  const { projects } = useData();
  const project = projects.find(
    (item) => new URL(item.url).origin === location.origin,
  );
  return project ? <Widget project={project} demoMode /> : null;
}
