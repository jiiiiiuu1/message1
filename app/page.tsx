"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface Message {
  id: string;
  text: string;
  timestamp: string | Date;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [scriptUrl, setScriptUrl] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize from Environment Variables or Local Storage
  useEffect(() => {
    const envUrl = process.env.NEXT_PUBLIC_GOOGLE_SCRIPT_URL;
    const savedUrl = localStorage.getItem("google_script_url");
    
    if (envUrl) {
      setScriptUrl(envUrl);
    } else if (savedUrl) {
      setScriptUrl(savedUrl);
    } else {
      setShowSettings(true);
    }

    const savedMessages = localStorage.getItem("local_messages");
    if (savedMessages) {
      try {
        setMessages(JSON.parse(savedMessages));
      } catch (e) {
        console.error("Local storage parse error", e);
      }
    }
  }, []);

  // Fetch from Google Sheets
  const fetchMessages = useCallback(async () => {
    if (!scriptUrl || !scriptUrl.startsWith('http')) return;
    
    setIsSyncing(true);
    setError(null);
    try {
      // mode: 'cors' is default, but we'll try a clean fetch
      const response = await fetch(scriptUrl);
      
      if (!response.ok) {
        if (response.status === 404) throw new Error("URL을 찾을 수 없습니다 (404). 배포된 '웹 앱 URL'인지 확인하세요.");
        throw new Error(`서버 응답 오류 (상태: ${response.status})`);
      }
      
      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        throw new Error("서버에서 JSON 형식이 아닌 데이터를 반환했습니다. 구글 스크립트 배포 설정(액세스 권한: 모든 사용자)을 확인하세요.");
      }

      const data = await response.json();
      if (Array.isArray(data)) {
        setMessages(data);
        localStorage.setItem("local_messages", JSON.stringify(data));
      }
    } catch (err: any) {
      console.error("Fetch error:", err);
      if (err.name === 'TypeError' && err.message === 'Failed to fetch') {
        setError("서버 연결에 실패했습니다 (CORS/권한 오류). 구글 스크립트 배포 시 [액세스 권한: 모든 사용자(Anyone)]로 설정했는지 꼭 확인해주세요.");
      } else {
        setError(err.message || "데이터를 불러오는 중 오류가 발생했습니다.");
      }
    } finally {
      setIsSyncing(false);
    }
  }, [scriptUrl]);

  useEffect(() => {
    if (scriptUrl) fetchMessages();
  }, [scriptUrl, fetchMessages]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;

    const text = inputValue.trim();
    const tempId = Math.random().toString(36).substring(7);
    const newMessage: Message = {
      id: tempId,
      text: text,
      timestamp: new Date().toISOString(),
    };

    // Optimistic UI update
    setMessages((prev) => [...prev, newMessage]);
    setInputValue("");

    if (scriptUrl && scriptUrl.startsWith('http')) {
      setIsSyncing(true);
      try {
        // no-cors mode does not allow custom headers like Content-Type: application/json
        // We send it as text/plain which GAS can still parse from e.postData.contents
        await fetch(scriptUrl, {
          method: "POST",
          mode: 'no-cors',
          body: JSON.stringify({ message: text }),
        });
        
        // Sync back after a delay to let GAS finish writing
        setTimeout(fetchMessages, 2500);
      } catch (err) {
        console.error("Post error:", err);
        setError("메시지 전송 과정에서 네트워크 오류가 발생했습니다.");
      } finally {
        setIsSyncing(false);
      }
    } else {
      localStorage.setItem("local_messages", JSON.stringify([...messages, newMessage]));
    }
  };

  const saveSettings = () => {
    if (scriptUrl && !scriptUrl.includes("/exec")) {
      if (!confirm("URL 끝이 /exec 가 아닙니다. 정말 저장하시겠습니까?")) return;
    }
    localStorage.setItem("google_script_url", scriptUrl);
    setShowSettings(false);
    if (scriptUrl) fetchMessages();
  };

  return (
    <div className="main-container">
      <header className="header">
        <div className="header-content">
          <div>
            <h1 className="logo">MessageBoard</h1>
            <p className="subtitle">Google Sheets Syncing</p>
          </div>
          <div className="header-actions">
            <button className="icon-button" onClick={() => fetchMessages()} title="재동기화">
              <span className={isSyncing ? "spinning" : ""}>🔄</span>
            </button>
            <button className="icon-button" onClick={() => setShowSettings(!showSettings)} title="설정">
              ⚙️
            </button>
          </div>
        </div>
      </header>

      {showSettings && (
        <div className="settings-panel">
          <h3>Google Apps Script 웹 앱 연동</h3>
          <p className="settings-hint">
            {process.env.NEXT_PUBLIC_GOOGLE_SCRIPT_URL 
              ? "환경 변수에 설정된 기본 URL을 사용 중입니다. 직접 변경하시려면 아래에 입력하세요." 
              : "복사한 웹 앱 URL (끝이 /exec)을 입력하세요."}
          </p>
          <div className="settings-input-group">
            <input
              type="text"
              value={scriptUrl}
              onChange={(e) => setScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="settings-input"
            />
            <button onClick={saveSettings} className="save-button">저장</button>
          </div>
        </div>
      )}

      <main className="messages-area">
        <div className="messages-list">
          {error && (
            <div className="error-banner">
              <span className="error-icon">⚠️</span>
              <p className="error-message">{error}</p>
              <button className="error-close" onClick={() => setError(null)}>×</button>
            </div>
          )}
          
          {messages.length === 0 && !isSyncing ? (
            <div className="empty-state">
              <div className="empty-icon">✉️</div>
              <p>아직 메시지가 없습니다.</p>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="message-bubble-container">
                <div className="message-bubble">
                  <p className="message-text">{msg.text}</p>
                  <span className="message-time">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </main>

      <footer className="input-area">
        <form onSubmit={handleSubmit} className="input-form">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={scriptUrl ? "메시지를 입력하세요..." : "설정에서 URL을 먼저 입력하세요"}
            className="message-input"
          />
          <button type="submit" className="send-button" disabled={!inputValue.trim()}>
            보내기
          </button>
        </form>
      </footer>

      <style jsx>{`
        .main-container {
          display: flex;
          flex-direction: column;
          height: 100vh;
          background: #f8fafc;
          font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          color: #1e293b;
        }

        .header {
          padding: 1rem 2rem;
          background: rgba(255, 255, 255, 0.8);
          backdrop-filter: blur(12px);
          border-bottom: 1px solid rgba(226, 232, 240, 0.8);
          position: sticky;
          top: 0;
          z-index: 20;
        }

        .header-content {
          max-width: 800px;
          margin: 0 auto;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .logo {
          font-size: 1.5rem;
          font-weight: 800;
          background: linear-gradient(135deg, #6366f1 0%, #a855f7 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          margin: 0;
        }

        .subtitle {
          font-size: 0.75rem;
          color: #64748b;
          margin: 0.1rem 0 0 0;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .header-actions {
          display: flex;
          gap: 0.5rem;
        }

        .icon-button {
          background: #f1f5f9;
          border: none;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 1.2rem;
          transition: all 0.2s;
        }

        .icon-button:hover {
          background: #e2e8f0;
          transform: scale(1.05);
        }

        .spinning {
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        .settings-panel {
          background: white;
          padding: 1.5rem 2rem;
          border-bottom: 1px solid #e2e8f0;
          animation: slideDown 0.3s ease-out;
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05);
        }

        @keyframes slideDown {
          from { transform: translateY(-10px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }

        .settings-panel h3 {
          margin: 0 0 0.5rem 0;
          font-size: 1rem;
          color: #1e293b;
        }

        .settings-hint {
          font-size: 0.875rem;
          color: #64748b;
          margin: 0 0 1rem 0;
        }

        .settings-input-group {
          display: flex;
          gap: 0.5rem;
          max-width: 800px;
          margin: 0 auto;
        }

        .settings-input {
          flex: 1;
          padding: 0.6rem 1rem;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          font-size: 0.875rem;
          outline: none;
        }

        .save-button {
          padding: 0.6rem 1.2rem;
          background: #334155;
          color: white;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
        }

        .messages-area {
          flex: 1;
          overflow-y: auto;
          padding: 2rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          background: linear-gradient(to bottom, #f8fafc, #f1f5f9);
        }

        .messages-list {
          width: 100%;
          max-width: 800px;
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }

        .error-banner {
          background: #ef444415;
          border: 1px solid #ef444430;
          border-radius: 12px;
          padding: 1rem 1.5rem;
          display: flex;
          align-items: center;
          gap: 1rem;
          margin-bottom: 0.5rem;
          animation: slideDown 0.3s ease-out;
        }

        .error-icon {
          font-size: 1.25rem;
        }

        .error-message {
          flex: 1;
          margin: 0;
          font-size: 0.9rem;
          color: #b91c1c;
          line-height: 1.5;
        }

        .error-close {
          background: none;
          border: none;
          color: #b91c1c;
          font-size: 1.5rem;
          cursor: pointer;
          padding: 0 0.5rem;
          opacity: 0.6;
        }

        .error-close:hover { opacity: 1; }

        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 6rem 0;
          color: #94a3b8;
          text-align: center;
        }

        .empty-icon {
          font-size: 4rem;
          margin-bottom: 1.5rem;
          filter: grayscale(1) opacity(0.3);
        }

        .message-bubble-container {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          animation: slideInRight 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes slideInRight {
          from { opacity: 0; transform: translateX(30px) scale(0.95); }
          to { opacity: 1; transform: translateX(0) scale(1); }
        }

        .message-bubble {
          max-width: 85%;
          padding: 1.25rem 1.5rem;
          background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
          color: white;
          border-radius: 20px;
          border-bottom-right-radius: 4px;
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.2);
          border: none;
        }

        .message-text {
          margin: 0;
          line-height: 1.6;
          font-size: 1.05rem;
          word-break: break-word;
        }

        .message-time {
          display: block;
          font-size: 0.7rem;
          color: rgba(255, 255, 255, 0.7);
          margin-top: 0.75rem;
          text-align: right;
          font-weight: 500;
        }

        .input-area {
          padding: 2rem;
          background: rgba(255, 255, 255, 0.8);
          backdrop-filter: blur(12px);
          border-top: 1px solid rgba(226, 232, 240, 0.8);
          display: flex;
          justify-content: center;
          z-index: 20;
        }

        .input-form {
          width: 100%;
          max-width: 800px;
          display: flex;
          gap: 1rem;
          background: white;
          padding: 0.5rem;
          border-radius: 9999px;
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
          border: 1px solid #e2e8f0;
        }

        .message-input {
          flex: 1;
          padding: 1rem 1.75rem;
          border: none;
          border-radius: 9999px;
          outline: none;
          font-size: 1.1rem;
          background: transparent;
        }

        .send-button {
          padding: 0 2rem;
          background: linear-gradient(135deg, #6366f1 0%, #a855f7 100%);
          color: white;
          border: none;
          border-radius: 9999px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
        }

        .send-button:hover:not(:disabled) {
          transform: scale(1.02) translateY(-2px);
          box-shadow: 0 8px 16px rgba(99, 102, 241, 0.4);
        }

        .send-button:disabled {
          background: #cbd5e1;
          box-shadow: none;
          cursor: not-allowed;
        }

        @media (prefers-color-scheme: dark) {
          .main-container { background: #020617; color: #f1f5f9; }
          .header { background: rgba(2, 6, 23, 0.8); border-bottom-color: rgba(30, 41, 59, 0.8); }
          .icon-button { background: #1e293b; color: #f1f5f9; }
          .settings-panel { background: #0f172a; border-bottom-color: #1e293b; }
          .settings-panel h3 { color: #f1f5f9; }
          .settings-input { background: #1e293b; border-color: #334155; color: white; }
          .messages-area { background: linear-gradient(to bottom, #020617, #0f172a); }
          .message-bubble { background: linear-gradient(135deg, #818cf8 0%, #6366f1 100%); }
          .message-text { color: white; }
          .message-time { color: rgba(255, 255, 255, 0.7); }
          .input-area { background: rgba(2, 6, 23, 0.8); border-top-color: rgba(30, 41, 59, 0.8); }
          .input-form { background: #1e293b; border-color: #334155; }
          .message-input { color: #f1f5f9; }
        }
      `}</style>
    </div>
  );
}
