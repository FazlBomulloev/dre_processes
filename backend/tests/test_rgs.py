from collections import Counter
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path

import pytest
from openpyxl import Workbook, load_workbook

from backend import config
from backend.services.rgs import analytics as an
from backend.services.rgs import headers as hd
from backend.services.rgs.norms import Norms, parse
from backend.services.rgs.reader import read_rgs
from backend.services.rgs.status import known_status

EXAMPLE = Path(__file__).resolve().parents[2] / "examples" / (
    "rgs_tracker_example.xlsx"
)
PLAN_RU_DAYS = 560
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
TODAY = date(2026, 11, 26)

ABOVE = (
    None, None, None, None, None, None, None, "JS / IZ (Comments)",
    "Комментарии ИЗ и ЧС", "Комментарии БДМ",
    "1. Дата Получ Зч по почте", "ЗД", "АД", "Пл ПД", "ПД", "Пл-РУ",
    "РУ", "Premilinary Expertise", None, "Specilized Expertise", None,
)
MAIN = (
    "TM ENG", "DOSAGE", "FORM", "CATEGORY", "MFG", "ОЛ (ФИО)", "статус",
)
BELOW = (
    *([None] * 17), "Invoice receipt date", "Payment",
    "Invoice Receipt Date", "Payment",
)
SPLIT = (
    "dcz: досье готово", "dh: отправлено регистратору", "Следующий шаг",
    "Срок шага", "Код причины",
)


def d(text: str | None) -> date | None:
    return date.fromisoformat(text) if text else None


DESIGN = (
    ("NEUROCRIN", "5 MG / ML", "M", "BALKAN", "IZ", "dhp1",
     "2025-11-21", "2026-05-30", "2026-07-13", "2026-08-14", "2026-10-08"),
    ("NEUROCRIN", "15 MG / ML", "M", "BALKAN", "IZ", "dhp1",
     "2025-11-21", "2026-05-30", "2026-07-13", "2026-08-14", "2026-10-08"),
    ("LOXICAM", "8 MG / 2 ML", "M", "BALKAN", "IZ", "dhp1",
     "2026-01-07", "2026-06-20", "2026-06-30", "2026-08-04", "2026-10-08"),
    ("PANOLECT", "40 MG", "M", "BALKAN", "IZ", "dhp1",
     "2025-11-21", "2026-05-30", "2026-06-29", "2026-08-14", None),
    ("DEXAPAIN", "25 MG / ML", "M", "BALKAN", "ЧС", "dhp2",
     "2025-02-24", None, "2025-08-25", "2025-10-16", "2026-01-05"),
    ("REGIMED", "2 ML", "M", "BALKAN", "ЧС", "dhp2",
     "2025-02-24", None, "2026-06-09", "2026-07-20", "2026-09-28"),
    ("KORTIPAN", "1 ML", "M", "BALKAN", "ЧС", "dhp2",
     "2025-02-24", None, "2026-06-09", "2026-07-20", "2026-09-28"),
    ("GESTERIOL", "10 MG", "M", "RENATA", "ЧС", "dhp2",
     "2025-03-14", None, "2025-12-17", "2026-01-22", "2026-03-27"),
    ("FINOTERB", "250 MG", "M", "RENATA", "ЧС", "dhp2",
     "2025-03-14", None, "2025-12-17", "2026-01-22", "2026-06-09"),
    ("ROXIVEN", "20 MG", "M", "RENATA", "ЧС", "dhp2",
     "2025-03-14", None, "2026-01-29", "2026-03-27", "2026-07-20"),
)


def tracker(
    path: Path, rows=DESIGN, split: bool = False,
    norms: dict | None = None, extra: dict | None = None,
) -> Path:
    wb = Workbook()
    ws = wb.active
    ws.title = "Е"
    above, main, below = list(ABOVE), list(MAIN), list(BELOW)
    if split:
        above += SPLIT
        below += [None] * len(SPLIT)
    ws.append(above)
    ws.append(main)
    ws.append(below)
    for tm, dose, cat, mfg, owner, code, af, ai, aj, at, av in rows:
        values = [
            tm, dose, "INJ", cat, mfg, owner, code, "Комментарий JS",
            "Комментарий ИЗ", None, d(af), None, None, d(ai), d(aj),
            d(af) + timedelta(days=PLAN_RU_DAYS), None, None, d(at), None,
            d(av),
        ]
        if split:
            values += [None] * len(SPLIT)
        for column, value in (extra or {}).get(tm, {}).items():
            values[column] = value
        ws.append(values)
    if norms is not None:
        sheet = wb.create_sheet("Нормативы")
        sheet.append(["Код", "Значение", "Описание"])
        for name, value in norms.items():
            sheet.append([name, value, "норма"])
    wb.save(path)
    return path


def settings(**kw) -> an.Settings:
    return an.Settings(
        today=TODAY, managers={"ЧС": "Чоми", "IZ": "Исфандиер"}, **kw,
    )


def items_of(path: Path) -> list[an.Item]:
    return [
        an.Item(id=i, **{k: v for k, v in row.items() if k != "extra_json"})
        for i, row in enumerate(read_rgs(path).items, start=1)
    ]


async def _upload(
    env, path: Path, market: str = "AZ", when: str = "2026-11-23",
):
    owner = await env.owner()
    with open(path, "rb") as f:
        response = await owner.post(
            "/api/imports/rgs",
            params={"market": market, "data_date": when},
            files={"file": (path.name, f.read(), XLSX)},
        )
    assert response.status_code == 200, response.text
    return owner


async def _loaded(env, market: str = "AZ"):
    return await _upload(env, EXAMPLE, market)


@pytest.fixture
def today(monkeypatch):
    monkeypatch.setattr(config, "RGS_TODAY", TODAY)


def test_reader():
    result = read_rgs(EXAMPLE)
    assert result.report["rows"] == 69
    assert result.report["new"] == 5
    assert result.report["missing"]["Е"] == ["ru_date"]
    assert result.report["unknown_statuses"] == {}
    assert result.report["norms_sheet"] is False


def test_statuses():
    assert known_status("dhp2") and known_status("sdca")
    assert known_status("dboc") and known_status("dbd")
    assert not known_status("zz")


def test_old_dates_are_empty(tmp_path):
    path = tracker(tmp_path / "t.xlsx", extra={
        "DEXAPAIN": {14: date(1900, 1, 5)},
    })
    result = read_rgs(path)
    row = next(i for i in result.items if i["tm"] == "DEXAPAIN")
    assert row["submitted"] is None
    assert result.report["bad_dates"] == {"submitted": 1}


def test_design_cases(tmp_path):
    items = items_of(tracker(tmp_path / "t.xlsx"))
    s = settings(split=False)
    by = {(i.tm, i.dose): an.evaluate(i, s) for i in items}
    neuro = by[("NEUROCRIN", "5 MG / ML")]
    assert neuro.status.by_date == "dhp2" and neuro.status.issue
    assert (neuro.cycle.fact, neuro.cycle.tone) == (234, "red")
    assert (neuro.delay.fact, neuro.delay.tone) == (144, "red")
    assert neuro.due == date(2026, 2, 19)
    assert by[("LOXICAM", "8 MG / 2 ML")].delay.fact == 84
    assert neuro.spans["e4"].fact == 32 and neuro.spans["e4"].tone == "grn"
    assert neuro.spans["e5"].fact == 55 and neuro.spans["e5"].tone == "grn"
    finoterb = by[("FINOTERB", "250 MG")]
    assert (finoterb.spans["e5"].fact, finoterb.spans["e5"].tone) == (
        138, "red",
    )
    dexa = by[("DEXAPAIN", "25 MG / ML")]
    assert dexa.ru.plan == date(2026, 9, 7)
    assert (dexa.ru.days, dexa.ru.tone) == (-80, "red")
    assert neuro.ru.plan == date(2027, 6, 4)
    assert (neuro.ru.days, neuro.ru.tone) == (190, "grn")
    assert neuro.spans["e1"].tone == "na"
    assert neuro.spans["e6"].running and neuro.spans["e6"].fact == 49


def test_plan_ru_soon():
    item = an.Item(
        id=1, tm="X", category="FS", task_date=date(2026, 1, 1),
        plan_ru=date(2026, 11, 27),
    )
    ru = an.ru_plan(item, settings())
    assert (ru.plan, ru.days, ru.tone) == (date(2026, 11, 27), 1, "amb")


def test_plan_ru_only_from_tracker():
    item = an.Item(
        id=1, tm="X", category="M", task_date=date(2025, 3, 14),
        plan_ru=date(2027, 3, 5),
    )
    ru = an.ru_plan(item, settings())
    assert (ru.plan, ru.days, ru.tone) == (date(2027, 3, 5), 99, "grn")
    item.plan_ru = None
    ru = an.ru_plan(item, settings())
    assert (ru.plan, ru.days, ru.tone) == (None, None, "na")
    data = an.overview([item], settings(), an.Scope())
    k7 = next(k for k in data["kpis"] if k["key"] == "k7")
    assert k7["value"] is None and data["ru_due"] == []
    assert data["months"]["no_plan"] == 1


def test_plan_ru_column_priority():
    names = ["TM ENG", "Пл-РУ", "План получение РУ"]
    assert hd.resolve(names, {})["plan_ru"] == 2
    assert hd.resolve(names[:2], {})["plan_ru"] == 1


def test_analysis_date_splits_stages():
    item = an.Item(
        id=1, tm="X", category="M", task_date=date(2026, 1, 1),
        dossier_analysis=date(2026, 2, 1), submitted=date(2026, 3, 1),
    )
    e = an.evaluate(item, settings(split=False))
    assert (e.spans["e1"].fact, e.spans["e23"].tone) == (31, "na")
    assert e.spans["t1"].fact == 59 and e.spans["e2"].tone == "na"
    steps = {x["key"]: x for x in an.product(item, settings(split=False))[
        "steps"]}
    assert steps["e23"]["fact"] is None and steps["e23"]["tone"] == "grn"
    item.dossier_ready = date(2026, 1, 21)
    e = an.evaluate(item, settings(split=False))
    assert e.spans["e1"].fact == 20


def test_design_kpis(tmp_path):
    items = items_of(tracker(tmp_path / "t.xlsx"))
    data = an.overview(items, settings(split=False), an.Scope())
    kpis = {k["key"]: (k["value"], k["tone"]) for k in data["kpis"]}
    assert kpis == {
        "k1": (0, "red"), "k2": (286, "red"), "k3": (196, "red"),
        "k4": (0, "grn"), "k7": (6, "red"), "k5": (None, "na"),
    }
    assert data["kpis"][0]["base"] == "0 из 10 поданных"
    assert [f["count"] for f in data["funnel"]] == [0, 0, 1, 9, 0]
    assert [r["tm"] for r in data["funnel"][2]["items"]] == ["PANOLECT"]
    assert len(data["funnel"][3]["items"]) == 9
    assert "managers" not in data and "checks" not in data
    assert [r["days"] for r in data["ru_due"]] == [-80, -80, -80, -62,
                                                   -62, -62]
    assert data["months"]["overdue"] == 6
    t1 = next(s for s in data["stages"] if s["key"] == "t1")
    assert (t1["fact"], t1["norm"], t1["tone"]) == (286, 90, "red")


def test_status_rules():
    s = settings()
    base = {"id": 1, "tm": "X", "task_date": date(2026, 1, 1)}
    ahead = an.evaluate(an.Item(**base, status_code="dct"), s)
    assert ahead.status.issue is None
    missing = an.evaluate(an.Item(**base, status_code="dha"), s)
    assert "даты для него" in missing.status.issue
    floating = an.evaluate(an.Item(
        **base, status_code="dhp", submitted=date(2026, 3, 1),
        exp1_paid=date(2026, 4, 1),
    ), s)
    assert floating.status.issue is None and floating.group == "exp1"
    no_split = an.evaluate(
        an.Item(**base, status_code="dh"), settings(split=False),
    )
    assert no_split.status.issue is None


def test_data_checks():
    s = settings()
    item = an.Item(
        id=1, tm="X", status_code="zz", task_date=date(2026, 5, 1),
        submitted=date(2026, 4, 1), exp1_paid=date(2026, 12, 20),
        step_due=date(2026, 11, 1), next_step="Ответ на запрос",
    )
    kinds = Counter(c["kind"] for c in an.evaluate(item, s).checks)
    assert kinds == {
        "unknown": 1, "order": 1, "future": 1, "no_category": 1,
        "step": 1,
    }
    planless = an.Item(id=2, tm="Y", category="M", status_code="dc")
    assert [c["kind"] for c in an.evaluate(planless, s).checks] == [
        "no_task",
    ]


def test_running_stage_and_delay():
    s = settings()
    item = an.Item(
        id=1, tm="X", category="M", task_date=date(2026, 1, 1),
        submitted=date(2026, 3, 1), exp1_paid=None,
    )
    ev = an.evaluate(item, s)
    assert ev.spans["e4"].running and ev.spans["e4"].fact == 270
    assert ev.spans["e4"].tone == "red"
    ahead = an.evaluate(an.Item(
        id=2, tm="Y", category="M", task_date=date(2026, 10, 27),
    ), s)
    assert ahead.delay.fact == 0 and ahead.delay.tone == "grn"
    late = an.evaluate(an.Item(
        id=3, tm="Z", category="M", task_date=date(2026, 7, 29),
    ), s)
    assert (late.delay.fact, late.delay.tone) == (30, "amb")


def test_scope_filters(tmp_path):
    items = items_of(tracker(tmp_path / "t.xlsx"))
    s = settings(split=False)
    only = an.overview(items, s, an.Scope(tms=("NEUROCRIN",)))
    assert only["in_work"] == 2
    assert only["kpis"][1]["value"] == 234
    year = an.overview(items, s, an.Scope(year=2026))
    assert year["in_work"] == 1
    assert only["filters"]["years"] == [
        {"value": "2026", "count": 1}, {"value": "2025", "count": 9},
    ]
    assert len(only["filters"]["products"]) == 10
    one = an.overview(items, s, an.Scope(
        tms=("NEUROCRIN · INJ · 5 MG / ML",),
    ))
    assert one["in_work"] == 1


async def test_norms_sheet(env, tmp_path, today):
    path = tracker(tmp_path / "t.xlsx", norms={"E1": 90, "К1_цель": 80})
    owner = await _upload(env, path)
    data = (await owner.get("/api/rgs/AZ/overview")).json()
    t1 = next(s for s in data["stages"] if s["key"] == "t1")
    assert (t1["norm"], t1["red"]) == (97, 146)
    kpis = {k["key"]: k for k in data["kpis"]}
    assert kpis["k1"]["goal"] == 80
    assert (kpis["k2"]["goal"], kpis["k2"]["red"]) == (97, 146)


async def test_split_columns(env, tmp_path, today):
    path = tracker(tmp_path / "t.xlsx", split=True, extra={
        "PANOLECT": {21: date(2026, 2, 1), 22: date(2026, 2, 3)},
    })
    owner = await _upload(env, path)
    products = (await owner.get("/api/rgs/AZ/products")).json()
    pan = next(i for i in products["items"] if i["tm"] == "PANOLECT")
    card = (await owner.get(f"/api/rgs/AZ/products/{pan['id']}")).json()
    steps = {s["key"]: s for s in card["steps"]}
    assert (steps["e1"]["fact"], steps["e1"]["tone"]) == (72, "grn")
    assert steps["e23"]["fact"] == 148 and not steps["e23"]["total"]


async def test_no_split_columns(env, tmp_path, today):
    path = tracker(tmp_path / "t.xlsx")
    assert read_rgs(path).report["missing"]["Е"] == ["generic"]
    owner = await _upload(env, path)
    data = (await owner.get("/api/rgs/AZ/overview")).json()
    stages = {s["key"]: s for s in data["stages"]}
    assert not {"e1", "e4", "e6", "e23"} & set(stages)
    assert stages["t1"]["fact"] == 286
    assert data["split"] is False
    products = (await owner.get("/api/rgs/AZ/products")).json()
    neuro = products["items"][0]
    card = (await owner.get(f"/api/rgs/AZ/products/{neuro['id']}")).json()
    steps = {s["key"]: s for s in card["steps"]}
    assert steps["e23"]["total"] is True
    assert [c["label"] for c in card["comments"]] == [
        "JS / IZ (Comments)", "Комментарии ИЗ и ЧС",
    ]


async def test_api_views(env, tmp_path, today):
    owner = await _upload(env, tracker(tmp_path / "t.xlsx"))
    data = (await owner.get("/api/rgs/AZ/products")).json()
    assert data["counts"]["exp1"] == 1 and data["counts"]["exp2"] == 9
    assert data["counts"]["red_cycle"] == 10
    assert data["counts"]["all"] == 10
    assert "check" not in data["counts"]
    assert data["counts"]["red_ru"] == 6
    assert [m["name"] for m in data["managers"]] == ["Чоми", "Исфандиер"]
    mine = (await owner.get(
        "/api/rgs/AZ/products", params={"mgr": "Исфандиер"},
    )).json()
    assert len(mine["items"]) == 4
    meta = (await owner.get("/api/rgs/AZ/meta")).json()
    assert "checks" not in meta and meta["today"] == "2026-11-26"
    gone = await owner.get("/api/rgs/AZ/checks")
    assert gone.status_code == 404
    listed = (await owner.get("/api/imports", params={"kind": "rgs"}))
    imp_id = listed.json()[0]["id"]
    report = (await owner.get(f"/api/imports/{imp_id}")).json()["report"]
    checks = report["checks"]
    assert checks["count"] == 3 and checks["items"][0]["row"] >= 4
    assert {c["tm"] for c in checks["items"]} == {"NEUROCRIN", "LOXICAM"}
    picked = (await owner.get(
        "/api/rgs/AZ/overview",
        params=[("tm", "NEUROCRIN"), ("tm", "LOXICAM")],
    )).json()
    assert picked["in_work"] == 3
    overdue = (await owner.get(
        "/api/rgs/AZ/months/overdue", params={"tm": "DEXAPAIN"},
    )).json()
    assert overdue["count"] == 1
    variant = overdue["groups"][0]["rows"][0]["variants"][0]
    assert variant["ru_plan"] < meta["today"]
    bad = await owner.get("/api/rgs/AZ/months/2027-13")
    assert bad.status_code == 422


async def test_access(env):
    await _loaded(env)
    await env.user("az", "viewer", markets=["AZ"], grants=["module:rgs"])
    await env.user("kz", "viewer", markets=["KZ"], grants=["module:rgs"])
    az = await env.login("az")
    kz = await env.login("kz")
    assert (await az.get("/api/rgs/AZ/overview")).status_code == 200
    assert (await kz.get("/api/rgs/AZ/overview")).status_code == 404
    meta = (await kz.get("/api/rgs/KZ/meta")).json()
    assert meta["loaded"] is False
    upload = await az.post(
        "/api/imports/rgs", params={"market": "AZ"},
        files={"file": ("x.xlsx", b"x", XLSX)},
    )
    assert upload.status_code == 403


async def test_export_products(env, tmp_path, today):
    owner = await _upload(env, tracker(tmp_path / "t.xlsx"))
    response = await owner.get(
        "/api/rgs/AZ/products.xlsx", params={"view": "red_ru"},
    )
    assert response.status_code == 200
    rows = list(
        load_workbook(BytesIO(response.content), read_only=True)
        .worksheets[0].iter_rows(values_only=True)
    )
    assert rows[0][0] == "ТМ"
    assert len(rows) == 1 + 6
    assert {r[8] for r in rows[1:]} == {"Чоми"}
    audit = (await owner.get("/api/audit?action=rgs_export")).json()
    assert audit["items"][0]["details"]["rows"] == 6
    assert audit["items"][0]["market_code"] == "AZ"


async def test_own_rows_only(env):
    await _loaded(env)
    owners = Counter(i["owner"] for i in read_rgs(EXAMPLE).items)
    name, count = owners.most_common(1)[0]
    await env.user(
        "vi", "viewer", markets=["AZ"], grants=["module:rgs"], names=name,
    )
    viewer = await env.login("vi")
    data = (await viewer.get("/api/rgs/AZ/products")).json()
    counts = data["counts"]
    assert counts[""] + counts["stop"] + counts["pause"] == count
    export = await viewer.get("/api/rgs/AZ/products.xlsx")
    assert export.status_code == 403


def test_pause_group():
    items = items_of(EXAMPLE)
    s = settings()
    groups = Counter(i.group_code for i in items)
    paused = sum(
        n for g, n in groups.items() if g and "долгосроч" in g.casefold()
    )
    assert paused == 4
    assert sum(an.is_pause(i) for i in items) == paused
    assert not any(an.is_pause(i) and an.is_stop(i) for i in items)
    data = an.overview(items, s, an.Scope())
    assert data["paused"] == paused
    assert data["in_work"] + data["stopped"] + paused == len(items)
    assert all(not e.off for e in an.active_evs(items, s, an.Scope()))
    _, _, picked = an.product_evs(items, s, "pause", None, None, None)
    assert len(picked) == paused
    _, _, everyone = an.product_evs(items, s, None, None, None, None)
    assert not any(e.pause for e in everyone)


async def test_parked_lists(env):
    owner = await _loaded(env)
    overview = (await owner.get("/api/rgs/AZ/overview")).json()
    for kind, total in (
        ("paused", overview["paused"]), ("stops", overview["stopped"]),
    ):
        for by in ("comment", "manufacturer"):
            data = (await owner.get(
                f"/api/rgs/AZ/{kind}", params={"by": by},
            )).json()
            assert data["count"] == total
            assert sum(g["count"] for g in data["groups"]) == total
    paused = (await owner.get(
        "/api/rgs/AZ/paused", params={"by": "manufacturer"},
    )).json()
    makers = {
        r["manufacturer"] or an.NO_MAKER
        for g in paused["groups"] for r in g["rows"]
    }
    assert {g["name"] for g in paused["groups"]} == makers
    variant = paused["groups"][0]["rows"][0]["variants"][0]
    assert variant["group"] == "pause"
    bad = await owner.get("/api/rgs/AZ/paused", params={"by": "x"})
    assert bad.status_code == 422


async def test_removed_endpoints(env, tmp_path, today):
    owner = await _upload(env, tracker(tmp_path / "a.xlsx"))
    gone = await owner.get("/api/rgs/AZ/kpi")
    assert gone.status_code == 404
    gone = await owner.get("/api/rgs/AZ/changes")
    assert gone.status_code == 404


def test_invoice_and_payment_stages():
    item = an.Item(
        id=1, tm="X", category="M", task_date=date(2026, 1, 1),
        submitted=date(2026, 3, 1), exp1_invoice=date(2026, 3, 11),
        exp1_paid=date(2026, 3, 18),
    )
    assert an.invoice_wait(item) == 10
    assert an.payment_days(item) == 7
    item.exp2_invoice = date(2026, 5, 1)
    item.exp2_paid = date(2026, 5, 6)
    assert an.payment_days(item) == 12
    other = an.Item(
        id=2, tm="Y", category="M", task_date=date(2026, 1, 1),
        submitted=date(2026, 3, 1), exp1_invoice=date(2026, 3, 21),
    )
    data = an.overview([item, other], settings(), an.Scope())
    stages = {x["key"]: x for x in data["stages"]}
    assert (stages["inv1"]["fact"], stages["inv1"]["count"]) == (15, 2)
    assert (stages["pay"]["fact"], stages["pay"]["count"]) == (12, 1)
    assert stages["pay"]["norm"] is None and stages["pay"]["tone"] == "na"
    assert [x["key"] for x in data["stages"]].index("inv1") == 2
    assert (stages["exp2"]["fact"], stages["exp2"]["count"]) == (44, 1)


def test_days_at_registrar():
    s = settings()
    waiting = an.Item(
        id=1, tm="X", category="M", task_date=date(2026, 1, 1),
        submitted=date(2026, 11, 1),
    )
    done = an.Item(
        id=2, tm="Y", category="M", task_date=date(2026, 1, 1),
        submitted=date(2026, 3, 1), ru_date=date(2026, 9, 1),
    )
    assert an.at_registrar(waiting, s) == 25
    assert an.at_registrar(done, s) is None
    data = an.overview([waiting, done], s, an.Scope())
    reg = next(x for x in data["stages"] if x["key"] == "reg")
    assert (reg["fact"], reg["count"]) == (25, 1)


def test_signals():
    s = settings(split=False)
    no_invoice = an.Item(
        id=1, tm="A", category="M", task_date=date(2025, 1, 1),
        dossier_req=date(2025, 1, 5), dossier_analysis=date(2025, 3, 1),
        submitted=date(2026, 8, 1),
    )
    fresh = an.Item(
        id=2, tm="B", category="M", task_date=date(2025, 1, 1),
        submitted=date(2026, 11, 1),
    )
    no_dossier = an.Item(
        id=3, tm="C", category="M", task_date=date(2026, 1, 1),
        dossier_req=date(2026, 2, 1),
    )
    got_ru = an.Item(
        id=4, tm="D", category="M", task_date=date(2024, 1, 1),
        ru_date=date(2025, 1, 1),
    )
    evs = [
        an.evaluate(i, s) for i in (no_invoice, fresh, no_dossier, got_ru)
    ]
    out = {x["key"]: x for x in an.signals(evs, s)}
    assert set(out) == {"s2", "s4"}
    assert out["s4"]["items"][0]["days"] == 117
    assert out["s4"]["title"] == (
        "С подачи прошло больше 60 дн., 1-го инвойса нет"
    )
    assert out["s2"]["title"] == (
        "Досье запросили больше 3 мес. назад, досье нет"
    )
    tight = settings(split=False, norms=Norms({"s4": 10}))
    hits = an.signals([an.evaluate(fresh, tight)], tight)
    assert [x["key"] for x in hits] == ["s4"]


def test_parked_only_in_funnel_total():
    s = settings()
    items = [
        an.Item(
            id=n, tm=tm, category="M", group_code=group,
            task_date=date(year, 1, 1), submitted=date(year, 2, 1),
        )
        for n, (tm, group, year) in enumerate((
            ("A", None, 2026), ("B", "СТОП", 2025),
            ("C", "03 долгосрочная подготовка", 2026),
        ), start=1)
    ]
    data = an.overview(items, s, an.Scope())
    assert (data["in_work"], data["stopped"], data["paused"]) == (1, 1, 1)
    assert data["filters"]["years"] == [{"value": "2026", "count": 1}]
    assert [p["tm"] for p in data["filters"]["products"]] == ["A"]
    assert sum(f["count"] for f in data["funnel"]) == 1


def test_second_invoice_signal_only_for_drugs():
    s = settings()
    evs = [
        an.evaluate(an.Item(
            id=n, tm=cat, category=cat, task_date=date(2025, 1, 1),
            submitted=date(2025, 6, 1), exp1_paid=date(2025, 7, 1),
        ), s)
        for n, cat in enumerate(("M", "FS", "MD"), start=1)
    ]
    (hit,) = an.signals(evs, s)
    assert hit["key"] == "s6" and hit["drugs_only"]
    assert [r["tm"] for r in hit["items"]] == ["M"]


def test_signal_norm_codes():
    assert parse([["С4", 45], ["S2", "120"]]) == {"s4": 45, "s2": 120}
