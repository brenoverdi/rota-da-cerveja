# Instalar a Rota na Oracle Cloud ARM64

O Compose roda Caddy, API, PostgreSQL, Redis e dois processos da coleta. Um processo atualiza o estoque à meia-noite de Brasília. O outro busca notas e antecipa a revalidação antes de completar 72 horas. A API e o coletor compartilham um volume com as fontes do catálogo e as notas.

## 1. Criar a VM na Oracle

1. Entre na [console da Oracle](https://cloud.oracle.com/). Se estiver criando a conta, selecione **Brazil East (São Paulo)** como região principal. Conclua a verificação de identidade e do meio de pagamento na Oracle.
2. Em **Compute → Instances → Create instance**, use o nome `rota-a1`, a imagem oficial **Ubuntu 24.04 ARM64** padrão e a forma **VM.Standard.A1.Flex**, com **2 OCPUs e 12 GB de RAM**. Um volume de boot de **100 GB** deixa margem na franquia compartilhada de 200 GB. Confira a marca **Always Free eligible** e o consumo já existente na conta.
3. Use uma sub-rede pública com IPv4 público e adicione sua chave SSH pública. Restrinja a entrada TCP 22 ao seu IP. A abertura de TCP 80/443 fica para a publicação pelo domínio. A porta do PostgreSQL e a do Redis ficam na rede interna do Docker.
4. Se a Oracle reportar falta de capacidade, tente novamente na região principal. Para uma conta sem outra A1, vale tentar **1 OCPU e 6 GB** dentro da mesma franquia. O Pay As You Go é opcional e permite cobranças pelo uso excedente. Confira a composição de preço antes de criar a VM.

[Criar uma instância OCI](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/launchinginstance.htm) · [Franquia Always Free](https://docs.oracle.com/pt-br/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## 2. Homologar em ARM64

Entre como `ubuntu` por SSH com sua chave. Confirme `uname -m` igual a `aarch64` e [instale Docker Engine e o plugin Compose](https://docs.docker.com/engine/install/ubuntu/). Use um usuário autorizado a operar o Docker.

```sh
git clone -b publicacao/aplicacao https://github.com/brenoverdi/rota-da-cerveja.git
cd rota-da-cerveja
umask 077
cp deploy/compose.env.example .env
```

Edite `.env` no servidor. Preencha as seis chaves de infraestrutura e autenticação com **valores distintos** de `openssl rand -hex 32`. O PostgreSQL inicializa uma senha de administração e outra para o usuário da aplicação. Mantenha essas chaves estáveis entre reinícios. Use `ROTA_ADMIN_EMAILS` e Resend para testar o cadastro. Para testar cobrança pelo túnel, use chaves e preço de sandbox e defina `ROTA_STRIPE_RETURN_URL=http://localhost:8080`.

```sh
docker compose config --quiet
docker compose build api web
docker compose up -d --wait web
curl -fsS http://localhost:8080/api/health
curl -fsS http://localhost:8080/guias
docker compose ps -a
```

A etapa `migrate` aplica o schema antes de iniciar a API. A primeira inicialização cria o usuário `rota` com acesso restrito ao banco da aplicação. Para abrir a interface no computador, mantenha um túnel `ssh -L 8080:127.0.0.1:8080 ubuntu@IP_DA_VM` e acesse `http://localhost:8080/catalogo`.

## 3. Popular e atualizar o catálogo

Construa a imagem do coletor. Se houver um snapshot atual e arquivos de notas e metadados revisados para serem usados na Rota, transfira-os para a VM por SSH. Mantenha os arquivos fora do Git. Antes de iniciar os coletores, copie cada arquivo para o volume usando o nome previsto pelo Compose.

```sh
docker compose --profile coleta build stock
docker compose --profile coleta run --rm --no-deps -T stock sh -ec '
  umask 027
  cat > /var/lib/rota/catalog/stock.json.tmp
  node -e "JSON.parse(require(\"fs\").readFileSync(\"/var/lib/rota/catalog/stock.json.tmp\", \"utf8\"))"
  mv /var/lib/rota/catalog/stock.json.tmp /var/lib/rota/catalog/stock.json
' < /caminho/seguro/snapshot.json
```

As notas revisadas usam `ratings-reviewed.json`, as notas descobertas usam `ratings-discovered.json` e os metadados revisados usam `metadata-reviewed.json`. Use o mesmo comando com o nome de destino correspondente. O coletor pode começar com os arquivos de notas vazios. Para gerar o primeiro estoque na VM em vez de importar um snapshot, execute uma coleta avulsa **antes** de ligar a rotina agendada.

```sh
docker compose --profile coleta run --rm --no-deps stock \
  node apps/api/node_modules/tsx/dist/cli.mjs apps/api/src/scripts/refresh-catalog.ts --nightly-once --stock-only
docker compose --profile coleta up -d stock ratings
docker compose --profile coleta logs --tail=80 stock ratings
```

O modo padrão de produção consulta páginas públicas pelo Playwright e mantém pendências quando a edição ou a nota fica sem evidência. O fallback Codex do ambiente local continua disponível para uso separado. Cada volume deve ter só um processo escrevendo o estoque e um escrevendo as notas. Para rodar uma auditoria da fila sem iniciar busca, use o contêiner em execução.

```sh
docker compose --profile coleta exec ratings node apps/web/dev/catalog-discover-untappd.mjs --public --audit
```

## 4. Publicar pelo domínio

Depois de homologar catálogo, cadastro, MFA e Checkout de sandbox, aponte o DNS para o IPv4 da VM. Libere TCP 80/443 na rede da Oracle e no firewall do host. Ajuste estes valores no `.env` e reaplique o Compose.

```dotenv
ROTA_HTTP_BIND=0.0.0.0
ROTA_HTTP_PORT=80
ROTA_HTTPS_PORT=443
ROTA_SITE_ADDRESS=rota.exemplo.com.br
ROTA_PUBLIC_URL=https://rota.exemplo.com.br
ROTA_FRONTEND_ORIGIN=https://rota.exemplo.com.br
```

Caddy usa o domínio para habilitar HTTPS. Deixe `ROTA_STRIPE_RETURN_URL` vazio para o Checkout usar o domínio público. Envie o webhook do Stripe para `/api/billing/stripe/webhook`. Confira `/sitemap.xml` e os redirecionamentos antes de habilitar o Stripe live. Configure backups externos com `pg_dump -Fc` e cópia dos arquivos do volume `catalog`, limite o acesso aos backups e teste a restauração. Os volumes `postgres`, `catalog` e `caddy-data` precisam ser preservados em atualizações.
