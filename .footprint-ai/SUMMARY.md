<!-- footprint-ai tokens:2704187318 -->
# AI footprint

💬 This repository was built with about **2.7 B tokens** of AI assistance (9,018,221 generated; the rest is context the assistant read, 2,664,309,941 of it from its cache).

| Estimate | low | central | high |
|---|---|---|---|
| ⚡ Energy | 7 kWh | **31 kWh** | 189 kWh |
| ☁️ CO₂e (United States grid, 2025, 384 g/kWh) | 2.7 kg | **12 kg** | 72 kg |
| 💧 Water | 9.1 L | **112 L** | 1.1 k L |

The token counts are exact; the energy per token is an assumption (no provider publishes it), so read the range, not the central figure alone.

## What that compares to

| | Same as | low | central | high |
|---|---|---|---|---|
| ☁️ CO₂e | 🚗 km in an average petrol car | 15.8 | **70.0** | 426 |
|  | 🚄 km by high-speed train in France (TGV) | 1,165 | **5,171** | 31,506 |
|  | ✈️ one-way flights Paris–London, one passenger (≈344 km) | 0.052 (1 in 19) | **0.23 (1 in 4)** | 1.4 |
|  | 🗽 one-way flights Paris–New York, one passenger (≈5,840 km) | 0.0031 (1 in 321) | **0.014 (1 in 72)** | 0.084 (1 in 12) |
| ⚡ Energy | 🫖 kettles of 1 L boiled | 69.7 | **309** | 1,885 |
|  | 📱 smartphone charges | 367 | **1,629** | 9,922 |
|  | 🧺 washing-machine cycles (their electricity) | 12.7 | **56.3** | 343 |
|  | 🔌 km in an electric car | 36.5 | **162** | 987 |
| 💧 Water | 🚿 minutes under a standard shower head | 0.96 | **11.8** | 119 |
|  | 🧺 washing-machine cycles (their water) | 0.25 (1 in 4) | **3.1** | 31.5 |
|  | 🛁 baths | 0.11 (1 in 9) | **1.4** | 14.2 |

Typical values from public sources, to give a sense of scale, not a measurement: each one's source is in [equivalents.json](https://github.com/GluonTools/footprint-ai/blob/main/equivalents.json).

## How it was counted

- Counted on 1 machine(s)
- Energy = tokens × Wh per token (by kind: output, input, cache writes, cache reads) × the data centre's PUE; CO₂e = energy × the grid's intensity; water = cooling water + the power plants' water. Every number, its source and a worked example: [footprint-ai's method](https://github.com/GluonTools/footprint-ai#method).
- Method v2, coefficients db379fa81fe6, updated 2026-12-30
- Computed by [footprint-ai](https://github.com/GluonTools/footprint-ai) from `.footprint-ai/ledger.json` (no prompts, code or paths are kept).
