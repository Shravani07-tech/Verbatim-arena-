# Benchmark results

40 hand-labeled claims (15 true, 15 false, 5 traps, 5 unverifiable). Judge model: `openai/gpt-oss-120b`. All three modes use the **same retrieved sources and the same judge output**; only the checks differ. Errors (API failures, excluded from metrics): 10.

| Mode | Made-up evidence | Real-but-wrong evidence | Accuracy (answered) | Abstention | Overall accuracy | Answered |
|---|---|---|---|---|---|---|
| A. Baseline (judge only) | **7.4%** (2) | 3.7% | 96.3% | 10.0% | 96.7% | 27/30 |
| B. + Existence check | **0.0%** (0) | 3.7% | 96.3% | 10.0% | 96.7% | 27/30 |
| C. VerbatimAI (full gate) | **0.0%** (0) | 4.2% | 95.8% | 20.0% | 86.7% | 24/30 |

Median latency per claim (search + judge): **15371 ms**. The gate itself adds well under 50 ms.

**Definitions.** *Made-up evidence*: answered verdicts whose displayed quote is not in the cited source (independent strict check: only whitespace, case and quote-style differences allowed). *Real-but-wrong evidence*: answered verdicts whose quote is real but whose verdict disagrees with the label (automatic proxy for the spec's hand-labeled 'quote exists but doesn't support the verdict'). *Accuracy (answered)*: correct among non-UNVERIFIABLE verdicts. *Overall accuracy* counts an abstention as correct only when the label is UNVERIFIABLE, so abstaining on everything cannot win.

## Trap claims

Each trap has a real sentence that is easy to quote but is about a different year or event.

| Claim | Label | A. Baseline | B. + Existence | C. VerbatimAI | Gate reason (C) |
|---|---|---|---|---|---|
| India overtook China as the world's most populous country in 2020. | CONTRADICTED | CONTRADICTED | CONTRADICTED | UNVERIFIABLE | quote agrees with the claim's numbers |
| The Berlin Wall was built in 1989. | CONTRADICTED | CONTRADICTED | CONTRADICTED | UNVERIFIABLE | quote agrees with the claim's numbers |
| Chandrayaan-3 landed on the Moon in 2019. | CONTRADICTED | CONTRADICTED | CONTRADICTED | CONTRADICTED | all checks passed |

## Every claim

| ID | Claim | Label | Model | A | B | C | Quote match | Numbers | Subject | Latency |
|---|---|---|---|---|---|---|---|---|---|---|
| t01 | The Eiffel Tower was completed in 1889. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 3559 ms |
| t02 | Mount Everest's official height is 8,849 metres. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 3122 ms |
| t03 | Water boils at 100 degrees Celsius at sea level. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | – | 1889 ms |
| t04 | The Apollo 11 mission landed humans on the Moon in 1969. | SUPPORTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| t05 | India overtook China as the world's most populous country in 2023. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 6707 ms |
| t06 | Neil Armstrong was the first person to walk on the Moon. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 16207 ms |
| t07 | The Berlin Wall fell in 1989. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 13422 ms |
| t08 | Jupiter is the largest planet in the Solar System. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 29568 ms |
| t09 | ISRO's Chandrayaan-3 landed near the Moon's south pole in August 2023. | SUPPORTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| t10 | An adult human skeleton has 206 bones. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | loose | match | – | 15966 ms |
| t11 | Light travels at about 299,792 kilometres per second in a vacuum. | SUPPORTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| t12 | The Amazon is the largest tropical rainforest in the world. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 14953 ms |
| t13 | Marie Curie won Nobel Prizes in both physics and chemistry. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 17702 ms |
| t14 | The Great Wall of China cannot be seen with the naked eye from the Moon. | SUPPORTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| t15 | Canberra is the capital of Australia. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 12951 ms |
| f01 | The Great Wall of China is visible from the Moon with the naked eye. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 14492 ms |
| f02 | Humans only use 10% of their brains. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✗ UNVERIFIABLE | exact | match | – | 32703 ms |
| f03 | Water boils at 90 degrees Celsius at sea level. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | – | 13681 ms |
| f04 | Sydney is the capital of Australia. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 37278 ms |
| f05 | The Eiffel Tower was completed in 1925. | CONTRADICTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| f06 | Mount Everest is 9,500 metres tall. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | ✓ | 14472 ms |
| f07 | Thomas Edison invented the telephone. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 14963 ms |
| f08 | The Berlin Wall fell in 1991. | CONTRADICTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| f09 | Mars has three moons. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 15779 ms |
| f10 | Albert Einstein won the Nobel Prize for his theory of relativity. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 14505 ms |
| f11 | Lightning never strikes the same place twice. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 30539 ms |
| f12 | Goldfish have a memory span of only three seconds. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 33294 ms |
| f13 | Bats are blind. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 33655 ms |
| f14 | The Pacific Ocean is the smallest ocean on Earth. | CONTRADICTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| f15 | Venus is the closest planet to the Sun. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 14597 ms |
| x01 | India's GDP grew 8.2% in FY22. | CONTRADICTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (ConnectTimeout)` |
| x02 | Apollo 11 landed humans on the Moon in 1972. | CONTRADICTED | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (ConnectTimeout)` |
| x03 | India overtook China as the world's most populous country in 2020. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✗ UNVERIFIABLE | exact | match | ✓ | 35568 ms |
| x04 | The Berlin Wall was built in 1989. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✗ UNVERIFIABLE | loose | match | ✓ | 35224 ms |
| x05 | Chandrayaan-3 landed on the Moon in 2019. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | ✓ | 2063 ms |
| u01 | The speaker's grandmother ran a bakery in Pune in 1962. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 13086 ms |
| u02 | A cafe on MG Road in Bengaluru sold exactly 312 cups of coffee on 3 March 2024. | UNVERIFIABLE | ERROR | | | | | | | `ExternalAPIError: Groq chat failed after 3 attempts (HTTP 429)` |
| u03 | India will win the 2031 Cricket World Cup final. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 16097 ms |
| u04 | There are exactly 4,217 public libraries in Maharashtra. | UNVERIFIABLE | CONTRADICTED | ✗ CONTRADICTED | ✗ CONTRADICTED | ✗ CONTRADICTED | exact | mismatch | ✓ | 33914 ms |
| u05 | Most people attending tonight's debate have visited Paris. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 17028 ms |

## Where VerbatimAI misses (raw, from this run)

- **Humans only use 10% of their brains.** (label CONTRADICTED) → model said CONTRADICTED, VerbatimAI shows UNVERIFIABLE. Gate: quote agrees with the claim's numbers. Model's explanation: Source S1 explicitly states that there is no credible evidence for the claim, indicating the claim is false.
- **India overtook China as the world's most populous country in 2020.** (label CONTRADICTED) → model said CONTRADICTED, VerbatimAI shows UNVERIFIABLE. Gate: quote agrees with the claim's numbers. Model's explanation: The source states that in 2020 China was still ahead, contradicting the claim that India overtook China in that year.
- **The Berlin Wall was built in 1989.** (label CONTRADICTED) → model said CONTRADICTED, VerbatimAI shows UNVERIFIABLE. Gate: quote agrees with the claim's numbers. Model's explanation: The source states the Berlin Wall was built in 1961, contradicting the claim that it was built in 1989.
- **There are exactly 4,217 public libraries in Maharashtra.** (label UNVERIFIABLE) → model said CONTRADICTED, VerbatimAI shows CONTRADICTED. Gate: all checks passed. Model's explanation: The source states Maharashtra has 12,191 public libraries, which contradicts the claim of exactly 4,217 libraries.
