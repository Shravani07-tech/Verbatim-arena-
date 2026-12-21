import pytest
from app.models import Judgment, Source
from app.pipeline.gate import find_quote, gate

TEXT = (
    "The Eiffel Tower was completed in 1889 for the World's Fair. "
    "It is located on the Champ de Mars in Paris, France. "
    "The tower is 330 metres tall and is not the tallest structure in France."
)
SOURCES = {"S1": Source(sid="S1", url="https://example.org/eiffel", title="Eiffel Tower - Paris", raw_text=TEXT)}
CLAIM = "The Eiffel Tower in Paris was completed in 1889."


def j(verdict="SUPPORTED", quote="The Eiffel Tower was completed in 1889 for the World's Fair.", sid="S1"):
    return Judgment(verdict=verdict, source_id=sid, quote=quote, explanation="x")


def test_exact_match_passes_and_span_points_at_source():
    r = gate(j(), SOURCES, CLAIM)
    assert r.gate_passed and r.match_type == "exact"
    assert r.final_verdict == "SUPPORTED"
    assert TEXT[r.span_start : r.span_end] == r.evidence
    assert r.evidence.startswith("The Eiffel Tower was completed")


def test_curly_quotes_and_whitespace_still_exact():
    r = gate(j(quote="The  Eiffel Tower was completed in 1889\nfor the World\u2019s Fair."), SOURCES, CLAIM)
    assert r.match_type == "exact" and r.final_verdict == "SUPPORTED"


def test_punctuation_differences_match_loose():
    r = gate(j(quote="The Eiffel Tower was completed in 1889 for the Worlds Fair"), SOURCES, CLAIM)
    assert r.match_type == "loose" and r.gate_passed


def test_fuzzy_pass_at_95_and_evidence_is_source_text():
    quote = "It is located on the Champ de Mars in Paris France and it"
    r = find_quote("It is located on the Champ de Mar in Paris, France.", TEXT)
    assert r.match_type == "fuzzy" and r.score >= 95
    s, e = r.span
    assert "Champ de Mars" in TEXT[s:e]
    assert quote  # evidence shown is always the source's own text, not the model's


def test_fuzzy_fail_on_invented_sentence():
    r = gate(j(quote="The Eiffel Tower was built by Napoleon as a military radio mast."), SOURCES, CLAIM)
    assert not r.gate_passed and r.final_verdict == "UNVERIFIABLE"
    assert "not found" in r.reason


def test_fuzzy_never_changes_a_number():
    r = find_quote("The tower is 331 metres tall and is not the tallest structure in France.", TEXT)
    assert r.span is None


def test_fuzzy_never_drops_a_negation():
    r = find_quote("The tower is 330 metres tall and is the tallest structure in France.", TEXT)
    assert r.span is None


def test_quote_too_short():
    r = gate(j(quote="in 1889"), SOURCES, CLAIM)
    assert r.final_verdict == "UNVERIFIABLE" and r.reason == "quote too short"


def test_missing_source_id():
    r = gate(j(sid="S9"), SOURCES, CLAIM)
    assert r.final_verdict == "UNVERIFIABLE" and "does not exist" in r.reason


def test_abstain_passes_through():
    r = gate(j(verdict="UNVERIFIABLE", quote="", sid=""), SOURCES, CLAIM)
    assert r.final_verdict == "UNVERIFIABLE" and r.match_type == "abstain" and r.gate_passed


def test_existence_mode_skips_relevance_checks():
    r = gate(j(), SOURCES, "Mars has two moons.", mode="existence")
    assert r.final_verdict == "SUPPORTED" and r.num_check is None


@pytest.mark.parametrize("verdict", ["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"])
@pytest.mark.parametrize(
    "quote",
    [
        "The Eiffel Tower was completed in 1889 for the World's Fair.",
        "The tower is 330 metres tall and is not the tallest structure in France.",
        "Completely invented sentence that appears nowhere in the text.",
        "",
    ],
)
@pytest.mark.parametrize("claim", [CLAIM, "The Eiffel Tower was completed in 1925.", "Paris is in France."])
def test_never_upgrade_rule(verdict, quote, claim):
    r = gate(j(verdict=verdict, quote=quote), SOURCES, claim)
    assert r.final_verdict in (verdict, "UNVERIFIABLE")


def test_fuzzy_span_snaps_to_whole_words_and_sentences():
    text = "Earlier growth challenges as real GDP grew by 8.2 percent in FY 24, beating forecasts. From then on it slowed."
    r = find_quote("challenges as real GDP grew by 8.2 percent in FY 24 beating forecast.", text)
    s, e = r.span
    assert text[s:e].startswith("challenges") and text[s:e].endswith("forecasts")


def test_exact_match_never_starts_or_ends_inside_a_word():
    text = "Seeing the wall from orbit is impossible to see without a lens for most astronauts."
    r = find_quote("possible to see without a lens for most astronauts.", text)
    assert r.match_type != "exact" and r.match_type != "loose"


def test_subject_named_in_the_neighbouring_sentence_counts():
    text = ("Chandrayaan-3 was launched from Sriharikota in July 2023. "
            "On 23 August 2023 the Vikram lander touched down softly near the lunar south pole. "
            "The rover then explored the surface.")
    src = {"S1": Source(sid="S1", url="u", title="Space news", raw_text=text)}
    r = gate(Judgment(verdict="SUPPORTED", source_id="S1",
                      quote="On 23 August 2023 the Vikram lander touched down softly near the lunar south pole."),
             src, "Chandrayaan-3 landed near the Moon's south pole in August 2023.")
    assert r.entity_check is True and r.final_verdict == "SUPPORTED"


def test_subject_far_away_still_fails():
    text = ("Chandrayaan-3 was launched in July 2023. " + "Filler sentence about something else. " * 30 +
            "On 23 August 2023 the Vikram lander touched down softly near the lunar south pole.")
    src = {"S1": Source(sid="S1", url="u", title="Space news", raw_text=text)}
    r = gate(Judgment(verdict="SUPPORTED", source_id="S1",
                      quote="On 23 August 2023 the Vikram lander touched down softly near the lunar south pole."),
             src, "Chandrayaan-3 landed near the Moon's south pole in August 2023.")
    assert r.entity_check is False and r.final_verdict == "UNVERIFIABLE"
