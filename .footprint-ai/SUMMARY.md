<!-- footprint-ai tokens:2661237739 -->
# AI footprint

This repository was built with about **2.7 B tokens** of AI assistance (8,864,594 generated; the rest is context the assistant read, 2,622,477,592 of it from its cache).

| Estimate | low | central | high |
|---|---|---|---|
| Energy | 5.2 kWh | **27 kWh** | 163 kWh |
| CO₂e (United States grid, 2025, 384 g/kWh) | 2 kg | **11 kg** | 63 kg |
| Water | 3.1 L | **63 L** | 815 L |

The token counts are exact; the energy per token is an assumption (no provider publishes it), so read the range, not the central figure alone.

## What that compares to

| | Same as | low | central | high |
|---|---|---|---|---|
| CO₂e | km in an average petrol car | 11.9 | **62.0** | 369 |
|  | km by high-speed train in France (TGV) | 672 | **3,514** | 20,894 |
|  | one-way flights Paris–London, one passenger (≈350 km) | 0.04 (1 in 25) | **0.21 (1 in 5)** | 1.3 |
|  | one-way flights Paris–New York, one passenger (≈5,800 km) | 0.0022 (1 in 446) | **0.012 (1 in 85)** | 0.07 (1 in 14) |
| Energy | kettles of 1 L boiled | 52.5 | **274** | 1,631 |
|  | smartphone charges | 350 | **1,828** | 10,871 |
|  | washing-machine loads at 40 °C | 7.5 | **39.2** | 233 |
|  | km in an electric car | 29.1 | **152** | 906 |
| Water | showers of about 8 minutes | 0.052 (1 in 19) | **1.1** | 13.6 |
|  | washing-machine loads | 0.063 (1 in 16) | **1.3** | 16.3 |
|  | full bathtubs | 0.021 (1 in 48) | **0.42 (1 in 2)** | 5.4 |

Rounded, typical European values, to give a sense of scale: each one's source is in [equivalents.json](https://github.com/GluonTools/footprint-ai/blob/main/equivalents.json).

## How it was counted

- Counted on 1 machine(s)
- Method v1, coefficients f46ccc715700, updated 2026-12-22
- Computed by [footprint-ai](https://github.com/GluonTools/footprint-ai) from `.footprint-ai/ledger.json` (no prompts, code or paths are kept).
