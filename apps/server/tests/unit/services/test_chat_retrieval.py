"""Unit tests for the pure helpers in app.services.chat.retrieval."""
from __future__ import annotations

import pytest

from app.services.chat import retrieval


@pytest.mark.asyncio
async def test_retrieve_fuses_semantic_and_keyword_results(monkeypatch):
    async def embed_query(_query):
        return [0.1]

    async def semantic_search(_user_id, _file_ids, _vector, top_k):
        assert top_k == 6
        return [
            {"file_id": "f1", "chunk_id": "semantic", "text": "semantic result", "score": 0.9},
            {"file_id": "f1", "chunk_id": "shared", "text": "shared result", "score": 0.8},
        ]

    async def keyword_search(_user_id, _file_ids, _query, limit):
        assert limit == 6
        return [
            {"file_id": "f1", "chunk_id": "keyword", "text": "keyword result"},
            {"file_id": "f1", "chunk_id": "shared", "text": "shared result"},
        ]

    monkeypatch.setattr(retrieval.embedding_service, "embed_query", embed_query)
    monkeypatch.setattr(retrieval.vector_store, "search", semantic_search)
    monkeypatch.setattr(
        retrieval.DocumentChunkModel, "search", staticmethod(keyword_search)
    )

    hits = await retrieval.retrieve("u1", ["f1"], "specific question", top_k=2)

    assert [hit["chunk_id"] for hit in hits] == ["shared", "semantic"]
    assert hits[0]["hybrid_score"] > hits[1]["hybrid_score"]


@pytest.mark.asyncio
async def test_retrieve_uses_prior_question_for_follow_up(monkeypatch):
    embedded_queries = []

    async def embed_query(query):
        embedded_queries.append(query)
        return [0.1]

    async def no_semantic_hits(*_args, **_kwargs):
        return []

    async def no_keyword_hits(*_args, **_kwargs):
        return []

    monkeypatch.setattr(retrieval.embedding_service, "embed_query", embed_query)
    monkeypatch.setattr(retrieval.vector_store, "search", no_semantic_hits)
    monkeypatch.setattr(
        retrieval.DocumentChunkModel, "search", staticmethod(no_keyword_hits)
    )

    await retrieval.retrieve(
        "u1",
        ["f1"],
        "And how does that compare?",
        previous_question="What is the annual revenue?",
    )

    assert embedded_queries == [
        "What is the annual revenue?\nAnd how does that compare?"
    ]


def test_extract_timestamp_refs_mm_ss_and_hh_mm_ss():
    refs = retrieval.extract_timestamp_refs("See at 02:30 and 01:15:45.")
    seconds = {r["seconds"] for r in refs}
    assert 150.0 in seconds  # 02:30
    assert 4545.0 in seconds  # 01:15:45


def test_extract_timestamp_refs_none():
    assert retrieval.extract_timestamp_refs("plain text without time") == []


def test_format_context_empty():
    assert "no relevant context" in retrieval.format_context([])


def test_format_context_includes_page_and_time():
    chunks = [
        {"text": "alpha", "page": 3},
        {"text": "beta", "start_time": 1.0, "end_time": 2.5},
    ]
    out = retrieval.format_context(chunks)
    assert "page 3" in out
    assert "1.0s" in out and "2.5s" in out
    assert "alpha" in out and "beta" in out


def test_format_history_empty():
    assert retrieval.format_history([]) == "(no prior messages)"


def test_format_history_renders_roles_uppercased():
    out = retrieval.format_history(
        [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "yo"}]
    )
    assert "USER: hi" in out
    assert "ASSISTANT: yo" in out


def test_chunks_to_meta_truncates_text():
    chunks = [{"file_id": "f", "chunk_id": "c", "text": "x" * 1000, "score": 0.9}]
    meta = retrieval.chunks_to_meta(chunks)
    assert len(meta[0]["text"]) == 600
    assert meta[0]["score"] == 0.9


def test_refs_to_meta_uses_matching_source_chunk():
    refs = [{"seconds": 12.0}, {"seconds": 30.0}, {"seconds": 90.0}]
    chunks = [
        {"file_id": "fileA", "start_time": 10.0, "end_time": 20.0, "score": 0.8},
        {"file_id": "fileB", "start_time": 25.0, "end_time": 35.0, "score": 0.9},
    ]
    meta = retrieval.refs_to_meta(refs, ["fileA", "fileB"], chunks)
    assert [item["file_id"] for item in meta] == ["fileA", "fileB"]
    assert len(meta) == 2
    assert meta[0]["start_time"] == 12.0
    assert meta[0]["topic"] is None


def test_refs_to_meta_drops_timestamps_outside_source_chunks():
    meta = retrieval.refs_to_meta([{"seconds": 5.0}], ["fileA", "fileB"], [])
    assert meta == []


def test_refs_to_meta_drops_timestamps_outside_single_source_chunk():
    meta = retrieval.refs_to_meta([{"seconds": 5.0}], ["fileA"], [])
    assert meta == []


def test_refs_to_meta_empty_file_ids():
    meta = retrieval.refs_to_meta([{"seconds": 5.0}], [], [])
    assert meta == []
