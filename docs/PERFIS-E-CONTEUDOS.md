# Perfis públicos e conteúdos por usuário

A migração 0031 cria `portal_public_profiles`, com uma linha por `portal_users.id`, payload dos campos públicos, data e responsável pela última atualização. Não altera cadastros, eventos ou conteúdos existentes. A migração integra o deploy D1 do Sites; não utiliza DDL em requisições.

Vídeos mantêm o proprietário em `portal_listings.user_id`. Novos vídeos, importação Vimeo e reatribuição administrativa validam o usuário no banco. Banners mantêm `userId` no payload existente, sem alterar eventos ou métricas. Registros antigos sem proprietário permanecem pendentes para associação manual ao responsável correto.

Administração > Usuários > Gerenciar conteúdos e perfil reúne as abas de cadastro, anúncios, vídeos, banners e perfil público. Os gerenciadores existentes são reutilizados com filtro pelo usuário, busca e paginação. Minha Conta inclui Meus vídeos e o mesmo editor de perfil público em Configurações.

`/api/public-profile` autoriza o próprio cliente ou um administrador selecionando `userId`. `/api/listing-profile` retorna somente os campos cuja visibilidade foi explicitamente habilitada, a partir de anúncio publicado. Nenhum e-mail, documento ou senha é incluído. Campos públicos vazios ou ocultos não recebem dados privados como substitutos. Anúncios legados sem perfil mantêm os contatos já publicados; salvar um perfil aplica suas escolhas de visibilidade.

Site, Instagram e Facebook exigem HTTPS. As redes sociais aceitam apenas domínios oficiais, abrem em outra aba e usam noopener/noreferrer. Imagens de perfil precisam existir no armazenamento. Campos ocultos não são mostrados enquanto o perfil é carregado. A consulta pública é sem cache e renovada ao voltar à aba.

Validação: testes automatizados de upload MP4, proprietário obrigatório/existente, API de perfil e isolamento de usuário, persistência compartilhada, atualização em anúncio e vídeo, campos ocultos, links inválidos, preservação de registros, banners e relatórios. Build e TypeScript devem passar antes da publicação. A prévia pública foi aberta no navegador; a interface administrativa autenticada e a apresentação em aparelho móvel não foram verificadas de ponta a ponta.

Não houve associação arbitrária dos vídeos institucionais estáticos ou órfãos antigos. O vínculo de conteúdos de lojas continua na estrutura própria da loja; as abas de anúncios contabilizam os classificados pessoais de `portal_listings`.
