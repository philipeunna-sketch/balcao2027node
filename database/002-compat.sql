SET search_path TO balcao, pg_catalog;
CREATE FUNCTION sqlite_timestamp(v text) RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF v IS NULL OR btrim(v)='' THEN RETURN NULL; END IF;
  IF v='now' THEN RETURN statement_timestamp(); END IF;
  RETURN v::timestamptz;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN NULL;
END $$;
CREATE FUNCTION julianday(v text) RETURNS double precision LANGUAGE sql STABLE AS $$ SELECT extract(epoch FROM sqlite_timestamp(v))/86400.0+2440587.5 $$;
CREATE FUNCTION datetime(v text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT to_char(sqlite_timestamp(v) AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') $$;
CREATE FUNCTION strftime(fmt text,v text,modifier text DEFAULT NULL) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE dt timestamp; outfmt text;
BEGIN
 dt:=sqlite_timestamp(v) AT TIME ZONE 'UTC';
 IF modifier IS NOT NULL THEN dt:=dt+modifier::interval; END IF;
 outfmt:=replace(replace(replace(replace(replace(replace(replace(fmt,'T','"T"'),'Z','"Z"'),'%Y','YYYY'),'%m','MM'),'%d','DD'),'%H','HH24'),'%M','MI');
 outfmt:=replace(replace(outfmt,'%f','SS.MS'),'%S','SS');
 RETURN to_char(dt,outfmt);
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;
CREATE FUNCTION instr(v text,needle text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT strpos(v,needle) $$;
CREATE FUNCTION sqlite_json(v text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN RETURN v::jsonb; EXCEPTION WHEN invalid_text_representation THEN RETURN NULL; END $$;
CREATE FUNCTION json_valid(v text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_json(v) IS NOT NULL $$;
CREATE FUNCTION sqlite_json_path(p text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT string_to_array(trim(both '.' from regexp_replace(regexp_replace(p,'^\$',''),'\[([0-9]+)\]','.\1','g')),'.') $$;
CREATE FUNCTION json_extract(v text,p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN jsonb_typeof(x)='boolean' THEN CASE WHEN x='true'::jsonb THEN '1' ELSE '0' END ELSE x#>>'{}' END FROM (SELECT sqlite_json(v)#>sqlite_json_path(p) x) AS s $$;
CREATE FUNCTION json_type(v text,p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE jsonb_typeof(x) WHEN 'string' THEN 'text' WHEN 'number' THEN CASE WHEN x::text ~ '^-?[0-9]+$' THEN 'integer' ELSE 'real' END WHEN 'boolean' THEN x::text ELSE jsonb_typeof(x) END
 FROM (SELECT sqlite_json(v)#>sqlite_json_path(p) x) s $$;
CREATE FUNCTION json_each(v text) RETURNS TABLE(key text,value text) LANGUAGE sql IMMUTABLE AS $$
 SELECT (ord-1)::text,x#>>'{}' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(sqlite_json(v))='array' THEN sqlite_json(v) ELSE '[]'::jsonb END) WITH ORDINALITY AS a(x,ord) $$;
CREATE FUNCTION merge_json_patch(a jsonb,b jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE result jsonb; item record;
BEGIN
 IF jsonb_typeof(b) IS DISTINCT FROM 'object' THEN RETURN b; END IF;
 result:=CASE WHEN jsonb_typeof(a)='object' THEN a ELSE '{}'::jsonb END;
 FOR item IN SELECT * FROM jsonb_each(b) LOOP
 IF item.value='null'::jsonb THEN result:=result-item.key;
 ELSE result:=jsonb_set(result,ARRAY[item.key],merge_json_patch(result->item.key,item.value),true); END IF;
 END LOOP;
 RETURN result;
END $$;
CREATE FUNCTION json_patch(a text,b text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT merge_json_patch(sqlite_json(a),sqlite_json(b))::text $$;
CREATE VIEW sqlite_master AS SELECT table_name::text AS name,'table'::text AS type FROM information_schema.tables WHERE table_schema='balcao' AND table_type='BASE TABLE';
