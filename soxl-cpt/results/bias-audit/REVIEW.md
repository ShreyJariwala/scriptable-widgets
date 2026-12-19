# SOXL research decision

Keep fixed CPT as the reference. The slower baseline rule remains experimental. Its historical advantage in ending wealth came with systematically deeper drawdowns after activation.

| Cost per execution | Original joint passes | Of those, worst drawdown before activation | Joint passes from activation | Deeper drawdown from activation | Median additional drawdown |
|---|---:|---:|---:|---:|---:|
| 5 bps commission + 10 bps slippage | 20/48 | 20/20 | 0/48 | 48/48 | 4.38 pp |
| 10 bps commission + 25 bps slippage | 22/48 | 21/22 | 1/48 | 47/48 | 4.46 pp |

The original full-account drawdown remains valid for an investor starting on each entry date. It includes the time both accounts followed identical rules. To isolate the effect of the change, I restarted both drawdown high-water marks at the same close immediately before the first effective baseline increase, without resetting holdings or cash. Each pair had identical wealth through that close. I verified that final wealth differences reproduced the earlier log. The additional diagnostic was chosen after inspecting the original results and is exploratory.

## Bias controls and limitations

- Adjacent 50-month windows share about 47 months. At most three mutually disjoint windows fit in this history. The 490 runs include controls, costs and order sequencing. They provide sensitivity checks on one selected leveraged ETF. The pass fractions cannot estimate future odds.
- Earlier research tested multiple variants on these prices and selected slower growth based on those results. Every available SOXL session through December 18, 2026 is development data. Repartitioning the series cannot undo previous choices.
- Rebuilding the latest candidate from truncated daily histories through May 31, 2023, December 31, 2024, and June 30, 2026 reproduced the earlier daily state and transaction values exactly. This checks for dependence on subsequent bars within one data vintage. It cannot detect vendor revisions or prove execution quality.
- Orders for this candidate use prior-session information. The exposure limit is soft during gaps. Daily range touches assume full fills. Ex-date cash credit, fractional entry at the opening price, transaction-cost assumptions and the absence of cash interest can affect the comparison. Neither portfolio's maximum drawdown measures intraday losses.

Run `python bias_audit.py` with the pinned dependencies to regenerate the paired results. Verify the local research snapshot from the project root with `sha256sum -c results/bias-audit/frozen.sha256`. The manifest detects changes relative to this saved copy and provides no external timestamp.

[Audit rows](activation_audit.csv) · [Prospective protocol](FORWARD.md) · [Original iteration results](../iterations/FINDINGS.md)
