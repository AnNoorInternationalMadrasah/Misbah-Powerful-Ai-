
require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "12mb" }));

// Serve public folder if it exists.
// Otherwise keep using the current root index.html.
const publicDir = path.join(__dirname, "public");
const hasPublicFolder = fs.existsSync(publicDir);

if (hasPublicFolder) {
  app.use(express.static(publicDir));
}

app.get("/", (req, res) => {
  const indexPath = hasPublicFolder
    ? path.join(publicDir, "index.html")
    : path.join(__dirname, "index.html");

  res.sendFile(indexPath);
});

app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    name: "MISBAH POWERFUL AI"
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    const {
      message = "",
      history = [],
      context = "",
      image = null
    } = req.body || {};

    const apiKey = process.env.AI_API_KEY;
    const model = process.env.AI_MODEL || "gemini-2.5-flash";

    if (!apiKey) {
      return res.status(500).json({
        error: "AI API Key is not configured on the server."
      });
    }

    if (typeof message !== "string" ||
        typeof image !== "string" && image !== null) {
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

    if (Array.isArray(history)) {
      const safeHistory = history.slice(-20);

      for (const item of safeHistory) {
        if (!item || typeof item.content !== "string") continue;

        const role =
          item.role === "assistant" || item.role === "model"
            ? "model"
            : item.role === "user"
              ? "user"
              : null;

        if (!role || !item.content.trim()) continue;

        // The current frontend already includes the latest user
        // message in history. Avoid sending it twice.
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
    }

    const parts = [];

    if (message.trim()) {
      parts.push({ text: message.trim() });
    } else {
      parts.push({ text: "এই ছবিটি বিশ্লেষণ করে বুঝিয়ে বলো।" });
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
          text: typeof context === "string" && context.trim()
            ? context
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
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", data.error?.message || response.status);

      return res.status(response.status).json({
        error: data.error?.message || "Gemini request failed."
      });
    }

    const reply = (data.candidates?.[0]?.content?.parts || [])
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
    console.error("Server error:", error.message);

    return res.status(500).json({
      error: "Internal server error."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("MISBAH POWERFUL AI is running");
  console.log(`Server port: ${PORT}`);
});
