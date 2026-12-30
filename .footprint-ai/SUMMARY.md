<!-- footprint-ai tokens:2725148452 -->
# AI footprint

💬 This repository was built with about **2.7 B tokens** of AI assistance (9,100,876 generated; the rest is context the assistant read, 2,684,961,251 of it from its cache).

| Estimate | low | central | high |
|---|---|---|---|
| ⚡ Energy | 7 kWh | **31 kWh** | 190 kWh |
| ☁️ CO₂e (United States grid, 2025, 384 g/kWh) | 2.7 kg | **12 kg** | 73 kg |
| 💧 Water | 9.2 L | **113 L** | 1.1 k L |

The token counts are exact; the energy per token is an assumption (no provider publishes it), so read the range, not the central figure alone.

## What that compares to

| | Same as | low | central | high |
|---|---|---|---|---|
| ☁️ CO₂e | 🚗 km in an average petrol car | 15.9 | **70.5** | 430 |
|  | 🚄 km by high-speed train in France (TGV) | 1,175 | **5,212** | 31,759 |
|  | ✈️ one-way flights Paris–London, one passenger (≈344 km) | 0.052 (1 in 19) | **0.23 (1 in 4)** | 1.4 |
|  | 🗽 one-way flights Paris–New York, one passenger (≈5,840 km) | 0.0031 (1 in 318) | **0.014 (1 in 72)** | 0.085 (1 in 12) |
| ⚡ Energy | 🫖 kettles of 1 L boiled | 70.3 | **312** | 1,900 |
|  | 📱 smartphone charges | 370 | **1,641** | 10,001 |
|  | 🧺 washing-machine cycles (their electricity) | 12.8 | **56.7** | 345 |
|  | 🔌 km in an electric car | 36.8 | **163** | 995 |
| 💧 Water | 🚿 minutes under a standard shower head | 0.97 | **11.9** | 120 |
|  | 🧺 washing-machine cycles (their water) | 0.26 (1 in 4) | **3.1** | 31.8 |
|  | 🛁 baths | 0.12 (1 in 9) | **1.4** | 14.3 |

Typical values from public sources, to give a sense of scale, not a measurement: each one's source is in [equivalents.json](https://github.com/GluonTools/footprint-ai/blob/main/equivalents.json).

## How it was counted

- Counted on 1 machine(s)
- Energy = tokens × Wh per token (by kind: output, input, cache writes, cache reads) × the data centre's PUE; CO₂e = energy × the grid's intensity; water = cooling water + the power plants' water. Every number, its source and a worked example: [footprint-ai's method](https://github.com/GluonTools/footprint-ai#method).
- Method v2, coefficients db379fa81fe6, updated 2026-12-30
- Computed by [footprint-ai](https://github.com/GluonTools/footprint-ai) from `.footprint-ai/ledger.json` (no prompts, code or paths are kept).
