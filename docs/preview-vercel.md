# Rota · ambiente de teste

A branch `deploy/rota-preview` gera uma prévia protegida por push. O endereço da branch acompanha o último build bem-sucedido. O domínio de produção fica separado. Evite promover a prévia para produção.

## Catálogo

O Windows executa a coleta de estoque à meia-noite de Brasília e a de notas de hora em hora. A máquina precisa estar ligada e com rede. Após sucesso ou gravação de uma atualização parcial, `run-catalog-task.cjs` chama `sync-preview.py` quando encontra a credencial DPAPI do perfil em `%LOCALAPPDATA%/RotaVercel/preview-db.dpapi`. A instalação atual usa Python com pywin32 e o Node do coletor. O arquivo não é portátil. Preserve o perfil Windows e não versione nem envie credenciais.

Para conferir as regras de publicação do Neon sem coletar ou editar, execute na raiz em PowerShell:

    python -I apps/api/src/scripts/sync-preview.py (Get-Command node.exe).Source census

Para repetir a sincronização sem rodar uma coleta, remova o argumento final. Confira `%LOCALAPPDATA%/RotaVercel/sync.log`. A sincronização conserva o sinal de falha do coletor mesmo quando consegue publicar as lojas válidas. Um digest já ativo gera `unchanged`. Erros são repetidos até três tentativas. Investigue a causa antes de alterar os limites de cobertura.

O Neon conserva versões compactadas em catalog_releases. catalog_channels aponta para a versão de preview. Uma carga antiga, uma queda de mais de 10% em um dos totais comparáveis ou de mais de 30% nas ofertas de uma loja impede a troca. O piso de publicação é de 1.500 rótulos, 21 lojas e 1.700 ofertas. Preços e estoques vencidos continuam sujeitos à validade do catálogo. O Redis usa o digest e as decisões de moderação na chave. A expiração respeita a validade e a próxima meia-noite em Brasília.

Para recuperar uma versão, valide o digest, o horário e a cobertura do arquivo anterior em ambiente isolado. Em transação, atualize digest e collected_at do canal preview somente se o digest ativo ainda corresponder ao incidente. Não apague o histórico. A reversão de código na Vercel é independente da reversão dos dados.

## Acesso

Use o login da Vercel, depois /register e /backoffice. É obrigatório confirmar o e-mail listado em ROTA_ADMIN_EMAILS e cadastrar o autenticador. Use RESEND_API_KEY em Preview. Sem domínio, o remetente de teste atende somente ao e-mail da conta Resend. Após configurar ou alterar qualquer variável, faça novo deploy. Use EMAIL_FROM apenas com domínio verificado.

A API aceita somente chaves de teste do Stripe nesta entrada. O preço deve ser BRL 799 centavos por mês. Não tente entregar webhooks externos ao endereço com autenticação da Vercel sem um encaminhamento autenticado e assinatura verificada. Não use segredos de produção.
