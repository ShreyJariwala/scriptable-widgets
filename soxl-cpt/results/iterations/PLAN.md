# SOXL iteration plan

Use daily bars for every complete rolling 50-month window, anchored on the 18th of each quarter-start month from January 2011 to October 2022. Enter on the first session on or after the anchor and exit on the last session on or before the anniversary. Reinitialize at $20,000 each time. Use the inception snapshot for earlier warmup. Report the latest window separately. Overlap makes counts descriptive. This is retrospective development on previously examined prices.

Compare each stage with fixed CPT under matching 5+10 and 10+25 basis point costs per side. Require higher ending wealth to the cent and no deeper daily maximum drawdown, using the previous buy-first convention. Also check sell-first on the final window. Count inactive windows separately. Do not select a winner by terminal wealth alone.

0. Reproduce the existing delayed 50% exposure cap on cash-gated CPT-C.
1. Remove reliance on same-open sizing. Use the previous close to size any opening trim, sell at the next open and skip other orders on trim days. Size buys against the cap at the limit before the open. Allow gaps and drift, and report breaches.
2. Retain stage 1 execution and halve the portion of excess cash eligible for reinvestment. Raise the baseline to at most $10,000 plus 25% of cash above $20,000, retaining the same month-end trend gate and never lowering the baseline.
3. Retain stage 2 and suspend buys after activation when the prior close is below the 200-session moving average. Keep sells enabled. Test whether avoiding additional exposure in downtrends helps.

Record all stages, including failures. Treat stages 1–3 as a soft cap. Require a repeatable advantage over fixed CPT across both cost levels and the latest window before considering a replacement.
