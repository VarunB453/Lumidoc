"""PDF text extraction + chunking service."""
from __future__ import annotations

from statistics import median
from pathlib import Path
from typing import Any

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.logging import get_logger

logger = get_logger("pdf")


class PDFService:
    """Extract text from PDFs (PyMuPDF primary, pdfplumber fallback) + chunk."""

    CHUNK_SIZE = 512
    CHUNK_OVERLAP = 64

    def __init__(self) -> None:
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.CHUNK_SIZE,
            chunk_overlap=self.CHUNK_OVERLAP,
            separators=["\n\n", "\n", ". ", " ", ""],
            length_function=len,
        )

    def extract_text(self, pdf_path: str | Path) -> list[dict[str, Any]]:
        """Extract per-page text. Returns [{page, text}, ...]."""
        path = Path(pdf_path)
        if not path.exists():
            raise FileNotFoundError(f"PDF not found: {path}")

        pages = self._extract_pymupdf(path)
        # If PyMuPDF returned no text (likely scanned PDF) fallback to pdfplumber.
        non_empty = [p for p in pages if p["text"].strip()]
        if not non_empty:
            logger.info("pymupdf_empty_falling_back_to_pdfplumber", path=str(path))
            pages = self._extract_pdfplumber(path)
        return pages

    @staticmethod
    def _extract_pymupdf(path: Path) -> list[dict[str, Any]]:
        try:
            import fitz  # PyMuPDF
        except ImportError as e:  # pragma: no cover
            raise RuntimeError("PyMuPDF (fitz) is not installed.") from e

        out: list[dict[str, Any]] = []
        with fitz.open(str(path)) as doc:
            for idx, page in enumerate(doc, start=1):
                try:
                    text = page.get_text("text") or ""
                    layout = page.get_text("dict")
                    blocks = []
                    for block in layout.get("blocks", []):
                        if block.get("type") != 0:
                            continue
                        lines = [
                            "".join(span.get("text", "") for span in line.get("spans", []))
                            for line in block.get("lines", [])
                        ]
                        block_text = "\n".join(line for line in lines if line.strip()).strip()
                        if block_text:
                            font_sizes = [
                                float(span.get("size", 0))
                                for line in block.get("lines", [])
                                for span in line.get("spans", [])
                                if span.get("text", "").strip()
                            ]
                            blocks.append(
                                {
                                    "text": block_text,
                                    "font_size": max(font_sizes, default=0.0),
                                }
                            )
                except Exception as e:
                    logger.warning("page_extract_failed", page=idx, error=str(e))
                    text = ""
                    blocks = []
                out.append({"page": idx, "text": text, "blocks": blocks})
        return out

    @staticmethod
    def _extract_pdfplumber(path: Path) -> list[dict[str, Any]]:
        try:
            import pdfplumber
        except ImportError as e:  # pragma: no cover
            raise RuntimeError("pdfplumber is not installed.") from e

        out: list[dict[str, Any]] = []
        with pdfplumber.open(str(path)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                try:
                    text = page.extract_text() or ""
                except Exception as e:
                    logger.warning("plumber_page_failed", page=idx, error=str(e))
                    text = ""
                out.append(
                    {
                        "page": idx,
                        "text": text,
                        "blocks": [
                            {"text": part.strip(), "font_size": 0.0}
                            for part in text.split("\n\n")
                            if part.strip()
                        ],
                    }
                )
        return out

    def chunk_pages(self, pages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Split pages at detected headings while retaining citation metadata."""
        chunks: list[dict[str, Any]] = []
        for page in pages:
            text = page["text"].strip()
            if not text:
                continue

            blocks = page.get("blocks") or [{"text": text, "font_size": 0.0}]
            sizes = [
                float(block.get("font_size", 0))
                for block in blocks
                if block.get("text", "").strip() and float(block.get("font_size", 0)) > 0
            ]
            body_size = median(sizes) if sizes else 0.0
            section: str | None = None
            section_text: list[str] = []

            def flush() -> None:
                joined = "\n".join(section_text).strip()
                if not joined:
                    return
                for piece in self.splitter.split_text(joined):
                    if piece.strip():
                        chunks.append(
                            {
                                "text": piece,
                                "page": page["page"],
                                "section": section,
                                "content_type": "text",
                                "chunk_index": len(chunks),
                            }
                        )

            for block in blocks:
                block_text = (block.get("text") or "").strip()
                if not block_text:
                    continue
                font_size = float(block.get("font_size", 0))
                is_heading = (
                    body_size > 0
                    and font_size >= max(13.0, body_size * 1.2)
                    and len(block_text) <= 160
                )
                if is_heading:
                    flush()
                    section = block_text
                    section_text = [block_text]
                else:
                    section_text.append(block_text)
            flush()
        logger.info("pdf_chunked", chunks=len(chunks))
        return chunks


pdf_service = PDFService()
