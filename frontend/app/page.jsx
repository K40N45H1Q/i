'use client';
import { useState } from 'react';

const DEFAULT_BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || '';

export default function HomePage() {
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND_URL);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const pingBackend = async () => {
    setError('');
    setResult(null);
    const cleanUrl = backendUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      setError('URL бэкенда не задан (NEXT_PUBLIC_BACKEND_URL пуст)');
      return;
    }
    try {
      const res = await fetch(`${cleanUrl}/api/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'github-pages', time: new Date().toISOString() }),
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
      <p>
        Актуальный бэкенд подставлен автоматически: <code>{backendUrl || 'не задан'}</code>
      </p>
      <button onClick={pingBackend} style={{ padding: '10px 16px', cursor: 'pointer' }}>
        Отправить запрос на бэкенд
      </button>
      {error && <p style={{ color: 'crimson', marginTop: '1rem' }}>{error}</p>}
      {result && (
        <pre style={{ background: '#f4f4f4', padding: '1rem', marginTop: '1rem' }}>
          {result}
        </pre>
      )}
    </main>
  );
}
