-- Production already has this column: main shipped it as 0095_reading_material_as_of.
-- IF NOT EXISTS makes this a no-op there and an ordinary add on any other database.
ALTER TABLE "top_of_minds" ADD COLUMN IF NOT EXISTS "material_as_of" timestamp with time zone;