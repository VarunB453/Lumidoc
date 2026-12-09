"""Integration tests: chat conversations + messages + streaming."""
from __future__ import annotations

import io
import json

import pytest

from app.core.exceptions import ExternalServiceError, GatewayTimeoutError


async def _upload_pdf(client, headers) -> str:
    files = {"file": ("doc.pdf", io.BytesIO(b"%PDF-1.4 hello"), "application/pdf")}
    r = await client.post("/api/v1/files/upload", headers=headers, files=files)
    assert r.status_code == 201
    return r.json()["file_id"]


@pytest.mark.asyncio
async def test_create_list_get_conversation(client, auth_headers):
    headers = {"Authorization": auth_headers["Authorization"]}
    fid = await _upload_pdf(client, headers)

    r = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "Hi", "file_ids": [fid]},
    )
    assert r.status_code == 201
    conv_id = r.json()["id"]

    r = await client.get("/api/v1/chat/conversations", headers=headers)
    assert r.status_code == 200
    assert any(c["id"] == conv_id for c in r.json())

    r = await client.get(f"/api/v1/chat/conversations/{conv_id}", headers=headers)
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_send_message_and_history(client, auth_headers):
    headers = {"Authorization": auth_headers["Authorization"]}
    fid = await _upload_pdf(client, headers)
    # Seed vector store so retrieval returns chunks.
    from app.services.vector_store import vector_store

    await vector_store.upsert(
        auth_headers["user"]["id"], fid, [[0.1] * 768], ["ctx text"], [{"page": 1}]
    )

    r = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "Q", "file_ids": [fid]},
    )
    conv_id = r.json()["id"]

    r = await client.post(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "What is this?"},
    )
    assert r.status_code == 201
    assert r.json()["role"] == "assistant"

    r = await client.get(
        f"/api/v1/chat/conversations/{conv_id}/messages", headers=headers
    )
    assert r.status_code == 200
    assert len(r.json()) == 2


@pytest.mark.asyncio
async def test_message_feedback_is_persisted_and_can_be_removed(client, auth_headers):
    headers = {"Authorization": auth_headers["Authorization"]}
    conversation = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "Feedback", "file_ids": []},
    )
    conv_id = conversation.json()["id"]
    answer = await client.post(
        f"/api/v1/chat/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Hello?"},
    )
    message_id = answer.json()["id"]
    url = (
        f"/api/v1/chat/conversations/{conv_id}/messages/"
        f"{message_id}/feedback"
    )

    response = await client.put(url, headers=headers, json={"feedback": "up"})
    assert response.status_code == 200
    assert response.json()["feedback"] == "up"

    messages = await client.get(
        f"/api/v1/chat/conversations/{conv_id}/messages", headers=headers
    )
    user_message_id = next(
        item["id"] for item in messages.json() if item["role"] == "user"
    )
    user_feedback = await client.put(
        f"/api/v1/chat/conversations/{conv_id}/messages/"
        f"{user_message_id}/feedback",
        headers=headers,
        json={"feedback": "up"},
    )
    assert user_feedback.status_code == 404

    messages = await client.get(
        f"/api/v1/chat/conversations/{conv_id}/messages", headers=headers
    )
    assert next(item for item in messages.json() if item["id"] == message_id)[
        "feedback"
    ] == "up"

    response = await client.put(url, headers=headers, json={"feedback": None})
    assert response.status_code == 200
    assert response.json()["feedback"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("exception", "status_code"),
    [
        (GatewayTimeoutError("LLM response timed out."), 504),
        (ExternalServiceError("Unable to complete the chat response."), 502),
    ],
)
async def test_send_message_returns_upstream_failure_status(
    client, auth_headers, monkeypatch, exception, status_code
):
    async def fail_answer(*_args, **_kwargs):
        raise exception

    from app.services.chat_service import chat_service

    monkeypatch.setattr(chat_service, "answer", fail_answer)
    headers = {"Authorization": auth_headers["Authorization"]}
    conversation = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "Q", "file_ids": []},
    )

    response = await client.post(
        f"/api/v1/chat/conversations/{conversation.json()['id']}/messages",
        headers=headers,
        json={"content": "What is this?"},
    )

    assert response.status_code == status_code


@pytest.mark.asyncio
async def test_create_conversation_with_invalid_file(client, auth_headers):
    headers = {"Authorization": auth_headers["Authorization"]}
    r = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "X", "file_ids": ["507f1f77bcf86cd799439011"]},
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_chat_stream_endpoint(client, auth_headers):
    headers = {"Authorization": auth_headers["Authorization"]}
    fid = await _upload_pdf(client, headers)
    r = await client.post(
        "/api/v1/chat/conversations",
        headers=headers,
        json={"title": "S", "file_ids": [fid]},
    )
    conv_id = r.json()["id"]

    r = await client.get(
        f"/api/v1/chat/conversations/{conv_id}/messages/stream",
        headers=headers,
        params={"q": "Hello?"},
    )
    assert r.status_code == 200
    body = r.text
    assert "event:" in body or "data:" in body


@pytest.mark.asyncio
async def test_chat_stream_endpoint_hides_unexpected_errors(monkeypatch, auth_headers):
    from app.api.v1.endpoints.chat import stream_message
    from app.services.chat_service import chat_service

    async def failing_stream(*_args, **_kwargs):
        yield {"event": "token", "data": {"text": "partial"}}
        raise RuntimeError("sensitive database diagnostic")

    monkeypatch.setattr(chat_service, "stream_answer", failing_stream)
    response = await stream_message(
        "conversation-id",
        "Hello?",
        user_id=auth_headers["user"]["id"],
    )
    chunks = [chunk async for chunk in response.body_iterator]
    error = chunks[-1]
    error_data = json.loads(error["data"])

    assert error["event"] == "error"
    assert error_data["message"] == "Unable to complete the chat response."
    assert "sensitive database diagnostic" not in error_data["message"]
