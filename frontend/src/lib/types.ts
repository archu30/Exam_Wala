export interface User {
  id: number;
  username: string;
  email?: string | null;
  full_name: string;
  role: "admin" | "user";
  is_active: boolean;
  created_at: string;
}

export interface Note {
  id: number;
  title: string;
  subject?: string;
  content: string;
  file_url?: string | null;
  file_name?: string | null;
  linked_pdf_id?: number | null;
  linked_pdf_title?: string | null;
  linked_pdf_url?: string | null;
  search_status?: string;
  created_at: string;
  updated_at: string;
}

export interface LinkedNoteRef {
  id: number;
  title: string;
  subject?: string;
}

export interface PDFDoc {
  id: number;
  title: string;
  description?: string;
  file_name: string;
  file_url: string;
  file_size: number;
  page_count: number;
  ingestion_status: "processing" | "ready" | "failed";
  error_message?: string | null;
  chunk_count: number;
  linked_notes?: LinkedNoteRef[];
  created_at: string;
}

export interface VideoItem {
  id: number;
  title: string;
  description?: string;
  youtube_url: string;
  youtube_id: string;
  duration_seconds?: number | null;
  allow_embed: boolean;
  created_at: string;
}

export interface ChatSource {
  type: "pdf" | "note" | "web" | "clock";
  title: string;
  page?: number;
  pdf_id?: number;
  note_id?: number;
  url?: string;
  snippet?: string;
}

export interface ChatMessage {
  id: number;
  pdf_id?: number | null;
  note_id?: number | null;
  mode: "pdf" | "web" | "hybrid";
  role: "user" | "assistant";
  message: string;
  sources: ChatSource[];
  created_at: string;
}

export interface Question {
  id?: number;
  type: "mcq" | "written";
  question_text: string;
  options?: string[] | null;
  correct_answer?: string;
  grading_rubric?: string;
  marks: number;
  order_index?: number;
}

export interface TestSummary {
  id: number;
  title: string;
  description?: string;
  duration_minutes: number;
  total_marks: number;
  status: "draft" | "active" | "closed";
  source_pdf_id?: number | null;
  source_pdf_title?: string | null;
  question_count: number;
  attempts_count: number;
  published_at?: string | null;
  created_at: string;
  my_attempt?: {
    id: number;
    status: string;
    total_score: number;
    mcq_score: number;
    written_score: number;
    time_taken_seconds: number | null;
    termination_reason: string | null;
    submitted_at: string | null;
  } | null;
}

export interface ResultBreakdownItem {
  answer_id: number | null;
  question_id: number;
  type: "mcq" | "written";
  question_text: string;
  options?: string[] | null;
  correct_answer: string;
  marks: number;
  user_answer: string;
  is_correct: boolean;
  awarded_marks: number;
  llm_feedback: string;
  admin_override: boolean;
  explanation?: string;
  explanation_sources?: ChatSource[];
  explanation_en?: string;
  explanation_sources_en?: ChatSource[];
}

export interface TestResult {
  attempt_id: number;
  test_id: number;
  test_title: string;
  duration_minutes: number;
  total_marks: number;
  mcq_score: number;
  written_score: number;
  total_score: number;
  percentage: number;
  time_taken_seconds: number;
  termination_reason: string;
  rank: number | null;
  total_participants: number;
  started_at: string;
  submitted_at: string;
  status: string;
  breakdown: ResultBreakdownItem[];
  student?: {
    id: number;
    username: string;
    full_name: string;
  };
}

export interface NotificationItem {
  id: number;
  test_id?: number | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  full_name: string;
  test_id?: number | null;
  test_title?: string | null;
  mcq_score?: number;
  written_score?: number;
  total_score: number;
  max_marks: number;
  percentage: number;
  time_taken_seconds: number;
  tests_attempted: number;
  termination_reason?: string | null;
  submitted_at?: string | null;
}
