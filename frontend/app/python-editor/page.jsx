'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, RotateCcw, Terminal, Code2, LoaderCircle } from 'lucide-react';

const Editor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

const STORAGE_KEY = 'nova-python-editor-code';
const DEFAULT_CODE = `# Добро пожаловать в Python Playground
# Код выполняется прямо в браузере — сервер не требуется.

def greet(name):
    return f"Привет, {name}!"

for person in ["мир", "Python"]:
    print(greet(person))

`;

export default function PythonEditorPage() {
  const [code, setCode] = useState(DEFAULT_CODE);
  const [output, setOutput] = useState('Нажми «Запустить», чтобы выполнить код.\n');
  const [status, setStatus] = useState('Готов');
  const [loading, setLoading] = useState(false);
  const [runtimeReady, setRuntimeReady] = useState(false);
  const workerRef = useRef(null);
  const editorRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) setCode(saved);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {}
  }, [code]);

  useEffect(() => {
    const worker = new Worker(new URL('./python.worker.js', import.meta.url));
    workerRef.current = worker;

    worker.onmessage = event => {
      const message = event.data || {};
      if (message.type === 'ready') {
        setRuntimeReady(true);
        setStatus('Python готов');
      } else if (message.type === 'loading') {
        setStatus('Загрузка Python…');
      } else if (message.type === 'started') {
        setLoading(true);
        setStatus('Выполняется');
      } else if (message.type === 'output') {
        setOutput(current => current + message.text);
      } else if (message.type === 'error') {
        setOutput(current => current + (current.endsWith('\n') || !current ? '' : '\n') + message.text + '\n');
      } else if (message.type === 'done') {
        setLoading(false);
        setStatus(message.ok ? 'Выполнено' : 'Ошибка');
      }
    };

    worker.onerror = event => {
      setLoading(false);
      setStatus('Ошибка Worker');
      setOutput(current => current + '\n' + (event.message || 'Не удалось запустить Python Worker.') + '\n');
    };

    worker.postMessage({ type: 'init' });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const runCode = useCallback(() => {
    if (!workerRef.current || loading) return;
    setOutput('');
    setLoading(true);
    setStatus(runtimeReady ? 'Выполняется' : 'Подготовка Python…');
    workerRef.current.postMessage({ type: 'run', code });
  }, [code, loading, runtimeReady]);

  const resetCode = () => {
    setCode(DEFAULT_CODE);
    setOutput('Редактор сброшен к примеру.\n');
  };

  const handleEditorMount = (editor, monaco) => {
    editorRef.current = editor;
    monaco.editor.defineTheme('nova-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
        { token: 'keyword', foreground: '67e8f9' },
        { token: 'string', foreground: 'c4b5fd' },
        { token: 'number', foreground: 'f0abfc' }
      ],
      colors: {
        'editor.background': '#080e19',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#67e8f9',
        'editorCursor.foreground': '#67e8f9',
        'editor.selectionBackground': '#164e6380',
        'editor.lineHighlightBackground': '#0f1b2b'
      }
    });

    monaco.languages.registerCompletionItemProvider('python', {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn
        };
        const suggestions = [
          ['print', 'print($1)', 'Вывести значение'],
          ['range', 'range($1)', 'Последовательность чисел'],
          ['len', 'len($1)', 'Длина объекта'],
          ['enumerate', 'enumerate($1)', 'Индекс и элемент'],
          ['zip', 'zip($1)', 'Объединить последовательности'],
          ['list', 'list($1)', 'Создать список'],
          ['dict', 'dict($1)', 'Создать словарь'],
          ['def', 'def ${1:name}(${2:args}):\\n    $0', 'Объявить функцию'],
          ['class', 'class ${1:Name}:\\n    $0', 'Объявить класс'],
          ['if', 'if ${1:condition}:\\n    $0', 'Условие'],
          ['for', 'for ${1:item} in ${2:items}:\\n    $0', 'Цикл for'],
          ['while', 'while ${1:condition}:\\n    $0', 'Цикл while'],
          ['try', 'try:\\n    $1\\nexcept ${2:Exception} as ${3:error}:\\n    $0', 'Обработка исключений'],
          ['import', 'import ${1:module}', 'Импорт модуля'],
          ['from', 'from ${1:module} import ${2:name}', 'Импорт имени из модуля'],
          ['async def', 'async def ${1:name}(${2:args}):\\n    $0', 'Асинхронная функция']
        ].map(([label, insertText, documentation]) => ({
          label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation,
          range
        }));
        return { suggestions };
      }
    });
  };

  return (
    <main className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[#070a12] text-slate-100">
      <div className="cyber-grid pointer-events-none fixed inset-0 opacity-40" />
      <header className="relative z-10 flex h-16 shrink-0 items-center justify-between border-b border-cyan-300/10 bg-[#090e18]/90 px-4 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="grid h-10 w-10 place-items-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 transition hover:border-cyan-300/60 hover:text-cyan-200" aria-label="На главную">
            <ArrowLeft size={18} />
          </Link>
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-cyan-300/60 bg-cyan-300/10 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,.15)]"><Code2 size={17} /></span>
            <div><div className="text-sm font-bold tracking-[.16em]">PYTHON LAB</div><div className="text-[9px] tracking-[.18em] text-slate-500">BROWSER IDE</div></div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[9px] font-medium tracking-[.12em] text-emerald-300 sm:text-[10px]">
          <i className={'h-1.5 w-1.5 rounded-full ' + (runtimeReady ? 'bg-emerald-300' : 'animate-pulse bg-amber-300')} />
          <span>{runtimeReady ? 'PYTHON READY' : 'INITIALIZING PYTHON'}</span>
        </div>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-3 p-3 sm:gap-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Python Playground</h1>
            <p className="mt-1 text-xs text-slate-500">Monaco Editor · Pyodide · Выполнение в браузере</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={resetCode} disabled={loading} className="flex h-10 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-3 text-xs text-slate-300 transition hover:border-slate-500 disabled:opacity-40">
              <RotateCcw size={14} /> <span className="hidden sm:inline">Сбросить</span>
            </button>
            <button type="button" onClick={runCode} disabled={loading} className="flex h-10 items-center gap-2 rounded-xl border border-cyan-300/50 bg-cyan-300/10 px-4 text-xs font-semibold tracking-wider text-cyan-200 shadow-[0_0_22px_rgba(34,211,238,.08)] transition hover:bg-cyan-300/20 disabled:cursor-wait disabled:opacity-50">
              {loading ? <LoaderCircle size={15} className="animate-spin" /> : <Play size={15} fill="currentColor" />} {loading ? 'ЗАПУСК…' : 'ЗАПУСТИТЬ'}
            </button>
          </div>
        </div>

        <div className="grid min-h-[68vh] flex-1 grid-rows-[minmax(360px,1fr)_minmax(170px,.38fr)] overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#080e19]/95 shadow-[0_0_50px_rgba(34,211,238,.04)] lg:grid-cols-[minmax(0,1fr)_minmax(300px,.36fr)] lg:grid-rows-1">
          <section className="flex min-h-0 flex-col border-b border-cyan-300/10 lg:border-b-0 lg:border-r">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
              <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[.16em] text-slate-400"><span className="h-2 w-2 rounded-full bg-cyan-300" /> main.py</div>
              <span className="text-[9px] tracking-wider text-slate-600">PYTHON 3 · UTF-8</span>
            </div>
            <div className="min-h-0 flex-1">
              <Editor
                height="100%"
                defaultLanguage="python"
                theme="nova-dark"
                value={code}
                onChange={value => setCode(value ?? '')}
                onMount={handleEditorMount}
                options={{
                  automaticLayout: true,
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineHeight: 23,
                  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  fontLigatures: true,
                  padding: { top: 16, bottom: 20 },
                  scrollBeyondLastLine: false,
                  tabSize: 4,
                  insertSpaces: true,
                  wordWrap: 'on',
                  suggestOnTriggerCharacters: true,
                  quickSuggestions: true,
                  parameterHints: { enabled: true },
                  smoothScrolling: true,
                  cursorBlinking: 'smooth'
                }}
              />
            </div>
          </section>

          <section className="flex min-h-0 flex-col bg-[#070c15]/80">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
              <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[.16em] text-slate-300"><Terminal size={14} className="text-cyan-300" /> OUTPUT</div>
              <span className="text-[9px] text-slate-500">{status}</span>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-6 text-emerald-200/90" aria-live="polite">{output || <span className="text-slate-600">Вывод программы появится здесь…</span>}</pre>
            <div className="border-t border-slate-800/80 px-4 py-2 text-[9px] leading-5 text-slate-600">Среда Pyodide загружается из CDN при первом открытии. Ввод через input() пока не поддерживается.</div>
          </section>
        </div>
        <p className="text-center text-[9px] tracking-[.12em] text-slate-700">КОД СОХРАНЯЕТСЯ ЛОКАЛЬНО В ЭТОМ БРАУЗЕРЕ</p>
      </section>
    </main>
  );
}
