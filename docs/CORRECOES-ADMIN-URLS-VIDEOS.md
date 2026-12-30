# Correções administrativas — 16/11/2026

## Escopo

- Formulários de usuários limitados a 1060 px, foto contida na coluna, checkboxes sem expansão, grade de duas colunas e empilhamento em telas menores.
- Formulários de vídeo com responsável primeiro, informações, arquivo/reprodução e publicação; mesma estrutura para criar e editar.
- Sport & Cia, Plataforma do Carro, Multiodonto e Osaka transferidos de definições estáticas para registros persistentes, com os mesmos IDs e arquivos. Nenhum responsável foi inventado: selecionar o usuário correto antes de salvar.
- Removida a reinserção dos vídeos fixos na home, buscas, diretório e sitemap. Ativação, edição e exclusão passam a usar os registros do banco.
- Atualizações de título no painel, na conta do anunciante, nos vídeos e na importação atualizam o slug em transação com o conteúdo. Títulos inalterados preservam o endereço.
- Histórico de endereços resolve diretamente para o endereço atual, com HTTP 301.

## Auditoria e preservação

Leitura de 646 anúncios e 70 registros de lojas: 716 registros, 13 divergências de título/slug. Sufixos numéricos de duplicidade foram aceitos.

A migração 0033 seleciona apenas os pares de título/slug ainda iguais aos auditados. Antes de alterar, copia os registros completos para `portal_slug_backup_20261116`. O plano fica em `portal_slug_repair_20261116`; URLs antigas ficam em `portal_listing_slug_history`. Eventos, mídias e relações existentes não são substituídos.

## Arquivos principais

- `app/globals.css`, `app/admin/videos-manager.tsx`: formulários.
- `app/api/admin/videos/route.ts`, `app/api/admin/videos/[id]/route.ts`, `db/admin-videos.ts`, `lib/admin-video-input.ts`: gerenciamento dos vídeos.
- `db/listing-slugs.ts`, `db/listings.ts`, `db/listing-import.ts`, `worker/index.ts`: endereços e redirecionamentos.
- `app/home-client.tsx`, `app/anuncios/results-client.tsx`, `app/videos/page.tsx`, `app/anuncio/[slug]/details-client.tsx`, `lib/sitemap-data.ts`: fontes públicas persistentes.
- `drizzle/0032_editable_videos_slug_history.sql`, `drizzle/0033_repair_audited_slugs.sql`: migrações.

## Verificação

- `npm run typecheck`: aprovado.
- `npm run build`: aprovado.
- `node --test tests/*.test.mjs`: 42 testes aprovados.
- Testes de edição dos quatro vídeos, arquivos preservados, slugs duplicados, mudança sucessiva de título, rollback de transação, resposta HTTP 301 e ausência de cadeia de redirecionamentos.
- Migração testada com colisão de slug, backup integral e preservação de registro não relacionado.

## Limites

A revisão automática de segurança bloqueou a inicialização da prévia visual por possível envio do código a workers.cloudflare.com. Não foi feita validação visual dos formulários em desktop, tablet e celular. Integração externa com Vimeo não foi exercitada nesta atualização; URLs e arquivos existentes são preservados pela edição de metadados.
