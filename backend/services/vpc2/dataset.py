import gzip
import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models import Import, VpcOffer
from backend.services.access import split_names
from backend.services.cache import encode
from backend.services.vpc.dataset import role
from backend.services.vpc.headers import norm
from backend.services.vpc.values import to_datetime, to_float
from backend.services.vpc2.reference import Reference, stop_reason

log = logging.getLogger(__name__)

GZIP_LEVEL = 6
STOP_PREFIX = ("S", "s", "С")

_COLUMNS = (
    "id", "offer_no", "status_raw", "status_date", "target_country",
    "maker", "maker_country", "maker_category", "generic", "form", "dose",
    "pack_raw", "bdm", "analyst", "created_at", "comments",
    "last_comment_date", "forecast_y1", "forecast_y2", "forecast_y3",
    "stage_dates_json", "extra_json",
)
_EXTRA = {
    "ответственный": "responsible",
    "тм рус": "tm_ru",
    "тм анг": "tm_en",
    "дру": "holder",
    "класс пд": "klass",
    "дата по": "forecast_sent",
    "мин. объем заказа": "moq",
    "мок": "moq",
}
STAGE_KEYS = ("Вб", "ПО", "АЦ", "ПцКк", "Кк", "НПР", "КД", "Р", "За")

FIELDS = (
    "id", "no", "status", "status_date", "country", "maker",
    "maker_country", "category", "generic", "form", "dose", "pack",
    "bdm", "analyst", "created", "comment", "comment_date", "forecast",
    "stages", "responsible", "tm_ru", "tm_en", "holder", "klass",
    "forecast_sent", "moq", "reason",
)
DICTIONARY = (
    "status", "country", "maker", "maker_country", "category", "generic",
    "form", "dose", "pack", "bdm", "analyst", "responsible", "tm_ru",
    "tm_en", "holder", "klass",
)


@dataclass(frozen=True)
class Body:
    content: bytes
    etag: str


def _day(value: date | datetime | None) -> str | None:
    return value.strftime("%Y-%m-%d") if value else None


def _extra(raw: str | None) -> dict:
    out: dict = {}
    for name, value in json.loads(raw or "{}").items():
        field = _EXTRA.get(norm(name))
        if field and field not in out:
            out[field] = value
    return out


def _stages(raw: str | None) -> list[str | None]:
    dates = json.loads(raw or "{}")
    return [
        dates[key][:10] if dates.get(key) else None for key in STAGE_KEYS
    ]


def _record(offer, ref: Reference) -> dict:
    extra = _extra(offer.extra_json)
    status = offer.status_raw or ""
    reason = (
        stop_reason(ref, offer.comments)
        if status.startswith(STOP_PREFIX) else None
    )
    return {
        "id": offer.id,
        "no": offer.offer_no,
        "status": status,
        "status_date": _day(offer.status_date),
        "country": offer.target_country,
        "maker": offer.maker,
        "maker_country": offer.maker_country,
        "category": offer.maker_category,
        "generic": offer.generic,
        "form": offer.form,
        "dose": offer.dose,
        "pack": offer.pack_raw,
        "bdm": offer.bdm,
        "analyst": offer.analyst,
        "created": _day(offer.created_at),
        "comment": offer.comments,
        "comment_date": _day(offer.last_comment_date),
        "forecast": [
            offer.forecast_y1 or 0, offer.forecast_y2 or 0,
            offer.forecast_y3 or 0,
        ],
        "stages": _stages(offer.stage_dates_json),
        "responsible": role(extra.get("responsible") or ""),
        "tm_ru": extra.get("tm_ru"),
        "tm_en": extra.get("tm_en"),
        "holder": extra.get("holder"),
        "klass": extra.get("klass"),
        "forecast_sent": _day(to_datetime(extra.get("forecast_sent"))),
        "moq": to_float(extra.get("moq")),
        "reason": reason,
    }


def _packed(records: list[dict]) -> dict:
    index: dict[str, dict] = {name: {} for name in DICTIONARY}
    rows = []
    for record in records:
        for name, seen in index.items():
            value = record[name]
            if value is not None:
                record[name] = seen.setdefault(value, len(seen))
        rows.append([record[name] for name in FIELDS])
    return {
        "fields": FIELDS,
        "dictionaries": {k: list(v) for k, v in index.items()},
        "rows": rows,
    }


def _searches(kvpp: dict | None, codes: tuple[str, ...] | None):
    if kvpp is None or codes is None:
        return kvpp
    country = kvpp["cols"].index("Страна")
    return {
        **kvpp, "rows": [r for r in kvpp["rows"] if r[country] in codes],
    }


def _reference(
    ref: Reference, codes: tuple[str, ...] | None, general: bool,
    personal: bool,
) -> dict:
    def visible(data: dict) -> dict:
        return {
            k: v for k, v in data.items() if codes is None or k in codes
        }

    return {
        "form_groups": ref.form_groups,
        "cphi_dates": ref.cphi_dates,
        "manual_kpi": {} if personal else visible(ref.manual_kpi),
        "portfolio": {} if personal else visible(ref.portfolio),
        "kvpp": None if personal else _searches(ref.kvpp, codes),
        "cphi": ref.cphi if general and not personal else None,
    }


async def current_import(db: AsyncSession) -> Import | None:
    return (await db.execute(
        select(Import)
        .where(Import.kind == "vpc", Import.is_current.is_(True))
        .order_by(Import.id.desc())
        .limit(1)
    )).scalar_one_or_none()


async def offers(
    db: AsyncSession, import_id: int, codes: tuple[str, ...] | None,
) -> list:
    stmt = select(*(getattr(VpcOffer, c) for c in _COLUMNS)).where(
        VpcOffer.import_id == import_id,
    )
    if codes is not None:
        stmt = stmt.where(VpcOffer.target_country.in_(codes))
    return list((await db.execute(stmt.order_by(VpcOffer.id))).all())


def build(
    imp: Import, rows: list, ref: Reference,
    codes: tuple[str, ...] | None, names: tuple[str, ...] | None,
    general: bool,
) -> Body:
    if names is not None:
        own = frozenset(names)
        rows = [
            r for r in rows
            if split_names(r.bdm) & own or split_names(r.analyst) & own
        ]
    data_date = imp.data_date or imp.uploaded_at.date()
    raw = encode({
        "loaded": True,
        "data_date": data_date,
        "file_name": imp.file_name,
        **_packed([_record(r, ref) for r in rows]),
        "reference": _reference(ref, codes, general, names is not None),
    })
    log.info(
        "ВПЦ2: собраны данные, строк %d, %d КБ", len(rows), len(raw) // 1024,
    )
    return Body(
        gzip.compress(raw, GZIP_LEVEL),
        f'"{hashlib.sha256(raw).hexdigest()[:32]}"',
    )
