# Navegação nas páginas da vitrine

Quando o catálogo tem mais de uma página, a vitrine apresenta controles Anterior e Próxima e indica a página exibida. Somente uma página é consultada por vez, via API de catálogo existente. Os limites impedem avançar da última página ou voltar da primeira. Em catálogos de uma página, não há controles.

Enquanto a nova página carrega, a anterior continua visível e os controles não iniciam concorrência. Se a página solicitada deixou de existir, a vitrine retorna à última página disponível. Se a consulta falhar, ela permanece disponível e o botão pode ser acionado novamente. Depois de uma mudança bem-sucedida, o foco vai para o título da vitrine, de onde se pode navegar pelo catálogo. Não mudar conta, carrinho ou checkout.

Verificar no Chromium com 13 produtos inventados, respostas HTTP simuladas, tráfego externo bloqueado, navegação por teclado, retorno e erro temporário. Preservar o teste de layout em 320 e 1200 px.
