-- Every update of a synced row takes a new rev and a fresh updated_at, so
-- clients can ask for "everything changed since rev N" (SRS section 7).
CREATE OR REPLACE FUNCTION wallet_bump_rev() RETURNS trigger AS $$
BEGIN
  NEW.rev := nextval('wallet_rev');
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['households','memberships','accounts','categories','field_schemas','items','transactions','templates','budgets']
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION wallet_bump_rev()', t || '_bump_rev', t);
  END LOOP;
END $$;
