-- Two-step codes are single-use: the last accepted 30-second step is recorded per person and a
-- code for the same or an earlier step is refused.
ALTER TABLE users ADD COLUMN mfa_last_step INTEGER;
