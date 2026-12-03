import http from "node:http";

const port = process.env.PORT || 4000;
const ollamaUrl = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const model = process.env.OLLAMA_MODEL || "qwen3:1.7b";
const maxBodyBytes = 256 * 1024;

const sendJson = (res, status, payload) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
};

const readJson = (req) => new Promise((resolve, reject) => {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
    if (Buffer.byteLength(raw) > maxBodyBytes) {
      reject(new Error("Request body is too large."));
      req.destroy();
    }
  });
  req.on("end", () => {
    try { resolve(raw ? JSON.parse(raw) : {}); }
    catch { reject(new Error("Invalid JSON body.")); }
  });
  req.on("error", reject);
});

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/api/ping" && req.method === "GET") {
    sendJson(res, 200, { ok: true, model, engine: "ollama", time: new Date().toISOString() });
    return;
  }

  if (req.url === "/api/chat" && req.method === "POST") {
    let payload;
    try {
      payload = await readJson(req);
    } catch (error) {
      if (!res.headersSent && !res.destroyed) sendJson(res, 400, { error: error.message });
      return;
    }

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (!messages.length || messages.length > 40 || messages.some(message =>
      !message || !["user", "assistant"].includes(message.role) ||
      typeof message.text !== "string" || message.text.length > 12000
    )) {
      sendJson(res, 400, { error: "Invalid chat messages." });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 170000);
    try {
      const response = await fetch(ollamaUrl + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          messages: messages.map(message => ({ role: message.role, content: message.text })),
          options: { num_ctx: 4096, num_predict: 1024, temperature: 0.7 },
          keep_alive: "30m"
        }),
        signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok) {
        sendJson(res, 502, { error: result.error || "Local model request failed." });
        return;
      }
      const answer = result.message?.content?.trim();
      if (!answer) {
        sendJson(res, 502, { error: "Local model returned an empty response." });
        return;
      }
      sendJson(res, 200, { message: answer, model });
    } catch (error) {
      sendJson(res, 502, {
        error: error.name === "AbortError"
          ? "Локальная модель не успела ответить за 170 секунд."
          : "Не удалось связаться с локальной моделью Ollama."
      });
    } finally {
      clearTimeout(timeout);
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Local AI backend listening on http://127.0.0.1:${port}; model=${model}; ollama=${ollamaUrl}`);
});
