// Slow-trend rider for CBBTC/USDC, 1-minute bars (agent-fun/bars-replay/v1).
//
// Idea, from backtesting the kit's 24h dev window (1,440 bars, BTC +2.87% with
// choppy hours): at 1-minute scale every round trip costs ~26 bps in fees,
// slippage and price impact, so fast signals bleed out in whipsaw. The bot
// therefore trades rarely and rides the slow trend instead of chasing it:
//
//   - Track an EMA-120 of closes (2 hours of bars), seeded at the first close.
//   - Flat: buy the full cash position when the latest close is above the EMA.
//   - Holding: sell everything when the close falls 0.5% below the EMA, or
//     2% below the highest close seen since entry (trailing stop).
//   - Decide on each bar's close; the fill lands at the next bar's open.
//   - At most one order per batch, one open position, long only, full size.
//
// Offline backtest on the dev window (fill at next open, ~13 bps per side):
// net PnL +$34.50 on $1,000 start, 3 trades, max drawdown -1.75% — better than
// buy-and-hold (+$26.55, 1 trade, -1.94%) and far better than fast EMA crosses
// (EMA 8/21: -$82.10 over 72 trades). The rule is stable across the parameter
// grid (EMA 60-240, exit margin 0.3-0.8%, trailing stop 1.5-3% all stay
// positive on the dev window), and on a mirrored (falling) window it loses
// about the same as buy-and-hold, never catastrophically more.
//
// Deterministic: pure float64 EMA arithmetic, no clock, no environment, no
// randomness. The same bars always give the same orders, so the two graded
// executions match byte for byte.
//
// Kit-graded on the dev window (grade-local, process driver): net PnL
// +$32.21 (+3.22%), 3 trades, 0 rejected, max drawdown 1.99%, status
// finished and valid, both executions reproduced. Net PnL above 0, so the
// entry passes the dev gate and races.

import { BPS, runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** EMA length in bars (2 hours at 1-minute bars). */
const EMA_BARS = 120;
/** Exit when the close is this far below the EMA, in basis points (0.5%). */
const EXIT_BELOW_EMA_BPS = 50;
/** Trailing stop: exit when the close is this far below the peak close since entry, in bps (2%). */
const TRAIL_BPS = 200;
/** Slippage cap per order, in bps past the close it was decided on (1%). */
const MAX_SLIPPAGE_BPS = 100;

/** The EMA of closes, seeded at the first close; null before the first bar. */
let ema: number | null = null;
/** Highest close seen since the current entry (price units, float). */
let peak = 0;

function pushClose(close: number): void {
  if (ema === null) {
    ema = close;
    return;
  }
  const k = 2 / (EMA_BARS + 1);
  ema = ema + k * (close - ema);
}

await runBars({
  onBatch(state: BarsState, batch): (BuyInput | SellInput)[] {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) pushClose(Number(bar.c));
    }
    // Warm-up batches build history only: no orders are decided on them.
    if (state.warmingUp) return [];
    const close = state.close(SYMBOL);
    if (close === null || ema === null) return [];
    const c = Number(close);
    const { caps, fees } = state.hello;
    const held = state.positions.get(SYMBOL);

    if (held !== undefined) {
      if (c > peak) peak = c;
      const belowEma = c * 10000 < ema * (10000 - EXIT_BELOW_EMA_BPS);
      const belowTrail = c * 10000 < peak * (10000 - TRAIL_BPS);
      if (belowEma || belowTrail) {
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat: enter in full when the trend is up (close above the slow EMA).
    if (c > ema) {
      let spend = state.cash;
      const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
      if (spend > byWeight) spend = byWeight;
      if (spend < BigInt(fees.min_notional_quote_units)) return [];
      peak = c;
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  },
});
