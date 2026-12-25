-- Enable btree_gist for exclusion constraint combining integer equality with tstzrange overlap
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Prevent overlapping non-cancelled appointments for the same dentist (half-open [starts_at, ends_at))
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (
    "dentist_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" <> 'CANCELLED');

-- Enforce valid appointment time range
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_end_after_start"
  CHECK ("ends_at" > "starts_at");

-- Enforce non-blank cancellation reason when cancelled
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_cancel_reason_required"
  CHECK (
    "status" <> 'CANCELLED'
    OR ("cancellation_reason" IS NOT NULL AND length(btrim("cancellation_reason")) > 0)
  );

-- Enforce positive treatment duration
ALTER TABLE "treatments"
  ADD CONSTRAINT "treatments_duration_positive"
  CHECK ("duration_minutes" > 0);

-- Enforce valid working hours and break window
ALTER TABLE "working_hours"
  ADD CONSTRAINT "working_hours_start_before_end"
  CHECK ("start_local" < "end_local");

ALTER TABLE "working_hours"
  ADD CONSTRAINT "working_hours_break_pair_valid"
  CHECK (
    ("break_start_local" IS NULL AND "break_end_local" IS NULL)
    OR (
      "break_start_local" IS NOT NULL
      AND "break_end_local" IS NOT NULL
      AND "break_start_local" < "break_end_local"
      AND "break_start_local" >= "start_local"
      AND "break_end_local" <= "end_local"
    )
  );
