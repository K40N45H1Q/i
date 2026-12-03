"use client";
import { useState, useEffect } from "react";

export default function HomePage() {
  const [backendUrl, setBackendUrl] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = window.localStorage.getItem("temp_backend_url") || "";
    setBackendUrl(saved);
  }, []);

  const saveUrl = (val) => {
    setBackendUrl(val);
    window.localStorage.setItem("temp_backend_url", val);
  };

  const pingBackend = async () => {
    setError("");
    setResult(null);
    const cleanUrl = backendUrl.trim().replace(/\/+$/, "");
    if (!cleanUrl) {
      setError("Вставьте URL туннеля бэкенда (https://....trycloudflare.com)");
      return;
    }
    try {
      const res = await fetch(`${cleanUrl}/api/ping`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: "github-pages", time: new Date().toISOString() }),
      });
      const data = await res.json();
      setResult(JSON.stringify(data, null, 2));
    } catch (e) {
      setError(`Ошибка запроса: ${e.message}`);
    }
  };

  return (
    <main>
      <h1>Фронт на GitHub Pages + временный бэкенд через туннель</h1>
      <p>Вставьте актуальный URL туннеля из лога/Summary GitHub Actions:</p>
      <input
        type="text"
        value={backendUrl}
        onChange={(e) => saveUrl(e.target.value)}
        placeholder="https://xxxx.trycloudflare.com"
        style={{ width: "100%", padding: "8px", marginBottom: "12px" }}
      />
      <button onClick={pingBackend} style={{ padding: "10px 16px", cursor: "pointer" }}>
        Отправить запрос на бэкенд
      </button>
      {error && <p style={{ color: "crimson", marginTop: "1rem" }}>{error}</p>}
      {result && (
        <pre style={{ background: "#f4f4f4", padding: "1rem", marginTop: "1rem" }}>
          {result}
        </pre>
      )}
    </main>
  );
}

