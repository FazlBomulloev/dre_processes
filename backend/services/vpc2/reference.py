import hashlib
import json
import logging
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from backend import config

log = logging.getLogger(__name__)

UNCLASSIFIED = "Не классифицировано"
NO_COMMENT = (UNCLASSIFIED, "Без комментария")
NO_MATCH = (UNCLASSIFIED, "Не распознано")
KEY_LENGTH = 20
COMMENT_LENGTH = 200

_SPACES = re.compile(r"\s+")
_FIRST_ENTRY = re.compile(r"\s/\s|//")
_NOT_AFTER = r"(?<![0-9a-zа-яё])"

Reason = tuple[str, str]


@dataclass(frozen=True)
class Reference:
    form_groups: list
    stop_rules: list[tuple[Reason, tuple[re.Pattern, ...]]]
    reasons: dict[str, Reason]
    manual_kpi: dict[str, dict]
    cphi_dates: dict[str, str]
    kvpp: dict | None
    cphi: dict | None
    portfolio: dict[str, dict]


def _read(folder: Path, name: str) -> dict:
    path = folder / name
    if not path.exists():
        log.warning("ВПЦ2: справочник %s не найден", name)
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _pattern(key: str) -> re.Pattern:
    text = key.lower().replace("ё", "е")
    return re.compile(_NOT_AFTER + re.escape(text))


@lru_cache(maxsize=4)
def load(folder: Path) -> Reference:
    rules = _read(folder, "rules.json")
    return Reference(
        form_groups=rules.get("form_groups", []),
        stop_rules=[
            ((group, name), tuple(_pattern(k) for k in keys))
            for group, name, keys in rules.get("stop_rules", [])
        ],
        reasons={
            key: (group, name)
            for key, (group, name) in _read(folder, "reasons.json").items()
        },
        manual_kpi=rules.get("manual_kpi", {}),
        cphi_dates=rules.get("cphi_dates", {}),
        kvpp=_read(folder, "kvpp.json") or None,
        cphi=_read(folder, "cphi.json") or None,
        portfolio=_read(folder, "portfolio.json"),
    )


def current() -> Reference:
    return load(config.VPC2_REF_DIR)


def normalize(comment: str | None) -> str:
    text = (comment or "").replace("&nbsp;", " ").lower()
    text = text.replace("ё", "е")
    return _SPACES.sub(" ", text).strip()[:COMMENT_LENGTH]


def comment_key(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:KEY_LENGTH]


def _by_rules(ref: Reference, text: str) -> Reason | None:
    padded = f" {text} "
    for reason, patterns in ref.stop_rules:
        if any(p.search(padded) for p in patterns):
            return reason
    return None


def stop_reason(ref: Reference, comment: str | None) -> Reason:
    text = normalize(comment)
    if not text:
        return NO_COMMENT
    known = ref.reasons.get(comment_key(text))
    if known is not None:
        return known
    first = normalize(_FIRST_ENTRY.split(comment or "")[0])
    return (
        (_by_rules(ref, first) if first else None)
        or _by_rules(ref, text)
        or NO_MATCH
    )
