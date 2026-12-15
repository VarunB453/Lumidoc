"""Retrieval helpers: vector search, dedupe, context/history formatting,
and inline-timestamp regex extraction.

Pure functions / small helpers — keep this module side-effect free so
unit tests can import without spinning up the LLM.
"""
from __future__ import annotations

import re
import time
from typing import Any

from app.core.logging import get_logger
from app.models.document_chunk import DocumentChunkModel
from app.services.embedding_service import embedding_service
from app.services.vector_store import vector_store

TOP_K_DEFAULT = 8
HISTORY_TURNS_DEFAULT = 10
RRF_K = 60

_TIMESTAMP_RE = re.compile(r"\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\b")
_FOLLOW_UP_RE = re.compile(
    r"^\s*(?:and\b|also\b|what about\b|how about\b|why\b|when\b|where\b|"
    r"who\b|which\b|it\b|they\b|them\b|this\b|that\b|these\b|those\b)",
    re.IGNORECASE,
)
logger = get_logger("retrieval")


async def retrieve(
    user_id: str,
    file_ids: list[str],
    question: str,
    *,
    top_k: int = TOP_K_DEFAULT,
    previous_question: str | None = None,
) -> list[dict[str, Any]]:
    """Fuse semantic and MongoDB full-text rankings using reciprocal rank fusion."""
    if not file_ids:
        return []

    query = question
    if previous_question and _FOLLOW_UP_RE.search(question):
        query = f"{previous_question[-500:]}\n{question}"

    started_at = time.perf_counter()
    qvec = await embedding_service.embed_query(query)
    semantic_hits, lexical_hits = await _retrieve_candidates(
        user_id, file_ids, query, qvec, top_k
    )

    ranked: dict[tuple[str, str], dict[str, Any]] = {}
    for candidate_list in (semantic_hits, lexical_hits):
        seen_in_list: set[tuple[str, str]] = set()
        for rank, hit in enumerate(candidate_list, 1):
            key = (str(hit.get("file_id", "")), str(hit.get("chunk_id", "")))
            if not all(key) or key in seen_in_list:
                continue
            seen_in_list.add(key)
            existing = ranked.setdefault(key, dict(hit))
            existing["hybrid_score"] = existing.get("hybrid_score", 0.0) + 1 / (
                RRF_K + rank
            )

    seen: set[str] = set()
    unique = []
    for hit in sorted(
        ranked.values(), key=lambda item: item.get("hybrid_score", 0.0), reverse=True
    ):
        sig = re.sub(r"\W+", " ", hit.get("text", "").casefold()).strip()
        if sig in seen:
            continue
        seen.add(sig)
        unique.append(hit)
        if len(unique) == top_k:
            break
    logger.info(
        "retrieval_completed",
        user_id=user_id,
        file_count=len(file_ids),
        semantic_candidates=len(semantic_hits),
        lexical_candidates=len(lexical_hits),
        selected_count=len(unique),
        duration_ms=round((time.perf_counter() - started_at) * 1000, 2),
    )
    return unique[:top_k]


async def _retrieve_candidates(
    user_id: str,
    file_ids: list[str],
    query: str,
    query_vector: list[float],
    top_k: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    import asyncio

    return await asyncio.gather(
        vector_store.search(user_id, file_ids, query_vector, top_k=top_k * 3),
        DocumentChunkModel.search(user_id, file_ids, query, limit=top_k * 3),
    )


def format_context(chunks: list[dict[str, Any]]) -> str:
    if not chunks:
        return "(no relevant context found in user's documents)"
    parts: list[str] = []
    for i, c in enumerate(chunks, 1):
        loc_bits: list[str] = []
        if c.get("page") is not None:
            loc_bits.append(f"page {c['page']}")
        if c.get("section"):
            loc_bits.append(f"section: {c['section']}")
        if c.get("start_time") is not None and c.get("end_time") is not None:
            loc_bits.append(f"{c['start_time']:.1f}s–{c['end_time']:.1f}s")
        loc = f" ({', '.join(loc_bits)})" if loc_bits else ""
        parts.append(f"[chunk {i}{loc}]\n{c.get('text','').strip()}")
    return "\n\n".join(parts)


def format_history(history: list[dict[str, Any]]) -> str:
    if not history:
        return "(no prior messages)"
    return "\n".join(
        f"{m.get('role', 'user').upper()}: {m.get('content', '')}" for m in history
    )


def extract_timestamp_refs(text: str) -> list[dict[str, Any]]:
    """Extract candidate time references for later source-chunk validation."""
    refs: list[dict[str, Any]] = []
    for match in _TIMESTAMP_RE.finditer(text):
        h, m, s = match.groups()
        seconds = int(h) * 3600 + int(m) * 60 + int(s) if s is not None else int(h) * 60 + int(m)
        refs.append({"raw": match.group(0), "seconds": float(seconds)})
    return refs


def chunks_to_meta(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Compact per-chunk metadata for client/citation rendering."""
    return [
        {
            "file_id": c.get("file_id", ""),
            "chunk_id": c.get("chunk_id", ""),
            "text": c.get("text", "")[:600],
            "score": c.get("score", 0.0),
            "start_time": c.get("start_time"),
            "end_time": c.get("end_time"),
            "page": c.get("page"),
            "section": c.get("section"),
            "content_type": c.get("content_type"),
            "chunk_index": c.get("chunk_index"),
            "hybrid_score": c.get("hybrid_score", 0.0),
        }
        for c in chunks
    ]


def refs_to_meta(
    timestamp_refs: list[dict[str, Any]],
    file_ids: list[str],
    chunks: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Link inline timestamps to retrieved media chunks covering those times."""
    allowed_file_ids = set(file_ids)
    refs: list[dict[str, Any]] = []
    for ref in timestamp_refs:
        seconds = ref["seconds"]
        matching_chunks = [
            chunk
            for chunk in chunks
            if chunk.get("file_id") in allowed_file_ids
            and chunk.get("start_time") is not None
            and chunk.get("end_time") is not None
            and chunk["start_time"] <= seconds <= chunk["end_time"]
        ]
        if not matching_chunks:
            continue
        source_chunk = max(
            matching_chunks, key=lambda chunk: chunk.get("score") or 0.0
        )
        file_id = source_chunk["file_id"]
        refs.append(
            {
                "file_id": file_id,
                "start_time": seconds,
                "end_time": seconds,
                "topic": None,
            }
        )
    return refs
