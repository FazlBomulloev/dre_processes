import logging

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from backend import config
from backend.database import state
from backend.models import Base, Market
from backend.services.auth import ensure_first_user
from backend.services.rgs.store import backfill_checks

log = logging.getLogger(__name__)

# (таблица, колонка, тип) — добавляются к уже существующей базе.
_MIGRATIONS: list[tuple[str, str, str]] = [
    ("users", "own_only", "BOOLEAN NOT NULL DEFAULT 0"),
    ("users", "source_names", "TEXT"),
    ("rgs_items", "dossier_ready", "DATE"),
    ("rgs_items", "sent_registrar", "DATE"),
    ("rgs_items", "step_due", "DATE"),
    ("rgs_items", "next_step", "TEXT"),
    ("rgs_items", "reason_code", "VARCHAR(100)"),
    ("rgs_items", "comment_iz", "TEXT"),
    ("rgs_items", "comment_bdm", "TEXT"),
    ("rgs_items", "erp_id", "VARCHAR(60)"),
    ("rgs_items", "plan_ru", "DATE"),
]
_DROPPED_COLUMNS: list[tuple[str, str]] = [
    ("rgs_items", "plan_submit"),
]
_DROPPED_TABLES = ("rgs_plan_moves",)


async def _apply_migrations(conn: AsyncConnection) -> None:
    for table, column, ddl_type in _MIGRATIONS:
        existing = await conn.execute(text(f"PRAGMA table_info({table})"))
        if column in {row[1] for row in existing.fetchall()}:
            continue
        await conn.execute(
            text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl_type}")
        )
        log.info("Миграция: %s.%s добавлена", table, column)
    for table, column in _DROPPED_COLUMNS:
        existing = await conn.execute(text(f"PRAGMA table_info({table})"))
        if column not in {row[1] for row in existing.fetchall()}:
            continue
        await conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {column}"))
        log.info("Миграция: %s.%s удалена", table, column)
    for table in _DROPPED_TABLES:
        found = await conn.execute(text(
            "SELECT name FROM sqlite_master WHERE type='table' "
            "AND name=:name"
        ), {"name": table})
        if found.first() is None:
            continue
        await conn.execute(text(f"DROP TABLE {table}"))
        log.info("Миграция: таблица %s удалена", table)


async def _seed_markets(db: AsyncSession) -> None:
    if (await db.execute(select(Market.id).limit(1))).first() is not None:
        return
    for code, name, vpc_market, rgs in config.DEFAULT_MARKETS:
        db.add(Market(
            code=code, name=name,
            enabled_vpc_market=vpc_market, enabled_rgs=rgs,
        ))
    await db.commit()
    log.info("Созданы рынки по умолчанию: %d", len(config.DEFAULT_MARKETS))


async def init_db() -> None:
    config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    async with state.engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _apply_migrations(conn)
    async with state.session() as db:
        await ensure_first_user(db)
        await _seed_markets(db)
        await backfill_checks(db)
    log.info("База данных готова")
