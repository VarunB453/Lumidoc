"""Unit tests for ChatService (with fake LLM + retrieval)."""
from __future__ import annotations

import asyncio

import pytest

from app.core.exceptions import (
    ExternalServiceError,
    GatewayTimeoutError,
    NotFoundError,
)
from app.models.file import FileModel
from app.services.chat_service import ChatService, chat_service
from app.services.vector_store import vector_store

_answer = ChatService.answer
_stream_answer = ChatService.stream_answer


@pytest.mark.asyncio
async def test_create_conversation_validates_file_ownership():
    with pytest.raises(NotFoundError):
        await chat_service.create_conversation("u1", "title", ["nonexistent-file"])


@pytest.mark.asyncio
async def test_create_conversation_success():
    doc = FileModel.doc("u1", "x.pdf", "x.pdf", "pdf", "k", 10)
    fid = await FileModel.insert(doc)
    conv = await chat_service.create_conversation("u1", "My chat", [fid])
    assert conv["title"] == "My chat"
    assert conv["file_ids"] == [fid]


@pytest.mark.asyncio
async def test_list_conversations():
    doc = FileModel.doc("u_list", "x.pdf", "x.pdf", "pdf", "k", 10)
    fid = await FileModel.insert(doc)
    await chat_service.create_conversation("u_list", "C1", [fid])
    await chat_service.create_conversation("u_list", "C2", [fid])
    convs = await chat_service.list_conversations("u_list")
    titles = {c["title"] for c in convs}
    assert {"C1", "C2"}.issubset(titles)


@pytest.mark.asyncio
async def test_get_conversation_not_found():
    with pytest.raises(NotFoundError):
        await chat_service.get_conversation("507f1f77bcf86cd799439011", "u1")


@pytest.mark.asyncio
async def test_answer_and_history():
    doc = FileModel.doc("u_ans", "x.pdf", "x.pdf", "pdf", "k", 10)
    fid = await FileModel.insert(doc)
    await vector_store.upsert(
        "u_ans", fid, [[0.1] * 768], ["context text"], [{"page": 1}]
    )
    conv = await chat_service.create_conversation("u_ans", "C", [fid])
    ai_msg, meta = await chat_service.answer(conv["id"], "u_ans", "What is this?")
    assert ai_msg["role"] == "assistant"
    assert ai_msg["content"]
    assert meta["user_message_id"]
    msgs = await chat_service.list_messages(conv["id"], "u_ans")
    assert len(msgs) == 2


@pytest.mark.asyncio
async def test_answer_no_conversation():
    with pytest.raises(NotFoundError):
        await chat_service.answer("507f1f77bcf86cd799439011", "u1", "q?")


@pytest.mark.asyncio
async def test_answer_timeout_raises_gateway_timeout(monkeypatch):
    async def timed_out_completion(_messages):
        raise TimeoutError

    monkeypatch.setattr(
        "app.services.chat.service.create_chat_completion", timed_out_completion
    )
    conv = await chat_service.create_conversation("u_answer_timeout", "C", [])

    with pytest.raises(GatewayTimeoutError):
        await _answer(chat_service, conv["id"], "u_answer_timeout", "Hello?")

    messages = await chat_service.list_messages(conv["id"], "u_answer_timeout")
    assert [message["role"] for message in messages] == ["user"]
    updated_conv = await chat_service.get_conversation(conv["id"], "u_answer_timeout")
    assert updated_conv["message_count"] == 1


@pytest.mark.asyncio
async def test_answer_upstream_failure_raises_external_service_error(monkeypatch):
    async def failing_completion(_messages):
        raise RuntimeError("sensitive upstream diagnostic")

    monkeypatch.setattr(
        "app.services.chat.service.create_chat_completion", failing_completion
    )
    conv = await chat_service.create_conversation("u_answer_failed", "C", [])

    with pytest.raises(ExternalServiceError) as error:
        await _answer(chat_service, conv["id"], "u_answer_failed", "Hello?")

    assert error.value.message == "Unable to complete the chat response."
    messages = await chat_service.list_messages(conv["id"], "u_answer_failed")
    assert [message["role"] for message in messages] == ["user"]
    updated_conv = await chat_service.get_conversation(conv["id"], "u_answer_failed")
    assert updated_conv["message_count"] == 1


@pytest.mark.asyncio
async def test_stream_answer_yields_events():
    doc = FileModel.doc("u_str", "x.pdf", "x.pdf", "pdf", "k", 10)
    fid = await FileModel.insert(doc)
    await vector_store.upsert(
        "u_str", fid, [[0.1] * 768], ["ctx"], [{"page": 1}]
    )
    conv = await chat_service.create_conversation("u_str", "C", [fid])

    events = []
    async for ev in chat_service.stream_answer(conv["id"], "u_str", "Hello?"):
        events.append(ev["event"])
    assert "user_message" in events
    assert "done" in events
    assert "token" in events


@pytest.mark.asyncio
async def test_stream_answer_missing_conv():
    with pytest.raises(NotFoundError):
        async for _ in chat_service.stream_answer("507f1f77bcf86cd799439011", "u1", "q?"):
            break


@pytest.mark.asyncio
async def test_stream_answer_hides_upstream_error(monkeypatch):
    async def failing_stream(_messages):
        yield ""
        raise RuntimeError("sensitive upstream diagnostic")

    monkeypatch.setattr(
        "app.services.chat.service.stream_chat_completion", failing_stream
    )
    conv = await chat_service.create_conversation("u_stream_error", "C", [])

    events = [
        event
        async for event in _stream_answer(
            chat_service,
            conv["id"], "u_stream_error", "Hello?"
        )
    ]

    error = next(event for event in events if event["event"] == "error")
    assert error["data"]["message"] == "Unable to complete the chat response."
    assert "sensitive upstream diagnostic" not in error["data"]["message"]
    messages = await chat_service.list_messages(conv["id"], "u_stream_error")
    assert [message["role"] for message in messages] == ["user", "assistant"]
    assert messages[-1]["content"] == (
        "(LLM error: Unable to complete the chat response.)"
    )
    updated_conv = await chat_service.get_conversation(conv["id"], "u_stream_error")
    assert updated_conv["message_count"] == 2


@pytest.mark.asyncio
async def test_stream_answer_persists_partial_response_on_failure(monkeypatch):
    async def failing_stream(_messages):
        yield "partial response"
        raise RuntimeError("sensitive upstream diagnostic")

    monkeypatch.setattr(
        "app.services.chat.service.stream_chat_completion", failing_stream
    )
    conv = await chat_service.create_conversation("u_stream_partial", "C", [])

    events = [
        event
        async for event in _stream_answer(
            chat_service,
            conv["id"], "u_stream_partial", "Hello?"
        )
    ]

    assert any(event["event"] == "error" for event in events)
    messages = await chat_service.list_messages(conv["id"], "u_stream_partial")
    assert [message["role"] for message in messages] == ["user", "assistant"]
    assert messages[-1]["content"] == "partial response"
    updated_conv = await chat_service.get_conversation(
        conv["id"], "u_stream_partial"
    )
    assert updated_conv["message_count"] == 2


@pytest.mark.asyncio
async def test_stream_timeout_persists_partial_response_and_message_count(monkeypatch):
    async def timed_out_stream(_messages):
        yield "partial response"
        await asyncio.Event().wait()

    monkeypatch.setattr(
        "app.services.chat.service.stream_chat_completion", timed_out_stream
    )
    monkeypatch.setattr(
        "app.services.chat.service.settings.LLM_GENERATION_TIMEOUT_SECONDS", 0.01
    )
    conv = await chat_service.create_conversation("u_stream_timeout", "C", [])

    events = [
        event
        async for event in _stream_answer(
            chat_service,
            conv["id"], "u_stream_timeout", "Hello?"
        )
    ]

    error = next(event for event in events if event["event"] == "error")
    assert error["data"]["message"] == "LLM response timed out"
    assert any(
        event["event"] == "token" and event["data"]["text"] == "partial response"
        for event in events
    )
    messages = await chat_service.list_messages(conv["id"], "u_stream_timeout")
    assert [message["role"] for message in messages] == ["user", "assistant"]
    assert messages[-1]["content"] == "partial response"
    updated_conv = await chat_service.get_conversation(
        conv["id"], "u_stream_timeout"
    )
    assert updated_conv["message_count"] == 2


@pytest.mark.asyncio
async def test_stream_retry_reuses_persisted_user_message(monkeypatch):
    stream_calls = 0

    async def successful_stream(_messages):
        nonlocal stream_calls
        stream_calls += 1
        if stream_calls == 1:
            raise RuntimeError("initial response failed")
        yield "answer"

    monkeypatch.setattr(
        "app.services.chat.service.stream_chat_completion", successful_stream
    )
    conv = await chat_service.create_conversation("u_stream_retry", "C", [])

    first_events = [
        event
        async for event in _stream_answer(
            chat_service, conv["id"], "u_stream_retry", "Hello?"
        )
    ]
    assert any(event["event"] == "error" for event in first_events)
    user_message_id = next(
        event["data"]["user_message_id"]
        for event in first_events
        if event["event"] == "user_message"
    )

    retry_events = [
        event
        async for event in _stream_answer(
            chat_service,
            conv["id"],
            "u_stream_retry",
            "Hello?",
            retry_user_message_id=user_message_id,
        )
    ]

    assert next(
        event["data"]["user_message_id"]
        for event in retry_events
        if event["event"] == "user_message"
    ) == user_message_id
    messages = await chat_service.list_messages(conv["id"], "u_stream_retry")
    assert [message["role"] for message in messages] == [
        "user",
        "assistant",
        "assistant",
    ]
    assert messages[1]["content"] == (
        "(LLM error: Unable to complete the chat response.)"
    )
    updated_conv = await chat_service.get_conversation(conv["id"], "u_stream_retry")
    assert updated_conv["message_count"] == 3


@pytest.mark.asyncio
async def test_stream_timestamp_refs_are_attributed_to_matching_files(monkeypatch):
    async def fixed_inputs(_self, _conv_id, _user_id, _question):
        chunks = [
            {
                "file_id": "file-a",
                "chunk_id": "chunk-a",
                "text": "first media",
                "score": 0.8,
                "start_time": 60.0,
                "end_time": 90.0,
            },
            {
                "file_id": "file-b",
                "chunk_id": "chunk-b",
                "text": "second media",
                "score": 0.9,
                "start_time": 120.0,
                "end_time": 150.0,
            },
        ]
        return ["file-a", "file-b"], chunks, "context", "history"

    async def timestamp_stream(_messages):
        yield "First at 01:10; second at 02:10; invalid at 99:00."

    monkeypatch.setattr(ChatService, "_gather_inputs", fixed_inputs)
    monkeypatch.setattr(
        "app.services.chat.service.stream_chat_completion", timestamp_stream
    )
    conv = await chat_service.create_conversation("u_stream_timestamps", "C", [])

    events = [
        event
        async for event in _stream_answer(
            chat_service, conv["id"], "u_stream_timestamps", "Summarize both clips."
        )
    ]

    done = next(event for event in events if event["event"] == "done")
    assert [
        (ref["file_id"], ref["start_time"])
        for ref in done["data"]["timestamp_refs"]
    ] == [("file-a", 70.0), ("file-b", 130.0)]
    messages = await chat_service.list_messages(conv["id"], "u_stream_timestamps")
    assert messages[-1]["timestamp_refs"] == done["data"]["timestamp_refs"]


def test_extract_timestamp_refs_mm_ss():
    refs = ChatService._extract_timestamp_refs("See at 02:30 and 01:15:45.")
    seconds = {r["seconds"] for r in refs}
    assert 150.0 in seconds  # 02:30
    assert 4545.0 in seconds  # 01:15:45


def test_extract_timestamp_refs_none():
    assert ChatService._extract_timestamp_refs("plain text without time") == []


def test_format_context_empty():
    assert "no relevant" in ChatService._format_context([]).lower()


def test_format_context_with_page_and_time():
    out = ChatService._format_context(
        [
            {"text": "hello", "page": 1},
            {"text": "world", "start_time": 1.0, "end_time": 2.5},
        ]
    )
    assert "page 1" in out
    assert "1.0s" in out


def test_format_history_empty():
    assert "no prior" in ChatService._format_history([]).lower()


def test_format_history_renders():
    out = ChatService._format_history([{"role": "user", "content": "hi"}])
    assert "USER" in out and "hi" in out


@pytest.mark.asyncio
async def test_retrieve_dedup():
    svc = ChatService()
    doc = FileModel.doc("u_ret", "x.pdf", "x.pdf", "pdf", "k", 10)
    fid = await FileModel.insert(doc)
    await vector_store.upsert(
        "u_ret",
        fid,
        [[0.1] * 768, [0.1] * 768],
        ["same text", "same text"],
        [{"page": 1}, {"page": 2}],
    )
    hits = await svc._retrieve("u_ret", [fid], "query")
    # Dedup should remove the duplicate text.
    texts = [h["text"] for h in hits]
    assert len(set(texts)) == len(texts)


@pytest.mark.asyncio
async def test_retrieve_no_files_returns_empty():
    svc = ChatService()
    assert await svc._retrieve("u", [], "q") == []
