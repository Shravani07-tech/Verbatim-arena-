# 2-minute demo video script

Record at 1080p, browser zoomed to 110%. Start the stack first (`make up`, or API + web locally) and warm it up
by running one claim, so nothing is slow on camera.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Home page hero. | "AI fact-checkers have a fatal flaw: the same model writes the verdict *and* the evidence, so it can invent a citation and sound sure. Verbatim Arena separates the two. The AI proposes, plain code checks." |
| 0:20–0:50 | Upload tab → choose a short debate clip (or Paste tab with the sample debate) → *Check claims*. The live page fills: segments, claims, *CHECKING* badges turning into verdicts. | "Audio goes to Whisper, claims are extracted, each one is searched on the web, and an LLM judge must copy an exact sentence from a source." |
| 0:50–1:15 | Click a SUPPORTED claim. Evidence panel: highlighted sentence inside the real page, badges *quote exists · numbers match · subject anchored*. | "This highlight isn't the model's text. It's the source's own words, located by code, with the numbers and the subject checked too." |
| 1:15–1:35 | Click the claim with **GATE OVERRULED THE MODEL** (e.g. the "10% of the brain" claim, or the FY22 GDP trap). Show the struck-through rejected quote or the *numbers disagree* badge. | "Here the model said CONTRADICTED, but its quote was stitched together from pieces of the page. It doesn't exist in the source, so the gate throws the verdict out. The model can be wrong; it can't make up evidence." |
| 1:35–1:50 | README benchmark table (or `eval/results.md`). | "On 40 labeled claims, the plain LLM's evidence was made up X% of the time. VerbatimAI: zero, and we publish where it still fails." |
| 1:50–2:00 | Arena page → scoreboard filling; then `make up` and the architecture diagram. | "And Arena: two AI agents debate while the gate keeps score of who stays honest. Five components, one command, all open source." |

Replace X with the made-up evidence rate from the README before recording.
