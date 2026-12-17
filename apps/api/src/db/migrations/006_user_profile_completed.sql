-- Track whether volunteer onboarding profile (phone + department) is completed
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE users
SET profile_completed = (
  phone IS NOT NULL
  AND TRIM(phone) <> ''
  AND department IS NOT NULL
  AND TRIM(department) <> ''
);
