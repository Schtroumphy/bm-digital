-- Spec 0062: optional emoji of a savings account, visual only. Existing rows are untouched (null).
-- Rollback: alter table bank_accounts drop column emoji;
alter table bank_accounts add column emoji text;
