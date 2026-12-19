-- Custom Collection Board columns. A receivable keeps its status and sits in a custom column via boardStage.
ALTER TABLE public."Receivable"
  ADD COLUMN IF NOT EXISTS "boardStage" text;
