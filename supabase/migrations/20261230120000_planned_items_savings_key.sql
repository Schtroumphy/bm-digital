-- Spec 0062: a planned expense may be paid by a medium-term savings line instead of an envelope.
-- `savings_key` is the stable key of the line (`budget_lines.key` / `template_lines.key`): no foreign key, a deleted line keeps the expense.
-- When it is set, `envelope_id` holds the empty string. Existing rows are untouched (null).
-- Rollback: alter table planned_items drop column savings_key;
alter table planned_items add column savings_key text;
