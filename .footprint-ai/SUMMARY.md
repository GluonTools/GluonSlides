<!-- footprint-ai tokens:2759261472 -->
# AI footprint

💬 This repository was built with about **2.8 B tokens** of AI assistance (9,267,534 generated; the rest is context the assistant read, 2,718,080,733 of it from its cache).

| Estimate | low | central | high |
|---|---|---|---|
| ⚡ Energy | 7.2 kWh | **32 kWh** | 193 kWh |
| ☁️ CO₂e (United States grid, 2025, 384 g/kWh) | 2.8 kg | **12 kg** | 74 kg |
| 💧 Water | 9.4 L | **115 L** | 1.2 k L |

The token counts are exact; the energy per token is an assumption (no provider publishes it), so read the range, not the central figure alone.

## What that compares to

| | Same as | low | central | high |
|---|---|---|---|---|
| ☁️ CO₂e | 🚗 km in an average petrol car | 16.2 | **71.8** | 436 |
|  | 🚄 km by high-speed train in France (TGV) | 1,196 | **5,305** | 32,250 |
|  | ✈️ one-way flights Paris–London, one passenger (≈344 km) | 0.053 (1 in 19) | **0.23 (1 in 4)** | 1.4 |
|  | 🗽 one-way flights Paris–New York, one passenger (≈5,840 km) | 0.0032 (1 in 313) | **0.014 (1 in 70)** | 0.086 (1 in 12) |
| ⚡ Energy | 🫖 kettles of 1 L boiled | 71.6 | **317** | 1,930 |
|  | 📱 smartphone charges | 377 | **1,671** | 10,156 |
|  | 🧺 washing-machine cycles (their electricity) | 13.0 | **57.7** | 351 |
|  | 🔌 km in an electric car | 37.5 | **166** | 1,010 |
| 💧 Water | 🚿 minutes under a standard shower head | 0.99 | **12.1** | 122 |
|  | 🧺 washing-machine cycles (their water) | 0.26 (1 in 4) | **3.2** | 32.3 |
|  | 🛁 baths | 0.12 (1 in 9) | **1.4** | 14.5 |

Typical values from public sources, to give a sense of scale, not a measurement: each one's source is in [equivalents.json](https://github.com/GluonTools/footprint-ai/blob/main/equivalents.json).

## How it was counted

- Counted on 1 machine(s)
- Energy = tokens × Wh per token (by kind: output, input, cache writes, cache reads) × the data centre's PUE; CO₂e = energy × the grid's intensity; water = cooling water + the power plants' water. Every number, its source and a worked example: [footprint-ai's method](https://github.com/GluonTools/footprint-ai#method).
- Method v2, coefficients db379fa81fe6, updated 2026-12-30
- Computed by [footprint-ai](https://github.com/GluonTools/footprint-ai) from `.footprint-ai/ledger.json` (no prompts, code or paths are kept).
