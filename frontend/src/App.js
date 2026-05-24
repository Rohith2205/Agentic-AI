import React, { useState } from "react";
import Chat from "./chat";

// ── View Enum ────────────────────────────────────────────────────────────────
const VIEW = { LANDING: "landing", CHAT: "chat" };

// ── Feature Pills ────────────────────────────────────────────────────────────
const FEATURES = [
  { icon: "🌤️", label: "Weather" },
  { icon: "💨", label: "AQI" },
  { icon: "🚦", label: "Traffic" },
  { icon: "📰", label: "City News" },
  { icon: "🗺️", label: "Trip Planner" },
  { icon: "🏨", label: "Hotels" },
];

const EXAMPLES = [
  "Plan a 3-day trip to Goa under ₹15,000",
  "What's the AQI in Delhi right now?",
  "Is it safe to travel to Mumbai this week?",
  "Best time to drive in Bangalore today?",
];

// ── Landing Page ─────────────────────────────────────────────────────────────
function Landing({ onStart }) {
  return (
    <div className="us-landing">
      {/* Animated grid background */}
      <div className="us-grid" aria-hidden="true" />

      {/* Floating orbs */}
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="orb orb-3" />

      <div className="us-landing-inner">
        {/* Badge */}
        <div className="us-badge">
          <span className="us-badge-dot" />
          Powered by Gemini 2.5
        </div>

        {/* Headline */}
        <h1 className="us-headline">
          <span className="us-headline-city">Urban</span>
          <span className="us-headline-sense">Sense</span>
          <span className="us-headline-ai"> AI</span>
        </h1>

        <p className="us-tagline">
          City intelligence & travel planning,<br />
          all in one conversation.
        </p>

        {/* Feature pills */}
        <div className="us-features">
          {FEATURES.map((f, i) => (
            <div
              key={f.label}
              className="us-feature-pill"
              style={{ animationDelay: `${0.4 + i * 0.07}s` }}
            >
              <span>{f.icon}</span> {f.label}
            </div>
          ))}
        </div>

        {/* CTA */}
        <button className="us-cta" onClick={onStart}>
          <span>Start Exploring</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>

        {/* Example prompts */}
        <div className="us-examples">
          <div className="us-examples-label">Try asking:</div>
          <div className="us-examples-list">
            {EXAMPLES.map((ex, i) => (
              <button
                key={i}
                className="us-example-chip"
                onClick={onStart}
                style={{ animationDelay: `${0.7 + i * 0.08}s` }}
              >
                "{ex}"
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── App Root ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState(VIEW.LANDING);

  return (
    <>
      <style>{CSS}</style>
      {view === VIEW.LANDING ? (
        <Landing onStart={() => setView(VIEW.CHAT)} />
      ) : (
        <div className="us-chat-wrapper">
          <button
            className="us-back-btn"
            onClick={() => setView(VIEW.LANDING)}
            title="Back to home"
          >
            ← Back
          </button>
          <Chat />
        </div>
      )}
    </>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@300;400;500&family=JetBrains+Mono:wght@400&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background: #050a14;
  color: #e2e8f0;
  font-family: 'DM Sans', sans-serif;
  min-height: 100vh;
}

/* ── Grid bg ── */
.us-grid {
  position: fixed; inset: 0; z-index: 0; pointer-events: none;
  background-image:
    linear-gradient(rgba(52,211,153,0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(52,211,153,0.04) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black, transparent);
}

/* ── Orbs ── */
.orb {
  position: fixed; border-radius: 50%; pointer-events: none; z-index: 0;
  filter: blur(90px); opacity: 0.12;
}
.orb-1 {
  width: 600px; height: 600px;
  background: radial-gradient(circle, #34d399, #059669);
  top: -200px; left: -100px;
  animation: orbDrift 18s ease-in-out infinite alternate;
}
.orb-2 {
  width: 450px; height: 450px;
  background: radial-gradient(circle, #fb923c, #dc2626);
  bottom: -150px; right: -80px;
  animation: orbDrift 22s ease-in-out infinite alternate-reverse;
}
.orb-3 {
  width: 300px; height: 300px;
  background: radial-gradient(circle, #60a5fa, #3b82f6);
  top: 50%; left: 55%;
  animation: orbDrift 16s ease-in-out infinite alternate;
}
@keyframes orbDrift {
  from { transform: translate(0,0) scale(1); }
  to   { transform: translate(50px,30px) scale(1.1); }
}

/* ── Landing ── */
.us-landing {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  padding: 40px 20px;
}
.us-landing-inner {
  position: relative; z-index: 1;
  display: flex; flex-direction: column;
  align-items: center; text-align: center;
  gap: 28px;
  max-width: 640px;
}

/* Badge */
.us-badge {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(52,211,153,0.08);
  border: 1px solid rgba(52,211,153,0.2);
  color: #6ee7b7;
  font-size: 0.75rem; font-weight: 500;
  letter-spacing: 0.08em; text-transform: uppercase;
  padding: 6px 14px; border-radius: 100px;
  animation: fadeUp 0.5s 0.1s both;
}
.us-badge-dot {
  width: 6px; height: 6px; border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px #34d399;
  animation: pulse 2s infinite;
}
@keyframes pulse {
  0%,100% { opacity: 1; } 50% { opacity: 0.4; }
}

/* Headline */
.us-headline {
  font-family: 'Bebas Neue', sans-serif;
  font-size: clamp(4rem, 12vw, 7.5rem);
  line-height: 0.9;
  letter-spacing: 0.02em;
  animation: fadeUp 0.6s 0.2s both;
}
.us-headline-city { color: #e2e8f0; }
.us-headline-sense {
  color: transparent;
  -webkit-text-stroke: 2px #34d399;
}
.us-headline-ai {
  font-size: clamp(2rem, 6vw, 4rem);
  color: #34d399;
  vertical-align: super;
}

.us-tagline {
  font-size: clamp(1rem, 2.5vw, 1.15rem);
  color: #64748b;
  line-height: 1.7;
  font-weight: 300;
  animation: fadeUp 0.6s 0.3s both;
}

/* Features */
.us-features {
  display: flex; flex-wrap: wrap;
  gap: 10px; justify-content: center;
}
.us-feature-pill {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.07);
  color: #94a3b8;
  font-size: 0.82rem; font-weight: 400;
  padding: 7px 14px; border-radius: 100px;
  animation: fadeUp 0.5s both;
  transition: border-color 0.2s, color 0.2s;
}
.us-feature-pill:hover {
  border-color: rgba(52,211,153,0.3);
  color: #6ee7b7;
}

/* CTA */
.us-cta {
  display: inline-flex; align-items: center; gap: 10px;
  background: linear-gradient(135deg, #059669, #34d399);
  color: #022c22;
  font-family: 'DM Sans', sans-serif;
  font-weight: 600; font-size: 1rem;
  padding: 14px 32px; border-radius: 14px;
  border: none; cursor: pointer;
  box-shadow: 0 8px 32px rgba(5,150,105,0.4);
  animation: fadeUp 0.6s 0.5s both;
  transition: transform 0.2s, box-shadow 0.2s;
}
.us-cta:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 40px rgba(5,150,105,0.55);
}
.us-cta:active { transform: translateY(0); }

/* Examples */
.us-examples { width: 100%; }
.us-examples-label {
  font-size: 0.72rem; color: #334155;
  text-transform: uppercase; letter-spacing: 0.1em;
  margin-bottom: 12px;
}
.us-examples-list {
  display: flex; flex-direction: column; gap: 8px;
}
.us-example-chip {
  background: rgba(255,255,255,0.02);
  border: 1px solid rgba(255,255,255,0.06);
  color: #475569;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.76rem;
  padding: 9px 16px; border-radius: 10px;
  cursor: pointer; text-align: left;
  animation: fadeUp 0.5s both;
  transition: all 0.2s;
}
.us-example-chip:hover {
  background: rgba(52,211,153,0.05);
  border-color: rgba(52,211,153,0.2);
  color: #6ee7b7;
}

/* Shared animation */
@keyframes fadeUp {
  from { opacity: 0; transform: translateY(16px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* ── Chat wrapper ── */
.us-chat-wrapper {
  min-height: 100vh;
  display: flex; flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  position: relative;
  background:
    radial-gradient(ellipse 60% 50% at 20% 20%, rgba(52,211,153,0.06), transparent),
    radial-gradient(ellipse 50% 60% at 80% 80%, rgba(99,102,241,0.06), transparent),
    #050a14;
}
.us-back-btn {
  position: fixed; top: 20px; left: 20px; z-index: 100;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.08);
  color: #64748b;
  font-family: 'DM Sans', sans-serif;
  font-size: 0.82rem;
  padding: 8px 16px; border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s;
}
.us-back-btn:hover {
  background: rgba(255,255,255,0.09);
  color: #94a3b8;
}
`;