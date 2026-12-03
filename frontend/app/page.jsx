'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight, Eye, EyeOff, ExternalLink, Menu, MessageSquare,
  Plus, Send, Settings2, Sparkles, Trash2, X
} from 'lucide-react';

const CHAT_KEY = 'nova-chats';
const API_KEY = 'nova-gemini-key';
const MODEL_KEY = 'nova-gemini-model';
const DEFAULT_MODEL = 'gemini-3.5-flash';
const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(/\/$/, '');
const makeChat = () => ({ id: crypto.randomUUID(), title: 'Новый диалог', messages: [], updated: Date.now() });

export default function HomePage() {
  const [chats, setChats] = useState([]);
  const [active, setActive] = useState('');
  const [input, setInput] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [draftKey, setDraftKey] = useState('');
  const [draftModel, setDraftModel] = useState(DEFAULT_MODEL);
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsProgress, setModelsProgress] = useState({ done: 0, total: 0 });
  const [modelsError, setModelsError] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [settings, setSettings] = useState(false);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(null);
  const [error, setError] = useState('');
  const [backendReady, setBackendReady] = useState(false);
  const bottom = useRef(null);
  const textarea = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const connect = async () => {
      while (!cancelled) {
        try {
          if (!BACKEND_URL) throw new Error('Backend URL is not configured');
          const response = await fetch(BACKEND_URL + '/api/ping', { cache: 'no-store' });
          if (!response.ok) throw new Error('Backend unavailable');
          const data = await response.json();
          if (!data.ok) throw new Error('Backend health check failed');
          if (cancelled) return;
          let list;
          try {
            const saved = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]');
            list = Array.isArray(saved) && saved.length ? saved : [makeChat()];
          } catch {
            list = [makeChat()];
          }
          setChats(list);
          setActive(list[0].id);
          setApiKey(localStorage.getItem(API_KEY) || '');
          const savedModel = localStorage.getItem(MODEL_KEY) || DEFAULT_MODEL;
          setModel(savedModel);
          setBackendReady(true);
          return;
        } catch {
          if (cancelled) return;
          await new Promise(resolve => { timer = setTimeout(resolve, 3000); });
        }
      }
    };
    connect();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (backendReady) localStorage.setItem(CHAT_KEY, JSON.stringify(chats));
  }, [chats, backendReady]);

  useEffect(() => {
    if (backendReady) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chats, active, busy, backendReady]);

  useEffect(() => {
    if (!settings) return;
    const key = draftKey.trim();
    if (!key) {
      setModels([]);
      setModelsError('');
      setModelsLoading(false);
      setModelsProgress({ done: 0, total: 0 });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setModelsLoading(true);
      setModels([]);
      setModelsError('');
      setModelsProgress({ done: 0, total: 0 });
      try {
        let pageToken = '';
        const candidates = [];
        do {
          const query = new URLSearchParams({ pageSize: '1000' });
          if (pageToken) query.set('pageToken', pageToken);
          const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?' + query.toString(), {
            headers: { 'x-goog-api-key': key },
            signal: controller.signal,
            cache: 'no-store'
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error?.message || 'Не удалось получить список моделей (' + response.status + ').');
          for (const item of data.models || []) {
            if (item.supportedGenerationMethods?.includes('generateContent') && item.name) {
              const id = item.name.startsWith('models/') ? item.name.slice(7) : item.name;
              if (id.startsWith('gemini-')) candidates.push({ id, label: item.displayName || id });
            }
          }
          pageToken = data.nextPageToken || '';
        } while (pageToken && !controller.signal.aborted);

        if (controller.signal.aborted) return;
        setModelsProgress({ done: 0, total: candidates.length });
        if (!candidates.length) {
          setModelsError('Gemini API не вернул модели с поддержкой generateContent.');
          return;
        }

        const working = [];
        let nextIndex = 0;
        const testNextModel = async () => {
          while (!controller.signal.aborted) {
            const candidate = candidates[nextIndex++];
            if (!candidate) return;
            const testController = new AbortController();
            const abortTest = setTimeout(() => testController.abort(), 15000);
            const abortParent = () => testController.abort();
            controller.signal.addEventListener('abort', abortParent, { once: true });
            try {
              const started = performance.now();
              const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(candidate.id) + ':generateContent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                body: JSON.stringify({
                  contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
                  generationConfig: { maxOutputTokens: 8, temperature: 0 }
                }),
                signal: testController.signal,
                cache: 'no-store'
              });
              const data = await response.json();
              const answer = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
              if (response.ok && answer) working.push({ ...candidate, latency: Math.round(performance.now() - started) });
            } catch {
              if (controller.signal.aborted) return;
            } finally {
              clearTimeout(abortTest);
              controller.signal.removeEventListener('abort', abortParent);
            }
            setModelsProgress(progress => ({ ...progress, done: progress.done + 1 }));
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, () => testNextModel()));

        if (!controller.signal.aborted) {
          working.sort((a, b) => a.label.localeCompare(b.label));
          setModels(working);
          if (working.length) setDraftModel(current => working.some(item => item.id === current) ? current : working[0].id);
          else setModelsError('Ни одна модель не прошла тестовый запрос. Проверь доступ и квоты API-ключа.');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setModels([]);
          setModelsError(err.message || 'Ошибка проверки моделей Gemini.');
        }
      } finally {
        if (!controller.signal.aborted) setModelsLoading(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [settings, draftKey]);

  useEffect(() => {
    if (!typing) return;
    const characters = Array.from(typing.text);
    let position = 0;
    const timer = setInterval(() => {
      position = Math.min(position + 2, characters.length);
      const visibleText = characters.slice(0, position).join('');
      setChats(items => items.map(chat => chat.id === typing.chatId
        ? { ...chat, messages: chat.messages.map(message => message.id === typing.messageId ? { ...message, text: visibleText } : message) }
        : chat));
      if (position >= characters.length) {
        clearInterval(timer);
        setTyping(null);
        setBusy(false);
      }
    }, 18);
    return () => clearInterval(timer);
  }, [typing]);

  const current = chats.find(chat => chat.id === active);
  const createChat = () => {
    const chat = makeChat();
    setChats(items => [chat, ...items]);
    setActive(chat.id);
    setMenu(false);
    setError('');
    textarea.current?.focus();
  };
  const removeChat = id => {
    const remaining = chats.filter(chat => chat.id !== id);
    const next = remaining.length ? remaining : [makeChat()];
    setChats(next);
    if (active === id) setActive(next[0].id);
  };
  const openSettings = () => {
    setDraftKey(apiKey);
    setDraftModel(model);
    setSettings(true);
    setMenu(false);
  };
  const saveSettings = () => {
    const key = draftKey.trim();
    const name = models.some(item => item.id === draftModel) ? draftModel : (models[0]?.id || DEFAULT_MODEL);
    setApiKey(key);
    setModel(name);
    localStorage.setItem(API_KEY, key);
    localStorage.setItem(MODEL_KEY, name);
    setSettings(false);
    setError('');
  };

  const send = async event => {
    event.preventDefault();
    const prompt = input.trim();
    if (!prompt || busy || !current) return;
    if (!apiKey) {
      setError('Добавь API-токен Gemini в настройках.');
      openSettings();
      return;
    }
    const chatId = active;
    const userMessage = { role: 'user', text: prompt };
    const history = [...current.messages, userMessage];
    setInput('');
    setError('');
    setBusy(true);
    setChats(items => items.map(chat => chat.id === chatId
      ? { ...chat, title: chat.messages.length ? chat.title : prompt.slice(0, 42), updated: Date.now(), messages: [...chat.messages, userMessage] }
      : chat).sort((a, b) => b.updated - a.updated));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    let typingStarted = false;
    try {
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: history.map(message => ({ role: message.role === 'assistant' ? 'model' : message.role, parts: [{ text: message.text }] })) }),
        signal: controller.signal
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || 'Gemini API вернул ошибку ' + response.status);
      const answer = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
      if (!answer) throw new Error(data.promptFeedback?.blockReason ? 'Запрос заблокирован фильтром безопасности.' : 'Gemini не вернул текстовый ответ.');
      const messageId = crypto.randomUUID();
      setChats(items => items.map(chat => chat.id === chatId
        ? { ...chat, updated: Date.now(), messages: [...chat.messages, { id: messageId, role: 'assistant', text: '' }] }
        : chat).sort((a, b) => b.updated - a.updated));
      setTyping({ chatId, messageId, text: answer });
      typingStarted = true;
    } catch (err) {
      setError(err.name === 'AbortError' ? 'Сервер долго не отвечает. Попробуй отправить сообщение ещё раз.' : (err.message || 'Не удалось связаться с Gemini.'));
    } finally {
      clearTimeout(timeout);
      if (!typingStarted) setBusy(false);
    }
  };

  if (!backendReady) {
    return <main className="relative flex min-h-[100svh] items-center justify-center overflow-hidden bg-[#070a12] px-6 text-slate-100">
      <div className="cyber-grid absolute inset-0 opacity-60" />
      <div className="relative z-10 flex max-w-sm flex-col items-center text-center">
        <div className="mb-7 grid h-16 w-16 place-items-center rounded-2xl border border-cyan-300/50 bg-cyan-300/10 text-3xl font-bold text-cyan-300 shadow-[0_0_45px_rgba(34,211,238,.18)]">N</div>
        <div className="mb-3 text-xs font-semibold tracking-[.32em] text-cyan-300">NOVA SYSTEM</div>
        <h1 className="text-2xl font-semibold tracking-tight">Подключение к серверу</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">Ожидаем ответ backend. Страница автоматически повторит подключение.</p>
        <div className="mt-8 flex items-center gap-3 text-xs tracking-wider text-cyan-200/80"><span className="h-2 w-2 animate-pulse rounded-full bg-cyan-300 shadow-[0_0_12px_#67e8f9]" /> ЗАГРУЗКА</div>
        <div className="mt-4 h-1 w-48 overflow-hidden rounded-full bg-slate-800"><div className="h-full w-1/3 animate-loading-bar rounded-full bg-cyan-300" /></div>
      </div>
    </main>;
  }

  return <main className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[#070a12] text-slate-100">
    <div className="cyber-grid pointer-events-none fixed inset-0 opacity-50" />
    <header className="relative z-10 flex h-16 shrink-0 items-center justify-between border-b border-cyan-300/10 bg-[#090e18]/90 px-3 backdrop-blur-xl sm:px-6">
      <div className="flex items-center gap-3">
        <button className="grid h-10 w-10 place-items-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 transition hover:border-cyan-300/60 hover:text-cyan-200" onClick={() => setMenu(true)} aria-label="Открыть историю"><Menu size={19} strokeWidth={1.8} /></button>
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg border border-cyan-300/60 bg-cyan-300/10 font-bold text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,.15)]">N</span>
          <div><div className="text-sm font-bold tracking-[.2em]">NOVA</div><div className="hidden text-[9px] tracking-[.2em] text-slate-500 sm:block">NEURAL INTERFACE</div></div>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-4">
        <span className={'flex items-center gap-2 text-[9px] font-medium tracking-[.16em] ' + (apiKey ? 'text-emerald-300' : 'text-slate-500')}><i className={'h-1.5 w-1.5 rounded-full ' + (apiKey ? 'bg-emerald-300' : 'bg-slate-600')} />{apiKey ? 'GEMINI READY' : 'API KEY NEEDED'}</span>
        <button className="grid h-10 w-10 place-items-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 transition hover:border-cyan-300/60 hover:text-cyan-200" onClick={openSettings} aria-label="Настройки"><Settings2 size={18} strokeWidth={1.8} /></button>
      </div>
    </header>

    {menu && <div className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) setMenu(false); }}>
      <aside className="flex h-full w-[min(360px,88vw)] flex-col border-r border-cyan-300/20 bg-[#0a101c] p-5 shadow-2xl">
        <div className="flex items-center justify-between text-xs font-semibold tracking-[.2em] text-cyan-200"><span>ИСТОРИЯ <span className="text-slate-500">/{chats.length}</span></span><button className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 transition hover:bg-white/5 hover:text-white" onClick={() => setMenu(false)} aria-label="Закрыть"><X size={19} /></button></div>
        <button className="mt-7 flex items-center gap-3 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-3 text-left text-xs font-semibold tracking-widest text-cyan-200 transition hover:bg-cyan-300/15" onClick={createChat}><Plus size={17} /> НОВЫЙ ДИАЛОГ</button>
        <div className="mb-3 mt-8 border-b border-slate-800 pb-3 text-[10px] tracking-[.2em] text-slate-500">ПОСЛЕДНИЕ СЕАНСЫ</div>
        <div className="min-h-0 flex-1 overflow-y-auto">{chats.slice().sort((a,b) => b.updated-a.updated).map(chat => <div className={'group flex items-center border-b border-white/5 ' + (active === chat.id ? 'bg-cyan-300/5' : '')} key={chat.id}>
          <button className={'flex min-w-0 flex-1 items-center gap-3 py-4 pr-2 text-left text-sm ' + (active === chat.id ? 'text-cyan-200' : 'text-slate-400')} onClick={() => { setActive(chat.id); setMenu(false); setError(''); }}><MessageSquare size={15} strokeWidth={1.7} className="shrink-0 opacity-70" /><span className="truncate">{chat.title}</span></button>
          <button className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 transition hover:bg-rose-400/10 hover:text-rose-300" onClick={() => removeChat(chat.id)} aria-label="Удалить чат"><Trash2 size={15} /></button>
        </div>)}</div>
        <div className="mt-5 flex justify-between border-t border-slate-800 pt-4 text-[9px] tracking-widest text-slate-600"><span>NOVA SYSTEM</span><span>v1.1</span></div>
      </aside>
    </div>}

    <section className="relative mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-7">
      {!current?.messages.length ? <div className="my-auto flex flex-col items-center py-8 text-center">
        <div className="relative mb-8 grid h-20 w-20 place-items-center rounded-full border border-cyan-300/40 bg-cyan-300/[.07] text-cyan-200 shadow-[0_0_55px_rgba(34,211,238,.12)] before:absolute before:-inset-3 before:rounded-full before:border before:border-fuchsia-400/20"><Sparkles size={31} strokeWidth={1.35} /></div>
        <div className="text-[10px] font-semibold tracking-[.32em] text-cyan-200">PERSONAL AI TERMINAL</div>
        <h1 className="mt-5 text-5xl font-bold leading-[.98] tracking-[-.06em] sm:text-7xl">THINK BEYOND<br/><span className="text-fuchsia-400 drop-shadow-[0_0_18px_rgba(232,121,249,.25)]">LIMITS.</span></h1>
        <p className="mt-5 text-sm leading-7 text-slate-400">Твой интеллектуальный интерфейс.<br/>Задай вопрос, чтобы начать диалог.</p>
        <div className="mt-9 grid w-full max-w-2xl gap-2 sm:grid-cols-3">{['Напиши чистый React-компонент','Объясни сложную тему простыми словами','Помоги придумать новый проект'].map(s => <button key={s} onClick={() => { setInput(s); textarea.current?.focus(); }} className="group min-h-14 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-left text-xs leading-5 text-slate-400 transition hover:border-cyan-300/40 hover:bg-cyan-300/5 hover:text-slate-100">{s}<ArrowUpRight size={14} className="float-right ml-2 text-cyan-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></button>)}</div>
      </div> : <div className="my-auto flex flex-col gap-7 py-5">{current.messages.map((message, index) => <article className={'max-w-[94%] sm:max-w-[85%] ' + (message.role === 'user' ? 'ml-auto' : 'mr-auto')} key={index}>
        <div className={'mb-2 flex items-center gap-2 text-[9px] font-semibold tracking-[.2em] ' + (message.role === 'user' ? 'justify-end text-fuchsia-300' : 'text-cyan-200')}><span>{message.role === 'user' ? 'YOU' : 'NOVA'}</span><i className="h-1.5 w-1.5 rounded-full bg-current" /></div>
        <div className={'whitespace-pre-wrap break-words rounded-2xl border px-4 py-3 text-sm leading-7 shadow-lg ' + (message.role === 'user' ? 'rounded-tr-sm border-fuchsia-300/20 bg-fuchsia-300/[.06]' : 'rounded-tl-sm border-cyan-300/15 bg-slate-900/80')}>{message.text}</div>
      </article>)}
      {busy && <div className="mr-auto max-w-[85%]" aria-live="polite"><div className="mb-2 flex items-center gap-2 text-[9px] font-semibold tracking-[.2em] text-cyan-200">NOVA <i className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" /></div><div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-cyan-300/15 bg-slate-900/80 px-5 py-5" aria-label="NOVA печатает"><span className="h-2 w-2 animate-bounce rounded-full bg-cyan-300 [animation-delay:-.3s]" /><span className="h-2 w-2 animate-bounce rounded-full bg-cyan-300 [animation-delay:-.15s]" /><span className="h-2 w-2 animate-bounce rounded-full bg-cyan-300" /></div></div>}
      <div ref={bottom} /></div>}
    </section>

    <div className="relative z-10 mx-auto w-full max-w-3xl px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6">
      {error && <div role="alert" className="mb-2 rounded-lg border-l-2 border-rose-400 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      <form className="relative rounded-2xl border border-cyan-300/25 bg-[#0a111d]/95 p-3 shadow-[0_0_35px_rgba(34,211,238,.06)] transition focus-within:border-cyan-300/60" onSubmit={send}>
        <textarea ref={textarea} value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form.requestSubmit(); } }} placeholder="Сообщение для NOVA..." rows={1} className="block max-h-36 min-h-11 w-full resize-none bg-transparent px-1 py-2 pr-12 text-base leading-6 text-slate-100 outline-none placeholder:text-slate-600" />
        <button className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-xl border border-cyan-300/50 bg-cyan-300/10 text-cyan-200 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-30" disabled={!input.trim() || busy} aria-label="Отправить">{busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-200/30 border-t-cyan-200" /> : <Send size={17} />}</button>
        <div className="flex items-center justify-between gap-2 px-1 pt-1 text-[9px] text-slate-600"><span className="hidden sm:block"><kbd className="text-slate-400">ENTER</kbd> отправить · <kbd className="text-slate-400">SHIFT + ENTER</kbd> новая строка</span><span className="sm:hidden">ENTER — отправить</span><span className="max-w-[48%] truncate">{model}</span></div>
      </form>
      <p className="mt-2 text-center text-[8px] tracking-[.16em] text-slate-700">NOVA МОЖЕТ ОШИБАТЬСЯ. ПРОВЕРЯЙ ВАЖНУЮ ИНФОРМАЦИЮ.</p>
    </div>

    {settings && <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) setSettings(false); }}>
      <section className="my-auto w-full max-w-md rounded-2xl border border-cyan-300/25 bg-[#0b1220] p-5 shadow-2xl sm:p-7">
        <div className="mb-7 flex items-start justify-between"><div><div className="text-[9px] font-semibold tracking-[.25em] text-cyan-200">SYSTEM CONFIGURATION</div><h2 className="mt-2 text-2xl font-semibold">Настройки <span className="text-cyan-200">Gemini</span></h2></div><button className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-white/5 hover:text-white" onClick={() => setSettings(false)} aria-label="Закрыть"><X size={19} /></button></div>
        <label className="mb-2 flex items-center justify-between gap-2 text-[9px] font-semibold tracking-widest text-slate-400" htmlFor="gemini-key">API KEY <a className="inline-flex items-center gap-1 text-cyan-200 hover:text-cyan-100" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">ПОЛУЧИТЬ В AI STUDIO <ExternalLink size={12} /></a></label>
        <div className="flex rounded-xl border border-slate-700 bg-slate-950/70 focus-within:border-cyan-300/60"><input id="gemini-key" type={showKey ? 'text' : 'password'} autoComplete="off" value={draftKey} onChange={event => setDraftKey(event.target.value)} placeholder="Вставь Gemini API key" className="min-w-0 flex-1 rounded-xl bg-transparent px-3 py-3 text-base text-slate-100 outline-none placeholder:text-slate-600" /><button className="grid min-w-12 place-items-center px-3 text-cyan-200" onClick={() => setShowKey(value => !value)} type="button" aria-label={showKey ? 'Скрыть ключ' : 'Показать ключ'}>{showKey ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
        <label className="mb-2 mt-5 block text-[9px] font-semibold tracking-widest text-slate-400" htmlFor="gemini-model">МОДЕЛЬ GEMINI</label>
        <div className="relative">
          <select className="w-full appearance-none rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-3 pr-10 text-base text-slate-100 outline-none transition focus:border-cyan-300/60 disabled:cursor-wait disabled:opacity-60" id="gemini-model" value={draftModel} onChange={event => setDraftModel(event.target.value)} disabled={modelsLoading || !models.length}>
            {models.map(item => <option key={item.id} value={item.id}>{item.label} · {item.latency} мс</option>)}
          </select>
          <ArrowUpRight size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-45 text-cyan-200" />
        </div>
        <p className="mt-2 min-h-5 text-[10px] leading-5 text-slate-500" aria-live="polite">{modelsLoading ? 'Проверка моделей реальными запросами: ' + modelsProgress.done + ' / ' + modelsProgress.total : modelsError || (models.length ? 'Показаны только модели, успешно ответившие на тестовый запрос. Время ответа указано в списке.' : 'Введи API-ключ, чтобы найти и протестировать доступные модели.')}</p>
        <p className="mt-3 text-[11px] leading-6 text-slate-500">Ключ хранится в localStorage этого браузера и отправляется напрямую в Google Gemini API.</p>
        <div className="mt-6 flex items-center justify-between gap-3"><button className="rounded-lg border border-rose-400/30 px-3 py-3 text-[9px] font-semibold tracking-wider text-rose-300 transition hover:bg-rose-400/10" onClick={() => { setDraftKey(''); setApiKey(''); localStorage.removeItem(API_KEY); }} type="button">УДАЛИТЬ КЛЮЧ</button><button className="inline-flex items-center gap-2 rounded-lg border border-cyan-300/50 bg-cyan-300/10 px-4 py-3 text-[9px] font-semibold tracking-wider text-cyan-200 transition hover:bg-cyan-300/20" onClick={saveSettings} type="button">СОХРАНИТЬ НАСТРОЙКИ <ArrowUpRight size={14} /></button></div>
      </section>
    </div>}
  </main>;
}
