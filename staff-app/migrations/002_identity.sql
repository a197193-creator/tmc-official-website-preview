BEGIN;
-- Opaque browser cookies never enter PostgreSQL. Use only the server-side hash.
CREATE TABLE tmc.runtime (
  purpose text NOT NULL CHECK (purpose IN ('login','session','limit')),
  fingerprint text NOT NULL CHECK (length(fingerprint)=64),
  expires timestamptz NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (purpose,fingerprint)
);
CREATE INDEX runtime_expiry ON tmc.runtime(expires);
ALTER TABLE tmc.runtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tmc.runtime FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON tmc.runtime TO tmc_app;
CREATE POLICY one_runtime_record ON tmc.runtime FOR ALL TO tmc_app
  USING (fingerprint=current_setting('tmc.fingerprint',true))
  WITH CHECK (fingerprint=current_setting('tmc.fingerprint',true));
-- The fixed-path owner function only removes expired entries.
CREATE FUNCTION tmc.prune_runtime() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
    DELETE FROM tmc.runtime WHERE expires <= now()
$$;
REVOKE ALL ON FUNCTION tmc.prune_runtime() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tmc.prune_runtime() TO tmc_app;

-- Enrollment is explicit and one-time. An existing disabled subject cannot re-enrol.
CREATE TABLE tmc.invitations (
  email text PRIMARY KEY CHECK (email=lower(btrim(email)) AND position('@' in email)>1),
  domain text NOT NULL CHECK (domain=lower(btrim(domain)) AND domain<>''),
  staff_role text NOT NULL CHECK (staff_role IN ('viewer','editor','admin')),
  expires timestamptz NOT NULL,
  approved_by text NOT NULL CHECK (btrim(approved_by)<>''),
  claimed_at timestamptz,
  claimed_subject text UNIQUE REFERENCES tmc.staff(subject)
);
ALTER TABLE tmc.invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tmc.invitations FROM PUBLIC, tmc_app;
CREATE FUNCTION tmc.claim_invitation(google_sub text, verified_email text, hosted_domain text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invite tmc.invitations;
BEGIN
  IF google_sub !~ '^[0-9]{1,255}$' OR EXISTS(SELECT 1 FROM tmc.staff WHERE subject=google_sub) THEN
    RETURN;
  END IF;
  SELECT * INTO invite FROM tmc.invitations
    WHERE email=lower(verified_email) AND domain=hosted_domain
      AND claimed_at IS NULL AND expires>now() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO tmc.staff(subject,staff_role,active) VALUES(google_sub,invite.staff_role,true);
  UPDATE tmc.invitations SET claimed_at=now(), claimed_subject=google_sub WHERE email=invite.email;
END $$;
REVOKE ALL ON FUNCTION tmc.claim_invitation(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tmc.claim_invitation(text,text,text) TO tmc_app;
ALTER FUNCTION tmc.access_role() SET search_path = '';
ALTER FUNCTION tmc.identity() SET search_path = '';
ALTER FUNCTION tmc.bump_epoch() SET search_path = '';
CREATE FUNCTION tmc.synthetic_database() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM tmc.reference WHERE digest='synthetic')
$$;
REVOKE ALL ON FUNCTION tmc.synthetic_database() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tmc.synthetic_database() TO tmc_app;
COMMIT;
