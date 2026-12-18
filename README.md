# Rota da Cerveja

[Abrir o protótipo](https://brenoverdi.github.io/rota-da-cerveja/) · [Ver publicações](https://github.com/brenoverdi/rota-da-cerveja/actions/workflows/pages.yml)

## Resumo executivo

O Rota da Cerveja ajuda adultos a comparar cervejas artesanais pelo preço da embalagem, pelo volume e pelo custo com frete. Esta versão interativa usa seis rótulos de demonstração e dados simulados. A confirmação de idade é autodeclarada.

## Como explorar

1. Confirme a maioridade para acessar o catálogo. Busque um estilo ou cervejaria e aplique filtros.
2. Abra um rótulo, compare ofertas e consulte o histórico de preços.
3. Salve favoritos, configure um alerta e simule os totais da cesta.
4. Use **Todas as telas** para explorar as demais jornadas, incluindo preferências, curadoria e gestão de ofertas. O seletor de estados serve para simular carregamento e falhas.

Os preços e estoques são ilustrativos. A demonstração não realiza compras, cobra assinaturas nem envia notificações externas. Use dados fictícios nos formulários.

## Arquitetura

O [index.html](index.html) reúne HTML, estilos, imagens incorporadas, dados e JavaScript. As rotas usam fragmentos de URL, como [#catalogo](https://brenoverdi.github.io/rota-da-cerveja/#catalogo). O navegador guarda o estado na chave `rota-prototipo-v1` do localStorage. Para reiniciar a experiência, remova somente essa chave no navegador. Não há servidor de aplicação, sincronização de conta ou integração com lojistas.

## Execução e validação

Abra index.html diretamente ou execute `python -m http.server 18761 --bind 127.0.0.1` na raiz e acesse http://127.0.0.1:18761/. Não é preciso instalar pacotes ou fornecer credenciais.

Com Node.js, execute `node tests/check.mjs`. O [teste](tests/check.mjs) confere a sintaxe dos scripts, os identificadores de navegação, a presença da barreira etária, a indicação de simulação e a ausência dos links internos do portfólio. Para validar a experiência, teste a recusa de acesso, a entrada, a busca e a navegação em tela estreita e larga.

## Publicação automática

O [fluxo do GitHub Actions](.github/workflows/pages.yml) roda a cada envio à branch main. O primeiro job valida o protótipo e empacota apenas index.html. O segundo recebe permissão de publicação e envia o artefato ao GitHub Pages. Se a validação falhar, a versão anterior continua disponível.

Para republicar, abra **Actions → Validar e publicar Rota da Cerveja → Run workflow** e selecione main. Acompanhe os jobs validate e publish. Para voltar a uma versão anterior, reverta a alteração em main e confira a nova publicação.

O site fica acessível com o computador do desenvolvedor desligado. Os dados mudam quando uma nova versão do catálogo é publicada. Uma coleta periódica de preços dependerá de fontes de ofertas reais.
