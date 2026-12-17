import React, { useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import { api } from './api.js';
import { applyChartTheme } from './format.js';
import Icon from './components/Icon.jsx';
import Overview from './pages/Overview.jsx';
import ModelDeclaration from './pages/ModelDeclaration.jsx';
import Report from './pages/Report.jsx';
import DailyReport from './pages/DailyReport.jsx';
import ProductTrace from './pages/ProductTrace.jsx';
import Transaction from './pages/Transaction.jsx';
import BrainLog from './pages/BrainLog.jsx';
import Assurance from './pages/Assurance.jsx';
import Runs from './pages/Runs.jsx';

// ---- theme: remembered per browser, otherwise follows the operating system
function initialTheme() {
  try {
    const saved = localStorage.getItem('asm-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* storage unavailable */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function useTheme() {
  const [theme, setTheme] = useState(initialTheme);
  applyChartTheme(theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('asm-theme', theme); } catch { /* ignore */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function Home() {
  const [target, setTarget] = useState(null);
  useEffect(() => {
    api('/runs', { noCache: true }).then((r) => setTarget(r.submittedRunId ?? r.runs[0]?.run_id ?? 'none'));
  }, []);
  if (!target) return <div className="loading">Loading…</div>;
  if (target === 'none') return <Navigate to="/runs" replace />;
  return <Navigate to={`/run/${target}/overview`} replace />;
}

const NAV = [
  ['overview', 'Overview', 'overview'],
  ['model', 'Model Declaration', 'model'],
  ['report/1', '60-Day Report', 'report'],
  ['day/1', 'Daily Reports', 'daily'],
  ['brain', 'Store Brain Log', 'brain'],
  ['assurance', 'Commercial Assurance', 'shield'],
];

function Shell({ theme, toggleTheme, children, runId, runs, onSwitchRun }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);
  const isSubmitted = runs?.submittedRunId === runId;
  return (
    <div className={`layout ${open ? 'nav-open' : ''}`}>
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side">
        <div className="side-top">
          <Link to="/" className="brand" aria-label="Swanston St Autonomous Supermarket – home">
            <span className="mark" aria-hidden="true"><span /></span>
            <span className="brand-text">
              <span className="brand-title">Swanston St</span>
              <span className="brand-sub">Autonomous supermarket</span>
            </span>
          </Link>
          <button className="menu-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="sidenav">Menu</button>
        </div>
        <div className="side-body" id="sidenav">
          {runId && (
            <div className="run-card">
              <label htmlFor="runsel">Viewing run</label>
              <select id="runsel" value={runId} onChange={(e) => onSwitchRun(e.target.value)}>
                {runs?.runs.map((r) => <option key={r.run_id} value={r.run_id}>{r.run_id}{r.submitted ? ' (submitted)' : ''}</option>)}
              </select>
              {runs && (isSubmitted
                ? <span className="run-flag ok"><span className="pulse" aria-hidden="true" />Submitted Run</span>
                : <span className="run-flag warn">Not the Submitted Run</span>)}
            </div>
          )}
          <nav aria-label="Reports">
            {runId && NAV.map(([to, label, icon]) => {
              const base = to.split('/')[0];
              const active = location.pathname.startsWith(`/run/${runId}/${base}`);
              return (
                <NavLink key={to} to={`/run/${runId}/${to}`} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
                  <Icon name={icon} /><span>{label}</span>
                </NavLink>
              );
            })}
            <NavLink to="/runs" className={location.pathname === '/runs' ? 'active' : ''}><Icon name="runs" /><span>Simulation runs</span></NavLink>
          </nav>
          <div className="side-foot">
            <button className="theme-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
              <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
            <p>Fictional educational scenario, not affiliated with IGA. Results come from a declared simulation model, not real trading data.</p>
          </div>
        </div>
      </aside>
      <div className="content">
        {runId && runs && !isSubmitted && (
          <div className="banner">You are viewing <b>{runId}</b>, not the Submitted Run ({runs.submittedRunId ?? 'none set'}). Its figures differ because the customer model is random.</div>
        )}
        <main id="main" key={theme}>{children}</main>
      </div>
    </div>
  );
}

function RunShell({ theme, toggleTheme }) {
  const { runId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [runs, setRuns] = useState(null);
  useEffect(() => { api('/runs', { noCache: true }).then(setRuns); }, [runId]);
  const switchRun = (id) => navigate(location.pathname.replace(`/run/${runId}`, `/run/${id}`).replace(/\/(product|txn)\/.*$/, '/overview'));
  return (
    <Shell theme={theme} toggleTheme={toggleTheme} runId={runId} runs={runs} onSwitchRun={switchRun}>
      <Routes>
        <Route path="overview" element={<Overview />} />
        <Route path="model" element={<ModelDeclaration />} />
        <Route path="report/:part" element={<Report />} />
        <Route path="day/:day" element={<DailyReport />} />
        <Route path="product/:productId" element={<ProductTrace />} />
        <Route path="txn/:txnNo" element={<Transaction />} />
        <Route path="brain" element={<BrainLog />} />
        <Route path="assurance" element={<Assurance />} />
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/runs" element={<Shell theme={theme} toggleTheme={toggleTheme}><Runs /></Shell>} />
      <Route path="/run/:runId/*" element={<RunShell theme={theme} toggleTheme={toggleTheme} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
