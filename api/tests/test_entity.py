from app.pipeline.entity import entity_check, proper_nouns


def test_acronyms():
    assert proper_nouns("ISRO launched a probe") == ["ISRO"]
    assert "GDP" in proper_nouns("India's GDP grew")
    assert proper_nouns("The U.S. has 50 states") == ["U.S."]


def test_multi_word_names():
    assert proper_nouns("He met Narendra Modi in New Delhi") == ["Narendra Modi", "New Delhi"]
    assert proper_nouns("The Bank of England raised rates") == ["Bank of England"]


def test_sentence_start_words_ignored_unless_clearly_a_name():
    assert proper_nouns("Scientists found water on Mars") == ["Mars"]
    assert proper_nouns("India's GDP grew 8.2% in FY24") == ["India", "GDP"]
    assert proper_nouns("New Delhi is the capital") == ["New Delhi"]
    assert proper_nouns("The economy grew fast") == []
    assert proper_nouns("Saturn has 146 moons") == ["Saturn"]
    assert proper_nouns("Scientists say water boils at 100 C") == []


def test_title_fallback():
    assert entity_check("ISRO launched a probe", "The agency launched it in 2023.", "ISRO - Wikipedia") is True


def test_anchor_by_surname_and_adjective():
    assert entity_check("Narendra Modi won in 2014", "Modi won a landslide.", "") is True
    assert entity_check("India's GDP grew", "The Indian economy expanded.", "") is True


def test_acronym_case_sensitive():
    assert entity_check("The US economy grew", "growth in the US was strong", "") is True
    assert entity_check("The US economy grew", "thus it grew for all of us", "") is False


def test_unrelated_evidence_fails_and_no_entities_skips():
    assert entity_check("Mars has two moons", "Jupiter has 95 known moons.", "Jupiter") is False
    assert entity_check("the economy grew fast", "anything", "") is None


def test_units_are_not_entities():
    assert proper_nouns("Water boils at 90 degrees Celsius at sea level") == []


def test_first_word_with_a_digit_is_a_name():
    assert "Chandrayaan-3" in proper_nouns("Chandrayaan-3 landed near the Moon's south pole in August 2023.")
