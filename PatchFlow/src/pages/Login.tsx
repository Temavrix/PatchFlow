import "./login.css";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useNavigate } from "react-router-dom";
import { useAlert } from "../components/Alert";
import { signInWithPopup } from "firebase/auth";
import { auth, provider } from "../firebase";
import patchicon from "./assets/patchicon.png";

/* ---------- Interactive board mockup ---------- */

type Status = "todo" | "progress" | "review" | "backlog";
type Priority = "urgent" | "high" | "medium" | "low";

type Issue = {
  id: string;
  title: string;
  project: string;
  priority: Priority;
  status: Status;
};

const columns: { id: Status; title: string }[] = [
  { id: "todo", title: "Todo" },
  { id: "progress", title: "In Progress" },
  { id: "review", title: "Code Review" },
  { id: "backlog", title: "Backlog" },
];

// Order a card follows when it is clicked
const flow: Status[] = ["backlog", "todo", "progress", "review"];

const initialIssues: Issue[] = [
  { id: "ORD-IQA", title: "Reduce unnecessary map re-rendering on web", project: "Ordyn", priority: "urgent", status: "todo" },
  { id: "INF-KdQ", title: "Handle GPS dropouts gracefully", project: "Inflowy", priority: "medium", status: "todo" },
  { id: "ORD-qTR", title: "Optimize load times", project: "Ordyn", priority: "low", status: "todo" },
  { id: "INF-MPm", title: "Optimize state hydration", project: "Inflowy", priority: "medium", status: "todo" },
  { id: "INF-EdI", title: "Cache recent trip history for offline access", project: "Inflowy", priority: "low", status: "todo" },

  { id: "ORD-L71", title: "Optimize map tile loading on initial app opening", project: "Ordyn", priority: "high", status: "progress" },
  { id: "INF-SWK", title: "Reduce ETA jitter", project: "Inflowy", priority: "medium", status: "progress" },
  { id: "PLA-ceN", title: "Refresh ride status screen visuals", project: "Planiro", priority: "urgent", status: "progress" },
  { id: "INF-7OE", title: "Faster app launch", project: "Inflowy", priority: "high", status: "progress" },
  { id: "PLA-abF", title: "Graceful error state when network drops", project: "Planiro", priority: "low", status: "progress" },
  { id: "ORD-QQQ", title: "Show last known vehicle location", project: "Ordyn", priority: "high", status: "progress" },

  { id: "ORD-D1J", title: "Polish animations on core transitions", project: "Ordyn", priority: "low", status: "review" },
  { id: "INF-68q", title: "Align typography with updated system", project: "Inflowy", priority: "low", status: "review" },
  { id: "PLA-F3q", title: "Improved empty states", project: "Planiro", priority: "low", status: "review" },
  { id: "PLA-sEy", title: "Indicate offline status clearly in the UI", project: "Planiro", priority: "low", status: "review" },

  { id: "INF-vjx", title: "Speed up CI pipelines for mobile builds", project: "Inflowy", priority: "medium", status: "backlog" },
  { id: "INF-OOC", title: "Clean up deprecated APIs used by the rider", project: "Inflowy", priority: "low", status: "backlog" },
];

function StatusIcon({ status }: { status: Status }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": true } as const;

  if (status === "review") {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="7" fill="#5b5bd6" />
        <path d="M5 8.2l2 2 4-4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (status === "progress") {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="#e5b400" strokeWidth="1.6" />
        <path d="M8 4.6a3.4 3.4 0 0 1 0 6.8z" fill="#e5b400" />
      </svg>
    );
  }

  if (status === "backlog") {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="#9a9a9a" strokeWidth="1.6" strokeDasharray="2 2" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="#e6e6e6" strokeWidth="1.6" />
    </svg>
  );
}

function PriorityIcon({ priority }: { priority: Priority }) {
  if (priority === "urgent") {
    return (
      <span className="pm-urgent" title="Urgent">
        !
      </span>
    );
  }

  const level = priority === "high" ? 3 : priority === "medium" ? 2 : 1;
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-label={`${priority} priority`} role="img">
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1 + i * 5}
          y={13 - (i + 1) * 4}
          width="3"
          height={(i + 1) * 4}
          rx="0.8"
          fill={i < level ? "#c9c9c9" : "#4a4a4a"}
        />
      ))}
    </svg>
  );
}

function SideIcon({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? "currentColor"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const cubePaths = (
  <>
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </>
);

const DESIGN_WIDTH = 1200;

function BoardMockup() {
  const [issues, setIssues] = useState<Issue[]>(initialIssues);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<Status | null>(null);
  const [lastMoved, setLastMoved] = useState<string | null>(null);

  // The board is laid out at a fixed width, then scaled down to fit narrow screens
  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [innerHeight, setInnerHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const inner = innerRef.current;
    if (!wrap || !inner) return;

    const update = () => {
      setScale(Math.min(1, wrap.clientWidth / DESIGN_WIDTH));
      setInnerHeight(inner.offsetHeight);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const move = (id: string, to: Status) => {
    setIssues((prev) => {
      const item = prev.find((i) => i.id === id);
      if (!item || item.status === to) return prev;
      return [...prev.filter((i) => i.id !== id), { ...item, status: to }];
    });
    setLastMoved(id);
  };

  const nextStatus = (status: Status): Status =>
    flow[(flow.indexOf(status) + 1) % flow.length];

  const titleOf = (status: Status) => columns.find((c) => c.id === status)?.title ?? "";

  return (
    <div
      className="pm-fit"
      ref={wrapRef}
      style={{ height: innerHeight !== undefined ? innerHeight * scale : undefined }}
    >
      <div
        className="pm"
        ref={innerRef}
        style={{ transform: `scale(${scale})` }}
        role="group"
        aria-label="Interactive preview of the PatchFlow board"
      >
        <aside className="pm-side" aria-hidden="true">
          <div className="pm-logo">
            <img src={patchicon} alt="" />
            PatchFlow
          </div>

          <div className="pm-group">My Workspace ▾</div>
          <div className="pm-item">
            <SideIcon>
              <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
              <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
              <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
            </SideIcon>
            Board
          </div>
          <div className="pm-item">
            <SideIcon>
              <rect x="8" y="8" width="14" height="14" rx="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </SideIcon>
            My Issues
          </div>
          <div className="pm-item">
            <SideIcon>{cubePaths}</SideIcon>
            Projects
          </div>
          <div className="pm-item">
            <SideIcon>
              <path d="M14.1 5.55a2 2 0 0 0 1.79 0l3.66-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.55 2.28a2 2 0 0 1-1.79 0l-4.21-2.1a2 2 0 0 0-1.79 0l-3.66 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9l4.55-2.28a2 2 0 0 1 1.79 0z" />
              <path d="M15 5.76v15" />
              <path d="M9 3.24v15" />
            </SideIcon>
            RoadMap
          </div>

          <div className="pm-group" style={{ marginTop: 18 }}>My Teams ▾</div>
          <div className="pm-item">
            <SideIcon color="#22c55e">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="12" cy="10" r="3" />
              <path d="M7 20.66V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.66" />
            </SideIcon>
            Teams
          </div>
          <div className="pm-item">
            <SideIcon>
              <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
              <path d="M9 18c-4.51 2-5-2-7-2" />
            </SideIcon>
            Github
          </div>

          <div className="pm-item" style={{ marginTop: 22 }}>Support Us</div>
          <div className="pm-item">Logout</div>
          <div className="pm-copy">© Temavrix 2026</div>
        </aside>

        <div className="pm-main">
          <div className="pm-board">
            {columns.map((col) => {
              const items = issues.filter((i) => i.status === col.id);
              return (
                <section
                  key={col.id}
                  className={`pm-col${overCol === col.id ? " pm-over" : ""}`}
                  aria-label={`${col.title}, ${items.length} issues`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverCol(col.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) move(dragId, col.id);
                    setDragId(null);
                    setOverCol(null);
                  }}
                >
                  <header className="pm-col-head">
                    <StatusIcon status={col.id} />
                    <span>{col.title}</span>
                    <span className="pm-count">{items.length}</span>
                  </header>

                  <div className="pm-cards">
                    {items.map((issue) => (
                      <div
                        key={issue.id}
                        className={`pm-card${dragId === issue.id ? " pm-dragging" : ""}${
                          lastMoved === issue.id ? " pm-moved" : ""
                        }`}
                        role="button"
                        tabIndex={0}
                        draggable
                        aria-label={`${issue.id} ${issue.title}. Press Enter to move to ${titleOf(
                          nextStatus(issue.status)
                        )}.`}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", issue.id);
                          setDragId(issue.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOverCol(null);
                        }}
                        onClick={() => move(issue.id, nextStatus(issue.status))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            move(issue.id, nextStatus(issue.status));
                          }
                        }}
                      >
                        <div className="pm-id">{issue.id}</div>
                        <div className="pm-card-title">
                          <StatusIcon status={issue.status} />
                          <span>{issue.title}</span>
                        </div>
                        <div className="pm-meta">
                          <PriorityIcon priority={issue.priority} />
                          <span className="pm-pill">
                            <SideIcon>{cubePaths}</SideIcon>
                            {issue.project}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Planning and monitoring mockups ---------- */

// Lays content out at a fixed size, then scales it to fill the width it is given
function Fit({ width, height, children }: { width: number; height: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);

  return (
    <div ref={ref} className="pt-fit" style={{ height: height * scale }}>
      <div className="pt-fit-inner" style={{ width, height, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function TrendBadge({ color, down, size }: { color: string; down?: boolean; size: number }) {
  return (
    <span className="tl-badge" style={{ width: size, height: size, background: `${color}30` }}>
      <svg
        width={size * 0.6}
        height={size * 0.6}
        viewBox="0 0 20 20"
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points={down ? "3,6 8,11 11,8 17,14" : "3,14 8,9 11,12 17,6"} />
      </svg>
    </span>
  );
}

function HexIcon({ color, progress }: { color: string; progress?: boolean }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon
        points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {progress && <polygon points="12,7 16.2,9.4 16.2,14.6 12,17" fill={color} />}
    </svg>
  );
}

type Level = "urgent" | "high" | "medium" | "low";
type Marker = { id: string; x: number; level: Level; title: string };
type Lane = {
  name?: string;
  down?: boolean;
  progress?: boolean;
  labelLeft?: number;
  labelTop?: number;
  barLeft: number;
  barWidth: number;
  barTop: number;
  markers: Marker[];
};

const levelColor: Record<Level, string> = {
  urgent: "#ef4b4b",
  high: "#f08a24",
  medium: "#e5b400",
  low: "#2fc76a",
};

const levelName: Record<Level, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

const lanes: Lane[] = [
  {
    name: "Planiro",
    progress: true,
    labelLeft: 181,
    labelTop: 181,
    barLeft: 181,
    barWidth: 776,
    barTop: 233,
    markers: [
      { id: "PLA-F3Q", x: 198, level: "medium", title: "Improved empty states" },
      { id: "PLA-SEY", x: 527, level: "medium", title: "Indicate offline status clearly in the UI" },
      { id: "PLA-CEN", x: 775, level: "urgent", title: "Refresh ride status screen visuals" },
      { id: "PLA-ABF", x: 940, level: "medium", title: "Graceful error state when network drops" },
    ],
  },
  {
    name: "Ordyn",
    down: true,
    labelLeft: 264,
    labelTop: 511,
    barLeft: 264,
    barWidth: 693,
    barTop: 563,
    markers: [
      { id: "ORD-D1J", x: 280, level: "low", title: "Polish animations on core transitions" },
      { id: "ORD-L71", x: 527, level: "high", title: "Optimize map tile loading on initial app opening" },
      { id: "ORD-LQA", x: 609, level: "urgent", title: "Reduce unnecessary map re-rendering on web" },
      { id: "ORD-QQQ", x: 775, level: "high", title: "Show last known vehicle location" },
      { id: "ORD-QTR", x: 940, level: "low", title: "Optimize load times" },
    ],
  },
  {
    barLeft: -30,
    barWidth: 1100,
    barTop: 893,
    markers: [
      { id: "INF-68Q", x: 33, level: "medium", title: "Align typography with updated system" },
      { id: "INF-EDI", x: 363, level: "low", title: "Cache recent trip history for offline access" },
      { id: "INF-SWK", x: 445, level: "medium", title: "Reduce ETA jitter" },
      { id: "INF-7OE", x: 693, level: "high", title: "Faster app launch" },
      { id: "INF-KDQ", x: 1017, level: "medium", title: "Handle GPS dropouts gracefully" },
    ],
  },
];

function PlanningTimeline() {
  const [hover, setHover] = useState<{ marker: Marker; y: number } | null>(null);

  return (
    <Fit width={1020} height={1047}>
      <div className="tl" role="group" aria-label="Preview of the PatchFlow roadmap">
        <span className="tl-text" style={{ left: 280, top: 20 }}>NOV</span>
        <span className="tl-text" style={{ left: 280, top: 68 }}>2</span>
        <span className="tl-text" style={{ left: 857, top: 68 }}>9</span>
        <span className="tl-grid" style={{ left: 280 }} />
        <span className="tl-grid" style={{ left: 857 }} />
        <span className="tl-head-line" />
        <span className="tl-today-line" style={{ left: 527 }} />
        <span className="tl-today" style={{ left: 527 }}>NOV 5</span>

        {lanes.map((lane) => (
          <Fragment key={lane.barTop}>
            {lane.name && (
              <div className="tl-lane-name" style={{ left: lane.labelLeft, top: lane.labelTop }}>
                {lane.name}
                <TrendBadge color={lane.down ? "#ef4b4b" : "#2fc76a"} down={lane.down} size={26} />
                <HexIcon color={lane.progress ? "#e5b400" : "#d4d4d4"} progress={lane.progress} />
              </div>
            )}

            <div className="tl-bar" style={{ left: lane.barLeft, top: lane.barTop, width: lane.barWidth }} />

            {lane.markers.map((m) => (
              <Fragment key={m.id}>
                <button
                  type="button"
                  className="tl-marker"
                  style={{ left: m.x, top: lane.barTop + 24, "--c": levelColor[m.level] } as React.CSSProperties}
                  aria-label={`${m.id}: ${m.title}, ${levelName[m.level]} priority`}
                  onMouseEnter={() => setHover({ marker: m, y: lane.barTop + 24 })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ marker: m, y: lane.barTop + 24 })}
                  onBlur={() => setHover(null)}
                >
                  <span />
                </button>
                <span className="tl-label" style={{ left: m.x, top: lane.barTop + 53 }}>
                  {m.id}
                </span>
              </Fragment>
            ))}
          </Fragment>
        ))}

        {hover && (
          <div
            className="tl-tip"
            style={{ left: Math.min(Math.max(hover.marker.x, 230), 790), top: hover.y - 66 }}
          >
            <strong>{hover.marker.id}</strong>
            <span>{hover.marker.title}</span>
            <em style={{ color: levelColor[hover.marker.level] }}>{levelName[hover.marker.level]}</em>
          </div>
        )}
      </div>
    </Fit>
  );
}

const rule = "=".repeat(50);

function LatestUpdate() {
  return (
    <Fit width={1147} height={1276}>
      <div className="up">
        <h3 className="up-title">Latest Update</h3>

        <div className="up-box">
          <div className="up-pills">
            <button type="button" className="up-pill">
              <TrendBadge color="#e5b400" size={34} />
              At Risk
            </button>
            <button type="button" className="up-pill">Set Pulse</button>
            <button type="button" className="up-pill">Edit Update</button>
          </div>

          <div className="up-text">
            <p>PROJECT HEALTH:</p>
            <p>
              <strong>At Risk</strong> (High volume of critical &quot;Todo&quot; items and significant
              performance bottlenecks that threaten the stability of new feature deployments).
            </p>
            <p className="up-rule" aria-hidden="true">{rule}</p>
            <p>TOP ISSUES TO FIX FIRST:</p>
            <ol>
              <li>
                <strong>Improve API handling</strong> (Medium/Todo) –{" "}
                <em>Critical infrastructure; current bottlenecks/crashes make all other features unstable.</em>
              </li>
              <li>
                <strong>AI Project Health Analysis</strong> (Urgent/In Progress) –{" "}
                <em>Core AI value proposition and highest priority.</em>
              </li>
              <li>
                <strong>Project Health Risk</strong> (Urgent/Code Review) –{" "}
                <em>High priority and dependent on Foundary IQ integration.</em>
              </li>
              <li>
                <strong>Testing Code</strong> (High/Todo) –{" "}
                <em>Necessary to ensure the stability of the core platform before final delivery.</em>
              </li>
              <li>
                <strong>Adding Github</strong> (High/Code Review) –{" "}
                <em>Essential core functionality for the platform&apos;s primary purpose.</em>
              </li>
            </ol>
            <p className="up-rule" aria-hidden="true">{rule}</p>
            <p>RISKS:</p>
            <ul>
              <li>
                <strong>Technical Debt:</strong> The API performance issues are a &quot;silent killer&quot;
                that will likely cause new AI features to fail or time out.
              </li>
              <li>
                <strong>Dependency Chain:</strong> The AI Project Health features are interdependent; failure
                in the Foundary IQ integration blocks multiple high-priority items.
              </li>
              <li>
                <strong>Bottlenecked Review:</strong> Several High/Urgent items are stuck in &quot;Code
                Review,&quot; indicating a potential bottleneck in the merge/deployment process.
              </li>
            </ul>
            <p className="up-rule" aria-hidden="true">{rule}</p>
            <p>RECOMMENDATIONS:</p>
            <ul>
              <li>
                <strong>Stabilize Before Scaling:</strong> Freeze new feature development for 48-72 hours to
                resolve the &quot;Improve API handling&quot; issue.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </Fit>
  );
}


type AgentItem = { title: string; meta?: string; text: string };
type AgentUpdate = {
  status: string;
  color: string;
  down?: boolean;
  summary?: string;
  ruleAfterHealth?: boolean;
  boldMeta?: boolean; // true: "(Priority / Status)" sits inside the bold title
  issues: AgentItem[];
  risks: AgentItem[];
  recs: AgentItem[];
};

const agentUpdates: AgentUpdate[] = [
  {
    status: "On Track",
    color: "#2fc76a",
    ruleAfterHealth: true,
    issues: [
      { title: "Improve API handling", meta: "(Medium/Todo)", text: "Critical infrastructure; current bottlenecks/crashes make all other features unstable." },
      { title: "AI Project Health Analysis", meta: "(Urgent/In Progress)", text: "Core AI value proposition and highest priority." },
      { title: "Project Health Risk", meta: "(Urgent/Code Review)", text: "High priority and dependent on Foundary IQ integration." },
      { title: "Testing Code", meta: "(High/Todo)", text: "Necessary to ensure the stability of the core platform before final delivery." },
      { title: "Adding Github", meta: "(High/Code Review)", text: "Essential core functionality for the platform’s primary purpose." },
    ],
    risks: [
      { title: "Technical Debt:", text: "The API performance issues are a “silent killer” that will likely cause new AI features to fail or time out." },
      { title: "Dependency Chain:", text: "The AI Project Health features are interdependent; failure in the Foundary IQ integration blocks multiple high-priority items." },
      { title: "Bottlenecked Review:", text: "Several High/Urgent items are stuck in “Code Review,” indicating a potential bottleneck in the merge/deployment process." },
    ],
    recs: [
      { title: "Stabilize Before Scaling:", text: "Freeze new feature development for 48-72 hours to resolve the “Improve API handling” issue." },
      { title: "Clear the Review Queue:", text: "Prioritize the “Code Review” status items (Github, Project Health Risk) to move them into “Done” and reduce the active workload." },
      { title: "Prune the Backlog:", text: "Defer “Promotions” and “AI Release Notes Generator” to a post-launch phase to focus exclusively on the core AI and GitHub integrations." },
    ],
  },
  {
    status: "At Risk",
    color: "#e5b400",
    boldMeta: true,
    summary:
      "The core value proposition — live telemetry and race data integrations — is still in Todo status, while lower-priority UI and AI features are already progressing. This creates a risk that development effort is being spent on secondary features before the primary product functionality is available.",
    issues: [
      { title: "Live Race Integrations", meta: "(High Priority / Todo)", text: "Core functionality. Real-time race data is essential to the platform’s purpose and should be the primary development focus." },
      { title: "Multilap Comparison", meta: "(High Priority / In Progress)", text: "Critical for analysis. Comparing multiple laps is a key feature, but its usefulness depends on reliable telemetry data being available first." },
      { title: "Battle Predictor", meta: "(Medium Priority / Todo)", text: "Predictive analysis feature. This could provide additional value, but should follow the completion of the core data pipeline." },
      { title: "FIA Tech Docs", meta: "(Low Priority / In Progress)", text: "Supporting documentation. Useful for technical reference, but not essential for delivering the primary live telemetry experience." },
    ],
    risks: [
      { title: "Feature Creep:", text: "Development is currently split between high-value data integrations and lower-priority aesthetic or AI features. This may delay the primary launch while resources are spread across unrelated deliverables." },
      { title: "Dependency Gap:", text: "The “Battle Predictor” and “Multilap Comparison” features depend on reliable live race data. Delays to “Live Race Integrations” could prevent these features from being fully tested or completed." },
    ],
    recs: [
      { title: "Pivot Focus:", text: "Immediately shift development resources from “FIA Tech Docs” and “3D Models” toward completing “Live Race Integrations.” Establish a working real-time data pipeline before expanding secondary features." },
      { title: "Sequential Development:", text: "Complete the data pipeline and validate its reliability before finalizing “Multilap Comparison” and “Battle Predictor.”" },
      { title: "Control Feature Scope:", text: "Defer non-essential visual enhancements until the core telemetry experience is functional, tested, and ready for release." },
    ],
  },
  {
    status: "Off Track",
    color: "#ef4b4b",
    down: true,
    boldMeta: true,
    issues: [
      { title: "TS Overhaul", meta: "(Urgent / Todo)", text: "Foundational codebase stability. Outdated TypeScript patterns and inconsistent code structure create maintainability issues and increase the risk of integration failures." },
      { title: "ML Model", meta: "(Urgent / Todo)", text: "Core functionality for email segregation. The model is a critical part of the product, but cannot progress effectively until the backend API and data pipeline are stable." },
      { title: "Python Backend API", meta: "(Urgent / Backlog)", text: "Critical for system connectivity. The API must be implemented and connected before the ML model and Gmail integration can exchange data reliably." },
      { title: "Gmail Integrations", meta: "(High / Todo)", text: "Essential for data ingestion. Gmail connectivity is required to retrieve email data and provide the input needed for classification." },
    ],
    risks: [
      { title: "Technical Debt:", text: "Using an unstable UI and outdated JavaScript standards creates a fragile foundation. Further development without addressing these issues could introduce additional bugs and make future maintenance more difficult." },
      { title: "Dependency Bottleneck:", text: "The backend API and Gmail integration are critical dependencies. Without them, the ML model cannot process real email data, potentially blocking several high-priority features simultaneously." },
      { title: "Scope Ambiguity:", text: "The project summary and description are still marked as “coming soon,” indicating that the final scope and intended deliverables may not be clearly defined." },
    ],
    recs: [
      { title: "Stabilize the Core:", text: "Prioritize the TypeScript overhaul and API connection before implementing the ML model. Establish a stable development environment to reduce integration issues." },
      { title: "Define Scope:", text: "Update the project summary and description to reflect the actual completion status, outstanding deliverables, and remaining technical requirements." },
      { title: "Sequence Development:", text: "Move “Python Backend API” from Backlog to active development immediately, as it is a prerequisite for Gmail and ML integrations." },
    ],
  },
];

function AgentCard({ data }: { data: AgentUpdate }) {
  return (
    <div className="ai-card">
      <Fit width={600} height={760}>
        <div className="ag">
          <h3 className="ag-title">Latest Update</h3>

          <div className="ag-pills">
            <button type="button" className="ag-pill">
              <TrendBadge color={data.color} down={data.down} size={18} />
              {data.status}
            </button>
            <button type="button" className="ag-pill">Set Pulse</button>
            <button type="button" className="ag-pill">Edit Update</button>
          </div>

          <div className="ag-text">
            <p>
              PROJECT HEALTH: <strong>{data.status}</strong>
            </p>
            {data.summary && <p className="ag-summary">{data.summary}</p>}
            {data.ruleAfterHealth && <p className="ag-rule" aria-hidden="true">{rule}</p>}

            <p className="ag-head">TOP ISSUES TO FIX FIRST:</p>
            <ol>
              {data.issues.map((i) => (
                <li key={i.title}>
                  {data.boldMeta ? (
                    <>
                      <strong>{i.title} {i.meta}</strong> – {i.text}
                    </>
                  ) : (
                    <>
                      <strong>{i.title}</strong> {i.meta} – <em>{i.text}</em>
                    </>
                  )}
                </li>
              ))}
            </ol>

            <p className="ag-rule" aria-hidden="true">{rule}</p>
            <p className="ag-head">RISKS:</p>
            <ul>
              {data.risks.map((r) => (
                <li key={r.title}>
                  <strong>{r.title}</strong> {r.text}
                </li>
              ))}
            </ul>

            <p className="ag-rule" aria-hidden="true">{rule}</p>
            <p className="ag-head">RECOMMENDATIONS:</p>
            <ul>
              {data.recs.map((r) => (
                <li key={r.title}>
                  <strong>{r.title}</strong> {r.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Fit>
    </div>
  );
}


/* ---------- Intake and integrations mockups ---------- */

const issueGroups: { status: Status; title: string }[] = [
  { status: "progress", title: "In Progress" },
  { status: "todo", title: "Todo" },
  { status: "review", title: "Code Review" },
];

function IssuesListMockup() {
  return (
    <Fit width={800} height={1000}>
      <div className="is" role="group" aria-label="Preview of the PatchFlow My Issues list">
        <h3 className="is-title">My Issues</h3>

        {issueGroups.map((g) => {
          const items = initialIssues.filter((i) => i.status === g.status);
          return (
            <div key={g.status} className="is-group">
              <div className="is-group-head">
                <StatusIcon status={g.status} />
                <span>{g.title}</span>
                <span className="is-count">{items.length}</span>
              </div>

              {items.map((issue) => (
                <div key={issue.id} className="is-row">
                  <PriorityIcon priority={issue.priority} />
                  <span className="is-id">{issue.id}</span>
                  <StatusIcon status={issue.status} />
                  <span className="is-name">{issue.title}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </Fit>
  );
}

const githubIssues = [
  { number: 5, title: "Add Dead Zone Detection and Alerts" },
  { number: 4, title: "Fix Signal Strength Heatmap Not Updating in Real Time" },
  { number: 3, title: "Interactive Floor Plan Room Selection" },
  { number: 2, title: "Improve Modem Placement Prediction Algorithm" },
  { number: 1, title: "Export Wi-Fi Survey Results to CSV" },
];

function GithubImportMockup() {
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <Fit width={800} height={1080}>
      <div className="gh" role="group" aria-label="Preview of importing a GitHub issue">
        <h3 className="gh-title">Import GitHub Issue</h3>

        <div className="gh-card">
          <div className="gh-label">Repository</div>
          <div className="gh-sub">Select a GitHub repository</div>

          <button type="button" className="gh-select">Temavrix/OptiScan</button>

          <div className="gh-list">
            <div className="gh-list-label">Issues of Temavrix/OptiScan</div>

            {githubIssues.map((issue) => (
              <button
                key={issue.number}
                type="button"
                className={`gh-issue${selected === issue.number ? " gh-on" : ""}`}
                aria-pressed={selected === issue.number}
                onClick={() => setSelected(selected === issue.number ? null : issue.number)}
              >
                <div className="gh-issue-title">{issue.title}</div>
                <div className="gh-issue-meta">#{issue.number} • open</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Fit>
  );
}

/* ---------- Page ---------- */

function Login() {
  const navigate = useNavigate();
  const {showAlert} = useAlert();

  const googleSignIn = async () => {
    try {
      const result = await signInWithPopup(auth, provider);
      await setDoc(
        doc(db, "users", result.user.uid),
        {
          uid: result.user.uid,
          email: result.user.email,
          displayName: result.user.displayName,
          photoURL: result.user.photoURL,
        },
        { merge: true }
      );
      navigate("/issues");
    } catch (error) {
      showAlert(`Failed to Login please try again`,"error");
    }
  };

  return (
    <>
      <section className="base">
        <div className="hero">
          <h2>The product development system for developers.</h2>
          <p>
            Plan, build and ship better products in one place.
          </p>
        </div>

        <div className="login-card">
          <img src={patchicon} alt="PatchFlow" width="40" height="40" />

          <h1>Welcome to PatchFlow</h1>
          <p className="subtitle">
            Sign in to continue to your workspace.
          </p>

          <button className="button" onClick={googleSignIn}>
            Continue with Google
          </button>

          <p className="signup-text">
            Don't have an account?
            <button className="signupbutton" onClick={googleSignIn}>
              Sign up
            </button>
          </p>
        </div>
      </section>

      <section className="secone">
        <div className="heroone">
          <h2>Purpose-built for planning and building products.</h2>
          <p>Coordinate larger pieces of work and move seamlessly between ideation and execution.</p>
        </div>
        <div className="product-visual">
          <BoardMockup />
        </div>
      </section>

      <section className="thirone">
        <div className="third-heading">
          <h2>Planning and monitoring</h2>
          <p>
            Plan and navigate from idea to launch. Align your priorities
            with product updates, strategic roadmaps and deadlines.
          </p><br/><br/>
        </div> 

        <div className="roadmap-visual">
          <div className="roadmap-image tl-card">
            <PlanningTimeline />
          </div>

          <div className="analytics-visual">
            <div className="analytics-image up-card">
              <LatestUpdate />
            </div>
          </div>
        </div>
      </section>

      <section className="fouone">
        <div className="fourth-heading">
          <h2>AI Agents</h2>
          <p>
            Build and deploy with AI agents that work alongside you as teammates by
            working to analyze and identify bottlenecks together.
          </p>
        </div>

        <div className="ai-showcase">
          {agentUpdates.map((u) => (
            <AgentCard key={u.status} data={u} />
          ))}
        </div>
      </section>

      <section className="fifthone">
        <div className="fifth-heading">
          <h2>Intake and integrations</h2>
          <p>
            Connect GitHub to automate PR workflows, sync issues and understand your issues in PatchFlow.
          </p><br/><br/>
        </div>

        <div className="roadmap-visual">
          <div className="roadmap-image tl-card">
            <IssuesListMockup />
          </div>

          <div className="analytics-visual">
            <div className="analytics-image up-card">
              <GithubImportMockup />
            </div>
          </div>
        </div>
      </section>

      <section className="base">
        <div className="fifth-heading">
          <h2>Built for the future.<br/>Available today.</h2><br/>
          <button className="button" onClick={googleSignIn}>Get Started Today</button>
        </div>
      </section>

      <footer className="site-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <img src={patchicon} alt="PatchFlow" />
            <span>PatchFlow</span>
          </div>

          <p>
            © {new Date().getFullYear()} Temavrix
            All rights reserved.
          </p>
        </div>
      </footer>
    </>
  );
}

export default Login;