from app.db import Database
from app.models import Judgment, Source
from app.pipeline.gate import gate

MAIN = "The Eiffel Tower was completed on 31 March 1889 for the World's Fair in Paris."


def _sources(*extra: tuple[str, str]) -> dict[str, Source]:
    out = {"S1": Source(sid="S1", url="https://www.toureiffel.paris/en/history", title="History", raw_text=MAIN)}
    for i, (url, text) in enumerate(extra, start=2):
        out[f"S{i}"] = Source(sid=f"S{i}", url=url, title=f"Page {i}", raw_text=text)
    return out


def _gate(sources, claim="The Eiffel Tower was completed in 1889."):
    return gate(Judgment(verdict="SUPPORTED", source_id="S1", quote=MAIN), sources, claim)


def test_other_sites_with_same_fact_corroborate():
    r = _gate(_sources(
        ("https://www.britannica.com/eiffel", "Some intro. The Eiffel Tower was completed in 1889 by Gustave Eiffel's firm."),
        ("https://en.wikipedia.org/wiki/Eiffel_Tower", "Construction finished in 1889, and the Eiffel Tower opened for the fair."),
    ))
    assert r.final_verdict == "SUPPORTED"
    assert [c.sid for c in r.corroboration] == ["S2", "S3"]
    assert "1889" in r.corroboration[0].sentence


def test_wrong_number_or_same_site_does_not_corroborate():
    r = _gate(_sources(
        ("https://www.britannica.com/eiffel", "The Eiffel Tower was completed in 1890 after delays."),
        ("https://www.toureiffel.paris/en/other", "The Eiffel Tower was completed in 1889, the official site says."),
    ))
    assert r.corroboration == []


def test_unverifiable_gets_no_corroboration():
    r = gate(Judgment(verdict="UNVERIFIABLE"), _sources(("https://b.com", "The Eiffel Tower was completed in 1889.")),
             "The Eiffel Tower was completed in 1889.")
    assert r.corroboration == []


def test_corroboration_is_saved_and_shown(tmp_path):
    db = Database(str(tmp_path / "t.db"))
    sid = db.create_session("t")
    seg = db.add_segment(sid, 0, "x")
    cid = db.add_claim(sid, seg["id"], "The Eiffel Tower was completed in 1889.", "eiffel", "factual", None)
    srcs = _sources(("https://www.britannica.com/eiffel", "The Eiffel Tower was completed in 1889 by Eiffel's firm."))
    db.save_sources(cid, srcs)
    r = _gate(srcs)
    db.save_verdict(cid, Judgment(verdict="SUPPORTED", source_id="S1", quote=MAIN), r, cached=False, latency_ms=5)
    v = db.claim_view(cid)["verdict"]
    assert v["corroboration"][0]["tier"] == "reference"
    assert db.get_judgment_and_result(cid)[1].corroboration[0].sid == "S2"
