import asyncio
import gzip
import logging

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import get_db
from backend.routers.vpc import FULL, Scope, scope_of
from backend.services.access import Access, require, require_any
from backend.services.audit import record
from backend.services.cache import LruCache
from backend.services.vpc2 import dataset as ds
from backend.services.vpc2 import reference

log = logging.getLogger(__name__)
router = APIRouter(prefix="/vpc2", tags=["vpc2"])

_module = require_any("module:vpc", "module:vpc_market")

CACHE = LruCache(max_items=8)


class ExportLog(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    rows: int = Field(ge=0)


async def _body(
    db: AsyncSession, scope: Scope, general: bool,
) -> ds.Body | None:
    imp = await ds.current_import(db)
    if imp is None:
        return None
    key = (imp.id, imp.uploaded_at, scope, general)
    body = CACHE.get(key)
    if body is None:
        codes, names = scope
        rows = await ds.offers(db, imp.id, codes)
        body = await asyncio.to_thread(
            ds.build, imp, rows, reference.current(), codes, names, general,
        )
        CACHE.set(key, body)
    return body


@router.get("/data")
async def get_data(
    request: Request,
    access: Access = Depends(_module),
    db: AsyncSession = Depends(get_db),
):
    scope = await scope_of(db, access)
    body = await _body(db, scope, access.can("module:vpc"))
    if body is None:
        return {"loaded": False}
    headers = {
        "ETag": body.etag,
        "Cache-Control": "private, no-cache",
        "Vary": "Accept-Encoding, Cookie",
    }
    if request.headers.get("if-none-match", "").endswith(body.etag):
        return Response(status_code=304, headers=headers)
    content = body.content
    if "gzip" in request.headers.get("accept-encoding", ""):
        headers["Content-Encoding"] = "gzip"
    else:
        content = await asyncio.to_thread(gzip.decompress, content)
    return Response(content, media_type="application/json", headers=headers)


@router.post("/exports", status_code=204)
async def log_export(
    body: ExportLog,
    access: Access = Depends(require("export:xlsx")),
    _: Access = Depends(_module),
    db: AsyncSession = Depends(get_db),
):
    await record(
        db, access.user, "vpc_export", rows=body.rows, file=body.name,
    )
    log.info("ВПЦ2: выгрузка «%s», строк %d", body.name, body.rows)


async def warm(db: AsyncSession) -> int:
    return int(await _body(db, FULL, True) is not None)
