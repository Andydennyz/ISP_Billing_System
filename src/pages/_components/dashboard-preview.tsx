import { Activity, ArrowUpRight, Router, Users, Wifi } from "lucide-react";

const activity = [42, 58, 46, 68, 53, 75, 61, 84, 70, 94, 78, 100, 86, 112, 92, 120];

export default function DashboardPreview() {
  return (
    <div
      id="dashboard-preview"
      className="hero-preview-stage"
      aria-label="Illustrative dashboard preview with sample metrics"
    >
      <div className="hero-preview-aura" />
      <div className="hero-preview-orbit hero-preview-orbit--one" />
      <div className="hero-preview-orbit hero-preview-orbit--two" />

      <div className="preview-window preview-window--traffic">
        <div className="preview-window-heading">
          <span>Traffic overview</span>
          <span className="preview-window-menu">•••</span>
        </div>
        <div className="preview-bars" aria-hidden="true">
          {activity.slice(0, 12).map((height, index) => (
            <span key={index} style={{ height: `${height / 1.7}px` }} />
          ))}
        </div>
        <div className="preview-axis"><span>00:00</span><span>12:00</span><span>24:00</span></div>
      </div>

      <div className="preview-window preview-window--revenue">
        <div className="preview-window-heading">
          <span>Revenue stream</span>
          <ArrowUpRight size={13} className="text-emerald-300" />
        </div>
        <div className="preview-revenue-value">Ksh 248,360</div>
        <div className="preview-revenue-caption">COLLECTED THIS MONTH</div>
        <svg viewBox="0 0 220 56" className="preview-line-chart" aria-hidden="true">
          <defs>
            <linearGradient id="preview-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#37d9f2" stopOpacity=".42" />
              <stop offset="100%" stopColor="#37d9f2" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 47 C18 44 18 38 35 40 S54 15 72 24 S97 42 112 30 S135 14 150 22 S171 33 188 13 S208 15 220 4 V56 H0Z" fill="url(#preview-area)" />
          <path d="M0 47 C18 44 18 38 35 40 S54 15 72 24 S97 42 112 30 S135 14 150 22 S171 33 188 13 S208 15 220 4" fill="none" stroke="#42d8f0" strokeWidth="2" />
        </svg>
      </div>

      <div className="preview-window preview-window--network">
        <div className="preview-window-heading">
          <span>Network health</span>
          <span className="preview-live-dot"><i /> LIVE</span>
        </div>
        <div className="preview-network-map" aria-hidden="true">
          <span className="preview-network-hub"><Router size={19} /></span>
          <i className="preview-node preview-node--a" />
          <i className="preview-node preview-node--b" />
          <i className="preview-node preview-node--c" />
          <i className="preview-node preview-node--d" />
          <i className="preview-link preview-link--a" />
          <i className="preview-link preview-link--b" />
          <i className="preview-link preview-link--c" />
          <i className="preview-link preview-link--d" />
        </div>
        <div className="preview-network-stats"><span>Routers <b>12</b></span><span>Online <b>98.6%</b></span></div>
      </div>

      <div className="preview-window preview-window--main">
        <div className="preview-main-top">
          <div className="preview-brand-mark"><Activity size={15} /></div>
          <div>
            <p className="preview-brand-name">ISP CONTROL</p>
            <p className="preview-brand-subtitle">OPERATOR DASHBOARD</p>
          </div>
          <span className="preview-main-live"><i /> ALL SYSTEMS LIVE</span>
        </div>
        <div className="preview-main-greeting">
          <span>NETWORK OVERVIEW</span>
          <strong>Good morning, operator</strong>
        </div>
        <div className="preview-metric-grid">
          <div className="preview-metric">
            <span><Users size={12} /> Subscribers</span>
            <strong>2,840</strong>
            <small>+8.2% this month</small>
          </div>
          <div className="preview-metric">
            <span><Wifi size={12} /> Online now</span>
            <strong>2,614</strong>
            <small className="preview-positive">92% connected</small>
          </div>
        </div>
        <div className="preview-chart-heading">
          <span>Network activity</span>
          <span>LAST 24 HOURS</span>
        </div>
        <svg viewBox="0 0 390 112" className="preview-main-chart" role="img" aria-label="Illustrative network activity graph">
          <defs>
            <linearGradient id="main-chart-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#39d8f3" stopOpacity=".36" />
              <stop offset="100%" stopColor="#39d8f3" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[22, 50, 78, 106].map((y) => (
            <path key={y} d={`M0 ${y} H390`} stroke="rgba(177,205,224,.1)" strokeDasharray="3 7" />
          ))}
          <path d="M0 87 C28 81 35 69 59 72 S91 46 116 55 S151 81 177 64 S210 33 237 42 S272 66 298 47 S337 54 356 28 S379 31 390 18 V112 H0Z" fill="url(#main-chart-fill)" />
          <path d="M0 87 C28 81 35 69 59 72 S91 46 116 55 S151 81 177 64 S210 33 237 42 S272 66 298 47 S337 54 356 28 S379 31 390 18" fill="none" stroke="#46d9f0" strokeWidth="2.2" />
          <circle cx="356" cy="28" r="4" fill="#46d9f0" />
        </svg>
        <div className="preview-chart-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>NOW</span></div>
        <div className="preview-sample-label">UI PREVIEW · SAMPLE METRICS</div>
      </div>

      <div className="hero-preview-caption">
        <span className="preview-caption-pulse" />
        One view for subscribers, billing, and network health
      </div>
    </div>
  );
}
