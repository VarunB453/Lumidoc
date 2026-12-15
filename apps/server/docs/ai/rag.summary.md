# RAG (embedding + vectors + summary + timestamps) — AI Context Card

## Indexing and retrieval
- `embedding_service.embed_texts(list[str]) -> list[list[float]]` batches embeddings and retries transient failures.
- FAISS/Pinecone remains the semantic index, isolated per `(user_id, file_id)`.
- Processors also persist text and source metadata in MongoDB `document_chunks`.
- A user-scoped MongoDB text index supplies keyword candidates. `chat.retrieval.retrieve` fuses keyword and semantic ranks with reciprocal rank fusion (RRF), then removes duplicate text.
- PDF chunks retain page, detected section heading, and chunk order. Audio/video chunks retain transcript time bounds and chunk order.
- New files receive both indexes during Celery processing. Existing files are still semantically searchable; reprocess them to populate the keyword index.
- Retrieval logs candidate counts, selected count, file count, and duration without logging user queries or source text.

## Vector store
- Namespace key: `f"{user_id}__{file_id}"` — strict per-user, per-file isolation.
- FAISS `IndexFlatIP` on L2-normalized vectors (cosine equivalent). One index per namespace, persisted as `<namespace>.faiss` + `<namespace>.meta.json` under `FAISS_INDEX_DIR`.
- Pinecone fallback when `VECTOR_BACKEND=pinecone` and `USE_PINECONE=true`.
- `vector_store.search(user_id, file_ids, qvec, top_k=8)` searches each file namespace and merges/sorts.

## Summaries
- `summary_service.get_or_generate(file_id, user_id)` — Redis cache (24h) → Mongo `summaries` upsert → LlamaIndex `TreeSummarize` (with Gemini fallback).
- One summary per file (unique index on `summaries.file_id`).

## Timestamps (audio/video only)
- `timestamp_service.get_cached_or_generate` — Redis cache (12h) → Mongo `timestamp_entries` → LLM segmentation over chunked transcript.
- LLM is forced to `response_mime_type="application/json"` returning `{"topics":[{topic,start_time,end_time,summary}, ...]}`.
- `_sanitize` clamps times into the actual transcript range and dedupes.

## Grounding and memory
- Follow-up questions beginning with common anaphora/connectors include the most recent user question in the retrieval query; conversation history is still provided separately to the generation prompt.
- Context excerpts are explicitly treated as untrusted evidence. The model is instructed to cite the supplied `[chunk N]` markers and use only source-provided pages or timestamps.
- Saved assistant messages retain source chunks, page/section metadata, timestamps, semantic score, and the fused retrieval score.

## Gotchas
- The summarizer reconfigures LlamaIndex `Settings.llm` and `Settings.embed_model` *globally* on each invocation — fine in single-tenant workers, but watch for races if you ever embed both in the same process.
- Gemini configuration should now go through `app.integrations.gemini_client.configure_once()` / `get_model()` to avoid duplicating `genai.configure()`.
