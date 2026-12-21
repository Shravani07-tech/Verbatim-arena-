from app.pipeline.normalize import (
    loosen_with_map,
    negation_count,
    normalize,
    normalize_with_map,
    to_original_span,
)


def test_curly_quotes_dashes_and_case():
    assert normalize("It\u2019s \u201cBIG\u201d \u2014 really") == "it's \"big\" - really"


def test_whitespace_collapsed_and_trimmed():
    assert normalize("  a \n\t b   c  ") == "a b c"


def test_nfkc_and_invisible_chars():
    assert normalize("\ufb01ne\u00a0caf\u00e9\u200b!") == "fine caf\u00e9!"
    assert normalize("soft\u00adhyphen") == "softhyphen"


def test_index_map_points_back_to_original():
    original = "Hello,\n\n   \u201cWorld\u201d  wide"
    norm, idx = normalize_with_map(original)
    start = norm.find('"world"')
    s, e = to_original_span(idx, start, start + len('"world"'))
    assert original[s:e] == "\u201cWorld\u201d"


def test_loosen_keeps_decimal_points_inside_numbers():
    norm, idx = normalize_with_map("GDP grew 8.2%, (est.) in U.S.A.")
    loose, _ = loosen_with_map(norm, idx)
    assert loose == "gdp grew 8.2 est in u s a"


def test_negation_count():
    assert negation_count("it is not true and it isn't false") == 2
    assert negation_count("it is true") == 0
