"""Message MongoDB model."""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from bson import ObjectId

from app.db.mongodb import get_messages


class MessageModel:
    @staticmethod
    def doc(
        conversation_id: str,
        user_id: str,
        role: str,
        content: str,
        source_chunks: list[dict[str, Any]] | None = None,
        timestamp_refs: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        return {
            "conversation_id": conversation_id,
            "user_id": user_id,
            "role": role,
            "content": content,
            "source_chunks": source_chunks or [],
            "timestamp_refs": timestamp_refs or [],
            "created_at": datetime.now(UTC),
        }

    @staticmethod
    async def insert(doc: dict[str, Any]) -> str:
        result = await get_messages().insert_one(doc)
        return str(result.inserted_id)

    @staticmethod
    async def set_feedback(
        message_id: str,
        conversation_id: str,
        user_id: str,
        feedback: str | None,
    ) -> bool:
        try:
            oid = ObjectId(message_id)
        except Exception:
            return False
        query = {
            "_id": oid,
            "conversation_id": conversation_id,
            "user_id": user_id,
            "role": "assistant",
        }
        update = (
            {"$set": {"feedback": feedback}}
            if feedback is not None
            else {"$unset": {"feedback": ""}}
        )
        result = await get_messages().update_one(query, update)
        return result.matched_count > 0

    @staticmethod
    async def find_user_message(
        message_id: str,
        conversation_id: str,
        user_id: str,
        content: str,
    ) -> dict[str, Any] | None:
        try:
            oid = ObjectId(message_id)
        except Exception:
            return None
        return await get_messages().find_one(
            {
                "_id": oid,
                "conversation_id": conversation_id,
                "user_id": user_id,
                "role": "user",
                "content": content,
            }
        )

    @staticmethod
    async def list_for_conversation(
        conversation_id: str, limit: int | None = None
    ) -> list[dict[str, Any]]:
        cursor = get_messages().find({"conversation_id": conversation_id}).sort("created_at", 1)
        if limit:
            cursor = cursor.limit(limit)
        return [d async for d in cursor]

    @staticmethod
    async def recent_history(
        conversation_id: str, limit: int = 10
    ) -> list[dict[str, Any]]:
        cursor = (
            get_messages()
            .find({"conversation_id": conversation_id})
            .sort("created_at", -1)
            .limit(limit)
        )
        items = [d async for d in cursor]
        return list(reversed(items))

    @staticmethod
    def to_public(doc: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": str(doc["_id"]),
            "conversation_id": doc["conversation_id"],
            "user_id": doc["user_id"],
            "role": doc["role"],
            "content": doc["content"],
            "source_chunks": doc.get("source_chunks", []),
            "timestamp_refs": doc.get("timestamp_refs", []),
            "feedback": doc.get("feedback"),
            "created_at": doc["created_at"],
        }
