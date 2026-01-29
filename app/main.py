from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

DATA_DIR = Path(os.getenv("LIBRARIAN_DATA_DIR", "/data"))
DB_PATH = DATA_DIR / "librarian.db"

app = FastAPI(title="Librarian", version="0.1.0")


class ScanIn(BaseModel):
    shelf_qr: str = Field(..., min_length=1, max_length=200)
    isbn: str = Field(..., min_length=8, max_length=32)


class MappingOut(BaseModel):
    id: int
    shelf_qr: str
    isbn: str
    created_at: str


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS shelf_isbn (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                shelf_qr TEXT NOT NULL,
                isbn TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/")
def index() -> FileResponse:
    return FileResponse("app/static/index.html")


app.mount("/static", StaticFiles(directory="app/static"), name="static")


@app.post("/api/scan", response_model=MappingOut)
def create_mapping(scan: ScanIn) -> MappingOut:
    created_at = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO shelf_isbn (shelf_qr, isbn, created_at) VALUES (?, ?, ?)",
            (scan.shelf_qr.strip(), scan.isbn.strip(), created_at),
        )
        mapping_id = cur.lastrowid
        row = conn.execute(
            "SELECT id, shelf_qr, isbn, created_at FROM shelf_isbn WHERE id = ?",
            (mapping_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=500, detail="Failed to save mapping")
    return MappingOut(**dict(row))


@app.get("/api/mappings", response_model=list[MappingOut])
def list_mappings(shelf_qr: Optional[str] = None, isbn: Optional[str] = None) -> list[MappingOut]:
    query = "SELECT id, shelf_qr, isbn, created_at FROM shelf_isbn"
    params: list[str] = []
    clauses: list[str] = []
    if shelf_qr:
        clauses.append("shelf_qr = ?")
        params.append(shelf_qr)
    if isbn:
        clauses.append("isbn = ?")
        params.append(isbn)
    if clauses:
        query += " WHERE " + " AND ".join(clauses)
    query += " ORDER BY id DESC LIMIT 200"

    with get_conn() as conn:
        rows = conn.execute(query, params).fetchall()
    return [MappingOut(**dict(row)) for row in rows]


@app.delete("/api/mappings/{mapping_id}")
def delete_mapping(mapping_id: int) -> dict:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM shelf_isbn WHERE id = ?", (mapping_id,))
        deleted = cur.rowcount
    if deleted == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"deleted": True}
