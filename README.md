# Rota da Cerveja

A Rota da Cerveja reúne ofertas de lojas especializadas e permite comparar preços e disponibilidade por rótulo e edição. O frontend usa Vue e Vite. A API usa Express, Prisma e PostgreSQL.

## Rodar localmente

1. Com Node.js 24 e PostgreSQL, instale os pacotes da API e do frontend.

   ```sh
   npm ci --prefix apps/api
   npm ci --prefix apps/web
   ```

2. Crie `apps/api/.env` e configure `DATABASE_URL` e `DIRECT_URL` para o banco local. Configure também valores independentes e aleatórios de pelo menos 32 caracteres para `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` e `ROTA_QUOTA_SECRET`.

3. Gere o cliente Prisma e aplique as migrations no banco local.

   ```sh
   npm --prefix apps/api run prisma:generate
   cd apps/api
   npx prisma migrate deploy
   cd ../..
   ```

4. Inicie os processos em terminais separados.

   ```sh
   npm run dev:api
   npm run dev:web
   ```

Abra `/catalogo` na URL exibida pelo Vite. A API usa a porta 3001 por padrão. O frontend usa o proxy local de `/api` ou o endereço definido em `VITE_API_BASE`.

Para carregar o catálogo, execute `npm run catalog:refresh` com as fontes configuradas para o ambiente. O processo gera o snapshot consumido pela API. A rotina de notas usa os vínculos confirmados por edição. Configure `ROTA_CATALOG_RATINGS_PATH` para usar um arquivo de notas revisadas mantido fora do repositório.

O backoffice usa `/backoffice`. Configure `ROTA_ADMIN_EMAILS` e acesse com conta verificada e segundo fator. Configure o provedor de e-mail para cadastro e recuperação de acesso. Para testar cobrança, configure o sandbox do Stripe, o preço recorrente e o segredo do webhook na API.

## Verificar

```sh
npm run build
npm run test:api
node --test apps/web/tests/*.test.mjs
```

O GitHub Pages serve o protótipo estático da raiz. A aplicação completa roda com o frontend em `apps/web`, a API em `apps/api` e um PostgreSQL. Os arquivos de ambiente, snapshots de coleta e notas operacionais ficam no ambiente de execução.

Para hospedar a aplicação completa, siga o [guia Docker Compose para Oracle ARM64](deploy/README.md).
