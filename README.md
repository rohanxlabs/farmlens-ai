# 🌿 FarmLens AI

> Upload a crop photo. Get an instant AI-powered disease diagnosis and treatment plan.

FarmLens AI is an agriculture-focused AI SaaS that helps farmers identify crop diseases early and get actionable treatment recommendations — powered by Google Gemini Vision via OpenRouter.

---

## 🚀 Live Demo

`https://farmlens-ai.onrender.com` *(deploy in progress — clone and run locally with the steps below)*

---

## 🎯 The Problem

Farmers lose 20–40% of their yield every season due to late or wrong crop disease diagnosis. Most rely on guesswork or wait days for an agronomist visit. By then, the disease has spread.

## ✅ The Solution

Upload a photo of your crop → FarmLens AI identifies the disease, confidence level, and gives a precise treatment recommendation in seconds.

---

## ✨ Features

- 📸 **Crop Disease Scanner** — Upload any crop photo, get instant AI diagnosis with confidence score and treatment plan
- 🗺️ **Interactive Farm Map** — Visualise all fields and their live health scores on a map
- 📊 **Scan History** — Browse past scans, filter by field, see disease trends over time
- 🤖 **AI Farm Advisor Chat** — Conversational assistant for crop, soil, irrigation, and pest advice
- 🌦️ **Weather-based Recommendations** — Open-Meteo integration with real-time irrigation and spray advisories
- 📈 **AI Insights Feed** — Automatically generated actionable insights from scan and weather data
- 🔐 **User Accounts** — JWT + refresh-token auth, email verification, and password reset
- 📱 **Mobile-first PWA** — Installable, works offline for core features, no app store needed

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript (strict) |
| Styling | Tailwind CSS |
| Backend | Node.js + Express + TypeScript (strict) |
| AI Vision | OpenRouter → Gemini Flash 1.5 |
| AI Chat | OpenRouter → Groq / Mistral |
| Database | Neon PostgreSQL (serverless) |
| Auth | JWT (access) + HttpOnly cookie (refresh) + bcryptjs |
| Weather | Open-Meteo (free, no API key) |
| Validation | Zod (server-side schema enforcement) |
| Linting | ESLint flat config + typescript-eslint + react-hooks |
| Testing | Vitest (client) + Jest + Supertest (server) |
| Deployment | Render |

---

## 📁 Project Structure

```
farmlens-ai/
├── client/                    # React frontend (Vite + TypeScript)
│   ├── src/
│   │   ├── components/        # UploadCard, ResultCard, ScanningLoader, BottomNav, …
│   │   ├── components/ui/     # Pill, Chip, TrendChart, PageLoader, …
│   │   ├── context/           # AuthContext.tsx — JWT auth state + refresh loop
│   │   ├── hooks/             # useScanAnalysis, useWeatherLocation
│   │   ├── lib/               # api.ts — authFetch + token store
│   │   └── pages/             # Dashboard, FarmMap, FieldDetail, InsightsFeed,
│   │                          #   ScanHistoryPage, WeatherDetail, Profile, FieldSetup, …
│   ├── eslint.config.js       # ESLint flat config (TS + react-hooks)
│   └── public/                # manifest.json, sw.js (PWA)
├── server/                    # Express backend (TypeScript)
│   ├── routes/                # analyze, auth, chat, fields, insights, settings, ai, …
│   ├── services/              # openrouter, groq, fieldRepository, userRepository,
│   │                          #   insightEngine, scanCache, loginThrottle, emailService,
│   │                          #   authTokenStore, sessionToken, validation
│   ├── middleware/             # auth.ts — requireAuth JWT middleware
│   ├── db/                    # pool.ts — pg connection pool
│   ├── prompts/               # diseaseAnalysis.ts — structured vision prompt
│   ├── __tests__/             # Integration + unit tests (Jest + Supertest)
│   ├── eslint.config.js       # ESLint flat config (TS strict)
│   └── index.ts               # Express app entry point
├── .env.example               # Environment variable template
└── README.md
```

---

## ⚙️ Setup & Run Locally

### Prerequisites
- Node.js 18+
- A free [OpenRouter API key](https://openrouter.ai) (Gemini Flash 1.5 is free-tier)
- A [Neon](https://neon.tech) PostgreSQL database (free tier)

### 1. Clone the repo
```bash
git clone https://github.com/yourusername/farmlens-ai.git
cd farmlens-ai
```

### 2. Set up environment variables
```bash
cp .env.example .env
```

Fill in your `.env` (see `.env.example` for all variables):
```env
OPENROUTER_API_KEY=your_openrouter_key_here
DATABASE_URL=postgresql://user:password@host/dbname
JWT_SECRET=a_long_random_secret_string
JWT_REFRESH_SECRET=another_long_random_secret
PORT=5000
NODE_ENV=development
```

### 3. Install dependencies
```bash
# Server
cd server && npm install

# Client
cd ../client && npm install
```

### 4. Run locally
```bash
# Terminal 1 — start backend
cd server && npm run dev

# Terminal 2 — start frontend
cd client && npm run dev
```

Open → `http://localhost:5173`

---

## 🔌 API Reference

### `POST /api/analyze`

Analyzes a crop image and returns disease diagnosis. Requires authentication.

**Request**
```
Content-Type: multipart/form-data
Authorization: Bearer <access_token>
Body: image (file), fieldId? (string)
```

**Response**
```json
{
  "disease": "Late Blight",
  "confidence": 94,
  "severity": "High",
  "affectedArea": "~30% of leaf area",
  "treatment": {
    "pesticide": "Mancozeb",
    "dosage": "2g per litre of water",
    "schedule": "Spray every 7 days for 3 weeks"
  },
  "description": "Late blight is a serious disease caused by Phytophthora infestans..."
}
```

### `POST /api/chat`

Farm advisor chat. Requires authentication.

**Request**
```json
{ "message": "When should I irrigate my tomatoes?", "history": [] }
```

**Response**
```json
{ "reply": "Based on your field data..." }
```

---

## 🗺️ Roadmap

- [x] Project scaffold
- [x] Image upload + Gemini Vision integration
- [x] Disease result card UI with confidence bar
- [x] Loading / scanning animation
- [x] AI advisor chat (Groq)
- [x] Weather-based recommendations (Open-Meteo)
- [x] Scan history with Neon PostgreSQL
- [x] User authentication (JWT + refresh tokens)
- [x] Multi-field farm management (Farm Map, Field Detail)
- [x] AI Insights feed (auto-generated from scan + weather data)
- [x] Email verification + password reset
- [x] Rate limiting + login throttling
- [x] ESLint (flat config, TS strict + react-hooks)
- [x] Test suites (Vitest + Jest/Supertest)
- [x] PWA (installable, offline-ready)
- [ ] Deploy to Render

---

## 🧠 How It Works

```
User uploads crop photo
        ↓
React frontend sends image to Express backend
        ↓
Express resizes + compresses image (sharp, max 1024px / 85% JPEG)
        ↓
Backend sends image + structured prompt to Gemini 1.5 Flash Vision via OpenRouter
        ↓
Gemini returns structured JSON (disease, confidence, severity, treatment)
        ↓
Backend validates JSON (Zod), saves scan to Neon DB, refreshes field health score
        ↓
Frontend displays animated result card; Dashboard reflects updated health score
```

---

## 🌱 Why FarmLens?

- **No hardware needed** — works on any smartphone camera
- **Instant results** — diagnosis in under 3 seconds
- **Actionable** — not just "what it is" but "what to do"
- **Full-stack TypeScript** — strict mode end-to-end, no silent `any`
- **Production-grade** — rate limiting, token rotation, scan caching, input validation

---

## 👨‍💻 Built By

**Rohan** — Full-stack developer building at the intersection of AI and real-world problems.

---

## 📄 License

MIT License — free to use, modify, and distribute.
