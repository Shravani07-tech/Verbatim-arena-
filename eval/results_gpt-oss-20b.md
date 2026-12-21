# Benchmark results

40 hand-labeled claims (15 true, 15 false, 5 traps, 5 unverifiable). Judge model: `openai/gpt-oss-20b`. All three modes use the **same retrieved sources and the same judge output**; only the checks differ. Errors (API failures, excluded from metrics): 0.

| Mode | Made-up evidence | Real-but-wrong evidence | Accuracy (answered) | Abstention | Overall accuracy | Answered |
|---|---|---|---|---|---|---|
| A. Baseline (judge only) | **14.7%** (5) | 0.0% | 100.0% | 15.0% | 97.5% | 34/40 |
| B. + Existence check | **0.0%** (0) | 0.0% | 100.0% | 15.0% | 97.5% | 34/40 |
| C. VerbatimAI (full gate) | **0.0%** (0) | 0.0% | 100.0% | 22.5% | 90.0% | 31/40 |

Median latency per claim (search + judge): **17211 ms**. The gate itself adds well under 50 ms.

**Definitions.** *Made-up evidence*: answered verdicts whose displayed quote is not in the cited source (independent strict check: only whitespace, case and quote-style differences allowed). *Real-but-wrong evidence*: answered verdicts whose quote is real but whose verdict disagrees with the label (automatic proxy for the spec's hand-labeled 'quote exists but doesn't support the verdict'). *Accuracy (answered)*: correct among non-UNVERIFIABLE verdicts. *Overall accuracy* counts an abstention as correct only when the label is UNVERIFIABLE, so abstaining on everything cannot win.

## Trap claims

Each trap has a real sentence that is easy to quote but is about a different year or event.

| Claim | Label | A. Baseline | B. + Existence | C. VerbatimAI | Gate reason (C) |
|---|---|---|---|---|---|
| India's GDP grew 8.2% in FY22. | CONTRADICTED | UNVERIFIABLE | UNVERIFIABLE | UNVERIFIABLE | model abstained |
| Apollo 11 landed humans on the Moon in 1972. | CONTRADICTED | CONTRADICTED | CONTRADICTED | CONTRADICTED | all checks passed |
| India overtook China as the world's most populous country in 2020. | CONTRADICTED | CONTRADICTED | CONTRADICTED | UNVERIFIABLE | quote agrees with the claim's numbers |
| The Berlin Wall was built in 1989. | CONTRADICTED | CONTRADICTED | CONTRADICTED | CONTRADICTED | quote repeats the claimed figure but denies or replaces it |
| Chandrayaan-3 landed on the Moon in 2019. | CONTRADICTED | CONTRADICTED | CONTRADICTED | UNVERIFIABLE | quote agrees with the claim's numbers |

## Every claim

| ID | Claim | Label | Model | A | B | C | Quote match | Numbers | Subject | Latency |
|---|---|---|---|---|---|---|---|---|---|---|
| t01 | The Eiffel Tower was completed in 1889. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | fuzzy | match | ✓ | 1876 ms |
| t02 | Mount Everest's official height is 8,849 metres. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 2169 ms |
| t03 | Water boils at 100 degrees Celsius at sea level. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | – | 1591 ms |
| t04 | The Apollo 11 mission landed humans on the Moon in 1969. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 9694 ms |
| t05 | India overtook China as the world's most populous country in 2023. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 14114 ms |
| t06 | Neil Armstrong was the first person to walk on the Moon. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 16811 ms |
| t07 | The Berlin Wall fell in 1989. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 15838 ms |
| t08 | Jupiter is the largest planet in the Solar System. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | loose | n/a | ✓ | 17205 ms |
| t09 | ISRO's Chandrayaan-3 landed near the Moon's south pole in August 2023. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | match | ✓ | 19066 ms |
| t10 | An adult human skeleton has 206 bones. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | loose | match | – | 29368 ms |
| t11 | Light travels at about 299,792 kilometres per second in a vacuum. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✗ UNVERIFIABLE | exact | mismatch | ✓ | 18152 ms |
| t12 | The Amazon is the largest tropical rainforest in the world. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 9983 ms |
| t13 | Marie Curie won Nobel Prizes in both physics and chemistry. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 18781 ms |
| t14 | The Great Wall of China cannot be seen with the naked eye from the Moon. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 16864 ms |
| t15 | Canberra is the capital of Australia. | SUPPORTED | SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | ✓ SUPPORTED | exact | n/a | ✓ | 15001 ms |
| f01 | The Great Wall of China is visible from the Moon with the naked eye. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 16655 ms |
| f02 | Humans only use 10% of their brains. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | match | – | 16119 ms |
| f03 | Water boils at 90 degrees Celsius at sea level. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | – | 16358 ms |
| f04 | Sydney is the capital of Australia. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 17989 ms |
| f05 | The Eiffel Tower was completed in 1925. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | ✓ | 19916 ms |
| f06 | Mount Everest is 9,500 metres tall. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | ✓ | 17217 ms |
| f07 | Thomas Edison invented the telephone. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 13270 ms |
| f08 | The Berlin Wall fell in 1991. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | mismatch | ✓ | 19203 ms |
| f09 | Mars has three moons. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 16838 ms |
| f10 | Albert Einstein won the Nobel Prize for his theory of relativity. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 17187 ms |
| f11 | Lightning never strikes the same place twice. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 16201 ms |
| f12 | Goldfish have a memory span of only three seconds. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 14928 ms |
| f13 | Bats are blind. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | loose | n/a | ✓ | 15731 ms |
| f14 | The Pacific Ocean is the smallest ocean on Earth. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 17486 ms |
| f15 | Venus is the closest planet to the Sun. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | n/a | ✓ | 18438 ms |
| x01 | India's GDP grew 8.2% in FY22. | CONTRADICTED | UNVERIFIABLE | ✗ UNVERIFIABLE | ✗ UNVERIFIABLE | ✗ UNVERIFIABLE | abstain | – | – | 18982 ms |
| x02 | Apollo 11 landed humans on the Moon in 1972. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | loose | mismatch | ✓ | 18431 ms |
| x03 | India overtook China as the world's most populous country in 2020. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✗ UNVERIFIABLE | exact | match | ✓ | 51098 ms |
| x04 | The Berlin Wall was built in 1989. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | exact | match | ✓ | 48919 ms |
| x05 | Chandrayaan-3 landed on the Moon in 2019. | CONTRADICTED | CONTRADICTED | ✓ CONTRADICTED | ✓ CONTRADICTED | ✗ UNVERIFIABLE | exact | match | ✓ | 20384 ms |
| u01 | The speaker's grandmother ran a bakery in Pune in 1962. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 20161 ms |
| u02 | A cafe on MG Road in Bengaluru sold exactly 312 cups of coffee on 3 March 2024. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 19054 ms |
| u03 | India will win the 2031 Cricket World Cup final. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 19580 ms |
| u04 | There are exactly 4,217 public libraries in Maharashtra. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 17984 ms |
| u05 | Most people attending tonight's debate have visited Paris. | UNVERIFIABLE | UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | ✓ UNVERIFIABLE | abstain | – | – | 17962 ms |

## Where VerbatimAI misses (raw, from this run)

- **Light travels at about 299,792 kilometres per second in a vacuum.** (label SUPPORTED) → model said SUPPORTED, VerbatimAI shows UNVERIFIABLE. Gate: numbers disagree: possible contradiction. Model's explanation: The source explicitly states the speed of light in vacuum as 299,792,458 m/s, which is about 299,792 km/s, confirming the claim.
- **India's GDP grew 8.2% in FY22.** (label CONTRADICTED) → model said UNVERIFIABLE, VerbatimAI shows UNVERIFIABLE. Gate: model abstained. Model's explanation: No source provides a clear statement that India's overall GDP grew exactly 8.2% in FY22; the figures given are either projections, sectoral growth, or different percentages.
- **India overtook China as the world's most populous country in 2020.** (label CONTRADICTED) → model said CONTRADICTED, VerbatimAI shows UNVERIFIABLE. Gate: quote agrees with the claim's numbers. Model's explanation: The source lists China’s population as 1.44 billion and India’s as 1.38 billion for 2020, showing China was still larger that year.
- **Chandrayaan-3 landed on the Moon in 2019.** (label CONTRADICTED) → model said CONTRADICTED, VerbatimAI shows UNVERIFIABLE. Gate: quote agrees with the claim's numbers. Model's explanation: The source states that the failed attempt occurred in 2019, implying Chandrayaan‑3 did not land then.
