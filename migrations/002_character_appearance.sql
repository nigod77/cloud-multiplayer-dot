ALTER TABLE users
  ADD COLUMN IF NOT EXISTS character_appearance JSONB;
