# Banners Pro — Jornal Balcão

## Estado da entrega

Alteração no projeto Sites existente, sem novo projeto e sem publicação automática. A versão salva contém código e artefato compilado. A base de produção e os arquivos existentes não foram modificados durante esta preparação. A migração será aplicada pela plataforma na publicação.

## Arquivos alterados

- `lib/banner-pro.ts`: tipos, códigos permanentes, validação, datas em Brasília, status, CTR, importação de identificadores AdSense e CSS restrito.
- `db/banners.ts`: cadastro/edição transacional, seleção por local e dispositivo, agenda, exclusão lógica, eventos deduplicados, sessões, relatórios e arquivo histórico.
- `db/schema.ts`, `drizzle/0030_sticky_diamondback.sql` e metadados gerados: cinco tabelas novas e índices; sem remoção de tabelas ou transformação de dados antigos.
- `app/api/admin/banners/route.ts`: operações administrativas e relatórios protegidos pela autenticação existente, backup JSON e validação de origem nas escritas.
- `app/api/admin/banners/upload/route.ts`: uploads de até 5 MB em armazenamento R2; validação do formato pelos bytes; sem SVG.
- `app/api/banners/route.ts`, `app/api/banners/events/route.ts`: seleção pública e coleta de eventos consentidos.
- `app/admin/banners-manager.tsx`, `app/admin/dashboard-client.tsx`: menu Banners Pro, tabela, filtros, cadastro, edição, upload, preview, pausa, exclusão confirmada e relatórios.
- `app/banner-slot.tsx`: imagens com destino HTTPS, rotação de sete segundos e medição de visibilidade; execução separada de publicidade externa.
- `app/home-client.tsx`, `app/anuncio/[slug]/details-client.tsx`: posições novas, sem placeholders quando vazias.
- `app/shared.tsx`, `app/anuncios/results-client.tsx`, `app/noticias/[slug]/page.tsx`, `app/videos/page.tsx`, `app/layout.tsx`, `app/api/settings/route.ts`: remoção da exibição antiga e de sua configuração pública.
- `app/globals.css`: estilos do módulo e remoção de 161 regras de publicidade obsoletas.
- `tests/banner-pro.test.mjs`: testes de domínio, SQLite e rotas HTTP com autenticação administrativa real em ambiente isolado.

## Componentes antigos removidos

`MiartLarBanner`, `AdSenseUnit`, `VehicleCategoryBanner`, `PropertyCategoryBanner`, `readLocalBanners`, `defaultBanners`, semeadura automática de campanhas e formulário administrativo antigo baseado em localStorage. As imagens compartilhadas com login e outros recursos permanecem disponíveis.

## Espaços

Home desktop: `HOME_TOP`, `HOME_MEIO`, `HOME_RODAPE`.

Home celular: `HOME_MOBILE_TOP`, `HOME_MOBILE_MEIO`, `HOME_MOBILE_RODAPE`.

Detalhe: `DETALHE_TOPO_DESKTOP`, `DETALHE_TOPO_MOBILE`, `DETALHE_LATERAL_DESKTOP`, `DETALHE_LATERAL_MOBILE`, `DETALHE_RODAPE_DESKTOP`, `DETALHE_RODAPE_MOBILE`.

O limite desktop/celular acompanha o layout atual: 700 pixels. Os componentes consultam somente locais compatíveis com o dispositivo. O espaço lateral permanece na coluna de informações, que se torna vertical no celular.

## Administração e persistência

Tabela com miniatura, nome, tipo, locais, dispositivos, início, término, status, impressões, cliques, CTR e ações. Filtros por nome, tipo, status, local, dispositivo e período de veiculação.

Formulário com descrição interna, horários de Brasília, múltiplos locais obrigatórios, tipos separados e CSS permitido somente para tamanho, margens, espaçamentos, alinhamento e bordas.

Imagem enviada para R2 com URL pública persistente. O formulário mostra as dimensões originais e permite substituição/remoção antes de salvar. O salvamento verifica que o objeto existe. O link de destino é independente da imagem, exige HTTPS e abre nova aba com proteção de origem.

Nenhum banner antigo é migrado automaticamente para veiculação. As tabelas e os arquivos antigos são mantidos. No primeiro acesso à API administrativa após aplicar a migração, uma transação copia os registros, eventos e configurações antigas para `portal_banner_pro_archive`. A operação é idempotente e oferece download JSON. Exclusões novas são lógicas e preservam imagem e eventos.

## Rotação e métricas

Somente imagens alternam a cada sete segundos. A rotação para quando o espaço está fora da área visível, a aba está oculta ou o visitante prefere movimento reduzido. Imagens vencidas, pausadas ou que falham ao carregar são removidas da seleção.

Uma impressão é enviada depois do carregamento da imagem, com pelo menos 50% de visibilidade contínua durante um segundo, em aba visível e com consentimento de analytics. Cada apresentação tem identificador próprio; reenvios são deduplicados no banco.

A sessão utiliza cookie do servidor com duração renovável de 30 minutos. Os eventos de diferentes espaços compartilham uma fila de requisições para estabelecer a mesma sessão. Cliques de imagem são registrados separadamente; CTR é cliques/impressões × 100.

A rotação nunca chama o registro de pageviews do portal. O relatório mostra pageviews/sessões gerais obtidos do analytics existente, identificados como totais do site, separados das impressões e dos filtros de publicidade.

Relatórios: hoje, sete dias, trinta dias ou período personalizado, filtros de dispositivo/local, evolução diária/mensal, gráficos, CSV e impressão/salvamento PDF pelo navegador.

## Publicidade externa

Scripts exigem origens HTTPS explícitas e são isolados em iframe sem acesso à origem do site, com CSP restritiva, sem eval. Não são executados na prévia administrativa. Dependências de acesso à página principal podem ser incompatíveis com esse isolamento.

AdSense utiliza somente os identificadores extraídos do código autorizado. A biblioteca oficial é carregada uma vez por página; cada unidade é inicializada apenas quando visível e consentida. Não há rotação nem reinicialização periódica de unidades.

Não foram cadastrados ou testados anúncios reais de terceiros. A aprovação do domínio/conta e uma configuração de consentimento aceita pelo fornecedor são necessárias para a veiculação. A API de relatórios oficiais AdSense não foi conectada; impressões/cliques oficiais não são simulados. Cliques internos em iframes externos não são apresentados como métricas confiáveis do portal.

## Validação

Executados em ambiente isolado:

- Verificação TypeScript sem erros.
- Compilação Sites/Vinext e validação de Worker ESM com `default.fetch`.
- Nove testes novos de Banners Pro: posições; validação; datas; agenda/status/CTR; CSS; isolamento de scripts; importação AdSense; CRUD/relatórios/backup SQLite; rotas HTTP com autenticação, upload, leitura pública da imagem, persistência, edição, pausa, exclusão, consentimento e deduplicação.
- Seis testes existentes: descrição, URLs e renderização/metadados da home.
- Migração aplicada ao SQLite isolado nos testes. Nenhuma migração foi aplicada à base de produção nesta entrega.

Não executados: interação visual em navegador, rotação cronometrada em viewport real, navegação mobile/desktop, exportação por download/diálogo de impressão e execução real dos fornecedores. O guia Sites Building, referência [Managed Linux Preview](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites-building/references/preview/managed-linux.md), determina: “If it is unavailable, do not improvise another browser-control path.” A capacidade `$control-browser` exigida por esse guia não está disponível nesta sessão. Os 24 cenários do anexo não são declarados integralmente aprovados.

## Publicação

Aguardar autorização explícita para publicar, conforme o anexo. Antes da publicação, concluir a validação visual dos fluxos pendentes e os testes de fornecedor que dependem de conta/unidade autorizada. Não apagar tabelas, arquivos ou registros históricos na implantação.
