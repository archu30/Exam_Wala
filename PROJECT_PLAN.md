# Exam_Wala — Complete Project Plan & Deployment Guide

Is document mein **Exam_Wala** project ka pura architecture, database design, features, RAG chatbot, LLM test system, leaderboard logic, folder structure, build steps, aur **100% Free Deployment** ka complete process bataya gaya hai.

---

## 1. Project Overview (Short Summary)

**Exam_Wala** ek full-stack AI-powered Learning & Exam Platform hai jisme:
- **Admin** (`Pritam`) study material (Notes, PDFs, YouTube videos) manage karta hai, LLM ki help se MCQ + Written tests banata hai, students/logs dekhta hai, aur leaderboard monitor karta hai.
- **User (Student)** login karke notes read/download kar sakta hai, PDFs in-app padh sakta hai, YouTube videos dekh sakta hai, **RAG Chatbot** se PDFs mein se doubts pooch sakta hai & test prep kar sakta hai, test notifications paa sakta hai, **ek baar test de sakta hai**, scores dekh sakta hai, aur **Top 3 + Full Leaderboard** dekh sakta hai.

---

## 2. System Architecture (High-Level)

```mermaid
flowchart LR
    U["Browser (Admin / User)"] --> FE["Next.js Frontend\n(Vercel Free Tier)"]
    FE -->|"REST API + JWT"| BE["Python FastAPI Backend\n(Render Free Tier)"]
    BE --> DB["PostgreSQL + pgvector\n(Supabase Free Tier)"]
    BE --> ST["Object Storage (PDFs & Notes)\n(Supabase Storage Free)"]
    BE --> LLM["LLM & Embeddings\n(Google Gemini API Free Tier)"]
    BE --> YT["YouTube Embed / oEmbed\n(or Data API v3 Free Quota)"]
```

### Tech Stack Choice (100% Free-Friendly)

| Layer | Technology | Kyun Choose Kiya |
|---|---|---|
| **Frontend** | **Next.js (App Router) + TypeScript + Tailwind CSS** | Fast UI, easy routing, Vercel pe 1-click free deploy |
| **Backend** | **Python FastAPI + SQLAlchemy + Pydantic** | Fast async APIs, RAG/LLM libraries ke liye best, auto Swagger docs |
| **Database** | **PostgreSQL + `pgvector` (Supabase Free)** | Relational data + RAG vector embeddings **ek hi database** mein (alag vector DB ki zarurat nahi) |
| **File Storage** | **Supabase Storage (Free)** | Free hosting servers restart hone par local disk delete ho jati hai, isliye PDFs/Notes cloud storage mein safe rahenge |
| **Auth** | **JWT (`PyJWT` / `python-jose`) + `bcrypt` (`passlib`)** | Secure stateless role-based auth (`admin` / `user`) |
| **PDF Processing** | **`PyMuPDF` (`fitz`) or `pypdf`** | Fast page-by-page text extraction + page number tracking for citations |
| **LLM & RAG** | **Google Gemini API (Free Tier)** | Embeddings + RAG chat + MCQ/Written question generation + Written answer grading (Groq ko optional fast fallback ke roop mein rakh sakte hain) |
| **PDF Viewer** | **`iframe` / `react-pdf` (`pdf.js`)** | Student bina download kiye browser ke andar PDF padh sakega |
| **Charts / UI Icons** | **`lucide-react` + `recharts` (optional)** | Clean Top 3 podium cards, notification bell, stats & charts |

---

## 3. Authentication, Roles & Security (JWT)

### Roles & Permissions

| Feature | Admin (`role = "admin"`) | User (`role = "user"`) |
|---|---|---|
| Login / Logout (JWT) | Haan | Haan |
| Notes Add / Edit / Delete | Haan | Nahi (View + Download only) |
| PDF Upload / Delete | Haan | Nahi (In-app Read only) |
| YouTube Video Add / Edit / Delete | Haan | Nahi (Watch / Open on YouTube only) |
| RAG Chatbot (PDF + Web Search) | Haan | Haan |
| Create / Publish / Close Tests | Haan | Nahi |
| LLM Question Generation | Haan | Nahi |
| Written Answer Evaluation Override | Haan | Nahi |
| Attempt Active Test (Once, Full-Screen Proctored) | Optional preview | Haan (1 attempt per test, Admin sets timer) |
| Past Tests & Score View | Sabke results | Apne detailed answers + Dashboard par sabke results |
| Leaderboard Dashboard (Sabke Results) | Haan | Haan (Top 3 + All Students) |
| Login History & User Management | Haan | Nahi |

### Default Admin Account
- **Username:** `Pritam`
- **Password:** Set via `ADMIN_PASSWORD` environment variable (database mein **plain text nahi**, `bcrypt` hash karke save hoga)
- **Important Security Best Practice:** Code/GitHub repo mein raw password hardcode karne ke bajaye backend startup seed script mein environment variables (`ADMIN_USERNAME`, `ADMIN_PASSWORD`) se seed karenge. Local `.env` aur hosting dashboard (Render) mein apna `ADMIN_PASSWORD` set karenge. Production deploy ke baad password change karne ka option bhi denge.

### JWT Flow
1. User/Admin apna username/email + password bhejta hai (`POST /api/auth/login`).
2. Backend DB mein password hash verify karta hai.
3. Har successful login par:
   - `login_logs` table mein entry save hoti hai (`user_id`, `logged_in_at`, `ip_address`, `user_agent`).
   - JWT Access Token generate hota hai with payload: `{ "sub": user_id, "username": "...", "role": "admin|user", "exp": ... }`.
   - Token `Authorization: Bearer <token>` header (ya `HttpOnly` cookie) se bheja jayega.
4. Backend dependencies:
   - `get_current_user`: JWT verify karke logged-in user nikalta hai.
   - `require_admin`: sirf `role == "admin"` ko allow karta hai; warna `403 Forbidden`.
5. **User Signup (`POST /api/auth/register`)**: Naya student signup karega to backend force karke `role = "user"` set karega (koi khud ko `admin` nahi bana sakta).

---

## 4. Detailed Feature Breakdown

### 4.1 Admin Content Management
1. **Notes Module**
   - Admin title, description, rich text/markdown notes add kar sakta hai + optional downloadable file attach kar sakta hai (`.txt`, `.pdf`, `.docx`).
   - User notes online read kar sakta hai aur **Download** button se download kar sakta hai.
2. **PDF Upload Module**
   - Admin PDF upload karta hai -> file **Supabase Storage** mein save hoti hai -> DB mein record banta hai (`ingestion_status = "processing"`).
   - **Auto RAG Indexing Pipeline:**
     1. PDF se page-wise text extract hota hai (`page_number` ke saath).
     2. Text ko overlapping chunks mein toda jata hai (e.g., ~800–1000 chars, 150 overlap).
     3. Har chunk ka vector embedding Gemini Embedding API se generate hota hai.
     4. Chunks + embeddings PostgreSQL `pdf_chunks` table (`pgvector`) mein store ho jate hain.
     5. `ingestion_status = "ready"` update ho jata hai (agar fail ho to `"failed"` + error message dikhega aur Retry button hoga).
   - User dashboard mein PDF inline open hokar padh sakta hai (`pdf.js` / viewer).
3. **YouTube Video Module**
   - Admin YouTube URL paste karta hai (supports `youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`).
   - Backend regex se `youtube_id` extract karta hai.
   - **Long Video Logic:**
     - Video ki duration check ki jayegi (YouTube Data API v3 free quota se, ya agar API key na ho to Admin optional duration field fill kar sakta hai).
     - Agar video duration threshold se zyada hai (e.g., **> 20 min / 30 min** — configurable env variable `YT_MAX_EMBED_MINUTES`) **ya** owner ne embedding disable ki hai, to app mein thumbnail + title + **"Watch on YouTube"** button dikhega (jo new tab mein official YouTube link kholega).
     - Chhoti videos app ke andar hi `https://www.youtube-nocookie.com/embed/{id}` player mein chalengi (saath mein ek chhota "Open on YouTube" fallback button bhi).

---

### 4.2 RAG Chatbot (PDF + Web Search — Admin & User Dono Ke Liye)
- **Modes:** User/Admin 3 modes choose kar sakte hain:
  1. **Uploaded PDFs (RAG):** Sirf Admin ke uploaded PDFs se (All PDFs ya kisi specific PDF ko select karke).
  2. **Web Search:** Live web search results + LLM synthesis (source URLs ke saath).
  3. **Hybrid (PDF + Web):** Dono ko combine karke answer — pehle PDF context, phir Web Search enrichment (alag-alag source badges: `PDF • Page X` aur `Web • Title`).
- **Kaise Kaam Karega (Step-by-Step):**
  1. User question bhejta hai (e.g., *"Unit 2 mein normalization kya hai?"* ya *"Latest HTTP/3 protocol kya hai?"*).
  2. PDF mode / Hybrid mein backend question ka embedding banata hai -> vector similarity search se top-5 relevant PDF chunks nikalta hai (`pgvector` on Postgres, cosine similarity on local SQLite).
  3. Web mode / Hybrid mein backend Web Search (Gemini Google Search grounding / DuckDuckGo search fallback) se fresh results nikalta hai.
  4. Response ke saath **Source Citations** (PDF name + Page number aur/ya clickable Web links) dikhaye jayenge.
  5. Chat history DB mein save rahegi.
- **Exam Preparation Mode:** Student chatbot se concepts samajh sakta hai, notes summarize kara sakta hai, aur practice questions maang sakta hai (exam start hone ke baad chatbot bilkul inaccessible ho jata hai!).

---

### 4.3 Test / Exam System (MCQ + Written + LLM)

#### Admin Side
- **Create Test Form:**
  - Title, description, linked PDF/topic
  - Question mix: kitne **MCQ** + kitne **Written** questions aur har question ke marks
  - Duration (minutes) & optional start/end date-time
- **LLM Question Generator:**
  - Admin topic ya uploaded PDF select karke **"Generate Questions with AI"** click karta hai.
  - Backend RAG se relevant PDF context nikalta hai -> LLM structured JSON format mein MCQs (question, 4 options, correct answer, marks) aur Written questions (question, ideal answer/rubric, marks) return karta hai.
  - Admin questions ko **review, edit, add, delete** karke phir **Publish** karta hai.
- **Publish & Notification:**
  - Test publish hote hi sabhi active users (`role = "user"`) ke liye `notifications` table mein notification create hoti hai.
- **Admin Grading Review:**
  - Submission ke baad MCQ auto-grade hote hain aur Written answers ko LLM rubric ke basis par score + feedback milta hai.
  - Admin kisi bhi written answer ka score manually review/override kar sakta hai.

#### User Side
- **Notifications:** Login karte hi header mein bell icon + unread count badge + home screen banner dikhega agar koi naya/active test available hai.
- **Active Tests & Past Tests:**
  - **Active Tests Tab:** Wo tests jo live hain aur user ne abhi attempt nahi kiye (ya timer chal raha hai).
  - **Past Tests Tab:** Wo tests jo user already de chuka hai — score, percentage, time taken, rank, aur detailed answer/feedback breakdown ke saath.
- **Strict One-Attempt Rule:**
  - Database level par `UNIQUE(test_id, user_id)` constraint lagaya jayega taaki API refresh, double-click, ya duplicate request se bhi user dobara test na de sake.
- **Timer & Fair Timing (Admin Sets Duration):**
  - Test ki duration **sirf Admin set karega**; user sirf test dega, timing change nahi kar sakta.
  - Test start hote hi **server-side** `started_at` (UTC) DB mein save hota hai.
  - `time_taken_seconds` hamesha **backend par calculate** hoga (`submitted_at - started_at`, capped at allowed duration).
- **Full-Screen Proctored Exam Mode (Strict Anti-Cheat):**
  - Test start hote hi browser **Full-Screen Mode** (`requestFullscreen()`) mein chala jata hai.
  - Screen par **sirf test UI** dikhega (no navbar, no sidebar, no chatbot, no notes/PDF/search links).
  - Copy/Paste, Right-Click, Cut, aur common shortcut keys (`Ctrl/Cmd+C`, `V`, `U`, `T`, `N`, `F`, `Shift+I`) block honge.
  - **Auto-Exit & Auto-Score on Violation:**
    - Agar user **tab switch** kare (`visibilitychange`), **browser window se bahar click / Alt+Tab** kare (`window.blur`), ya **Full-Screen exit** kare (`fullscreenchange`), to exam **turant terminate & auto-submit** ho jata hai.
    - Backend `termination_reason` save karta hai (`manual_submit` | `time_expired` | `tab_switch` | `fullscreen_exit` | `window_blur`).
    - Exit hote hi **MCQ + Written answers ka score turant calculate karke** user ko result screen par dikha diya jata hai.
  - *(Note: Koi bhi web browser OS-level Alt+Tab ko physically rok nahi sakta, lekin instant detection + auto-submit + termination log se cheating turant pakdi aur band ho jati hai.)*

---

### 4.4 Dashboard & Leaderboard (Top 3 + Conflict Tie-Breaker)

- **Top 3 Cards (Podium Style):**
  - Top 3 students ko bade highlight cards mein dikhaya jayega (🥇 Rank 1, 🥈 Rank 2, 🥉 Rank 3).
  - Card content: Student username/name, Marks (`scored / total`), Percentage, aur **Time Taken** (e.g. `14m 22s`).
- **Full Student List (Below Top 3):**
  - Top 3 ke neeche ek clean table/list hogi jisme **saare students** jo test de chuke hain unke: Rank, Name/Username, Marks, Percentage, Time Taken, Status (`Auto-graded` / `Graded`), Submitted Date dikhenge.
  - Filter dropdown: specific test ka leaderboard dekhna (default latest active/completed test) ya **Overall Leaderboard** (total marks across tests).
- **Same Marks Tie-Breaker Rule (Conflict Resolution):**
  - Exact deterministic SQL sorting:
    ```sql
    ORDER BY
      total_score DESC,        -- 1. Sabse zyada marks pehle
      time_taken_seconds ASC,  -- 2. Same marks par jisne kam time liya wo upar
      submitted_at ASC         -- 3. Bilkul same second par jisne pehle submit kiya wo upar
    ```
  - Isse kabhi bhi ambiguity ya wrong ranking nahi hogi.

---

## 5. Database Schema Design (PostgreSQL + `pgvector`)

```mermaid
erDiagram
    USERS ||--o{ LOGIN_LOGS : logs
    USERS ||--o{ NOTES : creates
    USERS ||--o{ PDFS : uploads
    PDFS ||--o{ PDF_CHUNKS : splits_into
    USERS ||--o{ YOUTUBE_VIDEOS : adds
    USERS ||--o{ TESTS : creates
    TESTS ||--o{ QUESTIONS : contains
    TESTS ||--o{ TEST_ATTEMPTS : has
    USERS ||--o{ TEST_ATTEMPTS : attempts
    TEST_ATTEMPTS ||--o{ ATTEMPT_ANSWERS : includes
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ CHAT_MESSAGES : sends
```

### Tables Summary

1. **`users`**: `id`, `username` (unique), `email` (unique, nullable for admin), `full_name`, `password_hash`, `role` (`admin` | `user`), `is_active`, `created_at`
2. **`login_logs`**: `id`, `user_id` (FK), `logged_in_at`, `ip_address`, `user_agent`
3. **`notes`**: `id`, `title`, `content`, `file_url`, `file_name`, `created_by` (FK), `created_at`, `updated_at`
4. **`pdfs`**: `id`, `title`, `description`, `file_url`, `storage_path`, `file_size`, `page_count`, `ingestion_status` (`processing` | `ready` | `failed`), `error_message`, `uploaded_by` (FK), `created_at`
5. **`pdf_chunks`**: `id`, `pdf_id` (FK cascade), `chunk_index`, `page_number`, `content`, `embedding` (`vector(768)` — Gemini embedding dimension ke hisaab se adjust hoga)
6. **`youtube_videos`**: `id`, `title`, `youtube_url`, `youtube_id`, `duration_seconds`, `allow_embed` (bool), `description`, `added_by` (FK), `created_at`
7. **`tests`**: `id`, `title`, `description`, `duration_minutes`, `total_marks`, `status` (`draft` | `active` | `closed`), `source_pdf_id` (FK nullable), `starts_at`, `ends_at`, `created_by` (FK), `created_at`
8. **`questions`**: `id`, `test_id` (FK cascade), `type` (`mcq` | `written`), `question_text`, `options_json` (JSONB), `correct_answer`, `grading_rubric`, `marks`, `order_index`
9. **`test_attempts`**: `id`, `test_id` (FK), `user_id` (FK), `started_at`, `submitted_at`, `time_taken_seconds`, `mcq_score`, `written_score`, `total_score`, `termination_reason` (`manual_submit` | `time_expired` | `tab_switch` | `fullscreen_exit` | `window_blur`), `status` (`in_progress` | `submitted` | `graded`), **`UNIQUE(test_id, user_id)`**
10. **`attempt_answers`**: `id`, `attempt_id` (FK cascade), `question_id` (FK), `user_answer`, `is_correct`, `awarded_marks`, `llm_feedback`, `admin_override` (bool)
11. **`notifications`**: `id`, `user_id` (FK), `test_id` (FK nullable), `title`, `message`, `is_read`, `created_at`
12. **`chat_messages`**: `id`, `user_id` (FK), `pdf_id` (FK nullable), `role` (`user` | `assistant`), `message`, `sources_json` (JSONB), `created_at`

---

## 6. REST API Endpoints Plan (FastAPI)

| Group | Method & Route | Access | Description |
|---|---|---|---|
| **Auth** | `POST /api/auth/register` | Public | Student signup (`role='user'`) |
| | `POST /api/auth/login` | Public | Admin/User login -> JWT + login log |
| | `GET /api/auth/me` | Auth | Current user profile & role |
| | `GET /api/admin/users` | Admin | All registered users + login summary |
| | `GET /api/admin/login-logs` | Admin | Login history table |
| **Notes** | `GET /api/notes` | Auth | List all notes |
| | `GET /api/notes/{id}` | Auth | View single note |
| | `GET /api/notes/{id}/download` | Auth | Download note file / generated PDF/TXT |
| | `POST /api/notes` | Admin | Create note (text + optional file) |
| | `PUT /api/notes/{id}` | Admin | Edit note |
| | `DELETE /api/notes/{id}` | Admin | Delete note |
| **PDFs** | `GET /api/pdfs` | Auth | List uploaded PDFs + status |
| | `POST /api/pdfs/upload` | Admin | Upload PDF -> Storage -> RAG ingest |
| | `POST /api/pdfs/{id}/reingest` | Admin | Retry failed RAG indexing |
| | `DELETE /api/pdfs/{id}` | Admin | Delete PDF + chunks + storage file |
| **YouTube** | `GET /api/videos` | Auth | List videos with `allow_embed` flag |
| | `POST /api/videos` | Admin | Add YouTube link + duration check |
| | `DELETE /api/videos/{id}` | Admin | Delete video |
| **RAG Chat** | `POST /api/chat/ask` | Auth | Ask question across all or single PDF |
| | `GET /api/chat/history` | Auth | Current user chat history |
| | `DELETE /api/chat/history` | Auth | Clear current user chat |
| **Tests** | `GET /api/tests` | Auth | Admin: all tests / User: active + past tests |
| | `POST /api/tests` | Admin | Create draft test |
| | `POST /api/tests/generate-questions` | Admin | LLM + RAG generates MCQ & Written Qs |
| | `PUT /api/tests/{id}` | Admin | Edit test details / questions |
| | `POST /api/tests/{id}/publish` | Admin | Publish test + create notifications |
| | `POST /api/tests/{id}/close` | Admin | Close active test |
| | `POST /api/tests/{id}/start` | User | Start 1-time attempt (sets server `started_at`) |
| | `POST /api/tests/{id}/submit` | User | Submit answers -> auto-grade MCQ + LLM grade Written |
| | `GET /api/tests/{id}/my-result` | User | View own result & feedback |
| | `GET /api/tests/{id}/submissions` | Admin | View all students' submissions |
| | `PATCH /api/attempts/{attempt_id}/answers/{answer_id}` | Admin | Override written marks |
| **Notifications** | `GET /api/notifications` | Auth | User notifications + unread count |
| | `PATCH /api/notifications/{id}/read` | Auth | Mark notification read |
| **Dashboard** | `GET /api/leaderboard` | Auth | Top 3 cards + full ranked list (tie-break by time) |
| | `GET /api/admin/stats` | Admin | Overview counts (users, PDFs, tests, logins) |

---

## 7. Planned Folder Structure

```text
Exam_Wala/
├── PROJECT_PLAN.md              # Ye plan document
├── README.md                    # Local setup & deploy guide (build ke time banega)
├── backend/                     # Python FastAPI Backend
│   ├── requirements.txt
│   ├── .env.example
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, startup seed
│   │   ├── config.py            # Environment settings
│   │   ├── database.py          # SQLAlchemy engine & session
│   │   ├── models.py            # All DB tables (+ pgvector)
│   │   ├── schemas.py           # Pydantic request/response models
│   │   ├── seed.py              # Default Admin (Pritam) seeding
│   │   ├── auth.py              # JWT & bcrypt helpers, RBAC dependencies
│   │   ├── routers/
│   │   │   ├── auth.py
│   │   │   ├── admin.py
│   │   │   ├── notes.py
│   │   │   ├── pdfs.py
│   │   │   ├── videos.py
│   │   │   ├── chat.py
│   │   │   ├── tests.py
│   │   │   ├── notifications.py
│   │   │   └── leaderboard.py
│   │   └── services/
│   │       ├── storage.py       # Supabase Storage upload/delete/signed URL
│   │       ├── rag.py           # PDF text extraction, chunking, embeddings, search
│   │       ├── llm.py           # Gemini API wrapper (chat, Q-gen, grading)
│   │       └── youtube.py       # URL parsing & duration check
│   └── Dockerfile               # Optional (Render / HF Spaces deploy)
└── frontend/                    # Next.js App Router Frontend
    ├── package.json
    ├── .env.example
    └── src/
        ├── app/
        │   ├── layout.tsx
        │   ├── page.tsx                 # Landing / redirect by role
        │   ├── login/page.tsx           # Admin/User login + Student signup
        │   ├── dashboard/page.tsx       # Top 3 cards + Full Leaderboard + Stats
        │   ├── notes/page.tsx           # Read/Download notes (Admin: CRUD)
        │   ├── pdfs/page.tsx            # Upload & In-app PDF reader
        │   ├── videos/page.tsx          # Embed player / Watch on YouTube fallback
        │   ├── chatbot/page.tsx         # RAG Chatbot + Source citations
        │   ├── tests/
        │   │   ├── page.tsx             # Active & Past tests
        │   │   └── [id]/page.tsx        # Live test timer / Result view
        │   └── admin/
        │       ├── tests/page.tsx       # Test builder + LLM question generator
        │       ├── tests/[id]/page.tsx  # Review submissions & override marks
        │       └── users/page.tsx       # Users & Login logs
        ├── components/                  # Navbar, NotificationBell, Top3Cards, PdfViewer, etc.
        └── lib/                         # API client, auth context, types
```

---

## 8. Environment Variables Required

### Backend (`backend/.env`)
```env
DATABASE_URL=postgresql://...          # Supabase PostgreSQL connection string
JWT_SECRET_KEY=super-secret-random-key
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=1440

ADMIN_USERNAME=Pritam
ADMIN_PASSWORD=your-strong-admin-password

SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx
SUPABASE_STORAGE_BUCKET=exam-wala-files

GEMINI_API_KEY=xxx
YT_MAX_EMBED_MINUTES=20
YOUTUBE_API_KEY=optional               # Duration auto-check ke liye

FRONTEND_ORIGIN=http://localhost:3000  # Deploy ke baad Vercel URL
```

### Frontend (`frontend/.env.local`)
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

---

## 9. Step-by-Step Build Process (Jab Build Start Karenge)

1. **Phase 1 — Project Setup & Database**
   - Backend (`FastAPI`) + Frontend (`Next.js` + Tailwind) initialize karna.
   - PostgreSQL + `pgvector` extension enable karna, saare SQLAlchemy models banana, aur default Admin `Pritam` seed script likhna.
2. **Phase 2 — Auth & RBAC + Login Tracking**
   - Register, Login (JWT), `/me`, `require_admin` middleware, `login_logs` recording.
   - Frontend login/signup page, protected routes, role-based sidebar/navbar.
3. **Phase 3 — Study Content (Notes, PDFs, YouTube)**
   - Supabase Storage helper (local fallback dev testing ke liye).
   - Admin CRUD + User view/download for Notes.
   - PDF upload + in-app PDF reader.
   - YouTube URL parser + embed vs **"Watch on YouTube"** card logic.
4. **Phase 4 — RAG Pipeline & Chatbot**
   - PDF text extraction (page numbers ke saath) -> chunking -> Gemini embeddings -> `pgvector` store.
   - Chat API with strict PDF grounding + citations + history persistence.
   - Frontend chatbot UI with PDF filter dropdown.
5. **Phase 5 — Test System, LLM Generator, Grading & Notifications**
   - Admin test creator + LLM MCQ/Written generator + review/edit/publish.
   - Notifications bell + active/past test tabs.
   - One-attempt enforcement (`UNIQUE(test_id, user_id)`), server-side timer, auto-submit, MCQ auto-grading, LLM written evaluation + Admin override.
6. **Phase 6 — Dashboard & Leaderboard**
   - Top 3 podium cards + full student table.
   - Tie-breaker sorting (`score DESC`, `time_taken_seconds ASC`, `submitted_at ASC`).
   - Admin Users & Login Logs page.
7. **Phase 7 — Testing, Polish & Free Deployment**
   - Role permissions test (User admin APIs hit na kar sake), duplicate attempt test, tie-break test, long YouTube fallback test, RAG citation test.
   - GitHub push -> Supabase + Render + Vercel deployment setup & verification.

---

## 10. Free Account Deployment Guide (Step-by-Step)

Is pure project ko **$0 / Free Tier** par deploy karne ka recommended setup:

### Step 1: GitHub Repository
1. `Exam_Wala` folder ko ek GitHub repo par push karo (`.env` files ko `.gitignore` mein rakho!).

### Step 2: Supabase Setup (Free DB + `pgvector` + File Storage)
1. [supabase.com](https://supabase.com) par free account banao aur naya project create karo.
2. **SQL Editor** mein jaakar `pgvector` enable karo:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. **Storage** mein ek bucket banao: `exam-wala-files` (signed URLs ya public read for content).
4. **Settings -> Database** se PostgreSQL connection string (`DATABASE_URL`) copy karo (pooler URL for serverless/free tier).
5. **Settings -> API** se `SUPABASE_URL` aur `service_role` key copy karo (sirf backend `.env` mein use karna, frontend mein kabhi nahi!).

### Step 3: Google Gemini API Key (Free Tier)
1. [aistudio.google.com](https://aistudio.google.com) par jao -> **Get API Key** -> free key generate karo.
2. Optional: Google Cloud Console mein **YouTube Data API v3** enable karke free key le sakte ho automatic video duration check ke liye.

### Step 4: Backend Deploy on Render (Free Web Service)
1. [render.com](https://render.com) par GitHub se login karo -> **New -> Web Service**.
2. Repo select karo -> **Root Directory:** `backend`.
3. Runtime: **Python 3** (ya `Dockerfile`).
4. Build Command: `pip install -r requirements.txt`
5. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
6. Plan: **Free**.
7. Saare Backend Environment Variables (Section 8 wale) Render dashboard mein add karo.
8. Deploy hone par backend URL milega (e.g., `https://exam-wala-api.onrender.com`).

### Step 5: Frontend Deploy on Vercel (Free Hobby Plan)
1. [vercel.com](https://vercel.com) par GitHub se login karo -> **Add New Project**.
2. Same repo select karo -> **Root Directory:** `frontend`.
3. Framework Preset: **Next.js** (auto-detect ho jayega).
4. Environment Variable add karo:
   - `NEXT_PUBLIC_API_URL=https://exam-wala-api.onrender.com`
5. Deploy click karo -> live URL milega (e.g., `https://exam-wala.vercel.app`).

### Step 6: Connect CORS
1. Render ke environment variable `FRONTEND_ORIGIN` ko apna Vercel URL (`https://exam-wala.vercel.app`) set karke backend redeploy/restart karo.
2. Live site par apna `ADMIN_USERNAME` / `ADMIN_PASSWORD` se login karke smoke test karo!

---

## 11. Free Tier Limitations & Dhyan Rakhne Wali Baatein

- **Render Free Cold Start:** Agar 15 min koi request na aaye to Render backend sleep ho jata hai; next request par ~30–50 seconds startup time lagta hai. UI mein friendly *"Connecting to server..."* loader lagayenge.
- **Supabase Free Pause:** 7 din inactivity par free DB pause ho sakta hai — dashboard se 1 click mein resume ho jata hai.
- **Gemini Free Tier Rate Limits:** Heavy PDF uploads aur bulk grading par rate-limit aa sakta hai; isliye PDF chunking batch size control aur retry/backoff add karenge.
- **File Size Limits:** Free tier par PDF upload limit ~10–20 MB rakhna best rahega taaki backend RAM out-of-memory na ho.

---

## 12. Finalized Decisions (Confirmed)

1. **Dashboard Visibility:** Users aur Admin dono ko dashboard par **sabhi students ke results** (Top 3 cards + full list) dekhne ka access hoga.
2. **Test Timing:** Duration **sirf Admin** set karega; user sirf test attempt karega (1 attempt per user).
3. **Chatbot Sources:** Admin aur User dono **Uploaded PDFs (RAG)**, **Web Search**, ya **Hybrid (PDF + Web)** modes use kar sakte hain.
4. **Full-Screen Proctoring:** Test ke dauran sirf full-screen test UI dikhega. Tab switch / full-screen exit / window blur par exam **turant auto-submit & exit** hoga aur **turant score calculate hokar display** hoga.
5. **Security Note on API Key:** API key ko code ya git repo mein commit nahi karna — sirf local `backend/.env` (gitignored) aur production hosting env vars mein rakhna hai.
