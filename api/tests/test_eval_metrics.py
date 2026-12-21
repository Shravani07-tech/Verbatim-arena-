from eval.run import Row, metrics, score_modes, strict_in_source

from app.models import Judgment, Source

SRC = {"S1": Source(sid="S1", url="u", title="Mars", raw_text="Mars has two small moons, Phobos and Deimos. It is red.")}


def test_strict_checker_only_forgives_whitespace_case_and_quote_style():
    assert strict_in_source("MARS has  two small moons, Phobos and Deimos.", SRC["S1"].raw_text)
    assert not strict_in_source("Mars has two moons, Phobos and Deimos.", SRC["S1"].raw_text)
    assert not strict_in_source("", SRC["S1"].raw_text)


def test_baseline_counts_invented_quote_as_made_up_but_gate_does_not_show_it():
    j = Judgment(verdict="CONTRADICTED", source_id="S1", quote="NASA says Mars has exactly three moons in total.")
    modes = score_modes("Mars has three moons", j, SRC)
    assert modes["A"]["final"] == "CONTRADICTED" and modes["A"]["evidence_real"] is False
    assert modes["C"]["final"] == "UNVERIFIABLE" and modes["C"]["evidence_real"] is None


def _row(label, a, c, real=True):
    return Row(id="x", claim="c", label=label, kind="true", note="",
               modes={"A": {"final": a, "evidence_real": real if a != "UNVERIFIABLE" else None},
                      "C": {"final": c, "evidence_real": True if c != "UNVERIFIABLE" else None}})


def test_metrics_abstaining_on_everything_does_not_win():
    rows = [_row("SUPPORTED", "SUPPORTED", "UNVERIFIABLE"), _row("CONTRADICTED", "CONTRADICTED", "UNVERIFIABLE"),
            _row("UNVERIFIABLE", "SUPPORTED", "UNVERIFIABLE", real=False)]
    a, c = metrics(rows, "A"), metrics(rows, "C")
    assert a["made_up_evidence_rate"] == 33.3 and a["accuracy_overall"] == 66.7
    assert c["abstention_rate"] == 100.0 and c["accuracy_overall"] == 33.3 and c["made_up_evidence_rate"] == 0.0
