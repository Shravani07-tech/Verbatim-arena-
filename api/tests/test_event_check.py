from app.models import Judgment, Source
from app.pipeline.events import event_conflict
from app.pipeline.gate import gate


def test_relation_trap_is_caught():
    assert event_conflict("The Berlin Wall was built in 1989.", "The Berlin Wall fell on 9 November 1989.")


def test_same_event_in_other_words_passes():
    assert not event_conflict("The Eiffel Tower was completed in 1889.", "The tower was finished in March 1889.")
    assert not event_conflict("Chandrayaan-3 landed in 2023.", "Vikram touched down on 23 August 2023.")


def test_quote_without_event_words_is_left_alone():
    assert not event_conflict("The Berlin Wall was built in 1961.", "1961: the Berlin Wall.")


def test_claim_without_event_words_is_left_alone():
    assert not event_conflict("Mount Everest is 8,849 metres tall.", "Everest was first climbed in 1953.")


def test_gate_downgrades_supported_on_a_different_event():
    text = "The Berlin Wall fell on 9 November 1989, opening the border between East and West Berlin."
    src = {"S1": Source(sid="S1", url="u", title="History", raw_text=text)}
    r = gate(Judgment(verdict="SUPPORTED", source_id="S1", quote="The Berlin Wall fell on 9 November 1989"),
             src, "The Berlin Wall was built in 1989.")
    assert r.num_check == "match" and r.final_verdict == "UNVERIFIABLE" and "different event" in r.reason
