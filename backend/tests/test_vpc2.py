import json

import pytest

from backend import config
from backend.routers import vpc2
from backend.services import prewarm
from backend.services.vpc2 import reference
from backend.tests.test_vpc_api import _loaded

RULES = {
    "form_groups": [["Таблетки", ["TAB", "TC-TAB"]]],
    "stop_rules": [
        ["Внешние", "Цена", ["дорого", "цена"]],
        ["Альтернатива", "Другой завод", ["другой завод"]],
    ],
    "manual_kpi": {"GE": {"reg_now": 1}},
    "cphi_dates": {"2025": "2025-10-28"},
}
KVPP = {
    "source": "тест", "form_groups": {},
    "cols": ["ID", "Страна", "Дженерик", "Форма"],
    "rows": [[1, "AZ", "X", "TAB"], [2, "GE", "Y", "TAB"]],
}


@pytest.fixture
def refs(tmp_path, monkeypatch):
    folder = tmp_path / "refs"
    folder.mkdir()
    known = reference.comment_key(reference.normalize("Особый Случай"))
    files = {
        "rules.json": RULES,
        "reasons.json": {known: ["Внутренние", "Решение ПК"]},
        "kvpp.json": KVPP,
        "cphi.json": {"file": "тест", "rows": []},
        "portfolio.json": {"AZ": {"rows": []}, "GE": {"rows": []}},
    }
    for name, data in files.items():
        (folder / name).write_text(
            json.dumps(data, ensure_ascii=False), encoding="utf-8",
        )
    monkeypatch.setattr(config, "VPC2_REF_DIR", folder)
    return folder


def _rows(data: dict) -> list[dict]:
    out = []
    for values in data["rows"]:
        row = dict(zip(data["fields"], values))
        for name, words in data["dictionaries"].items():
            if row[name] is not None:
                row[name] = words[row[name]]
        out.append(row)
    return out


def test_stop_reason(refs):
    ref = reference.load(refs)
    assert reference.stop_reason(ref, None) == reference.NO_COMMENT
    assert reference.stop_reason(ref, "особый  случай") == (
        "Внутренние", "Решение ПК",
    )
    assert reference.stop_reason(
        ref, "Другой завод / слишком дорого",
    ) == ("Альтернатива", "Другой завод")
    assert reference.stop_reason(ref, "недорого") == reference.NO_MATCH


def test_missing_reference(tmp_path):
    ref = reference.load(tmp_path / "none")
    assert ref.kvpp is None
    assert ref.cphi is None
    assert ref.portfolio == {}
    assert reference.stop_reason(ref, "дорого") == reference.NO_MATCH


async def test_empty(env, refs):
    owner = await env.owner()
    response = await owner.get("/api/vpc2/data")
    assert response.json() == {"loaded": False}


async def test_data(env, refs):
    owner = await _loaded(env)
    response = await owner.get("/api/vpc2/data")
    assert response.headers["content-encoding"] == "gzip"
    data = response.json()
    rows = _rows(data)
    offers = (await owner.get("/api/vpc/offers?limit=200")).json()
    assert len(rows) == offers["total"] == 240
    by_id = {r["id"]: r for r in rows}
    for item in offers["items"]:
        row = by_id[item["id"]]
        assert row["generic"] == item["generic"]
        assert row["maker"] == item["maker"]
        assert row["country"] == item["target_country"]
    assert any(r["responsible"] for r in rows)
    assert any(r["holder"] for r in rows)
    assert any(any(r["stages"]) for r in rows)
    assert all(
        r["reason"] for r in rows if r["status"].startswith("S")
    )
    assert {r[0] for r in data["reference"]["kvpp"]["rows"]} == {1, 2}

    again = await owner.get(
        "/api/vpc2/data",
        headers={"If-None-Match": response.headers["etag"]},
    )
    assert again.status_code == 304
    plain = await owner.get(
        "/api/vpc2/data", headers={"Accept-Encoding": "identity"},
    )
    assert "content-encoding" not in plain.headers
    assert plain.json() == data


async def test_market_scope(env, refs):
    await _loaded(env)
    await env.user(
        "ann", "analyst", markets=["AZ"], grants=["module:vpc_market"],
    )
    analyst = await env.login("ann")
    data = (await analyst.get("/api/vpc2/data")).json()
    assert {r["country"] for r in _rows(data)} == {"AZ"}
    ref = data["reference"]
    assert {r[1] for r in ref["kvpp"]["rows"]} == {"AZ"}
    assert set(ref["portfolio"]) == {"AZ"}
    assert ref["manual_kpi"] == {}
    assert ref["cphi"] is None
    assert "GE" not in data["dictionaries"]["country"]


async def test_own_only(env, refs):
    owner = await _loaded(env)
    rows = _rows((await owner.get("/api/vpc2/data")).json())
    name = next(r["bdm"] for r in rows if r["country"] == "AZ" and r["bdm"])
    await env.user(
        "bob", "analyst", markets=["AZ"], grants=["module:vpc"], names=name,
    )
    bdm = await env.login("bob")
    data = (await bdm.get("/api/vpc2/data")).json()
    own = _rows(data)
    assert own
    assert all(name in (r["bdm"], r["analyst"]) for r in own)
    assert data["reference"]["kvpp"] is None
    assert data["reference"]["cphi"] is None
    assert data["reference"]["portfolio"] == {}


async def test_access(env, refs):
    await env.user("ann", "analyst", markets=["AZ"])
    analyst = await env.login("ann")
    assert (await analyst.get("/api/vpc2/data")).status_code == 403
    body = {"name": "x.xlsx", "rows": 1}
    denied = await analyst.post("/api/vpc2/exports", json=body)
    assert denied.status_code == 403
    assert (await env.client().get("/api/vpc2/data")).status_code == 401


async def test_export_log(env, refs):
    owner = await env.owner()
    body = {"name": "ВПЦ_застрявшие.xlsx", "rows": 12}
    response = await owner.post("/api/vpc2/exports", json=body)
    assert response.status_code == 204
    entry = (await owner.get("/api/audit")).json()["items"][0]
    assert entry["action"] == "vpc_export"
    assert entry["details"]["rows"] == 12


async def test_prewarm(env, refs):
    owner = await _loaded(env)
    prewarm.invalidate()
    assert len(vpc2.CACHE) == 0
    await prewarm.prewarm_all()
    assert len(vpc2.CACHE) == 1
    await owner.get("/api/vpc2/data")
    assert len(vpc2.CACHE) == 1
