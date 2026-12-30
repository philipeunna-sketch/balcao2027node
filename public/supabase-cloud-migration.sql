-- Jornal Balcão: execute somente no NOVO projeto Supabase, no SQL Editor.
-- Esta função prepara cópias isoladas; não executa SQL fornecido pelo cliente.
-- Acesso à API: somente service_role, nunca anon/authenticated.
BEGIN;
CREATE OR REPLACE FUNCTION public.balcao_migration_v1(action text, payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE
  j text; s text; inv jsonb; t jsonb; c jsonb; fk jsonb; ref jsonb;
  tn text; cn text; typ text; defs text; pk text; fromcols text; tocols text;
  meta jsonb; oldhash text; digest text; tcount bigint; actual bigint; done bigint; copied bigint;
  offn bigint; proc bigint; n bigint; inserted bigint; previous bigint; warnings jsonb := '[]'::jsonb;
  finished boolean; relid text; expected_fk_count integer; actual_fk_count integer;
BEGIN
  IF action = 'test' THEN
    RETURN jsonb_build_object('ok',true,'read',true,'write',true,'create',has_database_privilege(current_user,current_database(),'CREATE'));
  END IF;
  j := payload->>'id';
  IF j IS NULL OR j !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'Invalid migration job ID'; END IF;
  s := 'balcao_copia_' || replace(j,'-','');
  PERFORM pg_advisory_xact_lock(hashtext(s));
  IF action = 'prepare' THEN
    inv := payload->'inventory';
    IF jsonb_typeof(inv->'tables') IS DISTINCT FROM 'array' OR jsonb_array_length(inv->'tables') NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'Invalid inventory'; END IF;
    digest := md5(inv::text);
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname=s) THEN
      EXECUTE format('SELECT manifest_hash FROM %I._copy_state',s) INTO oldhash;
      IF oldhash IS DISTINCT FROM digest THEN RAISE EXCEPTION 'Existing schema belongs to a different manifest'; END IF;
      RETURN jsonb_build_object('ok',true,'schema',s);
    END IF;
    EXECUTE format('CREATE SCHEMA %I',s);
    EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC, anon, authenticated',s);
    EXECUTE format('CREATE TABLE %I._copy_state (manifest jsonb NOT NULL, manifest_hash text NOT NULL, finished boolean DEFAULT false, warnings jsonb DEFAULT ''[]'')',s);
    EXECUTE format('INSERT INTO %I._copy_state(manifest,manifest_hash) VALUES($1,$2)',s) USING inv,digest;
    EXECUTE format('CREATE TABLE %I._copy_batches (table_name text NOT NULL, offset_n bigint NOT NULL, processed bigint NOT NULL, copied bigint NOT NULL, body_hash text NOT NULL, PRIMARY KEY(table_name,offset_n))',s);
    FOR t IN SELECT value FROM jsonb_array_elements(inv->'tables') LOOP
      tn := t->>'name';
      IF tn IS NULL OR tn !~ '^[A-Za-z_][A-Za-z0-9_]{0,62}$' OR tn LIKE '\_copy\_%' OR jsonb_typeof(t->'columns') IS DISTINCT FROM 'array' OR jsonb_array_length(t->'columns') NOT BETWEEN 1 AND 250 OR (t->>'count')::bigint < 0 THEN RAISE EXCEPTION 'Invalid table'; END IF;
      defs := '';
      FOR c IN SELECT value FROM jsonb_array_elements(t->'columns') LOOP
        cn := c->>'name';
        IF cn IS NULL OR cn !~ '^[A-Za-z_][A-Za-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'Invalid column'; END IF;
        typ := CASE WHEN upper(coalesce(c->>'type','')) LIKE '%INT%' THEN 'bigint' WHEN upper(coalesce(c->>'type','')) ~ 'REAL|FLOA|DOUB' THEN 'double precision' WHEN upper(coalesce(c->>'type','')) ~ 'DEC|NUMERIC' THEN 'numeric' WHEN upper(coalesce(c->>'type','')) LIKE '%BLOB%' THEN 'jsonb' ELSE 'text' END;
        defs := concat_ws(', ',nullif(defs,''),format('%I %s',cn,typ));
      END LOOP;
      SELECT string_agg(format('%I',k.value),', ' ORDER BY k.ord) INTO pk FROM jsonb_array_elements_text(coalesce(t->'primaryKey','[]'::jsonb)) WITH ORDINALITY k(value,ord);
      IF pk IS NOT NULL THEN defs := defs || ', PRIMARY KEY (' || pk || ')'; END IF;
      EXECUTE format('CREATE TABLE %I.%I (%s)',s,tn,defs);
      EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',s,tn);
    END LOOP;
    RETURN jsonb_build_object('ok',true,'schema',s);
  END IF;
  IF action NOT IN ('batch','finish') THEN RAISE EXCEPTION 'Unsupported migration action'; END IF;
  EXECUTE format('SELECT manifest,finished,warnings FROM %I._copy_state',s) INTO inv,finished,warnings;
  IF inv IS NULL THEN RAISE EXCEPTION 'Missing migration inventory'; END IF;
  IF action='batch' THEN
    tn:=payload->>'table';
    SELECT value INTO t FROM jsonb_array_elements(inv->'tables') WHERE value->>'name'=tn;
    IF t IS NULL THEN RAISE EXCEPTION 'Table not in inventory'; END IF;
    tcount:=(t->>'count')::bigint;offn:=(payload->>'offset')::bigint;proc:=(payload->>'processed')::bigint;
    IF jsonb_typeof(payload->'rows') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid rows'; END IF;
    n:=jsonb_array_length(payload->'rows');
    IF offn IS NULL OR proc IS NULL OR offn<0 OR proc<0 OR proc>200 OR n>proc OR offn>tcount OR offn+proc>tcount OR (proc=0 AND tcount<>0) THEN RAISE EXCEPTION 'Invalid batch'; END IF;
    digest:=md5(payload::text);
    EXECUTE format('SELECT body_hash,copied FROM %I._copy_batches WHERE table_name=$1 AND offset_n=$2',s) INTO oldhash,previous USING tn,offn;
    IF oldhash IS NOT NULL THEN IF oldhash<>digest THEN RAISE EXCEPTION 'Retried batch differs'; END IF;RETURN jsonb_build_object('ok',true,'copied',previous); END IF;
    IF finished THEN RAISE EXCEPTION 'Job already completed'; END IF;
    EXECUTE format('SELECT coalesce(sum(processed),0) FROM %I._copy_batches WHERE table_name=$1',s) INTO done USING tn;
    IF done<>offn THEN RAISE EXCEPTION 'Out-of-order batch'; END IF;
    -- Only columns in the validated inventory are inserted. No raw SQL from callers.
    SELECT string_agg(format('%I',value->>'name'),', ' ORDER BY ord) INTO defs FROM jsonb_array_elements(t->'columns') WITH ORDINALITY k(value,ord);
    EXECUTE format('INSERT INTO %I.%I(%s) SELECT %s FROM jsonb_populate_recordset(NULL::%I.%I,$1)',s,tn,defs,defs,s,tn) USING payload->'rows';
    GET DIAGNOSTICS inserted=ROW_COUNT;
    IF inserted<>n THEN RAISE EXCEPTION 'Inserted row count mismatch'; END IF;
    EXECUTE format('INSERT INTO %I._copy_batches VALUES($1,$2,$3,$4,$5)',s) USING tn,offn,proc,inserted,digest;
    RETURN jsonb_build_object('ok',true,'copied',inserted);
  END IF;
  IF finished THEN RETURN jsonb_build_object('ok',true,'schema',s,'warnings',warnings); END IF;
  warnings:=jsonb_build_array('Cópia de portabilidade: tipos SQLite convertidos. Valide defaults, índices não primários, restrições especiais e credenciais separadamente antes do uso em produção.');
  FOR t IN SELECT value FROM jsonb_array_elements(inv->'tables') LOOP
    tn:=t->>'name';tcount:=(t->>'count')::bigint;
    EXECUTE format('SELECT coalesce(sum(processed),0),coalesce(sum(copied),0) FROM %I._copy_batches WHERE table_name=$1',s) INTO done,copied USING tn;
    EXECUTE format('SELECT count(*) FROM %I.%I',s,tn) INTO actual;
    IF done<>tcount OR copied<>actual THEN RAISE EXCEPTION 'Count mismatch on %',tn; END IF;
    IF actual<>tcount THEN warnings:=warnings||jsonb_build_array(tn||': '||(tcount-actual)::text||' registros excluídos por segurança.'); END IF;
  END LOOP;
  FOR t IN SELECT value FROM jsonb_array_elements(inv->'tables') LOOP
    tn:=t->>'name';
    FOR relid IN SELECT DISTINCT value->>'id' FROM jsonb_array_elements(coalesce(t->'foreignKeys','[]'::jsonb)) LOOP
      SELECT value INTO fk FROM jsonb_array_elements(t->'foreignKeys') WHERE value->>'id'=relid LIMIT 1;
      SELECT value INTO ref FROM jsonb_array_elements(inv->'tables') WHERE value->>'name'=fk->>'table';
      IF ref IS NULL THEN warnings:=warnings||jsonb_build_array('Relação não restaurada: '||tn||' → '||coalesce(fk->>'table','?'));CONTINUE; END IF;
      SELECT string_agg(format('%I',f.value->>'from'),', ' ORDER BY (f.value->>'seq')::int),string_agg(format('%I',coalesce(f.value->>'to',ref->'primaryKey'->>((f.value->>'seq')::int))),', ' ORDER BY (f.value->>'seq')::int) INTO fromcols,tocols FROM jsonb_array_elements(t->'foreignKeys') f(value) WHERE f.value->>'id'=relid;
      BEGIN
        EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %I.%I (%s)',s,tn,'fk_'||substr(md5(tn||':'||relid),1,24),fromcols,s,ref->>'name',tocols);
      EXCEPTION WHEN OTHERS THEN warnings:=warnings||jsonb_build_array('Relação exige revisão: '||tn||' → '||(ref->>'name')); END;
    END LOOP;
  END LOOP;
  EXECUTE format('UPDATE %I._copy_state SET finished=true,warnings=$1',s) USING warnings;
  RETURN jsonb_build_object('ok',true,'schema',s,'warnings',warnings);
END;
$fn$;
REVOKE ALL ON FUNCTION public.balcao_migration_v1(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.balcao_migration_v1(text,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
-- Validação sem criação de tabelas nem cópia de registros:
SELECT public.balcao_migration_v1('test','{}'::jsonb) AS status;
