
require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    name: "MISBAH POWERFUL AI"
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [], context = "" } = req.body;

    if (!process.env.AI_API_KEY) {
      return res.status(500).json({
        error: "AI API key is not configured."
      });
    }

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Please provide a message."
      });
    }

    const messages = [];

    messages.push({
      role: "system",
      content: context || 
        "You are MISBAH POWERFUL AI. Be helpful, accurate, respectful, and reply in the user's language."
    });

    if (Array.isArray(history)) {
      history.slice(-20).forEach(item => {
        if (
          item &&
          ["user", "assistant"].includes(item.role) &&
          typeof item.content === "string"
        ) {
          messages.push({
            role: item.role,
            content: item.content
          });
        }
      });
    }

    messages.push({
      role: "user",
      content: message
    });

    const response = await fetch(
      process.env.AI_API_URL ||
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${process.env.AI_API_KEY}`
        },
        body: JSON.stringify({
          model: process.env.AI_MODEL || "gemini-3.5-flash-lite",
          messages,
          temperature: 0.7
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("AI API Error:", data);

      return res.status(response.status).json({
        error: data.error?.message || "AI service request failed."
      });
    }

    const reply = data.choices?.[0]?.message?.content;

    if (!reply) {
      return res.status(502).json({
        error: "AI returned an empty response."
      });
    }

    res.json({ reply });

  } catch (error) {
    console.error("Server Error:", error);

    res.status(500).json({
      error: "Internal server error."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("MISBAH POWERFUL AI");
  console.log(`Server running on port ${PORT}`);
});
  
