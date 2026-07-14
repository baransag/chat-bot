'use strict';

require('dotenv').config();

const express = require('express');
const path    = require('path');
const { GoogleGenAI } = require('@google/genai');

/* ── Safety checks ───────────────────────────────────────────── */
if (!process.env.GEMINI_API_KEY) {
  console.error('[FATAL] GEMINI_API_KEY is not set. Add it to your .env file.');
  process.exit(1);
}

/* ── Gemini client ───────────────────────────────────────────── */
const genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = 'gemini-2.5-flash';

/* ── Express app ─────────────────────────────────────────────── */
const app = express();
app.use(express.json({ limit: '1mb' }));

// Serve the entire project folder as static files so index.html,
// images/, etc. are reachable without any extra config.
app.use(express.static(path.join(__dirname)));

/* ── POST /api/chat ──────────────────────────────────────────── */
app.post('/api/chat', async (req, res) => {
  const { history, systemPrompt } = req.body;

  /* Basic validation */
  if (!Array.isArray(history) || history.length === 0) {
    return res.status(400).json({ error: 'history must be a non-empty array.' });
  }
  if (typeof systemPrompt !== 'string' || !systemPrompt.trim()) {
    return res.status(400).json({ error: 'systemPrompt must be a non-empty string.' });
  }

  try {
    /*
      @google/genai SDK shape:
        genai.models.generateContent({
          model,
          config: { systemInstruction },
          contents: [ { role, parts: [{ text }] } ]
        })

      Gemini roles are 'user' and 'model'.
      We map 'assistant' → 'model' coming from the frontend.
    */
    const contents = history.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

    const response = await genai.models.generateContent({
      model: MODEL,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.9,
        topP: 0.95,
        maxOutputTokens: 1024
      },
      contents
    });

    /* Extract text safely */
    const reply =
      response?.candidates?.[0]?.content?.parts
        ?.filter(p => p.text)
        ?.map(p => p.text)
        ?.join('\n')
        ?.trim()
      || response?.text?.trim()   // convenience accessor in some SDK versions
      || '';

    if (!reply) {
      return res.status(502).json({ error: 'Gemini returned an empty response.' });
    }

    return res.json({ reply });

  } catch (err) {
    console.error('[Gemini error]', err?.message || err);
    return res.status(502).json({ error: 'Gemini API call failed.', detail: err?.message });
  }
});

/* ── Catch-all: serve index.html for any unknown route ──────── */
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

/* ── Start ───────────────────────────────────────────────────── */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✅  Vantablack AI Companion running at  http://localhost:${PORT}\n`);
});