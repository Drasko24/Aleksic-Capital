-- Ručno pisana migracija: ono što drizzle-kit ne izražava iz schema.ts.

-- Zamjena pozicija fotografija u jednoj transakciji ne smije pasti na međustanju.
-- ALTER CONSTRAINT ... DEFERRABLE postoji samo za strane ključeve, pa se UNIQUE zamjenjuje istoimenim DEFERRABLE.
ALTER TABLE "property_image" DROP CONSTRAINT "property_image_position_unique";--> statement-breakpoint
ALTER TABLE "property_image" ADD CONSTRAINT "property_image_position_unique" UNIQUE ("property_id", "position") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint

-- audit_log je dopisivanje: runtime uloga može samo SELECT i INSERT (default privilegije su joj dale DML).
REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM "ac_app";--> statement-breakpoint

-- Jedini put za čišćenje starih zapisa. Fiksan search_path (SECURITY DEFINER), a retencija ne može pasti ispod 90 dana.
CREATE FUNCTION "purge_audit_log"(retain interval) RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  removed bigint;
BEGIN
  IF retain < interval '90 days' THEN
    RAISE EXCEPTION 'retencija audit loga ne može biti kraća od 90 dana';
  END IF;
  DELETE FROM public.audit_log WHERE at < now() - retain;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "purge_audit_log"(interval) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "purge_audit_log"(interval) TO "ac_app";
