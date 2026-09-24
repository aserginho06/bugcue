import {
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Bug,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Settings,
} from "lucide-react";
import { Logo } from "../components/UI";
import { useLocale } from "../i18n";
import { useAuth } from "../auth/AuthContext";
import Widget from "../components/Widget";
import { DataProvider, useData } from "../data/DataContext";
export default function DashboardLayout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page">Loading...</div>;
  if (!user)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <DataProvider>
      <DashboardShell logout={logout} />
    </DataProvider>
  );
}

function DashboardShell({ logout }: { logout: () => Promise<void> }) {
  const { dashboard } = useLocale();
  const { projects, refresh } = useData();
  const navigate = useNavigate();
  const nav = [
    ["/app", dashboard.overview, LayoutDashboard],
    ["/app/reports", dashboard.reports, Bug],
    ["/app/projects", dashboard.projects, FolderKanban],
    ["/app/demo", dashboard.demo, BarChart3],
    ["/app/settings", dashboard.settings, Settings],
  ] as const;
  const project =
    projects.find(
      (item) =>
        item.active && new URL(item.url).origin === window.location.origin,
    ) ?? projects.find((item) => item.active);
  return (
    <>
      <div className="shell">
        <aside className="sidebar">
          <div className="side-brand">
            <Logo />
            <span className="plan">FREE</span>
          </div>
          <nav>
            {nav.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === "/app"}>
                <Icon size={19} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <button
            className="back-site"
            type="button"
            onClick={() => void logout().then(() => navigate("/login"))}
          >
            <LogOut size={18} />
            Sign out
          </button>
          <NavLink className="back-site" to="/">
            <ArrowLeft size={18} />
            {dashboard.back}
          </NavLink>
        </aside>
        <main className="app-main">
          <Outlet />
        </main>
      </div>
      {project && (
        <Widget project={project} demoMode onReportSubmitted={refresh} />
      )}
    </>
  );
}
