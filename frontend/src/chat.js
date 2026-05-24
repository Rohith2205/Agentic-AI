import React, { useState, useRef, useEffect, useCallback } from "react";

const API_BASE = "http://127.0.0.1:5000";

// ── Auth ─────────────────────────────────────────────────────────────────────
const DEV_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0dXNlcjEyMyJ9.UN1qCpjJLvz7Tenbee1Ko0K3A4kI3q-BFKF3cYMr-Y0"; // ← paste your test token here
function getAuthToken() {
  return DEV_TOKEN || localStorage.getItem("token") || "";
}
function authHeaders() {
  const token = getAuthToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now - d) / 86400000);
  if (diffDays === 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ── Markdown-lite renderer ────────────────────────────────────────────────────
function RenderText({ text }) {
  if (!text) return null;
  return (
    <>
      {text.split("\n").map((line, i, arr) => {
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <span key={i}>
            {parts.map((p, j) => {
              if (p.startsWith("**") && p.endsWith("**"))
                return <strong key={j}>{p.slice(2, -2)}</strong>;
              if (p.startsWith("`") && p.endsWith("`"))
                return <code key={j} style={inlineCode}>{p.slice(1, -1)}</code>;
              return p;
            })}
            {i < arr.length - 1 && <br />}
          </span>
        );
      })}
    </>
  );
}

const inlineCode = {
  background: "rgba(255,255,255,0.12)", borderRadius: "4px",
  padding: "1px 5px", fontFamily: "'JetBrains Mono', monospace", fontSize: "0.82em",
};

function TypingDots() {
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center", height: 20 }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{
          width: 7, height: 7, borderRadius: "50%", background: "#6ee7b7",
          display: "inline-block", animation: "bounce 1.2s infinite",
          animationDelay: `${i * 0.2}s`,
        }} />
      ))}
    </span>
  );
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function Sidebar({ sessions, activeSessionId, onSelectSession, onNewChat, onDeleteSession, collapsed, onToggle }) {
  return (
    <aside className={`us-sidebar ${collapsed ? "us-sidebar--collapsed" : ""}`}>
      <div className="us-sidebar-header">
        <button className="us-collapse-btn" onClick={onToggle} title={collapsed ? "Expand" : "Collapse"}>
          {collapsed ? "→" : "←"}
        </button>
        {!collapsed && (
          <button className="us-new-chat-btn" onClick={onNewChat}>
            <span className="us-new-chat-icon">✦</span>
            New Chat
          </button>
        )}
      </div>

      {collapsed && (
        <button className="us-new-chat-icon-only" onClick={onNewChat} title="New Chat">✦</button>
      )}

      {!collapsed && (
        <>
          <div className="us-sidebar-label">Conversations</div>
          <div className="us-session-list">
            {sessions.length === 0 && (
              <div className="us-session-empty">No conversations yet</div>
            )}
            {sessions.map(s => (
              <div
                key={s.session_id}
                className={`us-session-item ${s.session_id === activeSessionId ? "us-session-item--active" : ""}`}
                onClick={() => onSelectSession(s.session_id)}
              >
                <div className="us-session-item-inner">
                  <div className="us-session-title">{s.title || "New conversation"}</div>
                  <div className="us-session-meta">{formatTime(s.last_active)}</div>
                </div>
                <button
                  className="us-session-delete"
                  onClick={e => { e.stopPropagation(); onDeleteSession(s.session_id); }}
                  title="Delete"
                >✕</button>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

// ── Chat Panel ────────────────────────────────────────────────────────────────
function ChatPanel({ sessionId, isNewSession, onSessionCreated }) {
  const WELCOME = {
    sender: "bot",
    text: "Hello! I'm **UrbanSense AI** 🌆\n\nAsk me about weather, AQI, traffic, news — or plan your next trip!",
    id: "welcome",
  };

  const [messages, setMessages]       = useState([WELCOME]);
  const [input, setInput]             = useState("");
  const [loading, setLoading]         = useState(false);
  const [streamingText, setStreaming]  = useState("");
  const [useStream, setUseStream]     = useState(true);
  const [error, setError]             = useState(null);
  const [historyLoading, setHistLoad] = useState(false);

  const chatEndRef       = useRef(null);
  const inputRef         = useRef(null);
  const abortRef         = useRef(null);
  const currentSidRef    = useRef(sessionId);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText, loading]);

  // ── Load history when an EXISTING session is selected ───────────────────
  // KEY FIX: skip history fetch when isNewSession=true to avoid 403
  useEffect(() => {
    currentSidRef.current = sessionId;
    setMessages([WELCOME]);
    setError(null);

    if (!sessionId || isNewSession) {
      // Brand new session — no history to load, skip fetch entirely
      return;
    }

    setHistLoad(true);
    fetch(`${API_BASE}/history/${sessionId}`, { headers: authHeaders() })
      .then(r => {
        if (!r.ok) throw new Error(`History fetch failed: ${r.status}`);
        return r.json();
      })
      .then(data => {
        if (data.messages?.length) {
          const restored = data.messages.map((m, idx) => ({
            sender: m.role === "user" ? "user" : "bot",
            text: m.text,
            id: `history-${idx}`,
          }));
          setMessages([WELCOME, ...restored]);
        }
      })
      .catch(e => console.warn("History load skipped:", e.message))
      .finally(() => setHistLoad(false));
  }, [sessionId, isNewSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Standard fetch ────────────────────────────────────────────────────────
  const sendStandard = useCallback(async (question, sid) => {
    try {
      const res = await fetch(`${API_BASE}/ask`, {
        method: "POST", headers: authHeaders(),
        body: JSON.stringify({ question, session_id: sid }),
      });
      if (res.status === 401) throw new Error("Not authenticated. Please log in.");
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      if (data.session_id) onSessionCreated(data.session_id);
      if (data.error) throw new Error(data.error);
      setMessages(prev => [...prev, { sender: "bot", text: data.response, id: Date.now() }]);
    } catch (e) {
      setError(e.message);
      setMessages(prev => [...prev, { sender: "bot", text: `⚠️ ${e.message}`, id: Date.now(), isError: true }]);
    }
  }, [onSessionCreated]);

  // ── SSE Streaming ─────────────────────────────────────────────────────────
  const sendStream = useCallback(async (question, sid) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming("");
    let accumulated = "";

    const processChunk = (part) => {
      if (!part.startsWith("data: ")) return;
      try {
        const payload = JSON.parse(part.slice(6));
        if (payload.type === "session") {
          onSessionCreated(payload.session_id);
        } else if (payload.type === "partial") {
          accumulated = payload.response;
          setStreaming(accumulated);
        } else if (payload.type === "final") {
          accumulated = payload.response;
          setStreaming(accumulated);
        } else if (payload.type === "done") {
          setMessages(prev => [...prev, { sender: "bot", text: accumulated, id: Date.now() }]);
          setStreaming("");
        } else if (payload.type === "error") {
          throw new Error(payload.message);
        }
      } catch (_) {}
    };

    try {
      const res = await fetch(`${API_BASE}/ask/stream`, {
        method: "POST", headers: authHeaders(),
        body: JSON.stringify({ question, session_id: sid }),
        signal: controller.signal,
      });
      if (res.status === 401) throw new Error("Not authenticated. Please log in.");
      if (!res.ok) throw new Error(`Server error ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop();
        parts.forEach(processChunk);
      }
    } catch (e) {
      if (e.name === "AbortError") return;
      setError(e.message);
      setStreaming("");
      setMessages(prev => [...prev, { sender: "bot", text: `⚠️ ${e.message}`, id: Date.now(), isError: true }]);
    }
  }, [onSessionCreated]);

  // ── Send message ──────────────────────────────────────────────────────────
  const sendMessage = useCallback(async () => {
    const question = input.trim();
    if (!question || loading) return;
    setError(null);
    setInput("");
    setLoading(true);
    const sid = currentSidRef.current;
    setMessages(prev => [...prev, { sender: "user", text: question, id: Date.now() }]);
    if (useStream) await sendStream(question, sid);
    else await sendStandard(question, sid);
    setLoading(false);
    inputRef.current?.focus();
  }, [input, loading, useStream, sendStream, sendStandard]);

  const stopStream = () => {
    abortRef.current?.abort();
    if (streamingText) {
      setMessages(prev => [...prev, { sender: "bot", text: streamingText + " _(stopped)_", id: Date.now() }]);
    }
    setStreaming("");
    setLoading(false);
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  return (
    <div className="us-chat-panel">
      <header className="us-chat-header">
        <div className="us-logo">
          <span className="us-logo-icon">🌆</span>
          <div>
            <div className="us-title">UrbanSense</div>
            <div className="us-subtitle">City Intelligence · Travel Planning</div>
          </div>
        </div>
        <label className="us-toggle" title="Toggle streaming">
          <input type="checkbox" checked={useStream} onChange={e => setUseStream(e.target.checked)} />
          <span className="us-toggle-track"><span className="us-toggle-thumb" /></span>
          <span className="us-toggle-label">Stream</span>
        </label>
      </header>

      {historyLoading && (
        <div className="us-history-banner">⏳ Loading conversation…</div>
      )}

      <div className="us-messages">
        {messages.map(msg => (
          <div key={msg.id} className={`us-msg us-msg-${msg.sender}${msg.isError ? " us-msg-error" : ""}`}>
            {msg.sender === "bot" && <div className="us-avatar">AI</div>}
            <div className="us-bubble"><RenderText text={msg.text} /></div>
          </div>
        ))}

        {streamingText && (
          <div className="us-msg us-msg-bot">
            <div className="us-avatar">AI</div>
            <div className="us-bubble us-bubble-streaming">
              <RenderText text={streamingText} />
              <span className="us-cursor" />
            </div>
          </div>
        )}

        {loading && !streamingText && (
          <div className="us-msg us-msg-bot">
            <div className="us-avatar">AI</div>
            <div className="us-bubble"><TypingDots /></div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {error && (
        <div className="us-error-bar">
          ⚠️ {error}
          <button onClick={() => setError(null)}>✕</button>
        </div>
      )}

      <div className="us-input-area">
        <textarea
          ref={inputRef}
          className="us-input"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask about weather, traffic, or plan a trip…"
          rows={1}
          disabled={loading}
        />
        {loading ? (
          <button className="us-btn us-btn-stop" onClick={stopStream}>⏹</button>
        ) : (
          <button className="us-btn us-btn-send" onClick={sendMessage} disabled={!input.trim()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        )}
      </div>
      <div className="us-hint">Shift+Enter for new line · Enter to send</div>
    </div>
  );
}

// ── Root App ──────────────────────────────────────────────────────────────────
export default function Chat() {
  const [sessions, setSessions]           = useState([]);
  const [activeSessionId, setActiveId]    = useState(null);
  const [isNewSession, setIsNewSession]   = useState(true);
  const [sidebarCollapsed, setCollapsed]  = useState(false);
  const deletingRef                        = useRef(new Set()); // prevent double-delete

  // ── Fetch session list ───────────────────────────────────────────────────
  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/sessions`, { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      setSessions(data.sessions || []);
    } catch (e) {
      console.warn("Could not load sessions:", e.message);
    }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  // ── New chat ─────────────────────────────────────────────────────────────
  const handleNewChat = () => {
    setActiveId(null);
    setIsNewSession(true);
  };

  // ── Select existing session ──────────────────────────────────────────────
  const handleSelectSession = (sid) => {
    setActiveId(sid);
    setIsNewSession(false);  // existing session — safe to fetch history
  };

  // ── Called by ChatPanel when backend assigns/confirms a session ID ───────
  const handleSessionCreated = useCallback((sid) => {
    setActiveId(sid);
    setIsNewSession(false);  // session now exists in DB — future history fetches are safe
    setTimeout(fetchSessions, 800);
  }, [fetchSessions]);

  // ── Delete session (guarded against double-fire) ─────────────────────────
  const handleDeleteSession = useCallback(async (sid) => {
    if (deletingRef.current.has(sid)) return; // already in progress
    deletingRef.current.add(sid);

    try {
      const res = await fetch(`${API_BASE}/sessions/${sid}`, {
        method: "DELETE", headers: authHeaders(),
      });
      if (res.ok) {
        setSessions(prev => prev.filter(s => s.session_id !== sid));
        if (activeSessionId === sid) {
          setActiveId(null);
          setIsNewSession(true);
        }
      }
    } catch (e) {
      console.warn("Delete failed:", e.message);
    } finally {
      deletingRef.current.delete(sid);
    }
  }, [activeSessionId]);

  return (
    <>
      <style>{CSS}</style>
      <div className="us-layout">
        <div className="blob blob-1" />
        <div className="blob blob-2" />

        <Sidebar
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={handleSelectSession}
          onNewChat={handleNewChat}
          onDeleteSession={handleDeleteSession}
          collapsed={sidebarCollapsed}
          onToggle={() => setCollapsed(p => !p)}
        />

        <ChatPanel
          key={activeSessionId ?? "new"}
          sessionId={activeSessionId}
          isNewSession={isNewSession}
          onSessionCreated={handleSessionCreated}
        />
      </div>
    </>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:wght@300;400;500&family=JetBrains+Mono:wght@400;500&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #080d1a; }

.us-layout { display: flex; height: 100vh; overflow: hidden; background: #080d1a; font-family: 'DM Sans', sans-serif; position: relative; }

.blob { position: fixed; border-radius: 50%; filter: blur(100px); opacity: 0.12; pointer-events: none; z-index: 0; }
.blob-1 { width: 600px; height: 600px; background: radial-gradient(circle, #34d399, #059669); top: -150px; left: 200px; animation: drift 16s ease-in-out infinite alternate; }
.blob-2 { width: 450px; height: 450px; background: radial-gradient(circle, #818cf8, #4f46e5); bottom: -100px; right: -50px; animation: drift 20s ease-in-out infinite alternate-reverse; }
@keyframes drift { from { transform: translate(0,0) scale(1); } to { transform: translate(40px,30px) scale(1.08); } }

.us-sidebar { width: 260px; min-width: 260px; height: 100vh; background: rgba(255,255,255,0.02); border-right: 1px solid rgba(255,255,255,0.06); display: flex; flex-direction: column; padding: 16px 12px; gap: 8px; transition: width 0.25s ease, min-width 0.25s ease, padding 0.25s ease; position: relative; z-index: 2; overflow: hidden; }
.us-sidebar--collapsed { width: 56px; min-width: 56px; padding: 16px 10px; align-items: center; }

.us-sidebar-header { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.us-collapse-btn { width: 32px; height: 32px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; color: #64748b; cursor: pointer; font-size: 0.8rem; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.15s; }
.us-collapse-btn:hover { background: rgba(255,255,255,0.09); color: #94a3b8; }

.us-new-chat-btn { flex: 1; display: flex; align-items: center; gap: 8px; background: linear-gradient(135deg, rgba(5,150,105,0.15), rgba(52,211,153,0.08)); border: 1px solid rgba(52,211,153,0.2); border-radius: 10px; color: #6ee7b7; font-family: 'DM Sans', sans-serif; font-size: 0.82rem; font-weight: 500; padding: 8px 12px; cursor: pointer; transition: all 0.18s; white-space: nowrap; }
.us-new-chat-btn:hover { background: linear-gradient(135deg, rgba(5,150,105,0.25), rgba(52,211,153,0.15)); border-color: rgba(52,211,153,0.4); }
.us-new-chat-icon { font-size: 0.9rem; }

.us-new-chat-icon-only { width: 36px; height: 36px; background: linear-gradient(135deg, rgba(5,150,105,0.2), rgba(52,211,153,0.1)); border: 1px solid rgba(52,211,153,0.25); border-radius: 10px; color: #6ee7b7; cursor: pointer; font-size: 1rem; display: flex; align-items: center; justify-content: center; transition: all 0.15s; margin-top: 4px; }
.us-new-chat-icon-only:hover { background: rgba(52,211,153,0.2); }

.us-sidebar-label { font-size: 0.65rem; color: #334155; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 600; padding: 0 4px; margin-top: 4px; }

.us-session-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; }
.us-session-list::-webkit-scrollbar { width: 3px; }
.us-session-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.06); border-radius: 2px; }

.us-session-empty { font-size: 0.78rem; color: #1e293b; text-align: center; margin-top: 24px; font-style: italic; }

.us-session-item { display: flex; align-items: center; gap: 6px; padding: 9px 10px; border-radius: 10px; cursor: pointer; transition: background 0.15s; border: 1px solid transparent; min-width: 0; }
.us-session-item:hover { background: rgba(255,255,255,0.04); }
.us-session-item--active { background: rgba(52,211,153,0.07); border-color: rgba(52,211,153,0.15); }
.us-session-item-inner { flex: 1; min-width: 0; }
.us-session-title { font-size: 0.82rem; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; }
.us-session-item--active .us-session-title { color: #6ee7b7; }
.us-session-meta { font-size: 0.68rem; color: #334155; margin-top: 2px; font-family: 'JetBrains Mono', monospace; }
.us-session-delete { opacity: 0; background: none; border: none; color: #475569; cursor: pointer; font-size: 0.7rem; padding: 2px 4px; border-radius: 4px; transition: all 0.15s; flex-shrink: 0; }
.us-session-item:hover .us-session-delete { opacity: 1; }
.us-session-delete:hover { background: rgba(239,68,68,0.15); color: #f87171; }

.us-chat-panel { flex: 1; display: flex; flex-direction: column; height: 100vh; overflow: hidden; position: relative; z-index: 1; }

.us-chat-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; border-bottom: 1px solid rgba(255,255,255,0.06); background: rgba(255,255,255,0.015); backdrop-filter: blur(12px); flex-shrink: 0; }
.us-logo { display: flex; align-items: center; gap: 12px; }
.us-logo-icon { font-size: 26px; filter: drop-shadow(0 0 8px rgba(52,211,153,0.5)); }
.us-title { font-family: 'Syne', sans-serif; font-weight: 800; font-size: 1.15rem; color: #e2e8f0; letter-spacing: -0.02em; }
.us-subtitle { font-size: 0.68rem; color: #6ee7b7; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 500; margin-top: 1px; }

.us-toggle { display: flex; align-items: center; gap: 7px; cursor: pointer; }
.us-toggle input { display: none; }
.us-toggle-track { width: 36px; height: 20px; background: rgba(255,255,255,0.1); border-radius: 10px; position: relative; transition: background 0.2s; }
.us-toggle input:checked ~ .us-toggle-track { background: #059669; }
.us-toggle-thumb { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: white; transition: transform 0.2s; }
.us-toggle input:checked ~ .us-toggle-track .us-toggle-thumb { transform: translateX(16px); }
.us-toggle-label { font-size: 0.75rem; color: #94a3b8; font-weight: 500; }

.us-history-banner { font-size: 0.75rem; color: #6ee7b7; text-align: center; padding: 6px 0; background: rgba(52,211,153,0.04); border-bottom: 1px solid rgba(52,211,153,0.08); flex-shrink: 0; }

.us-messages { flex: 1; overflow-y: auto; padding: 24px 10%; display: flex; flex-direction: column; gap: 16px; scroll-behavior: smooth; }
.us-messages::-webkit-scrollbar { width: 4px; }
.us-messages::-webkit-scrollbar-track { background: transparent; }
.us-messages::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.07); border-radius: 2px; }

.us-msg { display: flex; align-items: flex-end; gap: 10px; animation: msgIn 0.25s cubic-bezier(0.34,1.56,0.64,1) both; }
@keyframes msgIn { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.us-msg-user { flex-direction: row-reverse; }

.us-avatar { width: 30px; height: 30px; border-radius: 10px; background: linear-gradient(135deg, #059669, #34d399); display: flex; align-items: center; justify-content: center; font-family: 'Syne', sans-serif; font-weight: 700; font-size: 0.62rem; color: #0a0f1e; flex-shrink: 0; box-shadow: 0 0 12px rgba(52,211,153,0.25); }

.us-bubble { max-width: 72%; padding: 12px 16px; border-radius: 16px; font-size: 0.9rem; line-height: 1.65; color: #e2e8f0; white-space: pre-wrap; word-break: break-word; }
.us-msg-bot .us-bubble { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.07); border-bottom-left-radius: 4px; }
.us-msg-user .us-bubble { background: linear-gradient(135deg, #065f46, #059669); border-bottom-right-radius: 4px; color: #ecfdf5; box-shadow: 0 4px 20px rgba(5,150,105,0.25); }
.us-msg-error .us-bubble { background: rgba(239,68,68,0.08); border-color: rgba(239,68,68,0.2); color: #fca5a5; }
.us-bubble-streaming { border-color: rgba(52,211,153,0.2) !important; }

.us-cursor { display: inline-block; width: 2px; height: 14px; background: #6ee7b7; margin-left: 2px; vertical-align: middle; border-radius: 1px; animation: blink 0.8s step-end infinite; }
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
@keyframes bounce { 0%,80%,100%{transform:translateY(0);opacity:.5} 40%{transform:translateY(-6px);opacity:1} }

.us-error-bar { display: flex; align-items: center; justify-content: space-between; background: rgba(239,68,68,0.08); border-top: 1px solid rgba(239,68,68,0.15); padding: 8px 24px; font-size: 0.8rem; color: #fca5a5; flex-shrink: 0; }
.us-error-bar button { background: none; border: none; color: #fca5a5; cursor: pointer; }

.us-input-area { display: flex; align-items: flex-end; gap: 10px; padding: 16px 10%; border-top: 1px solid rgba(255,255,255,0.06); background: rgba(0,0,0,0.2); flex-shrink: 0; }
.us-input { flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 12px 16px; color: #e2e8f0; font-family: 'DM Sans', sans-serif; font-size: 0.9rem; resize: none; outline: none; max-height: 140px; overflow-y: auto; transition: border-color 0.2s; line-height: 1.5; }
.us-input::placeholder { color: #2d3f55; }
.us-input:focus { border-color: rgba(52,211,153,0.35); }
.us-input:disabled { opacity: 0.45; }

.us-btn { width: 44px; height: 44px; border-radius: 12px; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.15s; }
.us-btn-send { background: linear-gradient(135deg, #059669, #34d399); color: #0a0f1e; box-shadow: 0 4px 16px rgba(5,150,105,0.3); }
.us-btn-send:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(5,150,105,0.45); }
.us-btn-send:disabled { opacity: 0.3; cursor: not-allowed; transform: none; }
.us-btn-stop { background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.22); color: #f87171; }
.us-btn-stop:hover { background: rgba(239,68,68,0.22); }

.us-hint { text-align: center; font-size: 0.66rem; color: #1a2535; padding: 0 0 10px; letter-spacing: 0.03em; flex-shrink: 0; }

@media (max-width: 600px) {
  .us-sidebar { display: none; }
  .us-messages { padding: 16px 4%; }
  .us-input-area { padding: 12px 4%; }
}
`;