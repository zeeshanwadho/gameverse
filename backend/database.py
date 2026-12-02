"""MySQL access layer.

* Connection pooling via ``mysql.connector.pooling``
* Every query is parameterised (no string interpolation -> no SQL injection)
* A tiny ``query``/``execute`` helper keeps the route modules readable
"""
from __future__ import annotations

import hashlib
import threading
from contextlib import contextmanager
from typing import Any, Iterable

import mysql.connector
from mysql.connector import Error as MySQLError
from mysql.connector import pooling

from config import Config

_pool: pooling.MySQLConnectionPool | None = None
_local = threading.local()
_LOCK = threading.Lock()


# ---------------------------------------------------------------------------
# Pool management
# ---------------------------------------------------------------------------
def _build_pool() -> pooling.MySQLConnectionPool:
    return pooling.MySQLConnectionPool(
        pool_name="gameverse",
        pool_size=max(1, min(Config.DB_POOL_SIZE, 32)),
        host=Config.DB_HOST,
        port=Config.DB_PORT,
        database=Config.DB_NAME,
        user=Config.DB_USER,
        password=Config.DB_PASSWORD,
        charset="utf8mb4",
        collation="utf8mb4_unicode_ci",
        autocommit=False,
        connection_timeout=10,
        raise_on_warnings=False,
    )


def get_pool() -> pooling.MySQLConnectionPool:
    global _pool
    if _pool is None:
        with _LOCK:
            if _pool is None:
                _pool = _build_pool()
    return _pool


def reset_pool() -> None:
    """Drop the cached pool (used by tests when configuration changes)."""
    global _pool
    with _LOCK:
        _pool = None


@contextmanager
def connection():
    """Yield a pooled connection and commit / rollback automatically."""
    conn = get_pool().get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Query helpers
# ---------------------------------------------------------------------------
def _dicts(cur) -> list[dict[str, Any]]:
    columns = [d[0] for d in cur.description]
    return [dict(zip(columns, row)) for row in cur.fetchall()]


def query(sql: str, params: Iterable[Any] | dict | None = None) -> list[dict[str, Any]]:
    """Run a SELECT and return a list of dictionaries."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, tuple(params) if params is not None else ())
            return _dicts(cur)


def query_one(sql: str, params: Iterable[Any] | dict | None = None) -> dict[str, Any] | None:
    rows = query(sql, params)
    return rows[0] if rows else None


def execute(sql: str, params: Iterable[Any] | dict | None = None) -> int:
    """Run an INSERT / UPDATE / DELETE. Returns affected row count."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, tuple(params) if params is not None else ())
            affected = cur.rowcount
        conn.commit()
    return affected


def insert(sql: str, params: Iterable[Any] | dict | None = None) -> int:
    """Run an INSERT and return the generated primary key."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, tuple(params) if params is not None else None)
            last_id = cur.lastrowid or 0
        conn.commit()
    return int(last_id)


def callproc(name: str, args: Iterable[Any]) -> list[dict[str, Any]]:
    """Call a stored procedure and return its first result set."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.callproc(name, list(args))
            results: list[dict[str, Any]] = []
            # mysql-connector exposes stored results as a property in newer
            # builds and as a method in older ones - support both.
            stored = getattr(cur, "stored_results", None)
            records = stored if not callable(stored) else stored()
            for record in records:
                results.extend(_dicts_from(record))
            return results


def _dicts_from(cursor) -> list[dict[str, Any]]:
    columns = [d[0] for d in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


def ping() -> bool:
    try:
        return bool(query_one("SELECT 1 AS ok"))
    except MySQLError:
        return False


# ---------------------------------------------------------------------------
# Security helpers shared by the auth module
# ---------------------------------------------------------------------------
def hash_ip(ip: str | None) -> str | None:
    """One-way hash so raw client IPs are never stored."""
    if not ip:
        return None
    return hashlib.sha256(("gameverse::" + ip).encode("utf-8")).hexdigest()


__all__ = [
    "connection", "query", "query_one", "execute", "insert", "callproc",
    "ping", "hash_ip", "reset_pool", "MySQLError",
]
