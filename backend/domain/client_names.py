"""Name handling shared by the legacy reader and the directory upgrade."""
import re

_DEMO = re.compile(r"\s+\((?:[^()]* )?Demo\)$", re.IGNORECASE)
_PARTICLES = {"da", "de", "del", "den", "der", "di", "dos", "du", "la", "van", "von"}
# Match the original surname characters in legacy records, including both
# simplified and traditional spellings where the importer recognises them.
_COMPOUND = {
    "\u6b27\u9633", "\u6b50\u967d",  # Ouyang
    "\u53f8\u9a6c", "\u53f8\u99ac",  # Sima
    "\u4e0a\u5b98",                  # Shangguan
    "\u8bf8\u845b", "\u8af8\u845b",  # Zhuge
    "\u590f\u4faf",                  # Xiahou
    "\u7687\u752b",                  # Huangfu
    "\u6155\u5bb9",                  # Murong
    "\u4e1c\u65b9", "\u6771\u65b9",  # Dongfang
    "\u5c09\u8fdf",                  # Yuchi
    "\u957f\u5b59", "\u9577\u5b6b",  # Zhangsun
}


def split_name(name: str) -> tuple[str, str]:
    """Infer parts only when a client has not supplied them."""
    personal = _DEMO.sub("", name.strip()).strip()
    if personal.count(",") == 1:
        family, given = personal.split(",")
        if family.strip() and given.strip() and given.strip().lower().rstrip(".") not in {"jr", "sr", "ii", "iii", "iv"}:
            return given.strip(), family.strip()
    if re.fullmatch(r"[\u3400-\u9fff]{2,4}", personal):
        boundary = 2 if len(personal) > 2 and personal[:2] in _COMPOUND else 1
        return personal[boundary:], personal[:boundary]
    words = personal.split()
    if len(words) < 2:
        return personal, ""
    boundary = len(words) - 1
    if boundary > 1 and words[-1].lower().rstrip(".") in {"jr", "sr", "ii", "iii", "iv"}:
        boundary -= 1
    while boundary > 1 and words[boundary - 1].casefold() in _PARTICLES:
        boundary -= 1
    return " ".join(words[:boundary]), " ".join(words[boundary:])


def display_name(first: str, last: str, previous: str = "") -> str:
    """Keep the spelling, order and demo label of an unchanged legacy name."""
    if previous and split_name(previous) == (first, last):
        return previous
    label = _DEMO.search(previous)
    return " ".join(part for part in (first, last) if part) + (label.group() if label else "")
