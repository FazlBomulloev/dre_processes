import json
import logging
from dataclasses import fields

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models import Import, Market, RgsItem
from backend.services.rgs import analytics as an
from backend.services.rgs.settings import import_report, settings

log = logging.getLogger(__name__)

FIELDS = {f.name for f in fields(an.Item)} - {"extra"}


def to_item(row: RgsItem) -> an.Item:
    item = an.Item(**{f: getattr(row, f) for f in FIELDS})
    if row.extra_json:
        item.extra = json.loads(row.extra_json)
    return item


async def load_items(db: AsyncSession, import_id: int) -> list[an.Item]:
    rows = (await db.execute(
        select(RgsItem).where(RgsItem.import_id == import_id)
        .order_by(RgsItem.id)
    )).scalars().all()
    return [to_item(r) for r in rows]


async def snapshots(
    db: AsyncSession, market_id: int, limit: int | None = None,
) -> list[Import]:
    query = (
        select(Import)
        .where(Import.kind == "rgs", Import.market_id == market_id)
        .order_by(Import.uploaded_at.desc(), Import.id.desc())
    )
    if limit:
        query = query.limit(limit)
    return list((await db.execute(query)).scalars().all())


async def attach_checks(
    db: AsyncSession, market: Market, imp: Import,
) -> int:
    s = settings(market, imp, imp.uploaded_at.date())
    found = an.checks(await load_items(db, imp.id), s, an.Scope())
    report = import_report(imp)
    report["checks"] = found
    imp.report_json = json.dumps(report, ensure_ascii=False, default=str)
    return found["count"]


async def backfill_checks(db: AsyncSession) -> int:
    rows = (await db.execute(
        select(Import, Market)
        .join(Market, Market.id == Import.market_id)
        .where(Import.kind == "rgs")
    )).all()
    done = 0
    for imp, market in rows:
        if "checks" in import_report(imp):
            continue
        await attach_checks(db, market, imp)
        done += 1
    if done:
        await db.commit()
        log.info("RGS: добавлены проверки данных в отчёты загрузок: %d", done)
    return done
