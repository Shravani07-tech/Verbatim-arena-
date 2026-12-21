from app.clients.base import SearchResult
from app.pipeline.credibility import tier
from app.pipeline.retrieve import to_sources


def test_tiers():
    assert tier("https://pib.gov.in/release") == "official"
    assert tier("https://www.isro.gov.in/Chandrayaan3.html") == "official"
    assert tier("https://www.who.int/news") == "official"
    assert tier("https://www.ncbi.nlm.nih.gov/pmc/1") == "official"  # a US government agency
    assert tier("https://www.nature.com/articles/x") == "research"
    assert tier("https://physics.stanford.edu/x") == "research"
    assert tier("https://www.thehindu.com/news") == "news"
    assert tier("https://en.wikipedia.org/wiki/Moon") == "reference"
    assert tier("https://www.jadetimes.com/post/x") == "other"
    assert tier("https://notgov.in.example.com") == "other"  # suffix checks are on the host's end only


def test_most_credible_source_becomes_s1():
    res = [SearchResult(url="https://blog.example.com/a", content="blog text"),
           SearchResult(url="https://en.wikipedia.org/wiki/A", content="wiki text"),
           SearchResult(url="https://www.isro.gov.in/a", content="isro text")]
    src = to_sources(res)
    assert [s.url for s in src.values()] == ["https://www.isro.gov.in/a", "https://en.wikipedia.org/wiki/A", "https://blog.example.com/a"]
    assert list(src) == ["S1", "S2", "S3"]
