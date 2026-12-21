import { expect, test } from "vitest";
import { tier } from "@/lib/server/credibility";
import { toSources } from "@/lib/server/retrieve";
import { result } from "./fakes";

test("tiers", () => {
  expect(tier("https://pib.gov.in/release")).toBe("official");
  expect(tier("https://www.isro.gov.in/Chandrayaan3.html")).toBe("official");
  expect(tier("https://www.who.int/news")).toBe("official");
  expect(tier("https://www.ncbi.nlm.nih.gov/pmc/1")).toBe("official"); // a US government agency
  expect(tier("https://www.nature.com/articles/x")).toBe("research");
  expect(tier("https://physics.stanford.edu/x")).toBe("research");
  expect(tier("https://www.thehindu.com/news")).toBe("news");
  expect(tier("https://en.wikipedia.org/wiki/Moon")).toBe("reference");
  expect(tier("https://www.jadetimes.com/post/x")).toBe("other");
  expect(tier("https://notgov.in.example.com")).toBe("other"); // suffix checks are on the host's end only
});

test("the most credible source becomes S1", () => {
  const src = toSources([
    result({ url: "https://blog.example.com/a", content: "blog text" }),
    result({ url: "https://en.wikipedia.org/wiki/A", content: "wiki text" }),
    result({ url: "https://www.isro.gov.in/a", content: "isro text" }),
  ]);
  expect(Object.values(src).map((s) => s.url)).toEqual(["https://www.isro.gov.in/a", "https://en.wikipedia.org/wiki/A", "https://blog.example.com/a"]);
  expect(Object.keys(src)).toEqual(["S1", "S2", "S3"]);
});
