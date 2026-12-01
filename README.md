# BTC Race Bot — Slow-Trend Rider

[![make.fun bounty](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/gemarizkyu/btc-race-24h-20261201-1800-entry/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/gemarizkyu/btc-race-24h-20261201-1800-entry/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

Entry for make.fun's **“Race a BTC trading bot live for 24 hours”** bounty
($100 pool): a bot that trades Coinbase Wrapped BTC (CBBTC) against USDC,
minute by minute, in a replay of on-chain prices — starting with 1,000 USDC
of paper money, long only.

## Strategy

A slow-trend rider, built from backtesting the kit's 24-hour dev window:

- Track an **EMA-120 of closes** (2 hours of 1-minute bars).
- **Buy** the full cash position when the latest close is above the EMA.
- **Sell** everything when the close falls **0.5% below the EMA**, or **2%
  below the peak close since entry** (trailing stop).
- Decide on each bar's close; fills land at the next bar's open. At most one
  order per batch, one open position, long only.

Why slow: at 1-minute scale a full round trip costs ~26 bps in fees,
slippage and price impact, so fast signals bleed out in whipsaw (EMA 8/21
lost $82 on the dev window over 72 trades). The slow rule trades rarely and
rides the trend instead of chasing it.

## Local grade (dev window, kit grader, `--driver process`)

| Metric | Value |
| --- | --- |
| Net PnL | **+$32.21** on $1,000 start (+3.22%) |
| Trades | 3 (0 rejected) |
| Max drawdown | 1.99% |
| Fees paid | $1.65 |
| Buy-and-hold, same window | +$26.55, 1 trade, -1.94% |

Status `finished`, valid, deterministic (two executions reproduced the same
action log, `l1.reproduced: true`). Net PnL above 0, so the entry passes the
dev gate and races. Local run used Node v24.22.1; the server grades on Node
22.23.4 — the score is unaffected (pure float64 arithmetic), only the
`result_sha256` differs.

## Run locally

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver docker
```

The bot is `main.ts` (Node 22, erasable TypeScript, standard library only).
`vendor/makefun-bars.ts` is a byte-identical copy of the kit's SDK shim.
Deterministic: pure float64 EMA arithmetic — no clock, no environment, no
randomness — so repeated executions produce identical action logs.

## License

MIT — see [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/r/yyra59b6)</sub>
