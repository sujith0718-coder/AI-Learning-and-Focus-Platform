import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

// Initialize Gemini Client
const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

app.use(express.json());

// API: Generate Learning Roadmap
app.post("/api/gemini/roadmap", async (req, res) => {
  const { topic, difficulty = "Beginner", durationWeeks = "4" } = req.body;

  if (!topic) {
    return res.status(400).json({ error: "Topic is required" });
  }

  if (!apiKey) {
    return res.status(500).json({ error: "Gemini API Key is missing. Please add it to your environment variables." });
  }

  try {
    const prompt = `You are an expert learning scientist and academic curator. Create a structured, highly actionable learning roadmap/curriculum for the topic: "${topic}".
Difficulty level: ${difficulty}.
Expected duration: ${durationWeeks} weeks.
Break this course down into 4 to 8 clear, progressive chapters. For each chapter, specify a clear title, brief description of concepts, a realistic estimated time in minutes (45 to 120 mins), and 3 concrete learning goals.
Make sure the material is progressive, starts with fundamentals, and ends with hands-on practice or projects. Keep the language professional, encouraging, and clear. Do not reference placeholders.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "Inspiring and clear title for the generated course" },
            description: { type: Type.STRING, description: "Detailed summary of what the course covers and what skills the user will master" },
            category: { type: Type.STRING, description: "The overarching category of this course (e.g., Software Engineering, Data Science, Humanities, Business, Languages, Visual Arts, Design)" },
            difficulty: { type: Type.STRING, description: "The difficulty of this course (Beginner, Intermediate, or Advanced)" },
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: "Title of the chapter/module" },
                  description: { type: Type.STRING, description: "Brief description of topics taught in this chapter" },
                  durationMin: { type: Type.INTEGER, description: "Realistic estimated study and practice time in minutes (between 45 and 150)" },
                  learningGoals: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: "3 concrete, actionable learning outcomes for this chapter"
                  }
                },
                required: ["title", "description", "durationMin", "learningGoals"]
              }
            }
          },
          required: ["title", "description", "category", "difficulty", "chapters"]
        }
      }
    });

    const roadmapData = JSON.parse(response.text || "{}");
    res.json(roadmapData);
  } catch (error: any) {
    console.error("Roadmap generation failed:", error);
    res.status(500).json({ error: error?.message || "Failed to generate roadmap" });
  }
});

// API: Explain Concepts / Study Coach
app.post("/api/gemini/explain", async (req, res) => {
  const { question, context = "", type = "concept" } = req.body;

  if (!question) {
    return res.status(400).json({ error: "Question/Topic is required" });
  }

  if (!apiKey) {
    return res.status(500).json({ error: "Gemini API Key is missing." });
  }

  try {
    let systemPrompt = "You are an empathetic, highly skilled private tutor and learning coach. Help the student master the concept.";
    let userPrompt = "";

    if (type === "elif") {
      systemPrompt += " Explain the concept to a 5-year-old using simple analogies, relatable terms, and zero jargon. Be extremely engaging.";
      userPrompt = `Explain this concept: "${question}" in the context of: "${context}".`;
    } else if (type === "summary") {
      systemPrompt += " Provide a high-density, bulletproof cheat sheet summary. Highlight key vocabulary, core principles, and common pitfalls.";
      userPrompt = `Summarize: "${question}" in the context of: "${context}".`;
    } else {
      systemPrompt += " Provide a clear, comprehensive breakdown of the concept, structured with clear Markdown headers, bold terminology, and interactive analogies or code snippets if applicable.";
      userPrompt = `Help me understand: "${question}" in the context of: "${context}".`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
      },
    });

    res.json({ content: response.text });
  } catch (error: any) {
    console.error("AI Explainer failed:", error);
    res.status(500).json({ error: error?.message || "Failed to generate explanation" });
  }
});

// API: Generate Interactive Quizzes
app.post("/api/gemini/quiz", async (req, res) => {
  const { topic, numQuestions = 3 } = req.body;

  if (!topic) {
    return res.status(400).json({ error: "Topic is required" });
  }

  if (!apiKey) {
    return res.status(500).json({ error: "Gemini API Key is missing." });
  }

  try {
    const prompt = `You are an academic test designer. Create a multiple-choice quiz of exactly ${numQuestions} questions about the topic: "${topic}".
Ensure each question is highly educational, tests conceptual understanding rather than simple memorization, and includes clear, constructive explanations for the correct answer.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING, description: "The educational multiple-choice question" },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Exactly 4 options, containing 1 correct answer and 3 highly plausible distractors"
              },
              correctAnswerIndex: { type: Type.INTEGER, description: "The correct index (0, 1, 2, or 3) within the options array" },
              explanation: { type: Type.STRING, description: "A detailed and encouraging explanation explaining why the correct choice is right and pointing out why others might be incorrect" }
            },
            required: ["question", "options", "correctAnswerIndex", "explanation"]
          }
        }
      }
    });

    const quizData = JSON.parse(response.text || "[]");
    res.json(quizData);
  } catch (error: any) {
    console.error("Quiz generation failed:", error);
    res.status(500).json({ error: error?.message || "Failed to generate quiz" });
  }
});

// Serve frontend / Dev Server setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    console.log("Starting server in development mode...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Starting server in production mode...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*all", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
