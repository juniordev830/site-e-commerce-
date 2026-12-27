# Pedidos, estoque e operação

## Estado atual

O projeto ainda não possui gateway adotado. Não há cobrança, confirmação bancária, webhook financeiro, estorno ou entrega real. A seleção e homologação do gateway continuam obrigatórias. Nenhum status recebido do navegador deve ser aceito como pagamento confirmado. Não colete números de cartão, códigos de segurança ou credenciais de cliente.

## Pedidos idempotentes

Envie `Idempotency-Key` com 16 a 128 caracteres seguros para `POST /api/orders`. Use uma chave aleatória por compra e conserve-a quando uma resposta for perdida. A combinação usuário/chave é única. Repetição do mesmo conteúdo retorna o pedido persistido com HTTP 200 e `Idempotency-Replayed: true`; conteúdo diferente com a mesma chave retorna 409. A primeira criação retorna 201. Preços e totais são calculados no servidor. Clientes devem enviar a chave; ausência ou formato inválido retorna HTTP 400 antes de reservar estoque. Atualize integrações antigas antes da implantação.

O carrinho web conserva a tentativa no sessionStorage, inclusive após recarregar a aba, e limpa após confirmação. Mudança de conta ou itens cria nova tentativa. O navegador precisa permitir armazenamento de sessão para este fluxo. Se a leitura falhar, não é criada nova chave nem enviada nova requisição: tente novamente quando o armazenamento estiver disponível. A limpeza ao confirmar só remove o registro da própria tentativa, preservando uma tentativa mais recente. Se a limpeza falhar, o pedido confirmado continua visível e a interface permite tentar encerrar a tentativa sem reenviar o pedido. Novos pedidos ficam bloqueados nessa tela até a limpeza. Se uma repetição devolver pedido cancelado ou expirado, o carrinho preserva os itens, descarta a tentativa e aguarda confirmação explícita para gerar nova chave.

## Reserva, cancelamento e expiração

Novos pedidos reservam estoque por `ORDER_HOLD_MINUTES` (padrão 30, entre 5 e 1440). O servidor verifica expiração a cada minuto, em lotes de até 100 pedidos por rodada. Não há garantia de expiração pontual se o servidor estiver desligado ou se o banco falhar; monitore `pending_order_cleanup_failed` e o volume pendente. Pedidos legados continuam com `expiresAt` nulo e exigem decisão operacional, sem cancelamento automático pela migração.

`POST /api/orders/:id/cancel` exige sessão do titular. Somente PENDING pode ser cancelado; pedidos pagos exigirão o fluxo de estorno do provedor futuro. Na interface **Meus pedidos**, respostas inválidas do histórico são recusadas antes de renderizar os registros; o botão **Tentar novamente** repete apenas a consulta. O cliente confirma explicitamente o cancelamento de um pedido pendente. Se a resposta falhar, o estado permanece como estava até a API confirmar o resultado; uma nova tentativa usa o mesmo pedido. Em caso de HTTP 409, a interface oferece **Atualizar histórico**, que repete exclusivamente a leitura da página atual, sem tentar outro cancelamento. Enquanto houver cancelamento em curso, confirmações de outros pedidos e troca/atualização de página ficam bloqueadas, evitando uma consulta prematura. Estados fora dos cinco valores previstos no esquema são recusados antes de renderizar o histórico. Cancelamento repetido retorna o estado já cancelado, sem devolver estoque novamente. A expiração usa o mesmo caminho transacional. Eventos ORDER_CREATED, ORDER_CANCELED e PENDING_EXPIRED ficam registrados em OrderEvent. Estes são eventos de pedido, não comprovantes de transação financeira.

## Implantação a homologar

1. Node 22 compatível, instalação pelo lockfile, compilação de better-sqlite3 e geração do Prisma Client conforme a CI.
2. Defina DATABASE_URL em volume persistente privado, JWT_SECRET aleatório exclusivo, NODE_ENV=production, CORS_ORIGIN com a origem HTTPS exata e TRUST_PROXY_HOPS conforme o proxy administrado.
3. Faça backup protegido e teste restauração em ambiente isolado. Aplique migrations com `npm run db:deploy`; não use db:migrate dev em produção. Esta missão não aplicou migrations em produção.
4. Execute typecheck, build, testes de carrinho e integração. Publique frontend/dist e faça o proxy de /api para a API na mesma origem HTTPS, preservando cookies HttpOnly/Secure/SameSite=Lax. Evite separar o frontend em outro site sem rever o modelo de cookies.
5. Inicie a API, verifique /api/health e /api/health/live e monitore respostas 5xx, latência, estoque e filas de pendentes. Erros têm eventos estruturados e X-Request-ID, sem conteúdo de requisições no log.

O SQLite foi usado nos testes locais; múltiplos hosts e grande volume exigem outra estratégia de banco. Homologue concorrência e expiração na infraestrutura final antes de liberar vendas.

## Pendência do gateway

Depois de escolhido o provedor, ainda será necessário integrar criação de pagamento em sandbox, validar sua assinatura específica de webhook, consultar/conciliar valor, moeda, destinatário e pedido no servidor, deduplicar eventos em transação, controlar estados pendentes e reembolsos, proteger credenciais e testar eventos fora de ordem. O estado PAID só poderá ser emitido por esse fluxo confiável. Nenhuma simulação local substitui essa homologação.
