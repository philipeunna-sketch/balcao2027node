-- Correct the two verified campaign tags without replacing later edits.
UPDATE portal_banners_pro
SET payload = json_set(payload, '$.scriptCode',
  replace(substr(json_extract(payload, '$.scriptCode'), 2,
    length(json_extract(payload, '$.scriptCode')) - 2), '""', '"')),
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id = '083a34a2-cf21-428c-af4b-eb982d81244a'
  AND updated_at = '2026-12-02T02:05:59.921Z'
  AND json_extract(payload,'$.type') = 'script'
  AND substr(json_extract(payload,'$.scriptCode'),1,8) = '"<script'
  AND substr(json_extract(payload,'$.scriptCode'),-10) = '</script>"'
  AND instr(json_extract(payload,'$.scriptCode'),'src=""https://cdn.00px.net/static/space.didnfhd.min.js""') > 0;
--> statement-breakpoint
UPDATE portal_banners_pro
SET payload = json_set(payload, '$.scriptCode',
  rtrim(replace(json_extract(payload,'$.scriptCode'),
    '<script async type="text/javascript" src="https://cdn.00px.net/static/space.didnfhd.min.js"></script>', ''), char(10)||char(13)||' ')),
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id = '8c1bd3ea-8b90-4f61-8e9a-177e9cb86e92'
  AND updated_at = '2026-12-02T02:47:04.358Z'
  AND json_extract(payload,'$.type') = 'script'
  AND instr(json_extract(payload,'$.scriptCode'), 'carregador.src = "https://cdn.00px.net/static/space.didnfhd.min.js"') > 0
  AND instr(json_extract(payload,'$.scriptCode'), '<script async type="text/javascript" src="https://cdn.00px.net/static/space.didnfhd.min.js"></script>') > 0;
