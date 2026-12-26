import html
import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, quote, unquote, urlparse

import httpx

from app.config import settings

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"
IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist() -> datetime:
    return datetime.now(IST)


def _is_date_time_query(query: str) -> bool:
    q = (query or "").lower()
    keywords = [
        "aaj ka date",
        "aaj ki date",
        "aaj kya date",
        "aaj kya din",
        "aaj ka din",
        "today's date",
        "todays date",
        "what is the date",
        "current date",
        "date today",
        "what day is today",
        "what time is it",
        "current time",
        "aaj kitni tarikh",
        "tarikh",
        "samay",
        "time kya",
        "date kya",
    ]
    return any(k in q for k in keywords)


def _is_news_query(query: str) -> bool:
    q = (query or "").lower()
    keywords = [
        "news",
        "khabar",
        "headline",
        "latest",
        "today",
        "aaj",
        "recent",
        "current",
        "update",
        "match",
        "score",
        "price",
        "weather",
        "mausam",
        "breaking",
        "live",
        "2026",
        "taza",
    ]
    return any(k in q for k in keywords)


def _gemini_headers_and_params() -> Tuple[dict, dict]:
    api_key = settings.GEMINI_API_KEY.strip()
    headers = {"Content-Type": "application/json"}
    params: Dict[str, str] = {}
    if api_key:
        params["key"] = api_key
    return headers, params


def _extract_json_block(text: str) -> Optional[Any]:
    if not text:
        return None
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        return json.loads(cleaned)
    except Exception:
        pass
    for open_ch, close_ch in [("{", "}"), ("[", "]")]:
        start = cleaned.find(open_ch)
        end = cleaned.rfind(close_ch)
        if start != -1 and end > start:
            try:
                return json.loads(cleaned[start : end + 1])
            except Exception:
                continue
    return None


def generate_embedding(text: str) -> Optional[List[float]]:
    if not settings.GEMINI_API_KEY.strip() or not text.strip():
        return None
    headers, params = _gemini_headers_and_params()
    url = f"{GEMINI_BASE}/models/{settings.GEMINI_EMBED_MODEL}:embedContent"
    payload = {
        "model": f"models/{settings.GEMINI_EMBED_MODEL}",
        "content": {"parts": [{"text": text[:6000]}]},
    }
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(url, headers=headers, params=params, json=payload)
            if resp.status_code == 200:
                values = resp.json().get("embedding", {}).get("values")
                if isinstance(values, list) and values:
                    return values
    except Exception:
        pass
    return None


def _search_google_news(query: str, max_results: int = 5) -> List[Dict[str, str]]:
    results: List[Dict[str, str]] = []
    # Clean conversational Hindi/English words to improve RSS hit quality
    cleaned = re.sub(
        r"\b(aaj|ki|ka|ke|kya|hai|btao|batao|mujhe|please|tell|me|about|give|latest|breaking|ko|se|mein|in)\b",
        " ",
        query.lower(),
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    search_q = cleaned if len(cleaned) >= 3 else "India top news"
    try:
        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
            resp = client.get(
                "https://news.google.com/rss/search",
                params={"q": search_q, "hl": "en-IN", "gl": "IN", "ceid": "IN:en"},
                headers={"User-Agent": "ExamWalaStudyApp/1.0"},
            )
            if resp.status_code == 200:
                root = ET.fromstring(resp.text)
                for item in root.findall("./channel/item")[:max_results]:
                    title = (item.findtext("title") or "").strip()
                    link = (item.findtext("link") or "").strip()
                    pub = (item.findtext("pubDate") or "").strip()
                    source_el = item.find("source")
                    publisher = source_el.text.strip() if source_el is not None and source_el.text else "Google News"
                    if title and link.startswith("http"):
                        results.append(
                            {
                                "type": "web",
                                "title": f"{title}" if publisher.lower() in title.lower() else f"{title} — {publisher}",
                                "url": link,
                                "snippet": f"Published: {pub} | Source: {publisher}" if pub else f"Source: {publisher}",
                            }
                        )
    except Exception:
        pass
    return results


def _search_wikipedia(query: str, max_results: int = 3) -> List[Dict[str, str]]:
    results: List[Dict[str, str]] = []
    cleaned = re.sub(
        r"\b(what|who|is|are|was|were|does|do|explain|define|meaning|of|kya|hai|hain|kaun|hota|hoti|hote|kaise|kyu|kyun|kab|kahan|kitna|kitne|matlab|kise|kehte|tell|me|about|in|hindi|english|simple|words|batao|btao|mujhe|aur|ki|ka|ke|ko|se|mein)\b",
        " ",
        query.lower(),
    )
    cleaned = re.sub(r"[?!.,;:]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip() or query.strip()
    if len(cleaned) < 2:
        return results
    try:
        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
            resp = client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": cleaned,
                    "format": "json",
                    "srlimit": max_results,
                },
                headers={"User-Agent": "ExamWalaStudyApp/1.0 (educational)"},
            )
            if resp.status_code == 200:
                items = resp.json().get("query", {}).get("search") or []
                for it in items:
                    title = it.get("title", "").strip()
                    raw_snip = it.get("snippet", "")
                    snippet = re.sub(r"<[^>]+>", "", html.unescape(raw_snip)).strip()
                    if title:
                        url = f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}"
                        results.append(
                            {
                                "type": "web",
                                "title": f"Wikipedia: {title}",
                                "url": url,
                                "snippet": snippet,
                            }
                        )
    except Exception:
        pass
    return results


def _search_duckduckgo(query: str, max_results: int = 4) -> List[Dict[str, str]]:
    results: List[Dict[str, str]] = []
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        }
        with httpx.Client(timeout=8.0, follow_redirects=True) as client:
            resp = client.post(
                "https://html.duckduckgo.com/html/",
                data={"q": query},
                headers=headers,
            )
            if resp.status_code == 200:
                body = resp.text
                link_matches = re.findall(
                    r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)</a>',
                    body,
                )
                snippet_matches = re.findall(
                    r'<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)</a>',
                    body,
                )
                for idx, (href, raw_title) in enumerate(link_matches[:max_results]):
                    clean_url = html.unescape(href)
                    if "duckduckgo.com/l/?" in clean_url:
                        qs = parse_qs(urlparse(clean_url).query)
                        if "uddg" in qs and qs["uddg"]:
                            clean_url = unquote(qs["uddg"][0])
                    clean_title = re.sub(r"<[^>]+>", "", html.unescape(raw_title)).strip()
                    raw_snip = snippet_matches[idx] if idx < len(snippet_matches) else ""
                    clean_snip = re.sub(r"<[^>]+>", "", html.unescape(raw_snip)).strip()
                    if clean_title and clean_url.startswith("http"):
                        results.append(
                            {
                                "type": "web",
                                "title": clean_title,
                                "url": clean_url,
                                "snippet": clean_snip,
                            }
                        )
    except Exception:
        pass
    return results


def web_search(query: str, max_results: int = 5) -> List[Dict[str, str]]:
    """
    Combines Google News RSS (for live news/today queries), Wikipedia (for general knowledge),
    and DuckDuckGo HTML fallback so every question gets real clickable web references.
    """
    if not query.strip() or _is_date_time_query(query):
        return []

    combined: List[Dict[str, str]] = []
    seen_urls = set()

    def add_items(items: List[Dict[str, str]]) -> None:
        for it in items:
            u = it.get("url", "")
            if u and u not in seen_urls:
                combined.append(it)
                seen_urls.add(u)

    if _is_news_query(query) or any(k in (query or "").lower() for k in ["month", "mahine", "mahina", "affairs", "samachar"]):
        add_items(_search_google_news(query, max_results=5))
        if len(combined) < max_results:
            add_items(_search_wikipedia(query, max_results=2))
    else:
        add_items(_search_wikipedia(query, max_results=3))
        if len(combined) < max_results:
            add_items(_search_duckduckgo(query, max_results=3))

    return combined[:max_results]


def call_gemini_text(
    prompt: str,
    system_instruction: Optional[str] = None,
    json_mode: bool = False,
    timeout_seconds: float = 45.0,
) -> Tuple[Optional[str], List[Dict[str, str]]]:
    if not settings.GEMINI_API_KEY.strip():
        return None, []

    headers, params = _gemini_headers_and_params()
    url = f"{GEMINI_BASE}/models/{settings.GEMINI_CHAT_MODEL}:generateContent"
    gen_config: Dict[str, Any] = {"temperature": 0.3}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": gen_config,
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    for attempt in range(2):
        try:
            with httpx.Client(timeout=timeout_seconds) as client:
                resp = client.post(url, headers=headers, params=params, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    candidates = data.get("candidates") or []
                    if candidates:
                        cand = candidates[0]
                        parts = cand.get("content", {}).get("parts") or []
                        text = "\n".join(p.get("text", "") for p in parts if p.get("text")).strip()
                        if text:
                            return text, []
                elif resp.status_code == 429 and attempt == 0:
                    import time
                    time.sleep(2.0)
                    continue
                else:
                    print(f"[Gemini] status={resp.status_code} body={resp.text[:250]}")
                    if json_mode and attempt == 0:
                        # Retry once without responseMimeType just in case a model rejects it
                        gen_config.pop("responseMimeType", None)
                        continue
        except Exception as exc:
            print(f"[Gemini] error attempt={attempt}: {type(exc).__name__}: {exc}")
            if attempt == 0:
                continue
    return None, []


def generate_chat_answer(
    question: str,
    mode: str,
    pdf_chunks: List[Dict[str, Any]],
    web_results: List[Dict[str, str]],
    lang: str = "hi",
) -> Tuple[str, List[Dict[str, Any]]]:
    is_hi = (lang or "hi").lower().startswith("hi")
    sources: List[Dict[str, Any]] = []
    context_parts: List[str] = []

    now_ist = _now_ist()
    date_line = now_ist.strftime("%A, %d %B %Y, %I:%M %p IST")
    context_parts.append(f"=== CURRENT DATE & TIME ===\nToday is: {date_line}")

    if _is_date_time_query(question):
        sources.append(
            {
                "type": "clock",
                "title": f"Live System Clock ({date_line})",
                "snippet": "Real-time date and time (India Standard Time).",
            }
        )

    if pdf_chunks:
        context_parts.append("=== STUDY NOTES & PDF MATERIAL ===")
        for idx, ch in enumerate(pdf_chunks, 1):
            kind = ch.get("source_kind", "pdf")
            label = "NOTE" if kind == "note" else "PDF"
            title = ch.get("title") or ch.get("pdf_title") or "Study Material"
            page_no = ch.get("page_number", 1)
            context_parts.append(f"[{label}-{idx}] {title} (Page {page_no}):\n{ch['content']}")
            sources.append(
                {
                    "type": kind,
                    "title": title,
                    "page": page_no,
                    "pdf_id": ch.get("pdf_id"),
                    "note_id": ch.get("note_id"),
                    "snippet": ch["content"][:220],
                }
            )

    if web_results:
        context_parts.append("=== LIVE WEB & NEWS SEARCH RESULTS ===")
        for idx, wr in enumerate(web_results, 1):
            context_parts.append(
                f"[WEB-{idx}] {wr['title']} ({wr['url']}):\n{wr.get('snippet', '')}"
            )
            sources.append(
                {
                    "type": "web",
                    "title": wr["title"],
                    "url": wr["url"],
                    "snippet": wr.get("snippet", "")[:220],
                }
            )

    system_prompt = (
        "You are Mahnar Exam Wala Study Helper. Always reply in very simple, clear, friendly language matching the user's question (English, Hindi, or Hinglish). "
        "Avoid confusing technical words. "
        "You have access to the exact current date/time, the student's Notes & PDFs, and Live Web/News Search results. "
        "ALWAYS clearly mention WHERE you found your answer at the end under a short line starting with 'Source:' "
        "(for example, the exact Note title, PDF title with page number, Website/News publisher, or Live Clock for date/time). "
        "For current news questions, summarize the top real headlines from the provided Live Web & News Search results clearly with publisher names."
    )
    user_prompt = (
        f"{chr(10).join(context_parts)}\n\n"
        f"Student Question: {question}\n\n"
        "Answer clearly, concisely, and always state where the answer came from."
    )

    llm_answer, _ = call_gemini_text(user_prompt, system_instruction=system_prompt)
    if llm_answer:
        return llm_answer, sources

    # Clean direct fallback summary if answer service is busy
    lines: List[str] = []
    if _is_date_time_query(question):
        lines.append(f"Aaj ki date aur samay hai: **{date_line}**.\nSource: Live System Clock (IST)")
    if pdf_chunks:
        lines.append("\n**Notes & PDFs se mila:**")
        for ch in pdf_chunks[:3]:
            label = "Note" if ch.get("source_kind") == "note" else "PDF"
            title = ch.get("title") or ch.get("pdf_title") or "Study Material"
            lines.append(f"- **[{label}] {title} (Page {ch['page_number']}):** {ch['content'][:280].strip()}...")
    if web_results:
        lines.append("\n**Web & News Search se mila:**")
        for wr in web_results[:4]:
            lines.append(f"- **{wr['title']}** — {wr.get('snippet', '').strip()}")
    if not lines:
        lines.append("Abhi is sawaal ka jawab nahi mila. Kripya thodi der baad dubara poochhein.")
    return "\n".join(lines), sources


def _wants_bilingual(topic: str) -> bool:
    t = (topic or "").lower()
    keywords = [
        "hindi english",
        "english hindi",
        "hindi and english",
        "english and hindi",
        "hindi + english",
        "english + hindi",
        "hindi/english",
        "english/hindi",
        "bilingual",
        "dono bhasha",
        "dono language",
        "both language",
    ]
    return any(k in t for k in keywords)


def _search_current_affairs_news(topic: str, max_results: int = 10) -> List[Dict[str, str]]:
    """
    Fetches rich, clean live news headlines for current-affairs question generation.
    Strips conversational Hinglish filler like 'ka 5 question bnao'.
    """
    t_lower = (topic or "").lower()
    queries = []
    if "bihar" in t_lower:
        queries.append("Bihar current affairs news December 2026")
    queries.append("India current affairs national news December 2026")
    queries.append("world international science economy news December 2026")

    combined: List[Dict[str, str]] = []
    seen = set()
    for q in queries:
        items = _search_google_news(q, max_results=6)
        for it in items:
            u = it.get("url", "")
            title = it.get("title", "")
            if u and u not in seen and title not in seen:
                combined.append(it)
                seen.add(u)
                seen.add(title)
            if len(combined) >= max_results:
                return combined
    return combined[:max_results]


def generate_questions_with_llm(
    topic: str,
    context_text: str,
    mcq_count: int,
    written_count: int,
    mcq_marks: float,
    written_marks: float,
    difficulty: str,
    lang: str = "hi",
) -> Tuple[List[Dict[str, Any]], bool]:
    # ALWAYS generate questions natively in BOTH English and BPSC/Bihar Police style Hindi
    # so users never need to translate or ask for bilingual format manually.
    bilingual = True
    is_hi = (lang or "hi").lower().startswith("hi")

    if bilingual:
        lang_directive = (
            "Write EVERY question, MCQ option, correct answer, model answer, and grading point BILINGUALLY in BOTH English AND formal BPSC / Bihar Police textbook Hindi (Devanagari script).\n"
            "Follow this EXACT format:\n"
            "- question_text: 'English question line?\\nहिंदी प्रश्न लाइन?'\n"
            "- Each MCQ option: 'English Option / हिंदी विकल्प' (example: 'Articles 20 and 21 / अनुच्छेद 20 और 21', 'West Champaran / पश्चिम चंपारण', 'Carbon dioxide / कार्बन डाइऑक्साइड', '52 km / 52 किमी', '7 districts / 7 जिले')\n"
            "- correct_answer: MUST match the exact text of one of the options string-for-string (example: 'Articles 20 and 21 / अनुच्छेद 20 और 21').\n"
            "- Written correct_answer: English points followed by newline and crisp Hindi points."
        )
    elif is_hi:
        lang_directive = (
            "Write ALL questions, MCQ options, correct answers, model answers, and grading points in FORMAL, TEXTBOOK-GRADE HINDI (Devanagari script) matching the exact style of BPSC / Bihar Police exam papers.\n"
            "Follow these exact style examples:\n"
            "- Question: 'बिहार राज्य का कुल भौगोलिक क्षेत्रफल है।'\n"
            "- Question: 'निम्नलिखित भू-आकृतियों में से किसके द्वारा बिहार राज्य का उत्तर-पश्चिमी भाग घिरा है?'\n"
            "- Question: 'निम्नलिखित में से कौन-सा जोड़ा बिहार के दक्षिण गंगा क्षेत्र से मेल नहीं खाता है?'\n"
            "- Question: 'बिहार के कितने जिले नेपाल के साथ अंतर्राष्ट्रीय स्थलीय सीमा साझा करते हैं?'\n"
            "- Options: '94163 वर्ग किमी.', 'सोमेश्वर पहाड़ी श्रेणी', 'पटना-मुंगेर', 'पश्चिम चंपारण', 'अनुच्छेद 356', 'उपर्युक्त में से कोई नहीं'.\n"
            "Do NOT write greetings or unnecessary English words inside Hindi questions/options. Make MCQs crisp and exam-authentic."
        )
    else:
        lang_directive = (
            "Write ALL questions, MCQ options, correct answers, model answers, and grading points in clear, formal competitive-exam ENGLISH (matching BPSC / Bihar Police / SSC exam standard)."
        )

    now_ist = _now_ist()
    date_line = now_ist.strftime("%d %B %Y (%A)")
    prompt = f"""Generate an exam question paper in STRICT JSON format ONLY (no markdown prose).
Today's Date: {date_line}
Language Requirement: {lang_directive}
Topic: {topic or 'Based on provided study material'}
Difficulty: {difficulty}
Number of MCQ questions: {mcq_count} (each worth {mcq_marks} marks)
Number of Written questions: {written_count} (each worth {written_marks} marks)

IMPORTANT:
- If Reference Material contains live recent news headlines, base ALL current-affairs questions STRICTLY on those real headlines and dates.
- Do NOT generate placeholder questions like 'Core concept A'. Every question MUST be real, accurate, and exam-worthy.
- Keep 'correct_answer' EXACTLY identical to one element of 'options' for every MCQ.

Reference Material:
{context_text[:10000] if context_text else 'Use accurate standard academic/exam knowledge for the topic.'}

Return a JSON array of objects using this exact schema:
[
  {{
    "type": "mcq",
    "question_text": "...",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct_answer": "Exact text matching one of the options",
    "grading_rubric": "",
    "marks": {mcq_marks}
  }},
  {{
    "type": "written",
    "question_text": "...",
    "options": [],
    "correct_answer": "Model answer key points",
    "grading_rubric": "Key concepts expected for full marks",
    "marks": {written_marks}
  }}
]
"""
    raw_text, _ = call_gemini_text(
        prompt,
        system_instruction="You are an expert BPSC / Bihar Police exam paper setter. Output strictly a valid JSON array only.",
        json_mode=True,
        timeout_seconds=50.0,
    )
    parsed = _extract_json_block(raw_text or "")
    if isinstance(parsed, list) and parsed:
        cleaned: List[Dict[str, Any]] = []
        for item in parsed:
            if not isinstance(item, dict):
                continue
            qtype = item.get("type", "mcq").lower()
            if qtype not in ("mcq", "written"):
                continue
            opts = item.get("options") if qtype == "mcq" else None
            if qtype == "mcq" and (not isinstance(opts, list) or len(opts) < 2):
                opts = ["Option A", "Option B", "Option C", "Option D"]
            cleaned.append(
                {
                    "type": qtype,
                    "question_text": str(item.get("question_text", "")).strip(),
                    "options": [str(o) for o in opts] if opts else None,
                    "correct_answer": str(item.get("correct_answer", "")).strip(),
                    "grading_rubric": str(item.get("grading_rubric", "")).strip(),
                    "marks": float(item.get("marks", mcq_marks if qtype == "mcq" else written_marks)),
                }
            )
        if cleaned:
            return cleaned, True

    fallback: List[Dict[str, Any]] = []
    label = topic.strip() or ("चयनित विषय" if is_hi else "the selected topic")
    for i in range(1, mcq_count + 1):
        if is_hi:
            fallback.append(
                {
                    "type": "mcq",
                    "question_text": f"[ड्राफ्ट प्रश्न {i}] {label} के संदर्भ में निम्नलिखित में से कौन-सा कथन सही है?",
                    "options": [
                        f"{label} से संबंधित सही तथ्य A",
                        "असंबंधित विकल्प B",
                        "आंशिक विकल्प C",
                        "उपर्युक्त में से कोई नहीं",
                    ],
                    "correct_answer": f"{label} से संबंधित सही तथ्य A",
                    "grading_rubric": "",
                    "marks": float(mcq_marks),
                }
            )
        else:
            fallback.append(
                {
                    "type": "mcq",
                    "question_text": f"[Draft MCQ {i}] Which statement is most accurate regarding {label}?",
                    "options": [
                        f"Core concept A of {label}",
                        "Unrelated statement B",
                        "Partial statement C",
                        "None of the above",
                    ],
                    "correct_answer": f"Core concept A of {label}",
                    "grading_rubric": "",
                    "marks": float(mcq_marks),
                }
            )
    for i in range(1, written_count + 1):
        if is_hi:
            fallback.append(
                {
                    "type": "written",
                    "question_text": f"[ड्राफ्ट लिखित प्रश्न {i}] {label} के प्रमुख सिद्धांत को उपयुक्त उदाहरण सहित स्पष्ट कीजिए।",
                    "options": None,
                    "correct_answer": f"{label} की स्पष्ट परिभाषा, मुख्य बिंदु और एक उदाहरण।",
                    "grading_rubric": "परिभाषा (40%), व्याख्या (40%), उदाहरण (20%)।",
                    "marks": float(written_marks),
                }
            )
        else:
            fallback.append(
                {
                    "type": "written",
                    "question_text": f"[Draft Written {i}] Explain an important point about {label} with an example.",
                    "options": None,
                    "correct_answer": f"A clear definition of {label}, key points, and a simple example.",
                    "grading_rubric": "Definition (40%), explanation (40%), example (20%).",
                    "marks": float(written_marks),
                }
            )
    return fallback, False


def grade_written_answer(
    question_text: str,
    model_answer: str,
    rubric: str,
    user_answer: str,
    max_marks: float,
) -> Tuple[float, str]:
    if not (user_answer or "").strip():
        return 0.0, "No answer submitted."

    prompt = f"""Grade this student written answer strictly in JSON format.
Question: {question_text}
Model Answer: {model_answer}
Key Points: {rubric}
Maximum Marks: {max_marks}
Student Answer: {user_answer}

Return ONLY a JSON object:
{{"awarded_marks": <number between 0 and {max_marks}>, "feedback": "<concise 1-2 sentence simple feedback>"}}
"""
    raw_text, _ = call_gemini_text(
        prompt,
        system_instruction="You are a fair teacher grading an exam answer. Output strictly valid JSON only.",
    )
    parsed = _extract_json_block(raw_text or "")
    if isinstance(parsed, dict) and "awarded_marks" in parsed:
        try:
            score = float(parsed["awarded_marks"])
            score = max(0.0, min(float(max_marks), round(score, 2)))
            feedback = str(parsed.get("feedback", "")).strip() or "Checked."
            return score, feedback
        except Exception:
            pass

    ref_tokens = set(re.findall(r"[a-zA-Z0-9]{3,}", f"{model_answer} {rubric}".lower()))
    ans_tokens = set(re.findall(r"[a-zA-Z0-9]{3,}", user_answer.lower()))
    stop_words = {"the", "and", "for", "with", "that", "this", "from", "are", "was", "have", "has", "not", "but", "into", "about"}
    ref_tokens -= stop_words
    if not ref_tokens:
        ratio = 0.5 if len(user_answer.strip()) >= 20 else 0.2
    else:
        overlap = len(ref_tokens & ans_tokens) / float(len(ref_tokens))
        length_bonus = min(0.2, len(user_answer.split()) / 150.0)
        ratio = min(1.0, overlap + length_bonus)
    score = round(max_marks * ratio, 2)
    return score, "Checked based on key points covered. Teacher can review and update marks."


def explain_answer_with_web(
    question_text: str,
    correct_answer: str,
    user_answer: str = "",
    lang: str = "both",
) -> Tuple[str, List[Dict[str, str]]]:
    """
    Searches the web for factual context and produces a crisp BPSC / Bihar Police textbook-style
    BILINGUAL explanation (BOTH English AND Hindi in one clean block), with real reference links.
    """
    search_query = f"{question_text} {correct_answer}".strip()
    sources = web_search(search_query, max_results=4)

    if len(sources) < 2:
        extra = web_search(question_text, max_results=3)
        seen = {s.get("url") for s in sources}
        for it in extra:
            if it.get("url") not in seen:
                sources.append(it)
                seen.add(it.get("url"))

    context_lines = []
    for idx, src in enumerate(sources[:4], 1):
        context_lines.append(
            f"[WEB-{idx}] {src.get('title', '')} ({src.get('url', '')}): {src.get('snippet', '')}"
        )

    system_prompt = (
        "You are a BPSC / Bihar Police exam textbook writer. "
        "Write the explanation in BOTH English AND formal textbook Hindi (Devanagari script) using this EXACT format — NO greetings like 'Welcome' or 'नमस्ते':\n\n"
        "English:\n"
        "<3-4 crisp factual textbook sentences explaining why the answer is right, key dates/articles/facts, and one quick contrast/related fact.>\n\n"
        "हिंदी:\n"
        "<3-4 सटीक, किताब जैसी हिंदी (देवनागरी) पंक्तियाँ जो बताएं कि सही उत्तर क्यों सही है, मुख्य तथ्य/तिथि/अनुच्छेद और एक संबंधित तथ्य।>\n\n"
        "Mention the source name briefly in brackets at the very end if web results are provided."
    )
    user_prompt = (
        f"Question: {question_text}\n"
        f"Correct Answer: {correct_answer}\n"
        f"Student Answer: {user_answer or 'Not answered'}\n\n"
        f"Web Search Context:\n{chr(10).join(context_lines) if context_lines else 'No extra snippet found — use accurate standard knowledge.'}\n\n"
        "Write the concise bilingual textbook explanation now."
    )

    llm_text, _ = call_gemini_text(user_prompt, system_instruction=system_prompt)
    if llm_text:
        return llm_text.strip(), sources[:4]

    parts = [
        f"English:\nCorrect Answer: {correct_answer}. Open the Google Search link below for full details.",
        f"\nहिंदी:\nसही उत्तर: {correct_answer}। पूरी जानकारी के लिए नीचे Google Search लिंक खोलें।",
    ]
    return "\n".join(parts), sources[:4]


def translate_texts_batch(texts: List[str], target_lang: str = "hi") -> List[str]:
    """
    Translates a list of strings in one single Gemini call into Bihar Police / BPSC exam-grade Hindi
    (Devanagari) or clear formal English. Preserves array order & length.
    """
    if not texts:
        return []
    is_hi = (target_lang or "hi").lower().startswith("hi")
    target_label = (
        "FORMAL, EXAM-GRADE HINDI (Devanagari script, हिंदी) matching the exact style of Bihar Police / BPSC / SSC competitive exams. "
        "Examples:\n"
        "- 'Article 356' -> 'अनुच्छेद 356'\n"
        "- 'Articles 20 and 21' -> 'अनुच्छेद 20 और 21'\n"
        "- 'West Champaran' -> 'पश्चिम चंपारण'\n"
        "- 'Carbon dioxide' -> 'कार्बन डाइऑक्साइड'\n"
        "- '52 km' -> '52 किमी'\n"
        "- '7 districts' -> '7 जिले'\n"
        "- '1912' -> '1912 में' (only inside year-answer options) or '1912'\n"
        "- 'Correct answer!' -> 'सही उत्तर!'\n"
        "- 'Incorrect. Correct answer: Article 356' -> 'गलत। सही उत्तर: अनुच्छेद 356'\n"
        "Every English question/sentence MUST be translated into natural pure Devanagari Hindi (do not leave it in English)."
        if is_hi
        else "clear, formal competitive-exam ENGLISH (matching Bihar Police / BPSC / SSC exam standard). Every Hindi question/sentence MUST be translated into natural English."
    )

    prompt = (
        f"Translate every item in the following JSON array into {target_label}\n"
        "Keep numbers, years, dates, and proper names accurate. "
        "Return STRICTLY a valid JSON array of strings with the EXACT SAME LENGTH and order as input, nothing else.\n\n"
        f"{json.dumps(texts, ensure_ascii=False)}"
    )
    raw, _ = call_gemini_text(
        prompt,
        system_instruction="You are an expert Bihar Police / BPSC bilingual exam paper translator. Output strictly a valid JSON array of strings only.",
    )
    parsed = _extract_json_block(raw or "")
    if isinstance(parsed, list) and len(parsed) == len(texts):
        return [str(x).strip() for x in parsed]
    return list(texts)
