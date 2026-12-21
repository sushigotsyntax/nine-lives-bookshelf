"""Search ranking regressions, run against the real frontend JS.

The language filter once gave single-language records such a large
bonus that independently-published knockoffs (English-only, no
readers) outranked the actual book, which lists many languages
because it is widely translated.
"""

import json
import pathlib
import shutil
import subprocess

import pytest

SEARCH_JS = (
    pathlib.Path(__file__).resolve().parent.parent / "frontend" / "js" / "search.js"
)

HARNESS = """
global.window = global;
global.localStorage = { getItem: () => null, setItem: () => {} };
global.document = { getElementById: () => null };
eval(require("fs").readFileSync(process.argv[1], "utf8"));
const docs = JSON.parse(process.argv[2]);
const ranked = rankSearchResults(docs, process.argv[3], process.argv[4] || "");
console.log(JSON.stringify(ranked.map((d) => d.title + "|" + (d.author_name || [])[0])));
"""


def rank(docs, query, language="eng"):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not available")
    result = subprocess.run(
        [node, "-e", HARNESS, str(SEARCH_JS), json.dumps(docs), query, language],
        capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_real_book_beats_single_language_knockoff():
    docs = [
        {"title": "Atomic Habits", "author_name": ["Phil Graham"],
         "language": ["eng"], "want_to_read_count": 0, "ratings_count": 0,
         "edition_count": 1, "isbn": ["9798535811406"], "cover_i": 1},
        {"title": "Atomic Habits", "author_name": ["James Clear"],
         "language": ["eng", "hin", "ger", "fre", "spa", "jpn", "kor", "por"],
         "want_to_read_count": 50000, "ratings_count": 4000,
         "edition_count": 80, "isbn": ["9780735211292"], "cover_i": 2},
    ]
    assert rank(docs, "atomic habits")[0] == "Atomic Habits|James Clear"


def test_same_title_duplicates_collapse_to_best_copy():
    docs = [
        {"title": "Ikigai", "author_name": ["Knockoff"],
         "language": ["eng"], "want_to_read_count": 1},
        {"title": "Ikigai", "author_name": ["Héctor García"],
         "language": ["eng", "spa"], "want_to_read_count": 9000},
    ]
    ranked = rank(docs, "ikigai")
    assert ranked == ["Ikigai|Héctor García"]


def test_language_filter_still_excludes_other_languages():
    docs = [
        {"title": "Die Verwandlung", "author_name": ["Franz Kafka"],
         "language": ["ger"], "want_to_read_count": 99999},
        {"title": "Metamorphosis", "author_name": ["Franz Kafka"],
         "language": ["eng"], "want_to_read_count": 10},
    ]
    assert rank(docs, "metamorphosis kafka") == ["Metamorphosis|Franz Kafka"]


def test_indic_script_titles_are_not_stripped():
    docs = [
        {"title": "फ्रेंड्स", "author_name": ["Someone"],
         "language": ["hin"], "want_to_read_count": 5},
        {"title": "Friends", "author_name": ["Other"],
         "language": ["hin"], "want_to_read_count": 5000},
    ]
    assert rank(docs, "फ्रेंड्स", language="hin")[0].startswith("फ्रेंड्स|")
