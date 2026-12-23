-- OrderLedger schema (PostgreSQL 14+). Synthetic data for the fictional Meridian Custom Apparel.
--
-- The business rules under audit (loss reason required, task owner required, deal-name format,
-- 48h quote reply, 24h handoff) are deliberately NOT enforced here. The seed contains
-- violations of them so the audit queries have something real to find.

-- The dataset is frozen in time, so "now" is a fixed timestamp. In production, return now().
CREATE FUNCTION demo_now() RETURNS timestamptz
  LANGUAGE sql STABLE
  AS $$ SELECT TIMESTAMPTZ '2026-12-18 17:00:00+00' $$;

CREATE TABLE accounts (
  account_id    text PRIMARY KEY,
  account_name  text NOT NULL UNIQUE,
  segment       text NOT NULL CHECK (segment IN ('Business', 'Community', 'School', 'Sports'))
);

-- owner_name is the rep's name as exported from the CRM user directory, which is outside this model.
CREATE TABLE deals (
  deal_id      text PRIMARY KEY,
  account_id   text NOT NULL REFERENCES accounts (account_id),
  deal_name    text NOT NULL,
  product      text NOT NULL,
  owner_name   text NOT NULL,
  stage        text NOT NULL CHECK (stage IN
                 ('quote_requested', 'quote_sent', 'closed_won', 'production_handoff', 'closed_lost')),
  amount       numeric(10, 2) NOT NULL CHECK (amount > 0),
  created_at   timestamptz NOT NULL,
  closed_at    timestamptz CHECK (closed_at >= created_at),
  loss_reason  text CHECK (loss_reason IN ('Price', 'Chose competitor', 'Timing', 'No budget')),
  close_note   text,
  CHECK ((stage IN ('quote_requested', 'quote_sent')) = (closed_at IS NULL))
);

CREATE TABLE quotes (
  quote_id      text PRIMARY KEY,
  deal_id       text NOT NULL REFERENCES deals (deal_id),
  requested_at  timestamptz NOT NULL,
  sent_at       timestamptz CHECK (sent_at >= requested_at)
);

CREATE TABLE tasks (
  task_id       text PRIMARY KEY,
  deal_id       text NOT NULL REFERENCES deals (deal_id),
  title         text NOT NULL,
  owner_name    text,
  created_at    timestamptz NOT NULL,
  due_at        timestamptz NOT NULL CHECK (due_at >= created_at),
  completed_at  timestamptz CHECK (completed_at >= created_at)
);

CREATE TABLE production_handoffs (
  handoff_id          text PRIMARY KEY,
  deal_id             text NOT NULL UNIQUE REFERENCES deals (deal_id),
  handed_off_at       timestamptz,
  checklist_complete  boolean NOT NULL DEFAULT false
);

CREATE TABLE audit_log (
  audit_id     integer PRIMARY KEY,
  deal_id      text NOT NULL REFERENCES deals (deal_id),
  record_id    text NOT NULL,
  rule_id      text NOT NULL CHECK (rule_id ~ '^BR-0[1-6]$'),
  old_value    text NOT NULL,
  new_value    text NOT NULL,
  approved_by  text NOT NULL,
  approved_at  timestamptz NOT NULL
);

CREATE INDEX deals_account_idx     ON deals (account_id);
CREATE INDEX deals_created_idx     ON deals (created_at);
CREATE INDEX deals_stage_idx       ON deals (stage);
CREATE INDEX quotes_deal_idx       ON quotes (deal_id);
CREATE INDEX quotes_unsent_idx     ON quotes (requested_at) WHERE sent_at IS NULL;
CREATE INDEX tasks_deal_idx        ON tasks (deal_id);
CREATE INDEX tasks_unowned_idx     ON tasks (created_at) WHERE owner_name IS NULL;
CREATE INDEX handoffs_pending_idx  ON production_handoffs (deal_id) WHERE handed_off_at IS NULL;
CREATE INDEX audit_log_deal_idx    ON audit_log (deal_id);
