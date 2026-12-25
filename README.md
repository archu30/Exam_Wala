# Exam_Wala

AI-powered Learning & Proctored Exam Platform built with **Next.js** (Frontend) + **Python FastAPI** (Backend) + **SQLite / PostgreSQL (Supabase Free)** + **Google Gemini API**.

## Features Implemented
- **JWT Auth & RBAC:** Separate Admin (`Pritam`, password configured via `ADMIN_PASSWORD` env var, bcrypt hashed) and Student accounts (`role = "user"`), plus full `login_logs` DB tracking.
- **Admin Content Panel:** Add/delete Notes (with optional downloadable attachments), Upload PDFs (auto-indexed for RAG), and Add/delete YouTube links (short videos embed inside the app; long videos `> 20 min` show a **Watch on YouTube** card).
- **Student View:** Read & download notes, read PDFs inline, watch YouTube lectures.
- **AI Chatbot (Admin & User):** 3 modes — **PDFs Only (RAG)**, **Web Search**, and **Hybrid (PDF + Web)** with source citations & saved chat history.
- **Test System (MCQ + Written + LLM):**
  - Only **Admin** sets test duration and creates/publishes tests (with LLM question generation from PDFs/topics).
  - Publishing notifies all students (`notifications` bell).
  - **1 attempt per user** enforced in backend + database `UNIQUE(test_id, user_id)`.
  - **Strict Full-Screen Proctored Mode:** hides navbar/sidebar/chatbot, blocks right-click/copy/paste/DevTools shortcuts, and **immediately auto-exits & calculates score** on tab switch, window blur, fullscreen exit, or timeout.
  - Admin can review all student submissions & override written marks.
- **Dashboard & Leaderboard (Visible to Admin & Users):**
  - **Top 3 podium cards** + **full student list** below.
  - Tie-breaker sorting: `total_score DESC`, `time_taken_seconds ASC`, `submitted_at ASC`.

## Local Setup

### 1. Backend (Python FastAPI)
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Already configured locally with your key in gitignored .env
uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open: `http://localhost:3000`

### Default Admin Login
- **Username:** `Pritam` (or value of `ADMIN_USERNAME`)
- **Password:** Set via `ADMIN_PASSWORD` in `backend/.env` (locally) or Render environment variables (production)

*(Security Note: Before deploying publicly, set `JWT_SECRET_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `GEMINI_API_KEY` only inside your host's environment variables — never commit `.env` files to GitHub.)*

## Free Deployment
1. **Database & Storage (Supabase Free):** Create project, create storage bucket `exam-wala-files`, copy PostgreSQL `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. **Backend (Render Free Web Service):** Root directory `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, add env vars from `backend/.env.example`.
3. **Frontend (Vercel Free):** Root directory `frontend`, set `NEXT_PUBLIC_API_URL` to your Render backend URL.
4. Update `FRONTEND_ORIGIN` on Render to your Vercel URL and redeploy.
