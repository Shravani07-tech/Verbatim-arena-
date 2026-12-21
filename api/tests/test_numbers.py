from app.pipeline.numbers import extract_numbers, number_check


def kinds(s):
    return [(n.kind, n.value) for n in extract_numbers(s)]


def test_percent_variants():
    assert kinds("grew 8.2%") == [("percent", 8.2)]
    assert kinds("grew 8.2 per cent") == [("percent", 8.2)]
    assert kinds("grew 8.2 percent") == [("percent", 8.2)]


def test_years_and_fiscal_years():
    assert kinds("in 2024") == [("year", 2024)]
    assert kinds("in FY24") == [("year", 2024)]
    assert kinds("in FY 2023-24") == [("year", 2024)]
    assert kinds("during 2023-24") == [("year", 2023), ("year", 2024)]


def test_commas_and_scale_words():
    assert kinds("1,400 people") == [("plain", 1400)]
    assert kinds("3.5 million") == [("plain", 3_500_000)]
    assert kinds("3,500,000") == [("plain", 3_500_000)]


def test_lakh_and_crore():
    assert kinds("1,40,000 people") == [("plain", 140_000)]
    assert kinds("5 lakh") == [("plain", 500_000)]
    assert kinds("\u20b95 crore") == [("money", 50_000_000)]
    assert kinds("2 lakh crore") == [("plain", 2e12)]


def test_money():
    assert kinds("$12 billion") == [("money", 12e9)]
    assert kinds("12 billion dollars") == [("money", 12e9)]


def test_hyphenated_names_are_not_numbers():
    assert kinds("COVID-19 spread") == []


def test_match_across_formats():
    assert number_check("3.5 million people", "a total of 3,500,000 people") == "match"
    assert number_check("India's GDP grew 8.2% in FY24", "GDP grew 8.2 per cent in 2023-24") == "match"


def test_one_percent_rounding_tolerance():
    assert number_check("1.4 billion people", "1,428,627,663 people") == "match"
    assert number_check("revenue was $100 million", "revenue was $100.9 million") == "match"
    assert number_check("grew 8.2%", "grew 8.3%") == "mismatch"


def test_mismatch_vs_absent():
    assert number_check("grew 8.2% in FY22", "grew 8.2% in FY24") == "mismatch"
    assert number_check("grew 8.2%", "growth was strong") == "absent"
    assert number_check("Paris is in France", "anything") == "n/a"


def test_per_number_checking_ignores_extra_numbers():
    assert number_check("grew 8.2%", "grew 8.2%, up from 7% a year earlier") == "match"


def test_year_can_come_from_nearby_context():
    assert number_check("grew 8.2% in 2024", "grew 8.2%", context="In 2024, the economy grew 8.2%.") == "match"
    assert number_check("grew 8.2% in 2024", "grew 8.2%") == "absent"
