BEGIN;
-- Run once as the private database owner. Grant tmc_app to a dedicated,
-- non-owner login without superuser, schema creation or BYPASSRLS privileges.
CREATE ROLE tmc_app NOLOGIN;
CREATE SCHEMA tmc;
REVOKE ALL ON SCHEMA tmc FROM PUBLIC;
GRANT USAGE ON SCHEMA tmc TO tmc_app;
CREATE TABLE tmc.staff (
  subject text PRIMARY KEY CHECK (subject ~ '^[0-9]{1,255}$'),
  staff_role text NOT NULL CHECK (staff_role IN ('viewer','editor','admin')),
  active boolean NOT NULL DEFAULT false,
  epoch bigint NOT NULL DEFAULT 1,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION tmc.bump_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.epoch := OLD.epoch + 1;
  NEW.changed_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER invalidate BEFORE UPDATE ON tmc.staff
  FOR EACH ROW EXECUTE FUNCTION tmc.bump_epoch();
CREATE FUNCTION tmc.identity() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('tmc.subject', true),'') $$;
ALTER TABLE tmc.staff ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_role ON tmc.staff FOR SELECT TO tmc_app
  USING (subject=tmc.identity() AND active);
GRANT SELECT ON tmc.staff TO tmc_app;
CREATE FUNCTION tmc.access_role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT staff_role FROM tmc.staff WHERE subject=tmc.identity() AND active
    AND epoch::text = current_setting('tmc.epoch', true)
$$;

-- The layout, link catalog and explanatory copy never come from a browser.
CREATE TABLE tmc.reference (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  digest text NOT NULL,
  layout jsonb NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
-- Each immutable snapshot holds the complete structured tables for one revision.
-- A publish is a new row, so the public-to-staff view never reads a draft.
CREATE TABLE tmc.revisions (
  revision integer PRIMARY KEY CHECK (revision>=0),
  action text NOT NULL CHECK (action IN ('seed','save','append','replace','restore','publish')),
  actor text NOT NULL REFERENCES tmc.staff(subject),
  changed_at timestamptz NOT NULL DEFAULT now(),
  detail text NOT NULL,
  tables jsonb NOT NULL CHECK (jsonb_typeof(tables)='object')
);
ALTER TABLE tmc.reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE tmc.revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_layout ON tmc.reference FOR SELECT TO tmc_app
  USING (tmc.access_role() IS NOT NULL);
CREATE POLICY read_versions ON tmc.revisions FOR SELECT TO tmc_app
  USING (tmc.access_role() IN ('editor','admin') OR
    (tmc.access_role()='viewer' AND action='publish'));
CREATE POLICY write_versions ON tmc.revisions FOR INSERT TO tmc_app
  WITH CHECK (actor=tmc.identity() AND action<>'seed'
    AND tmc.access_role() IN ('editor','admin'));
GRANT SELECT ON tmc.reference, tmc.revisions TO tmc_app;
GRANT INSERT ON tmc.revisions TO tmc_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tmc FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tmc.identity(), tmc.access_role() TO tmc_app;
COMMIT;
