from app.pipeline.cache import cache_key, find_cached, is_same_claim


def test_similar_claims_hit():
    assert is_same_claim("India's GDP grew 8.2% in FY24.", "india's gdp grew 8.2% in FY24")
    assert is_same_claim("The Eiffel Tower was completed in 1889", "The Eiffel Tower was completed in 1889.")
    assert is_same_claim("In 1889 the Eiffel Tower was completed", "The Eiffel Tower was completed in 1889")


def test_different_numbers_never_hit():
    assert not is_same_claim("India's GDP grew 8.2% in FY24", "India's GDP grew 7.2% in FY24")
    assert not is_same_claim("India's GDP grew 8.2% in FY24", "India's GDP grew 8.2% in FY23")


def test_negation_never_hits():
    # token_set_ratio would score these 100 because one is a subset of the other
    assert not is_same_claim("The Great Wall is visible from space", "The Great Wall is not visible from space")


def test_different_claims_miss():
    assert not is_same_claim("Mars has two moons", "Jupiter has 95 moons")


def test_find_cached_returns_best_entry():
    entries = [(cache_key("Mars has two moons"), "c1"), (cache_key("India's GDP grew 8.2% in FY24"), "c2")]
    assert find_cached("India's GDP grew 8.2 % in FY24.", entries) == "c2"
    assert find_cached("India's GDP grew 9% in FY24", entries) is None


def test_cache_key_keeps_decimals():
    assert cache_key("It grew 8.2%, fast!") == "it grew 8.2% fast"
