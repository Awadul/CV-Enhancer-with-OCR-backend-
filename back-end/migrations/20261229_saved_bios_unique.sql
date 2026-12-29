-- Saving a bio replaces the user's earlier one for the same format and tone. The app does this with
-- ON CONFLICT (user_id, format, tone), which PostgreSQL refuses without a matching unique index.
-- Deletes nothing: if duplicates exist, this fails and leaves the table unchanged.
CREATE UNIQUE INDEX IF NOT EXISTS saved_bios_user_format_tone_key
  ON public.saved_bios (user_id, format, tone);
