-- Add other costs column to match_payments
ALTER TABLE match_payments ADD COLUMN IF NOT EXISTS other_costs JSONB DEFAULT '{}'::jsonb;

-- Add other_amount column to player_payments
ALTER TABLE player_payments ADD COLUMN IF NOT EXISTS other_amount INTEGER DEFAULT 0;
