# Jornal Balcão 2027 — Node.js + Supabase

Cópia independente do portal Jornal Balcão, da versão 291, para hospedagem própria. O código das páginas públicas, painel administrativo, área do anunciante, lojista, vídeos, anúncios, ofertas, notícias, pagamentos e demais módulos está incluído. Não há banco de produção, credenciais, sessões nem mídias privadas no repositório. O portal original não é alterado por esta instalação.

## Instalação em VPS

Requisitos: Node.js 22.13+ (22 LTS recomendado), npm, Supabase/PostgreSQL e espaço persistente para mídia. No Supabase use a conexão PostgreSQL (direta ou Session Pooler), não a chave pública REST. Escolha um projeto/banco separado; não exponha o PostgreSQL da VPS publicamente.

1. Clone o repositório, entre na pasta e instale com npm ci.
2. Copie .env.example para .env.local. Configure DATABASE_URL com a conexão do seu projeto Supabase e SITE_URL/NEXT_PUBLIC_SITE_URL com o domínio NOVO. Defina um administrador inicial e gere chaves próprias de criptografia.
3. Execute npm run db:migrate. Cria o esquema privado balcao e as tabelas da aplicação, com índices; não utiliza tabelas de autenticação do Supabase ou altera o portal existente.
4. Se tiver uma exportação JSON do portal original, execute npm run db:import -- /caminho/backup.json para conferir. Use --apply apenas após revisar. Não importe credenciais ou sessões: as contas importadas precisam redefinir senha. Integrações de pagamento, IA, SMTP, WhatsApp, OAuth e R2 devem ser reconfiguradas para este ambiente; não reutilize webhooks de produção.
5. Execute npm run build e npm start -- --hostname 0.0.0.0. Configure o proxy HTTPS do NOVO domínio para a porta 3000. O administrador entra em /admin/login.
6. Faça a homologação, inclusive autenticação, dados importados, mídias, pagamentos e integrações utilizadas, antes de anunciar a cópia como produção.

O diretório MEDIA_STORAGE_DIR precisa ser persistente e privado. Nunca aponte para public/. A versão Node usa armazenamento local privado para uploads, com suporte à configuração externa R2 existente. Mídias importadas são arquivos separados do JSON. Restaure usando as ferramentas do painel e confirme que os caminhos dos arquivos foram reconstruídos; referências sem binários não são uma cópia completa.

## Docker

Com .env.local preenchido, execute:

    docker compose --env-file .env.local build
    docker compose --env-file .env.local run --rm balcao npm run db:migrate
    docker compose --env-file .env.local up -d

O serviço escuta na porta 3000, publicada apenas em 127.0.0.1; o proxy TLS deve encaminhar o novo domínio. O volume balcao_media preserva os arquivos. O banco Supabase é externo. Não apague o volume em atualizações.

## Verificação

    npm ci
    npm run typecheck
    npm run build
    npm test

A camada SQL compatível é específica para a instalação Node. Os scripts Worker/D1 históricos são mantidos como referência, sem vincular nem publicar o projeto Sites original. Algumas funções especializadas de importação por URL com proteção específica do Workers podem exigir adaptação adicional para Node. Não foi utilizado seu Supabase real nem enviados e-mails, mensagens ou cobranças reais durante a validação.

Atenção: SITE_URL/NEXT_PUBLIC_SITE_URL devem ser definidos ANTES do build. Guarde arquivos .env.local e backups fora do Git. O repositório inclui código, ativos públicos e migrações; nunca envie uma exportação do banco ou chaves de API para ele.
