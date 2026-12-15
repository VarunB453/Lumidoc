"""MongoDB-backed searchable text chunks used alongside vector retrieval."""
from __future__ import annotations

import re
from typing import Any

from app.db.mongodb import MongoDB

_WORD_RE = re.compile(r"[^\W_]{2,}", re.UNICODE)


class DocumentChunkModel:
    @staticmethod
    async def replace_for_file(
        user_id: str, file_id: str, chunks: list[dict[str, Any]]
    ) -> None:
        collection = MongoDB.get_collection("document_chunks")
        await collection.delete_many({"user_id": user_id, "file_id": file_id})
        if chunks:
            await collection.insert_many(
                [
                    {"user_id": user_id, "file_id": file_id, **chunk}
                    for chunk in chunks
                ]
            )

    @staticmethod
    async def search(
        user_id: str,
        file_ids: list[str],
        query: str,
        limit: int,
    ) -> list[dict[str, Any]]:
        terms = list(dict.fromkeys(_WORD_RE.findall(query)))[:16]
        if not file_ids or not terms:
            return []

        cursor = MongoDB.get_collection("document_chunks").find(
            {
                "user_id": user_id,
                "file_id": {"$in": file_ids},
                "$text": {"$search": " ".join(terms), "$language": "none"},
            },
            {"text_score": {"$meta": "textScore"}},
        )
        cursor = cursor.sort([("text_score", {"$meta": "textScore"})]).limit(limit)
        return [doc async for doc in cursor]

    @staticmethod
    async def delete_for_file(user_id: str, file_id: str) -> None:
        await MongoDB.get_collection("document_chunks").delete_many(
            {"user_id": user_id, "file_id": file_id}
        )
