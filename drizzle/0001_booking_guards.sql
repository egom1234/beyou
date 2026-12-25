-- D1/SQLite has no exclusion constraints. D1 runs writes one at a time, so these
-- triggers give the same guarantee: overlapping ranges can never be stored.
CREATE TRIGGER busy_ranges_no_overlap_insert BEFORE INSERT ON busy_ranges
WHEN EXISTS (
  SELECT 1 FROM busy_ranges b
  WHERE b.staff_id = NEW.staff_id AND b.start_at < NEW.end_at AND b.end_at > NEW.start_at
)
BEGIN
  SELECT RAISE(ABORT, 'SLOT_TAKEN');
END;
--> statement-breakpoint
CREATE TRIGGER busy_ranges_no_overlap_update BEFORE UPDATE ON busy_ranges
WHEN EXISTS (
  SELECT 1 FROM busy_ranges b
  WHERE b.id <> OLD.id AND b.staff_id = NEW.staff_id AND b.start_at < NEW.end_at AND b.end_at > NEW.start_at
)
BEGIN
  SELECT RAISE(ABORT, 'SLOT_TAKEN');
END;
--> statement-breakpoint
-- A busy range must belong to a live appointment of the same stylist.
CREATE TRIGGER busy_ranges_match_appointment BEFORE INSERT ON busy_ranges
WHEN NOT EXISTS (
  SELECT 1 FROM appointments a
  WHERE a.id = NEW.appointment_id AND a.staff_id = NEW.staff_id AND a.status <> 'cancelled'
)
BEGIN
  SELECT RAISE(ABORT, 'BUSY_RANGE_MISMATCH');
END;
--> statement-breakpoint
CREATE TRIGGER appointments_cancel_frees_time AFTER UPDATE OF status ON appointments
WHEN NEW.status = 'cancelled'
BEGIN
  DELETE FROM busy_ranges WHERE appointment_id = NEW.id;
END;
--> statement-breakpoint
-- Online bookings also re-check pause, closures and absences at write time, so none
-- can slip in while the salon is being closed. Staff may override from the panel.
CREATE TRIGGER appointments_online_insert BEFORE INSERT ON appointments
WHEN NEW.scheduled_by = 'online'
BEGIN
  SELECT RAISE(ABORT, 'BOOKING_PAUSED') WHERE EXISTS (
    SELECT 1 FROM settings WHERE key = 'booking' AND json_extract(value, '$.paused') = 1
  );
  SELECT RAISE(ABORT, 'CLOSED') WHERE EXISTS (
    SELECT 1 FROM schedule_exceptions e
    WHERE e.kind = 'closed' AND (e.staff_id IS NULL OR e.staff_id = NEW.staff_id)
      AND e.start_at < NEW.end_at AND e.end_at > NEW.start_at
  ) OR EXISTS (
    SELECT 1 FROM staff_absences s
    WHERE s.staff_id = NEW.staff_id AND s.start_at < NEW.end_at AND s.end_at > NEW.start_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER appointments_online_move BEFORE UPDATE OF start_at, end_at, staff_id ON appointments
WHEN NEW.scheduled_by = 'online'
BEGIN
  SELECT RAISE(ABORT, 'BOOKING_PAUSED') WHERE EXISTS (
    SELECT 1 FROM settings WHERE key = 'booking' AND json_extract(value, '$.paused') = 1
  );
  SELECT RAISE(ABORT, 'CLOSED') WHERE EXISTS (
    SELECT 1 FROM schedule_exceptions e
    WHERE e.kind = 'closed' AND (e.staff_id IS NULL OR e.staff_id = NEW.staff_id)
      AND e.start_at < NEW.end_at AND e.end_at > NEW.start_at
  ) OR EXISTS (
    SELECT 1 FROM staff_absences s
    WHERE s.staff_id = NEW.staff_id AND s.start_at < NEW.end_at AND s.end_at > NEW.start_at
  );
END;
