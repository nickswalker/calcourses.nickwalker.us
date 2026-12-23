"""Merge spelling variants of measurer names.

Reviewed decisions live in data/measurer_names.json:
  aliases   canonical name -> variants that are published under it
  distinct  pairs that look alike but are different people

Nothing is merged on similarity alone. lint_tsv.py reports lookalikes that have
no decision yet, so they can be checked and added to one of the lists.
"""
from collections import Counter
from difflib import SequenceMatcher
from itertools import combinations
import json
from pathlib import Path
import re
import unicodedata

NAMES_FILE = Path(__file__).resolve().parents[1] / "data" / "measurer_names.json"

NICKNAMES = {
    "al": "albert", "andy": "andrew", "ben": "benjamin", "bernie": "bernard",
    "bill": "william", "bob": "robert", "chris": "christopher", "chuck": "charles",
    "dan": "daniel", "dave": "david", "dick": "richard", "don": "donald",
    "doug": "douglas", "ed": "edward", "fred": "frederick", "greg": "gregory",
    "jeff": "jeffrey", "jim": "james", "joe": "joseph", "ken": "kenneth",
    "larry": "lawrence", "matt": "matthew", "mike": "michael", "mitch": "mitchell",
    "nick": "nicholas", "pat": "patrick", "pete": "peter", "phil": "philip",
    "randy": "randall", "ray": "raymond", "rich": "richard", "rick": "richard",
    "rob": "robert", "ron": "ronald", "sam": "samuel", "steve": "steven",
    "stephen": "steven", "ted": "theodore", "tim": "timothy", "tom": "thomas",
    "tony": "anthony", "will": "william",
}


def split_measurers(text):
    """Split a "First Last; First Last" credit, collapsing stray whitespace."""
    names = (" ".join(name.split()) for name in (text or "").split(";"))
    return [name for name in names if name]


def load_names(path=NAMES_FILE):
    """Return (variant -> canonical, set of distinct pairs)."""
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    canonical_by_variant = {}
    for canonical, variants in data["aliases"].items():
        for variant in variants:
            if variant in data["aliases"] or variant in canonical_by_variant:
                raise ValueError(f"Conflicting measurer alias: {variant}")
            canonical_by_variant[variant] = canonical
    return canonical_by_variant, {frozenset(pair) for pair in data["distinct"]}


def canonical_measurers(text, canonical_by_variant):
    """Apply aliases to a credit, listing each person once."""
    names = (canonical_by_variant.get(name, name) for name in split_measurers(text))
    return "; ".join(dict.fromkeys(names))


def _key(name):
    """Lowercase ASCII words without middle initials or suffixes."""
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    words = re.findall(r"[a-z]+", ascii_name.lower())
    words = [w for w in words if w not in {"jr", "sr", "ii", "iii"}]
    return [w for i, w in enumerate(words) if len(w) > 1 or i == 0]


def _looks_alike(a, b):
    a, b = _key(a), _key(b)
    if not a or not b:
        return False
    first_a, first_b = (NICKNAMES.get(words[0], words[0]) for words in (a, b))
    if a[-1] == b[-1] and (
            first_a == first_b or first_a.startswith(first_b) or first_b.startswith(first_a)):
        return True
    return SequenceMatcher(None, " ".join(a), " ".join(b)).ratio() >= 0.9


def find_undecided_lookalikes(credits, canonical_by_variant, distinct):
    """Return [(name, count, name, count)] for similar names with no decision yet."""
    counts = Counter(
        name for credit in credits
        for name in split_measurers(canonical_measurers(credit, canonical_by_variant)))
    return [
        (a, counts[a], b, counts[b])
        for a, b in combinations(sorted(counts), 2)
        if frozenset((a, b)) not in distinct and _looks_alike(a, b)
    ]
