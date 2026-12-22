<!-- footprint-ai tokens:2665531617 -->
# AI footprint

This repository was built with about **2.7 B tokens** of AI assistance (8,896,019 generated; the rest is context the assistant read, 2,626,682,283 of it from its cache).

| Estimate | low | central | high |
|---|---|---|---|
| Energy | 6.8 kWh | **30 kWh** | 186 kWh |
| CO₂e (United States grid, 2025, 384 g/kWh) | 2.6 kg | **12 kg** | 71 kg |
| Water | 9 L | **110 L** | 1.1 k L |

The token counts are exact; the energy per token is an assumption (no provider publishes it), so read the range, not the central figure alone.

## What that compares to

| | Same as | low | central | high |
|---|---|---|---|---|
| CO₂e | km in an average petrol car | 15.5 | **68.7** | 419 |
|  | km by high-speed train in France (TGV) | 1,144 | **5,076** | 31,005 |
|  | one-way flights Paris–London, one passenger (≈344 km) | 0.051 (1 in 20) | **0.22 (1 in 4)** | 1.4 |
|  | one-way flights Paris–New York, one passenger (≈5,840 km) | 0.0031 (1 in 327) | **0.014 (1 in 74)** | 0.083 (1 in 12) |
| Energy | kettles of 1 L boiled | 68.4 | **304** | 1,855 |
|  | smartphone charges | 360 | **1,598** | 9,764 |
|  | washing-machine cycles (their electricity) | 12.4 | **55.2** | 337 |
|  | km in an electric car | 35.8 | **159** | 971 |
| Water | minutes under a standard shower head | 0.94 | **11.5** | 118 |
|  | washing-machine cycles (their water) | 0.25 (1 in 4) | **3.0** | 31.0 |
|  | baths | 0.11 (1 in 9) | **1.4** | 14.0 |

Typical values from public sources, to give a sense of scale, not a measurement: each one's source is in [equivalents.json](https://github.com/GluonTools/footprint-ai/blob/main/equivalents.json).

## How it was counted

- Counted on 1 machine(s)
- Energy = tokens × Wh per token (by kind: output, input, cache writes, cache reads) × the data centre's PUE; CO₂e = energy × the grid's intensity; water = cooling water + the power plants' water. Every number, its source and a worked example: [footprint-ai's method](https://github.com/GluonTools/footprint-ai#method).
- Method v2, coefficients db379fa81fe6, updated 2026-12-22
- Computed by [footprint-ai](https://github.com/GluonTools/footprint-ai) from `.footprint-ai/ledger.json` (no prompts, code or paths are kept).
