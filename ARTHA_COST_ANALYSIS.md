# Artha — Infrastructure & AI Cost Analysis

1. **Compute & Database:**
   - Single-process Express + static React bundle runs cleanly on a single Node.js instance (`Render` / `Fly.io` / `Cloud Run` free or starter tier, ~\$0–\$15/mo) paired with managed PostgreSQL (`Neon` / `Supabase` / `RDS` starter, ~\$0–\$19/mo).
   - No Redis or microservice cluster is required at <10k MAU; `pg.Pool` (`max: 10–20`) and in-memory rate-limit/quota maps keep baseline RAM under ~150 MB.
2. **AI Operating Cost:**
   - **Default Mode (`MockDeterministicAdapter`):** ₹0 / \$0 per query — all 7 Intelligence modules, Financial Health Score, 8-tier Personal CFO action plan, Tax comparison, FIRE, and Scenario Simulator run 100% deterministically on CPU.
   - **Optional LLM Mode (`OpenAiCompatibleAdapter`):** Triggered only for optional 2–3 sentence narrative phrasing on `/api/v1/cfo/ask`, bounded to 220 output tokens and 30 queries/user/day, keeping LLM cost negligible (<\$0.01/user/month on `gpt-4o-mini`-class models).
