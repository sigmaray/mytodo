ALTER TABLE "projects"
ADD COLUMN IF NOT EXISTS "is_expanded" boolean NOT NULL DEFAULT true;
