-- Per-route sender identity: each send route owns its From name, From email and Reply-To.
-- Blank means the route has none, and sending falls back to the company sender settings.
ALTER TABLE public."EmailConnectionState"
  ADD COLUMN IF NOT EXISTS "outboundIdentityName" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "replyToEmail" text NOT NULL DEFAULT '';
