
require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");
const http = require("http");
const WebSocket = require("ws");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.AI_API_KEY;
const TEXT_MODEL = process.env.AI_MODEL || "gemini-2.5-flash";
const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-3.8-live";

app.use(express.json({ limit: "12mb" }));

const publicDir = path.join(__dirname, "public");
const hasPublicFolder = fs.existsSync(publicDir);

if (hasPublicFolder) {
  app.use(express.static(publicDir));
}

app.get("/", (req, res) => {
  const indexPath = hasPublicFolder
    ? path.join(publicDir, "index.html")
    : path.join(__dirname, "index.html");

  if (!fs.existsSync(indexPath)) {
    return res.status(404).send("index.html was not found.");
  }

  res.sendFile(indexPath);
});

app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    name: "MISBAH POWERFUL AI",
    textChat: true,
    liveVoice: Boolean(API_KEY)
  });
});

// TEXT CHAT + IMAGE ANALYSIS
app.post("/api/chat", async (req, res) => {
  try {
    const {
      message = "",
      history = [],
      context = "",
      image = null
    } = req.body || {};

    if (!API_KEY) {
      return res.status(500).json({
        error: "AI_API_KEY is not configured in Render."
      });
    }

    if (
      typeof message !== "string" ||
      (image !== null && typeof image !== "string")
    ) {
      return res.status(400).json({
        error: "Invalid message or image."
      });
    }

    if (!message.trim() && !image) {
      return res.status(400).json({
        error: "Please send a message or image."
      });
    }

    const contents = [];
    const safeHistory = Array.isArray(history)
      ? history.slice(-20)
      : [];

    for (const item of safeHistory) {
      if (!item || typeof item.content !== "string") continue;

      const role =
        item.role === "assistant" || item.role === "model"
          ? "model"
          : item.role === "user"
            ? "user"
            : null;

      if (!role || !item.content.trim()) continue;

      if (
        role === "user" &&
        item.content.trim() === message.trim() &&
        item === safeHistory[safeHistory.length - 1]
      ) {
        continue;
      }

      contents.push({
        role,
        parts: [{ text: item.content }]
      });
    }

    const parts = [];

    if (message.trim()) {
      parts.push({ text: message.trim() });
    } else {
      parts.push({
        text: "এই ছবিটি বিশ্লেষণ করে বুঝিয়ে বলো।"
      });
    }

    if (image) {
      const match = image.match(
        /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/
      );

      if (!match) {
        return res.status(400).json({
          error: "Unsupported image format."
        });
      }

      parts.push({
        inlineData: {
          mimeType: match[1],
          data: match[2]
        }
      });
    }

    contents.push({
      role: "user",
      parts
    });

    const requestBody = {
      systemInstruction: {
        parts: [{
          text:
            typeof context === "string" && context.trim()
              ? context.slice(0, 12000)
              : "You are MISBAH POWERFUL AI. Be helpful, accurate, respectful, and reply in the user's language."
        }]
      },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 2048
      }
    };

    const apiUrl =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(TEXT_MODEL)}:generateContent`;

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": API_KEY
      },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    if (!response.ok) {
      console.error(
        "Gemini text API error:",
        data.error?.message || response.status
      );

      return res.status(502).json({
        error: "Gemini text request failed. Check server logs and model access."
      });
    }

    const reply = (
      data.candidates?.[0]?.content?.parts || []
    )
      .map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "Gemini returned an empty response."
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error("Chat server error:", error.message);

    return res.status(500).json({
      error: "Internal server error."
    });
  }
});

// GEMINI LIVE VOICE WEBSOCKET
const liveWss = new WebSocket.Server({
  noServer: true,
  maxPayload: 2 * 1024 * 1024
});

server.on("upgrade", (request, socket, head) => {
  let pathname;

  try {
    pathname = new URL(
      request.url,
      "http://localhost"
    ).pathname;
  } catch {
    socket.destroy();
    return;
  }

  if (pathname !== "/live") {
    socket.destroy();
    return;
  }

  liveWss.handleUpgrade(
    request,
    socket,
    head,
    (clientSocket) => {
      liveWss.emit("connection", clientSocket, request);
    }
  );
});

liveWss.on("connection", (client) => {
  if (!API_KEY) {
    client.close(1011, "AI_API_KEY is not configured.");
    return;
  }

  const upstreamUrl =
    "wss://generativelanguage.googleapis.com/ws/" +
    "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent" +
    `?key=${encodeURIComponent(API_KEY)}`;

  const upstream = new WebSocket(upstreamUrl, {
    maxPayload: 2 * 1024 * 1024
  });

  let upstreamReady = false;
  let clientClosed = false;

  const sendClient = (payload) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(payload));
    }
  };

  upstream.on("open", () => {
    const setup = {
      setup: {
        model: `models/${LIVE_MODEL}`,

        generationConfig: {
          responseModalities: ["AUDIO"],

          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Puck"
              }
            }
          }
        },

        systemInstruction: {
          parts: [{
            text:
              "তুমি MISBAH POWERFUL AI। " +
              "স্বাভাবিক, বন্ধুত্বপূর্ণ ও সংক্ষিপ্তভাবে " +
              "বাংলাসহ ব্যবহারকারীর ভাষায় কথা বলবে। " +
              "ব্যবহারকারী কথা বললে মনোযোগ দিয়ে শুনবে " +
              "এবং কথোপকথন স্বাভাবিকভাবে চালিয়ে যাবে। " +
              "উত্তর অযথা দীর্ঘ করবে না।"
          }]
        },

        inputAudioTranscription: {},
        outputAudioTranscription: {},

        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            prefixPaddingMs: 300,
            silenceDurationMs: 900
          }
        }
      }
    };

    upstream.send(JSON.stringify(setup));
  });

  upstream.on("message", (raw) => {
    let event;

    try {
      event = JSON.parse(raw.toString());
    } catch {
      sendClient({
        type: "error",
        message: "Invalid response from Live API."
      });
      return;
    }

    if (event.setupComplete) {
      upstreamReady = true;

      sendClient({
        type: "ready"
      });

      return;
    }

    sendClient({
      type: "live_event",
      event
    });
  });

  upstream.on("error", (error) => {
    console.error(
      "Gemini Live WebSocket error:",
      error.message
    );

    sendClient({
      type: "error",
      message: "Live Voice connection failed. Check Render logs and Live model access."
    });
  });

  upstream.on("close", (code) => {
    upstreamReady = false;

    if (
      !clientClosed &&
      client.readyState === WebSocket.OPEN
    ) {
      sendClient({
        type: "ended",
        code,
        message: "Live Voice connection ended."
      });

      client.close(1000, "Live session ended.");
    }
  });

  client.on("message", (raw) => {
    if (
      !upstreamReady ||
      upstream.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    let message;

    try {
      message = JSON.parse(raw.toString());
    } catch {
      sendClient({
        type: "error",
        message: "Invalid client message."
      });
      return;
    }

    const allowedTypes = [
      "realtimeInput",
      "clientContent",
      "toolResponse"
    ];

    const messageType = Object.keys(message).find(
      key => allowedTypes.includes(key)
    );

    if (!messageType) return;

    upstream.send(JSON.stringify({
      [messageType]: message[messageType]
    }));
  });

  client.on("close", () => {
    clientClosed = true;
    upstreamReady = false;

    if (
      upstream.readyState === WebSocket.OPEN ||
      upstream.readyState === WebSocket.CONNECTING
    ) {
      upstream.close();
    }
  });

  client.on("error", (error) => {
    console.error(
      "Browser Live socket error:",
      error.message
    );

    clientClosed = true;

    if (
      upstream.readyState === WebSocket.OPEN ||
      upstream.readyState === WebSocket.CONNECTING
    ) {
      upstream.close();
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("MISBAH POWERFUL AI server is running.");
  console.log(`Port: ${PORT}`);
  console.log(`Text model: ${TEXT_MODEL}`);
  console.log(`Live model: ${LIVE_MODEL}`);
});
          
