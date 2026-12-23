-- OrderLedger reporting and audit queries (PostgreSQL).
-- Every query covers deals opened in the last 90 days, all reps: the app's default view.
-- The app reads this file directly, so the Inspect SQL drawer always shows this exact text.
-- Each block starts with name / title / about / tables lines; the SQL follows.

-- name: kpi_quotes_over_sla
-- title: Quotes over 48h SLA
-- about: Counts quote requests that have waited more than 48 hours with no quote sent.
-- tables: deals, quotes
WITH quote_age AS (
  SELECT q.quote_id,
         q.sent_at,
         EXTRACT(EPOCH FROM (demo_now() - q.requested_at)) / 3600 AS hours_waiting
  FROM quotes q
  JOIN deals d ON d.deal_id = q.deal_id
  WHERE d.created_at >= demo_now() - INTERVAL '90 days'
)
SELECT COUNT(*) AS quotes_over_sla
FROM quote_age
WHERE sent_at IS NULL
  AND hours_waiting > 48;

-- name: kpi_on_time_handoff
-- title: On-time production handoff
-- about: Share of won orders handed to production within 24 hours. Orders won less than 24 hours ago and still waiting are not counted yet.
-- tables: deals, production_handoffs
WITH handoff AS (
  SELECT h.handed_off_at,
         EXTRACT(EPOCH FROM (COALESCE(h.handed_off_at, demo_now()) - d.closed_at)) / 3600 AS hours_taken
  FROM production_handoffs h
  JOIN deals d ON d.deal_id = h.deal_id
  WHERE d.created_at >= demo_now() - INTERVAL '90 days'
)
SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE hours_taken <= 24)
             / NULLIF(COUNT(*), 0), 1) AS on_time_pct
FROM handoff
WHERE handed_off_at IS NOT NULL
   OR hours_taken > 24;

-- name: kpi_revenue_at_risk
-- title: Revenue at risk
-- about: Adds up the value of deals stuck on an unanswered quote or a stalled production handoff. Each deal counts once.
-- tables: deals, quotes, production_handoffs
WITH stuck AS (
  SELECT q.deal_id
  FROM quotes q
  WHERE q.sent_at IS NULL
    AND q.requested_at < demo_now() - INTERVAL '48 hours'
  UNION
  SELECT h.deal_id
  FROM production_handoffs h
  JOIN deals d ON d.deal_id = h.deal_id
  WHERE h.handed_off_at IS NULL
    AND d.closed_at < demo_now() - INTERVAL '24 hours'
)
SELECT COALESCE(SUM(d.amount), 0) AS revenue_at_risk
FROM stuck
JOIN deals d ON d.deal_id = stuck.deal_id
WHERE d.created_at >= demo_now() - INTERVAL '90 days';

-- name: kpi_hygiene_score
-- title: CRM data hygiene score
-- about: Share of data checks that pass: deal name format, loss reason on lost deals, and an owner on every follow-up task.
-- tables: deals, tasks
WITH scoped AS (
  SELECT *
  FROM deals
  WHERE created_at >= demo_now() - INTERVAL '90 days'
),
checks AS (
  SELECT deal_name ~ '^[^—]+ — [^—]+ — (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$' AS passed
  FROM scoped
  UNION ALL
  SELECT loss_reason IS NOT NULL
  FROM scoped
  WHERE stage = 'closed_lost'
  UNION ALL
  SELECT t.owner_name IS NOT NULL
  FROM tasks t
  JOIN scoped s ON s.deal_id = t.deal_id
)
SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE passed) / NULLIF(COUNT(*), 0), 1) AS hygiene_pct
FROM checks;

-- name: stage_bottleneck
-- title: Where orders stall
-- about: Average hours in each stage against its target, counting time so far for orders still waiting, ranked by how far over target each stage runs.
-- tables: deals, quotes, production_handoffs
WITH stage_time AS (
  SELECT 1 AS step, 48 AS target_hours, q.sent_at AS finished_at,
         EXTRACT(EPOCH FROM (COALESCE(q.sent_at, demo_now()) - q.requested_at)) / 3600 AS hours
  FROM quotes q
  JOIN deals d ON d.deal_id = q.deal_id
  WHERE d.created_at >= demo_now() - INTERVAL '90 days'
  UNION ALL
  SELECT 2, 120, d.closed_at,
         EXTRACT(EPOCH FROM (COALESCE(d.closed_at, demo_now()) - q.sent_at)) / 3600
  FROM quotes q
  JOIN deals d ON d.deal_id = q.deal_id
  WHERE q.sent_at IS NOT NULL
    AND d.created_at >= demo_now() - INTERVAL '90 days'
  UNION ALL
  SELECT 3, 24, h.handed_off_at,
         EXTRACT(EPOCH FROM (COALESCE(h.handed_off_at, demo_now()) - d.closed_at)) / 3600
  FROM production_handoffs h
  JOIN deals d ON d.deal_id = h.deal_id
  WHERE d.created_at >= demo_now() - INTERVAL '90 days'
)
SELECT step,
       ROUND(AVG(hours), 1) AS avg_hours,
       target_hours,
       COUNT(*) FILTER (WHERE finished_at IS NULL AND hours > target_hours) AS waiting_over_target,
       RANK() OVER (ORDER BY AVG(hours) / target_hours DESC) AS bottleneck_rank
FROM stage_time
GROUP BY step, target_hours
ORDER BY step;

-- name: lost_deal_causes
-- title: Why deals were lost
-- about: Counts lost deals by recorded reason and shows each reason's share of all lost deals.
-- tables: deals
SELECT COALESCE(loss_reason, 'No reason given') AS cause,
       COUNT(*) AS lost_deals,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS share_pct
FROM deals
WHERE stage = 'closed_lost'
  AND created_at >= demo_now() - INTERVAL '90 days'
GROUP BY loss_reason
ORDER BY (loss_reason IS NULL) DESC, lost_deals DESC, cause;

-- name: check_unanswered_quotes
-- title: Unanswered quotes
-- about: Lists quote requests with no quote sent after 48 hours, longest wait first.
-- tables: accounts, deals, quotes
SELECT q.quote_id AS record_id,
       a.account_name,
       d.owner_name,
       d.amount,
       ROUND(EXTRACT(EPOCH FROM (demo_now() - q.requested_at)) / 3600, 1) AS hours_waiting
FROM quotes q
JOIN deals d ON d.deal_id = q.deal_id
JOIN accounts a ON a.account_id = d.account_id
WHERE q.sent_at IS NULL
  AND q.requested_at < demo_now() - INTERVAL '48 hours'
  AND d.created_at >= demo_now() - INTERVAL '90 days'
ORDER BY q.requested_at;

-- name: check_stalled_handoffs
-- title: Stalled handoffs
-- about: Lists won orders that have not reached production 24 hours after closing, longest wait first.
-- tables: accounts, deals, production_handoffs
SELECT h.handoff_id AS record_id,
       a.account_name,
       d.owner_name,
       d.amount,
       ROUND(EXTRACT(EPOCH FROM (demo_now() - d.closed_at)) / 3600, 1) AS hours_waiting
FROM production_handoffs h
JOIN deals d ON d.deal_id = h.deal_id
JOIN accounts a ON a.account_id = d.account_id
WHERE h.handed_off_at IS NULL
  AND d.closed_at < demo_now() - INTERVAL '24 hours'
  AND d.created_at >= demo_now() - INTERVAL '90 days'
ORDER BY d.closed_at;

-- name: check_unowned_tasks
-- title: Follow-up tasks with no owner
-- about: Lists follow-up tasks nobody is responsible for, with the deal owner as the suggested assignee.
-- tables: deals, tasks
SELECT t.task_id AS record_id,
       t.title,
       t.due_at,
       d.owner_name AS suggested_owner
FROM tasks t
JOIN deals d ON d.deal_id = t.deal_id
WHERE t.owner_name IS NULL
  AND d.created_at >= demo_now() - INTERVAL '90 days'
ORDER BY t.created_at;

-- name: check_lost_missing_reason
-- title: Lost deals with no loss reason
-- about: Lists deals closed as lost where nobody recorded why, with the rep's closing note as evidence.
-- tables: deals
SELECT deal_id AS record_id,
       deal_name,
       owner_name,
       close_note
FROM deals
WHERE stage = 'closed_lost'
  AND loss_reason IS NULL
  AND created_at >= demo_now() - INTERVAL '90 days'
ORDER BY closed_at;

-- name: check_malformed_names
-- title: Malformed deal names
-- about: Lists deals whose name does not follow Account — Product — Month Year.
-- tables: deals
SELECT deal_id AS record_id,
       deal_name,
       owner_name
FROM deals
WHERE deal_name !~ '^[^—]+ — [^—]+ — (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$'
  AND created_at >= demo_now() - INTERVAL '90 days'
ORDER BY created_at;

-- name: check_handoff_checklist
-- title: Handoffs with an incomplete checklist
-- about: Integrity check. Lists orders sent to production before their checklist was complete. No rows means the rule holds.
-- tables: deals, production_handoffs
SELECT h.handoff_id AS record_id,
       h.handed_off_at
FROM production_handoffs h
JOIN deals d ON d.deal_id = h.deal_id
WHERE h.handed_off_at IS NOT NULL
  AND NOT h.checklist_complete
  AND d.created_at >= demo_now() - INTERVAL '90 days'
ORDER BY h.handed_off_at;

-- name: exception_queue
-- title: Exception queue
-- about: Combines the five exception checks into one worklist, ordered by urgency and then by age.
-- tables: deals, quotes, tasks, production_handoffs
WITH scoped AS (
  SELECT *
  FROM deals
  WHERE created_at >= demo_now() - INTERVAL '90 days'
),
flagged AS (
  SELECT 1 AS priority, 'Unanswered quote' AS issue, q.quote_id AS record_id, q.requested_at AS since
  FROM quotes q
  JOIN scoped s ON s.deal_id = q.deal_id
  WHERE q.sent_at IS NULL
    AND q.requested_at < demo_now() - INTERVAL '48 hours'
  UNION ALL
  SELECT 2, 'Stalled handoff', h.handoff_id, s.closed_at
  FROM production_handoffs h
  JOIN scoped s ON s.deal_id = h.deal_id
  WHERE h.handed_off_at IS NULL
    AND s.closed_at < demo_now() - INTERVAL '24 hours'
  UNION ALL
  SELECT 3, 'Unowned task', t.task_id, t.created_at
  FROM tasks t
  JOIN scoped s ON s.deal_id = t.deal_id
  WHERE t.owner_name IS NULL
  UNION ALL
  SELECT 4, 'Missing loss reason', deal_id, closed_at
  FROM scoped
  WHERE stage = 'closed_lost'
    AND loss_reason IS NULL
  UNION ALL
  SELECT 5, 'Malformed deal name', deal_id, created_at
  FROM scoped
  WHERE deal_name !~ '^[^—]+ — [^—]+ — (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$'
)
SELECT ROW_NUMBER() OVER (ORDER BY priority, since, record_id) AS queue_position,
       issue,
       record_id,
       ROUND(EXTRACT(EPOCH FROM (demo_now() - since)) / 3600, 1) AS age_hours,
       COUNT(*) OVER (PARTITION BY priority) AS records_with_issue
FROM flagged
ORDER BY queue_position;
