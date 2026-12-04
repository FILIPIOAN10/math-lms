from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All configuration comes from environment variables (or `.env` locally)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Which models answer: "gemini" (Google Cloud, like the backend's AI features) or "openai". Changing it means new
    # embeddings too: run `tutor.ingest` again, and measure `max_distance` again, it was set for one embedding model.
    llm_provider: Literal["gemini", "openai"] = "gemini"

    # Optional here so the database-only commands run without a key; the LLM factory
    # will require it when it is actually used.
    openai_api_key: SecretStr | None = None
    gemini_project: str | None = None
    gemini_location: str = "global"
    # The JSON key of the service account (the same one as the backend's GEMINI_CREDENTIALS_FILE), kept outside the repo.
    gemini_credentials_file: str | None = None

    # The HTTP service (`tutor.api`): the shared secret the backend sends in X-Tutor-Token. Without it the service
    # answers 503 to every help request, so a container started without configuration is never an open model proxy.
    service_token: SecretStr | None = None

    # With LLM_PROVIDER=openai set these too: CHAT_MODEL=gpt-6-luna, EMBEDDING_MODEL=text-embedding-3-small.
    chat_model: str = "gemini-3.8-flash"
    # Reading a page (build_chapter, the PDF/photo transcription) can use another model than the answers students get:
    # empty = the chat model. Gemini only; a heavier model costs more per page, the price estimate stays the chat one.
    transcribe_model: str | None = None
    embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 1536  # the size of the tutor_chunks.embedding column

    openai_base_url: str = "https://api.openai.com/v1"
    reasoning_effort: str = "low"
    # None = the model's own default: reasoning models reject `temperature`, so stability comes from low reasoning
    # effort and a strict output schema. Set it only for a model that accepts it.
    chat_temperature: float | None = None
    help_max_output_tokens: int = 3_000
    # The student's explanation box: two or three sentences, plus whatever the model spends thinking first.
    explain_max_output_tokens: int = 1_500
    # The teacher's "Propune din lecții" draft: as short, but a geometry question with a figure the model cannot see
    # spent the whole 1 500 thinking and the JSON came back cut (2026-11-23), so it gets the help chain's budget.
    mistake_max_output_tokens: int = 3_000
    # Naming the rules an exercise needs before the search (one short line, plus the model's thinking).
    rules_max_output_tokens: int = 1_000

    # Help chain: how many textbook passages go into the prompt, and the nearest-passage distance above which the
    # question is declared "not in the book". 0.48 sits in the gap between the farthest covered question (0.4646) and
    # the second-nearest uncovered one (0.5057); the one uncovered question closer than that (0.4048) is stopped by the
    # model's own `covered` flag (eval/help-report.md). Do not round the measured boundary down: 0.46 refused a covered one.
    # Measured with text-embedding-3-small: another embedding model has other distances, so measure it again after a switch.
    # 8, not 4, since whole textbooks are in the store (tutor.manual): with the grade-5 book, the rule an exercise needs
    # was often the 5th or 6th passage; drafts for the demo test went 21/36 with 4 passages, 32/36 with 8 (2026-11-23).
    retrieval_k: int = 8
    max_distance: float = 0.48

    # Conversation: how many of the last messages (student + tutor) are kept, and how long a message can be and still
    # be treated as a possible follow-up that needs the history to make sense (a longer one is an exercise of its own).
    history_messages: int = 6
    condense_max_chars: int = 200
    image_detail: str = "high"
    # USD per million tokens, only for the cost estimate printed by the tools (same as backend application.yml).
    price_in_per_million: float = 0.10
    price_out_per_million: float = 0.50

    # „Teme recapitulative" (/solve, /similar-exercises): the strong model that solves and writes exercises (thinking
    # HIGH), and the cheaper one that stands in when it answers empty (a preview model does, under load). Gemini only.
    # The budgets hold the thinking too: a long geometry solution needs them. One call can take minutes.
    solve_model: str = "gemini-3.1-pro-preview"
    solve_fallback_model: str = "gemini-3.8-flash"
    # Tries per solution: the strong model first, then the stand-in when the strong one gave nothing. Each try is paid
    # for, and every exercise is solved twice - 2 + 3 means up to 10 calls per exercise. SOLVE_STRONG_ATTEMPTS=1 halves
    # the strong model's share; compare on ~20 exercises before keeping it.
    solve_strong_attempts: int = 2
    solve_fallback_attempts: int = 3
    solve_max_output_tokens: int = 24_000
    generate_max_output_tokens: int = 32_000
    solve_timeout_seconds: int = 240
    # USD per million tokens for the strong model, only for the cost estimate; its thinking is billed as output.
    # An estimate (the pilot's 25-35 USD came from these): the Billing page has the real figure.
    solve_price_in_per_million: float = 2.0
    solve_price_out_per_million: float = 12.0
    # /recap: how many lesson passages, at most, for all the exercises of one pack together, and the output budget (it
    # holds the thinking too: 3 000 cut a pyramid recap mid-JSON).
    recap_max_passages: int = 10
    recap_max_output_tokens: int = 8_000

    # Where the backend keeps the photos uploaded on the chapter pages (its EN_CHAPTER_IMAGES_DIR).
    en_chapter_images_dir: str = "../backend/uploads/en-chapters"

    # The LMS database (docker-compose.yml: Postgres + pgvector on host port 5433).
    database_url: str = "postgresql+psycopg://mathlms:mathlms_dev_password@localhost:5433/mathlms"

    @property
    def psycopg_dsn(self) -> str:
        """Plain libpq DSN, for code that talks to psycopg directly (no SQLAlchemy driver suffix)."""
        return self.database_url.replace("postgresql+psycopg://", "postgresql://", 1)


@lru_cache
def get_settings() -> Settings:
    return Settings()
