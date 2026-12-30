# Atualização Banners Pro — 14/10/2026

- GIF aceito no formulário, na validação do cadastro e no upload persistente. Assinaturas GIF87a/GIF89a verificadas; original armazenado como image/gif.
- A rota de mídia serve GIF sem conversão mesmo quando recebe parâmetros de otimização, preservando os quadros da animação.
- Imagens alternam a cada cinco segundos quando há pelo menos duas campanhas ativas no mesmo espaço. Scripts e AdSense permanecem sem atualização periódica.
- A arte é centralizada no tamanho intrínseco, sem ampliação ou deformação; diminui proporcionalmente quando a tela é menor.
- A rotação depende da interseção do espaço com a tela, sem exigir visibilidade de metade de um contêiner que pode conter várias unidades. A medição de impressão continua exigindo 50% da imagem durante um segundo.
- Uma imagem que falhou temporariamente pode ser carregada novamente na próxima consulta bem-sucedida; a lista de falhas não permanece bloqueada até recarregar a página.
- Nenhuma alteração de anúncios, banners cadastrados, períodos, arquivos existentes ou métricas.

Verificação: TypeScript, compilação Sites e testes automatizados. O teste de upload inclui GIF com dois quadros, cadastro, seleção pública e leitura com igualdade dos bytes originais. Nenhum teste visual em navegador foi executado nesta sessão.

## Revisão posterior — centralização, sete segundos e tráfego

- Centralização explícita no espaço e no link da arte, mantendo tamanho original e redução proporcional.
- Uma campanha renderizada por espaço. Havendo imagens, o carrossel mostra apenas a imagem atual; sem imagens, uma única unidade externa permanece estática. A prioridade de imagens em espaços mistos é informada no painel.
- Intervalo alterado de cinco para sete segundos. O temporizador começa após o carregamento da imagem; troca, pausa, vencimento e alteração do conjunto cancelam o temporizador anterior.
- Scripts e AdSense não são reinicializados automaticamente pela rotação.
- Pageviews acompanham mudança de rota e parâmetros no navegador. Restauração do histórico com bfcache é registrada, sem duplicar o evento inicial. Revogar analytics interrompe novos eventos e heartbeats.
- Sessões e pageviews usam o analytics existente, sem novos registros em trocas de banner. O relatório conserva os totais gerais do site separados de impressões e cliques da campanha.
- Teste adicional com SQLite comprova deduplicação, uma sessão com duas páginas, heartbeat sem novo pageview e nova sessão para outro visitante. Os testes não incluem validação visual ou cronometragem no navegador.
