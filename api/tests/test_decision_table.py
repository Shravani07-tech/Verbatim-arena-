"""One test per row of the section 7b decision table, end to end through gate()."""
import itertools

import pytest

from app.models import Judgment, Source
from app.pipeline.gate import decide, gate

TEXT = (
    "India's GDP grew 8.2% in FY24, according to official estimates. "
    "In FY22, India's GDP grew 9.1% as the economy recovered. "
    "Jupiter has 95 officially recognised moons orbiting the planet. "
    "The Indian economy is the fifth largest economy in the world today."
)
SRC = {"S1": Source(sid="S1", url="https://example.org", title="Economy report", raw_text=TEXT)}


def run(verdict, claim, quote):
    return gate(Judgment(verdict=verdict, source_id="S1", quote=quote), SRC, claim)


Q_82 = "India's GDP grew 8.2% in FY24, according to official estimates."
Q_NO_NUM = "The Indian economy is the fifth largest economy in the world today."
Q_JUPITER = "Jupiter has 95 officially recognised moons orbiting the planet."


def test_row1_supported_match_pass():
    r = run("SUPPORTED", "India's GDP grew 8.2% in FY24", Q_82)
    assert (r.final_verdict, r.num_check, r.entity_check, r.relevance) == ("SUPPORTED", "match", True, "code-checked")


def test_row1_supported_na_pass():
    r = run("SUPPORTED", "India is the fifth largest economy in the world", Q_NO_NUM)
    assert r.final_verdict == "SUPPORTED" and r.num_check == "n/a" and r.relevance == "LLM-judged"


def test_row2_supported_mismatch_is_the_trap():
    r = run("SUPPORTED", "India's GDP grew 8.2% in FY22", Q_82)
    assert r.final_verdict == "UNVERIFIABLE" and r.num_check == "mismatch"
    assert "numbers disagree" in r.reason


def test_row3_supported_absent():
    r = run("SUPPORTED", "India's GDP grew 7% in FY23", Q_NO_NUM)
    assert r.final_verdict == "UNVERIFIABLE" and r.num_check == "absent"
    assert "doesn't contain the claimed figure" in r.reason


def test_row4_contradicted_mismatch_pass():
    r = run("CONTRADICTED", "India's GDP grew 6% in FY24", Q_82)
    assert (r.final_verdict, r.num_check, r.relevance) == ("CONTRADICTED", "mismatch", "code-checked")


def test_row4_contradicted_na_pass():
    r = run("CONTRADICTED", "India is the largest economy in the world", Q_NO_NUM)
    assert r.final_verdict == "CONTRADICTED" and r.num_check == "n/a"


def test_row5_contradicted_but_numbers_agree():
    r = run("CONTRADICTED", "India's GDP grew 8.2% in FY24", Q_82)
    assert r.final_verdict == "UNVERIFIABLE" and "agrees with the claim's numbers" in r.reason


def test_row6_contradicted_absent_pass_is_llm_judged():
    r = run("CONTRADICTED", "India's GDP shrank by 3% in 2019", Q_NO_NUM)
    assert (r.final_verdict, r.num_check, r.relevance) == ("CONTRADICTED", "absent", "LLM-judged")


def test_row7_entity_fail_downgrades_any_verdict():
    for v in ("SUPPORTED", "CONTRADICTED"):
        r = run(v, "Saturn has 95 moons", Q_JUPITER)
        assert r.final_verdict == "UNVERIFIABLE" and r.entity_check is False
        assert "isn't about the claim's subject" in r.reason


@pytest.mark.parametrize(
    "model,num,ent",
    list(itertools.product(["SUPPORTED", "CONTRADICTED", "UNVERIFIABLE"], ["match", "mismatch", "absent", "n/a"], [True, False, None])),
)
def test_decide_never_upgrades(model, num, ent):
    final, _, _ = decide(model, num, ent)
    assert final in (model, "UNVERIFIABLE")


def test_row5_exception_denial_that_repeats_the_figure_stays_contradicted():
    text = "The Berlin Wall was built in 1961 and fell in 1989. There is no evidence that humans use only 10% of their brains."
    src = {"S1": Source(sid="S1", url="u", title="History", raw_text=text)}
    r = gate(Judgment(verdict="CONTRADICTED", source_id="S1", quote="The Berlin Wall was built in 1961 and fell in 1989."),
             src, "The Berlin Wall was built in 1989.")
    assert r.final_verdict == "CONTRADICTED" and r.num_check == "match"
    r = gate(Judgment(verdict="CONTRADICTED", source_id="S1",
                      quote="There is no evidence that humans use only 10% of their brains."),
             src, "Humans use only 10% of their brains.")
    assert r.final_verdict == "CONTRADICTED"
