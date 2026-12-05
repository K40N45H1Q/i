let pyodide = null;
let initializing = null;

async function initialize() {
  if (pyodide) return pyodide;
  if (initializing) return initializing;

  initializing = (async () => {
    self.postMessage({ type: 'loading' });
    importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');
    pyodide = await loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'
    });
    self.postMessage({ type: 'ready' });
    return pyodide;
  })();

  try {
    return await initializing;
  } catch (error) {
    initializing = null;
    throw error;
  }
}

self.onmessage = async event => {
  const message = event.data || {};

  if (message.type === 'init') {
    try {
      await initialize();
    } catch (error) {
      self.postMessage({ type: 'error', text: 'Не удалось загрузить Python: ' + (error.message || String(error)) });
      self.postMessage({ type: 'done', ok: false });
    }
    return;
  }

  if (message.type === 'run') {
    self.postMessage({ type: 'started' });
    try {
      const runtime = await initialize();
      runtime.setStdout({
        batched: text => self.postMessage({ type: 'output', text: text + '\\n' })
      });
      runtime.setStderr({
        batched: text => self.postMessage({ type: 'output', text: text + '\\n' })
      });
      await runtime.runPythonAsync(String(message.code || ''));
      self.postMessage({ type: 'done', ok: true });
    } catch (error) {
      self.postMessage({ type: 'error', text: error.message || String(error) });
      self.postMessage({ type: 'done', ok: false });
    }
  }
};
