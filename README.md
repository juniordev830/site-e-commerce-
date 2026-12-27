# Minha Loja — E-commerce Full Stack

**Navegação** · [Stack](#stack) · [Requisitos](#requisitos) · [Instalação](#instalação) · [Código e estudo](docs/ENGENHARIA_REVERSA.md)

Projeto de portfólio desenvolvido por etapas para praticar uma aplicação web com frontend React e API Node.js. A base inclui autenticação, catálogo, carrinho e criação de pedidos pendentes. Pagamentos e entrega real ainda não estão implementados.

<!-- mapa-arquitetura: referencia-2026-12-17 -->
## Mapa da arquitetura

A vitrine web usa a API para catálogo, autenticação e pedidos. O carrinho também tem estado local no navegador. O fluxo registra pedidos; não representa integração com um provedor de pagamento.

```mermaid
flowchart TD
  subgraph MAPA["Fluxo do projeto"]
    A("Vitrine e páginas React<br/>frontend/src/pages/")
    B("Carrinho local<br/>frontend/src/lib/cart.ts")
    C("Cliente HTTP<br/>frontend/src/lib/api.ts")
    D("API Express<br/>backend/src/app.ts")
    E("Catálogo, sessão e pedidos<br/>backend/src/routes/")
    F("Ciclo de cancelamento<br/>backend/src/services/order-lifecycle.ts")
    G("Prisma e SQLite<br/>backend/prisma/schema.prisma")
    A -->|"lê e atualiza itens"| B
    A -->|"solicita dados, valida histórico e reconsulta após conflito"| C
    C -->|"chama endpoints JSON"| D
    D -->|"encaminha para"| E
    E -->|"delega cancelamento de pedido"| F
    D -->|"limita corpo e trata HTTP 413/400"| H("Middleware de erros<br/>backend/src/middleware/errors.ts")
    E -->|"consulta e grava"| G
    F -->|"executa transação"| G
  end
  classDef componente fill:#f1f3ff,stroke:#8b80ad,color:#222440;
  classDef resultado fill:#e6f4ea,stroke:#82a993,color:#20362b;
  class A,B,C,D,E,F,H componente;
  class G resultado;
  style MAPA fill:#e4e8fb,stroke:#9b8cba,color:#232642;
```

Código e referência: [`frontend/src/App.tsx`](frontend/src/App.tsx) · [`frontend/src/lib/cart.ts`](frontend/src/lib/cart.ts) · [`frontend/src/lib/api.ts`](frontend/src/lib/api.ts) · [`backend/src/app.ts`](backend/src/app.ts) · [`backend/src/routes/orders.ts`](backend/src/routes/orders.ts) · [`backend/src/services/order-lifecycle.ts`](backend/src/services/order-lifecycle.ts) · [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma).

## Stack

| Camada | Tecnologias |
|---|---|
| Frontend | React, TypeScript, Vite, React Router |
| Backend | Node.js, Express, TypeScript, Zod |
| Persistência | Prisma ORM e SQLite para desenvolvimento |
| Autenticação | JWT em cookie `httpOnly`, hash de senha com bcrypt |
| Qualidade | TypeScript, scripts de build e typecheck |

## Requisitos

- Node.js **20.19 ou superior**
- npm

## Instalação

Na raiz do repositório:

```bash
npm ci
```

Configure as variáveis de ambiente a partir dos exemplos existentes em `backend/.env.example` e `frontend/.env.example`. Use valores locais e nunca publique arquivos `.env` reais.

## Desenvolvimento

```bash
npm run dev
```

O comando raiz inicia os workspaces de backend e frontend em paralelo. Consulte as mensagens de inicialização para confirmar as portas usadas localmente.

### Configuração local e diagnóstico

No PowerShell, a partir da raiz:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copie os exemplos somente em uma instalação nova, sem sobrescrever configurações existentes. Use a chave gerada em `JWT_SECRET` e defina uma senha própria para `SEED_ADMIN_PASSWORD` antes de criar o administrador. Prepare o banco com `npm run db:migrate` e, se necessário, `npm run db:seed`. Use dados fictícios.

O backend usa a porta 3333 no exemplo de configuração; o Vite usa 5173 e encaminha `/api` para `http://localhost:3333`. Abra `http://localhost:5173` com ambos os processos ativos. Se mudar a porta da API, ajuste também o destino do proxy em `frontend/vite.config.ts`. Mantenha `VITE_API_URL` vazio para utilizar o proxy local.

Se o npm informar que não encontrou workspaces, confirme que o terminal está na raiz que contém `package.json`, `backend/` e `frontend/`. Para isolar falhas, execute `npm run dev -w backend` e `npm run dev -w frontend` em terminais separados. Não apague o banco para corrigir falhas de configuração.

## Catálogo

A API pública oferece `GET /api/products` (paginação e filtros `search`/`category`) e `GET /api/products/:slug`. Administradores autenticados podem cadastrar produtos com `POST /api/products`; o corpo aceita `name`, `slug`, `description`, `priceCents`, `stock` e campos opcionais `imageUrl` (HTTPS) e `categoryId`. Valores monetários são informados em centavos. O catálogo mostra apenas produtos ativos. Se a vitrine encontrar um erro temporário, use **Tentar novamente** para recarregar a página de produtos que falhou sem atualizar todo o navegador.

## Pedidos

Corpos JSON acima de 100 KB retornam HTTP 413, sem processar os dados; JSON
malformado continua retornando HTTP 400. A repetição de um pedido pela mesma
chave de idempotência e conteúdo retorna HTTP 200 e os mesmos campos dos itens
(inclusive dados do produto) da criação HTTP 201, sem nova reserva de estoque.
Coleções de itens usam ordem estável por ID. O status e os dados refletem o
registro atual, não uma cópia antiga de uma resposta.

Usuários autenticados podem criar pedidos com `POST /api/orders` enviando uma lista de `items` (`productId` e `quantity`). O servidor calcula o total usando os preços do banco, registra o preço unitário no item e decrementa o estoque dentro de uma transação com verificação condicional para evitar estoque negativo. `GET /api/orders` e `GET /api/orders/:id` retornam apenas pedidos do usuário autenticado. A listagem aceita `page` (padrão 1, máximo 100.000) e `limit` (padrão 20, máximo 50), ordena por data e ID e devolve `{ orders, pagination: { page, limit, total, pages } }`. Valores fora desses limites retornam HTTP 400. Os pedidos ficam com status `PENDING`; gateway de pagamento, entrega e fluxo completo de checkout ainda não estão implementados.

## Frontend: carrinho e pedidos

A página inicial permite adicionar produtos ao carrinho, que é guardado localmente no navegador. A rota `/carrinho` permite ajustar quantidades, remover itens e enviar um pedido autenticado para `POST /api/orders`. O servidor recalcula o total, valida o estoque e registra o pedido como `PENDING`. Não há gateway de pagamento, cobrança ou entrega real nesta versão.

Depois de registrar o pedido, abra **Meus pedidos** no menu da conta. A página
consulta o histórico do usuário conectado, em páginas de até 20 pedidos, e
mostra o número, o estado, o total confirmado e a data. Se a resposta do histórico for inválida (mesmo com HTTP 200), a página mantém o erro local e oferece **Tentar novamente**, sem derrubar a aplicação. Um pedido pendente não
é um pagamento confirmado. Pedidos pendentes podem ser cancelados nesse
histórico em duas etapas (**Cancelar pedido** e **Confirmar cancelamento**).
É possível manter o pedido sem enviar nenhuma requisição. O estado da tela só
muda após confirmação da API; em caso de falha, é possível repetir a solicitação
sem devolver estoque duas vezes. Se a API retornar conflito (409), use **Atualizar histórico** para consultar novamente o estado confirmado, sem repetir o cancelamento. Estados desconhecidos retornados pela API são recusados antes de exibir pedidos.

## Verificações

```bash
npm run typecheck
npm run build
npm test -w backend
```

Para preparar ou atualizar o banco local, confira primeiro a configuração do backend e execute os comandos necessários:

```bash
npm run db:migrate
npm run db:seed
```

Para aplicar migrações existentes sem criar novas, o projeto também fornece `npm run db:deploy`. O script de teste do backend executa `tests/checkout.test.ts`. Para validar também a jornada no navegador, use Node.js 22 e, após a instalação do projeto, rode:

```bash
npm exec -- playwright install --only-shell chromium
npm run build
npm run test:browser
```

O teste inicia a API e o frontend compilado em portas locais, aplica as migrações a um SQLite descartável e registra um pedido fictício. Confere a sessão, a recuperação de uma resposta inválida do histórico, a persistência do carrinho, o total, a reserva de estoque e o cancelamento com recuperação após falha de comunicação, sem processar pagamentos nem acessar serviços externos. O GitHub Actions executa a mesma jornada. Se o Chromium instalado pelo Playwright não puder ser baixado, é possível indicar um executável local compatível com a variável `CHECKOUT_CHROMIUM_PATH`.

Use `npm run db:studio` para inspecionar o banco quando a configuração local estiver pronta.

## Estrutura

```text
.
├── backend/
│   ├── prisma/          # Schema e seed do banco
│   └── src/             # Configuração, middleware e rotas da API
├── frontend/
│   └── src/             # Aplicação React e cliente HTTP
├── package.json         # Workspaces e comandos compartilhados
└── package-lock.json
```

## Segurança

- Nunca versionar segredos, tokens, bancos locais com dados pessoais ou arquivos `.env`.
- Usar HTTPS e configuração segura de cookies em ambientes publicados.
- Validar autorização no backend, não apenas na interface.
- Usar dados fictícios durante desenvolvimento.
- Revisar autenticação, autorização, migrações e fluxo de erros antes de produção.
- A API não confia em cabeçalhos encaminhados por proxy por padrão. Se estiver atrás de um reverse proxy conhecido, configure `TRUST_PROXY_HOPS` com o número exato de saltos confiáveis; não habilite confiança genérica em `X-Forwarded-For`.
- Com `TRUST_PROXY_HOPS=0`, a limitação de tentativas usa o endereço da conexão direta. Em hospedagem atrás de proxy, configure o número correto para que os limites por IP funcionem sem permitir que clientes falsifiquem o IP encaminhado.

## Estado e próximas etapas

Este projeto está em desenvolvimento. As próximas etapas devem ser implementadas de forma incremental, com testes e documentação: completar as jornadas de produto, adicionar testes automatizados, documentar endpoints e definir uma estratégia de implantação.

## Autor

João Junior — [GitHub](https://github.com/juniordev830)

## Validação e manutenção

Para revisar alterações neste projeto, consulte o [guia técnico de validação](docs/GUIA_DE_VALIDACAO.md), com comandos, cenários de regressão e próximos incrementos.

A listagem de produtos e pedidos aceita `page` e `limit` como números inteiros decimais positivos, sem notação científica, hexadecimal ou parâmetros duplicados. O limite de página é 100.000 e o de itens por consulta é 50.

## Código e roteiro de estudo

Onde deve ficar a validação do preço ao criar um pedido e por quê? O [guia de engenharia reversa](docs/ENGENHARIA_REVERSA.md) reúne o mapa dos módulos e uma pergunta técnica baseada no projeto.

## Confiabilidade do checkout

O carrinho conserva uma chave de idempotência por tentativa (sem gerar outra quando a leitura do armazenamento falha e sem limpar registros de uma tentativa mais recente), e a API evita criar novamente o mesmo pedido ou reservar estoque em duplicidade quando a requisição é repetida. Novos pedidos têm prazo de reserva; cancelamento autenticado e expiração devolvem estoque uma única vez e registram eventos. Consulte [operação do checkout](docs/CHECKOUT_OPERACAO.md) para migrations, limites e pendências de pagamento. O gateway continua pendente de escolha e homologação; nenhuma cobrança é executada.

## Distribuição de fontes e limites de operação

Esta versão permanece um **projeto demonstrativo local**, sem autorização para
processar pagamentos, criar entregas ou tratar cadastros reais. O aceite de uma
loja operacional exige decisões sobre pagamento, entrega, recuperação de contas,
retenção e exclusão de dados, TLS, backup e restauração do banco com os dados de
operação, e revisão de segurança e licenças antes de expor a API.

O pacote de fontes exclui bancos, arquivos .env reais, dependências instaladas,
builds e configurações locais de IDE. Gere duas cópias determinísticas em arquivos
novos, fora da pasta do projeto, com Python 3.10+:

```bash
python scripts/package.py ../minha-loja-a.zip
python scripts/package.py ../minha-loja-b.zip
cmp ../minha-loja-a.zip ../minha-loja-b.zip
```

Extraia em nova pasta. Siga as etapas de instalação com lockfile e gere Prisma
(`npm ci --ignore-scripts`, `npm rebuild better-sqlite3`,
`npm run postinstall -w backend`). Execute `npm run build`,
`npm run test -w backend` e `npm run test:browser` com Chromium instalado.
O pacote não redistribui binários de dependências. O código próprio tem licença
MIT (veja LICENSE); um produto distribuído com dependências precisa de inventário
e avisos das licenças de terceiros.

Reversão: guarde a versão anterior do código separadamente, verifique as
migrações aplicadas e faça cópia consistente do banco com a aplicação parada.
Não apague o banco nem copie bancos ativos em execução. Restaure em um ambiente
separado antes de usar qualquer backup de operação; esse procedimento ainda não
constitui validação de recuperação de desastre ou produção.
