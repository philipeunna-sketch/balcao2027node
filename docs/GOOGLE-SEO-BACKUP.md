# Google, SEO e Backup — versão 202

## Acesso

Painel administrativo → Google e SEO / Backup e Migração. Mantém autenticação administrativa existente; mutações exigem mesma origem. Não há acesso público a backups, histórico ou credenciais. Não foi necessário alterar o esquema: as configurações e auditorias usam `portal_settings`; os pacotes temporários usam prefixo privado no R2, bloqueado na rota de mídia.

## Google

1. Criar cliente OAuth Aplicativo da Web no Google Cloud e habilitar Search Console API.
2. Cadastrar URI `https://jornalbalcao.com.br/api/admin/google-seo/callback`.
3. No painel, informar Client ID, secret e propriedade exata (prefixo com barra final ou `sc-domain:jornalbalcao.com.br`).
4. Conectar conta autorizada na propriedade. Escopo `webmasters` necessário para envio de sitemap.
5. Sincronizar período ou inspecionar URL. Dados vêm da API; nunca são simulados. Limite de 1.000 linhas por dimensão, sujeito às restrições do Google.

`SEO_ENCRYPTION_KEY` é segredo do ambiente, separado do banco. Tokens e client secret são AES-GCM. A conta de serviço anterior é preservada e passa a ser cifrada ao acessar sua configuração. Reconfigurar integrações após migração; a chave e os tokens não entram no backup.

Metatag aceita token ou elemento meta, extraindo apenas token seguro. Arquivo Google exige nome original e conteúdo exato de verificação. Rota na raiz persistente via Worker; rewrite equivalente para Next/Vercel. `ads.txt` e `robots.txt` são rotas dinâmicas de texto. Histórico registra anterior/novo, administrador e horário. Bloqueio global em robots exige confirmação.

## Sitemap

Sem corte arbitrário em 5.000 anúncios; divide em arquivos de 10.000 URLs quando necessário. Datas de atualização reais quando disponíveis. Exclui anúncios expirados, inclui páginas institucionais ativas e categorias/subcategorias. Escapa XML e deduplica URLs. Preserva SEO e URLs dos anúncios existentes.

## Exportação e importação

- ZIP STORE por streaming: até 4 GB / 60.000 entradas.
- Banco em lotes de 100 registros, mídia R2 em partes de 4 MiB; arquivos públicos da versão incluídos.
- Manifesto, estrutura, relacionamentos, mapeamento de mídias, checksums SHA-256 e dependências externas.
- Mídias externas continuam por referência; não são copiadas automaticamente. Referências locais ausentes são listadas como avisos.
- Exportação em lotes não é um snapshot transacional global. Eventos concorrentes podem variar; realizar em período de baixa atividade para migração final.
- Downloads autenticados por administrador criador; expiração de 1 a 168 horas, padrão 24. Limpeza em lotes quando o site/painel recebe acessos; sem tráfego, exclusão física aguarda a próxima manutenção, mas o acesso fica expirado.
- Senhas e tokens não são migrados. Usuários precisam redefinir senha no destino. Contas administrativas do destino são preservadas.
- Importação valida checksums, formato e esquema sem executar SQL fornecido pelo pacote. Somente instalação SQLite/D1 compatível vazia. Não mescla nem sobrescreve dados existentes. PostgreSQL/Vercel requer adaptador validado e armazenamento privado; operação bloqueada nesse ambiente.
- Ordem de inserção segue dependências declaradas e verifica chaves estrangeiras no final. Troca de domínio depende de confirmação e usa o domínio configurado no destino.
- Implantar código da mesma versão e arquivos estáticos do pacote no destino. Configurar DB, R2, domínio, SMTP, pagamentos e OAuth. Não executar restauração sobre o portal original.

## Validação

Testes automatizados em SQLite isolado com R2 de teste: verificações, texto, origem/autorização, criptografia, ZIP, checksums, exportação/restauração de registros e mídia, recusa de conflitos, preservação da origem, endpoints públicos, sitemap. Regressões Banner Pro e relatório PDF também executadas. TypeScript e build verificados.

OAuth/consulta real Google dependem de credenciais e consentimento do administrador. O painel autenticado não foi validado visualmente com conta de produção. Não foi executada restauração nem exportação integral do banco de produção durante esta implementação.
