-- Replace only the verified desktop callback. Keep the Jornal Balcão placement token.
UPDATE portal_banners_pro
SET payload=json_set(payload,'$.scriptCode','<script type="text/javascript">
var space = space || {}; space.runs = space.runs || [];
space.runs.push(function () { space.ad(''eyJjciI6MjQ2NDQzLCJjYSI6NzMyMSwicGwiOjE2OTMwMH0='').setSize(970, 250).setMacro('''').fire(); });
</script>
<script src="https://cdn.00px.net/static/space.didnfhd.min.js" type="text/javascript"></script>'),
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id='8c1bd3ea-8b90-4f61-8e9a-177e9cb86e92'
  AND updated_at='2026-12-02T09:13:24.807Z'
  AND json_extract(payload,'$.type')='script'
  AND instr(json_extract(payload,'$.scriptCode'),'space-loader-secom-169300')>0
  AND instr(json_extract(payload,'$.scriptCode'),'eyJjciI6MjQ2NDQzLCJjYSI6NzMyMSwicGwiOjE2OTMwMH0=')>0;
