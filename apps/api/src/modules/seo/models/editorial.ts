type Guide = {
  slug: string;
  title: string;
  description: string;
  topic: string;
  image: string;
  publishedOn?: string;
  summary: { title: string; entries: { term: string; value: string }[] };
  sections: { title: string; text: string }[];
  links: { path: string; title: string }[];
};

export const guides: Guide[] = [
  {
    slug: 'o-que-e-ibu-na-cerveja', topic: 'Leitura do rótulo', image: '/rota-degustacao.jpg', publishedOn: '2026-12-22',
    title: 'O que é IBU na cerveja e como entender o amargor?',
    description: 'Duas cervejas com 35 IBU podem parecer bem diferentes. Veja como o malte e o final seco mudam a percepção de amargor.',
    summary: { title: 'Três pistas para ler a ficha', entries: [
      { term: 'IBU', value: 'Unidade internacional de amargor. É uma medida ligada a compostos amargos do lúpulo.' },
      { term: 'ABV', value: 'Percentual de álcool em volume. Uma cerveja de 5% ABV pode ter pouco ou muito amargor.' },
      { term: 'Final', value: 'É a impressão que permanece. Um final seco pode deixar o amargor mais evidente.' },
    ] },
    sections: [
      { title: 'Por que 35 IBU podem ter dois sabores?', text: 'Imagine uma Pils seca e uma cerveja âmbar com notas de caramelo. As duas fichas indicam 35 IBU. Na Pils, a sensação amarga pode permanecer por mais tempo. Na âmbar, o dulçor do malte pode equilibrar essa sensação. O número é o mesmo e o restante da receita muda a experiência.' },
      { title: 'Um aroma intenso indica mais amargor?', text: 'O aroma de maracujá ou de casca de laranja pode vir de compostos aromáticos do lúpulo. O momento em que o cervejeiro acrescenta o lúpulo muda o que chega ao copo. Uma IPA muito aromática pode ter amargor suave.' },
      { title: 'Como comparar duas fichas', text: 'Comece por duas cervejas do mesmo estilo. Procure na descrição termos como “final seco”, “corpo leve” e “malte adocicado”. Só então compare os valores de IBU. Se a loja omitir o índice, deixe o número em aberto. A cor, o teor alcoólico e a nota no Untappd não permitem calculá-lo.' },
    ],
    links: [
      { path: '/guias/diferenca-ipa-neipa-double-ipa', title: 'Como o amargor muda entre as IPAs' },
      { path: '/guias/german-pils-ou-munich-helles', title: 'Compare Pils e Helles' },
      { path: '/estilos/ipa', title: 'Consultar fichas de IPA' },
      { path: 'https://www.craftbeer.com/craft-beer-muses/beer-ibus-fact-fiction-misconceptions', title: 'CraftBeer.com · Como se mede o IBU' },
    ],
  },
  {
    slug: 'weiss-e-witbier-diferencas', topic: 'Estilos', image: '/rota-guias.jpg', publishedOn: '2026-12-22',
    title: 'Weiss e Witbier são a mesma cerveja de trigo?',
    description: 'Banana e cravo ou casca de laranja e coentro? Entenda a origem dos aromas e aprenda a distinguir as duas cervejas de trigo.',
    summary: { title: 'O que procurar na descrição', entries: [
      { term: 'Weissbier alemã', value: 'Banana, cravo e massa de pão. A fermentação dá boa parte do aroma.' },
      { term: 'Witbier belga', value: 'Cítricos e especiarias. A receita tradicional inclui trigo não maltado e costuma levar casca de laranja e semente de coentro.' },
    ] },
    sections: [
      { title: 'Por que a Weiss lembra banana?', text: 'Durante a fermentação, a levedura pode formar compostos que lembram banana madura e cravo. Por isso, “notas de banana” na ficha sensorial podem aparecer mesmo quando a fruta não está na lista de ingredientes. O equilíbrio desses aromas varia entre receitas.' },
      { title: 'Onde entra o coentro na Witbier?', text: 'A semente de coentro costuma dar um toque cítrico e especiado, diferente do aroma das folhas frescas. A casca de laranja reforça esse perfil. Algumas receitas brasileiras trocam ou acrescentam especiarias, por isso vale ler a composição da edição específica.' },
      { title: 'Como interpretar “White” e “Weizen”', text: 'Weizen e Hefeweizen são boas pistas para a família alemã. Wit, Blanche e Belgian White costumam apontar para a escola belga. Como as duas cervejas podem ser claras e turvas, procure o estilo declarado pela cervejaria antes de se orientar pela foto.' },
    ],
    links: [
      { path: '/cervejas', title: 'Ver cervejas por rótulo' },
      { path: '/guias/como-identificar-edicao-de-cerveja', title: 'Conferir a receita e a edição' },
      { path: 'https://www.bjcp.org/style/2021/10/10A/', title: 'BJCP · Weissbier' },
      { path: 'https://www.bjcp.org/style/2021/24/24A/', title: 'BJCP · Witbier' },
    ],
  },
  {
    slug: 'stout-ou-porter', topic: 'Estilos', image: '/rota-cerveja-hero.jpg', publishedOn: '2026-12-22',
    title: 'Stout ou Porter? Como distinguir as cervejas escuras',
    description: 'Compare Irish Stout e English Porter pelo sabor de café, pelas notas de cacau e pelo final. A cor sozinha diz pouco sobre a receita.',
    summary: { title: 'Duas referências entre as cervejas escuras', entries: [
      { term: 'Irish Stout', value: 'Torra que lembra café, amargor perceptível e final geralmente seco.' },
      { term: 'English Porter', value: 'Malte tostado, pão, caramelo ou chocolate, com torra em geral mais suave.' },
    ] },
    sections: [
      { title: 'Café e chocolate são ingredientes?', text: 'Os maltes escuros e os grãos torrados podem criar aromas que lembram café ou cacau. Quando uma ficha diz “notas de café”, confira a lista de ingredientes antes de concluir que o produtor usou café na receita.' },
      { title: 'O sobrenome do estilo muda a escolha', text: 'Irish Stout e Sweet Stout pertencem à mesma família, mas a segunda costuma ter dulçor mais presente e pode conter lactose. Uma Baltic Porter também pode ter mais corpo e álcool do que uma English Porter. Para comparar, registre o nome completo do estilo.' },
      { title: 'O que muda no preço da mesma marca?', text: 'Imagine duas latas da mesma linha, uma marcada Porter e outra Porter Barrel Aged. A segunda passou por barril e pode ter teor alcoólico e preço diferentes. Compare as lojas dentro de cada edição e só depois ajuste a conta pelo volume da embalagem.' },
    ],
    links: [
      { path: '/estilos/stout', title: 'Ver as Stouts da Rota' },
      { path: '/guias/como-comparar-preco-de-cerveja', title: 'Calcular o preço por litro' },
      { path: 'https://www.bjcp.org/style/2021/15/15B/', title: 'BJCP · Irish Stout' },
      { path: 'https://www.bjcp.org/style/2021/13/13C/', title: 'BJCP · English Porter' },
    ],
  },
  {
    slug: 'german-pils-ou-munich-helles', topic: 'Estilos', image: '/rota-degustacao.jpg', publishedOn: '2026-12-22',
    title: 'Qual é a diferença entre German Pils e Munich Helles?',
    description: 'Duas lagers claras, uma com final seco e lúpulo em destaque, outra com malte que lembra pão. Veja quais termos procurar no rótulo.',
    summary: { title: 'O que distingue as duas lagers', entries: [
      { term: 'German Pils', value: 'Lúpulo floral ou herbal, amargor mais marcado e final seco.' },
      { term: 'Munich Helles', value: 'Malte de cereal e pão fresco, textura macia e amargor discreto.' },
    ] },
    sections: [
      { title: 'As duas são douradas. E agora?', text: 'Pense em duas long necks douradas, com graduação parecida. Uma ficha fala em ervas e amargor persistente. A outra destaca massa de pão, cereal e suavidade. A primeira descrição é típica de uma German Pils e a segunda combina com uma Munich Helles.' },
      { title: 'Helles é doce?', text: 'O malte em primeiro plano pode dar uma impressão adocicada, mas uma Helles clássica ainda termina relativamente seca. Na German Pils, o lúpulo se destaca mais no aroma e costuma deixar o amargor em evidência no final.' },
      { title: 'Como procurar no catálogo brasileiro', text: 'Pilsen é um termo amplo nas lojas brasileiras. Uma ficha que informa apenas Pilsen pode representar outra receita. Busque o nome completo, confira a origem e leia o estilo indicado pelo produtor. Vale o mesmo cuidado com Munich Helles e Helles Bock, que são estilos distintos.' },
    ],
    links: [
      { path: '/estilos/pilsen', title: 'Consultar cervejas Pilsen' },
      { path: '/guias/o-que-e-ibu-na-cerveja', title: 'Entender a escala de amargor' },
      { path: 'https://www.bjcp.org/style/2021/5/5D/', title: 'BJCP · German Pils' },
      { path: 'https://www.bjcp.org/style/2021/4/4A/', title: 'BJCP · Munich Helles' },
    ],
  },
  {
    slug: 'como-ler-nota-untappd', topic: 'Rótulos e edições', image: '/premium-ratings.jpg', publishedOn: '2026-12-22',
    title: 'Como interpretar a nota de uma cerveja no Untappd',
    description: 'Entenda a média na ficha da cerveja, confira o número de avaliações e veja como evitar a troca de notas entre safras e versões.',
    summary: { title: 'Antes de comparar duas notas', entries: [
      { term: 'Origem', value: 'Abra a ficha da cerveja e localize a média global da bebida.' },
      { term: 'Edição', value: 'Confirme cervejaria, nome, safra e ingredientes que distinguem a versão.' },
      { term: 'Amostra', value: 'Observe quantas avaliações sustentam a média e leia os comentários sobre o sabor.' },
    ] },
    sections: [
      { title: 'Qual média aparece na ficha?', text: 'A avaliação global de uma cerveja reúne as notas dos usuários para aquela bebida. Quando uma pessoa a avalia várias vezes, o Untappd calcula a média dessas avaliações para formar a contribuição dela. Já a página de uma cervejaria combina dados de diferentes produtos.' },
      { title: 'Uma diferença de 0,10 decide a escolha?', text: 'Considere um exemplo fictício. Uma Sour tem média 4,10 em dez avaliações. Outra tem 4,00 em mil. Uma nova avaliação pesa bem mais na primeira. Para escolher pelo seu gosto, procure descrições de acidez, presença da fruta e dulçor, além da pontuação.' },
      { title: 'O que fazer quando falta a nota?', text: 'Abra o link da avaliação quando ele estiver disponível. Uma Imperial Stout 2024 e a edição 2025 envelhecida em barril podem compartilhar o nome principal. Se a identificação estiver incompleta, a ficha pode ficar sem nota. Trate o campo vazio como informação pendente, nunca como zero.' },
    ],
    links: [
      { path: '/guias/como-identificar-edicao-de-cerveja', title: 'Identificar safras e variantes' },
      { path: '/estilos/sour', title: 'Explorar o estilo Sour' },
      { path: 'https://help.untappd.com/hc/en-us/articles/360034136372-How-are-ratings-determined-on-Untappd', title: 'Untappd · Cálculo das avaliações' },
    ],
  },
  {
    slug: 'festivais-de-cerveja-no-brasil', topic: 'Cultura cervejeira', image: '/premium-pack.jpg',
    title: 'Festivais de cerveja no Brasil: Blumenau ou Rio?',
    description: 'Duas experiências para conhecer cervejarias brasileiras, conversar com produtores e descobrir estilos.',
    summary: { title: 'Antes de reservar a viagem', entries: [
      { term: 'Blumenau · SC', value: 'Festival Brasileiro da Cerveja, no Parque Vila Germânica.' },
      { term: 'Rio de Janeiro · RJ', value: 'Mondial de la Bière, com programação própria em cada edição.' },
      { term: 'Na agenda', value: 'Confirme datas, local, acessibilidade e o que o ingresso inclui diretamente com a organização.' },
    ] },
    sections: [
      { title: 'Blumenau e as cervejarias do Sul', text: 'No Festival Brasileiro da Cerveja, em Blumenau, vale reservar tempo para conversar com produtores. Se quiser entender a diferença entre uma Pilsen e uma Helles, pergunte como o malte e a fermentação mudam o aroma. Anote o nome completo do rótulo e a edição para encontrá-lo depois.' },
      { title: 'O Mondial no Rio', text: 'O Mondial de la Bière reúne diferentes escolas cervejeiras. Consulte a lista de expositores antes de ir e escolha um tema, como receitas brasileiras com frutas. Pergunte quais rótulos chegam ao varejo e quais foram produzidos somente para o festival.' },
      { title: 'O custo além do ingresso', text: 'Confira se o copo está incluído e como funcionam os créditos e o reembolso do saldo. Reserve dinheiro para alimentação e transporte de volta. Intercale água, respeite seus limites e, se beber, não dirija.' },
    ],
    links: [{ path: '/guias/como-identificar-edicao-de-cerveja', title: 'Como reconhecer uma edição' }, { path: '/guias', title: 'Todos os guias gratuitos' }],
  },
  {
    slug: 'como-comparar-preco-de-cerveja',
    title: 'Como comparar preço de cerveja pela embalagem',
    description: 'Qual oferta vale mais quando o tamanho da lata muda? Calcule o preço por litro e confira quanto a compra sai com frete.',
    topic: 'Preço', image: '/rota-comparar.jpg',
    summary: { title: 'Exemplo de preço por litro', entries: [
      { term: 'Lata de 473 ml', value: 'R$ 23,65 ÷ 0,473 L = R$ 50,00/L' },
      { term: 'Garrafa de 500 ml', value: 'R$ 26,00 ÷ 0,500 L = R$ 52,00/L' },
    ] },
    links: [
      { path: '/cervejas', title: 'Comparar rótulos' },
      { path: '/guias/como-conferir-estoque-e-frete', title: 'Conferir estoque e frete' },
      { path: '/guias/pack-ou-cerveja-avulsa', title: 'Comparar packs com unidades avulsas' },
    ],
    sections: [
      { title: 'Comece pelo rótulo e pelo volume', text: 'Confirme a cervejaria, a edição e o volume da embalagem. Uma lata de 350 ml e outra de 473 ml pedem duas comparações. O preço por embalagem ajuda a decidir quanto você paga hoje. O valor por litro ajuda a comparar volumes.' },
      { title: 'Faça a conta por litro', text: 'Divida o preço pela quantidade em litros. Em um exemplo ilustrativo, uma lata de 473 ml a R$ 23,65 equivale a R$ 50 por litro. Uma garrafa de 500 ml a R$ 26 equivale a R$ 52 por litro. Use o valor por litro para comparar embalagens da edição que você procura.' },
      { title: 'Confira o total antes de comprar', text: 'Veja se o valor depende de Pix, associação ou quantidade mínima. Some frete no seu CEP e confira a disponibilidade. Na Rota, procure a mesma apresentação antes de seguir para a loja.' },
    ],
  },
  {
    slug: 'pack-ou-cerveja-avulsa',
    title: 'Como comparar o preço de um pack com cervejas avulsas',
    description: 'Compare o volume total, o preço por litro e o frete para decidir entre um pack de cerveja e unidades avulsas.',
    topic: 'Preço', image: '/premium-pack.jpg', publishedOn: '2026-12-21',
    summary: { title: 'Exemplo fictício para quatro latas de 350 ml', entries: [
      { term: 'Volume total', value: '4 × 350 ml = 1,4 L' },
      { term: 'Pack com frete', value: '(R$ 48,00 + R$ 12,00) ÷ 1,4 L = R$ 42,86/L' },
      { term: 'Avulsas com frete', value: '(4 × R$ 11,00 + R$ 10,00) ÷ 1,4 L = R$ 38,57/L' },
    ] },
    sections: [
      { title: 'Compare as quantidades', text: 'Some o volume das unidades do pack. Se estiver comparando a mesma cerveja, confirme cervejaria, rótulo, edição e embalagem antes de calcular o valor por litro.' },
      { title: 'Inclua o frete de cada opção', text: 'Divida o total com entrega pelo volume em litros. No exemplo, o pack custa R$ 60,00 entregue e as quatro latas avulsas custam R$ 54,00 entregues. Confira se a loja tem as quatro unidades disponíveis para o seu CEP.' },
      { title: 'Confira o conteúdo de packs mistos', text: 'Liste os rótulos e volumes do pack. O preço médio por litro serve para comparar o custo total, mas inclua na decisão quais cervejas você quer e quantas unidades de cada uma estão no kit.' },
    ],
    links: [
      { path: '/cervejas', title: 'Buscar rótulos para comparar' },
      { path: '/guias/como-comparar-preco-de-cerveja', title: 'Entender o preço por litro' },
      { path: '/guias/como-conferir-estoque-e-frete', title: 'Conferir estoque e frete' },
    ],
  },
  {
    slug: 'como-identificar-edicao-de-cerveja',
    title: 'Como identificar a edição certa de uma cerveja',
    description: 'Você encontrou o mesmo nome em duas lojas. Confira a receita e a edição antes de comparar preços ou confiar na nota.',
    topic: 'Rótulos e edições', image: '/rota-guias.jpg',
    summary: { title: 'O que conferir na ficha', entries: [
      { term: 'Identidade', value: 'Cervejaria, rótulo, edição e teor alcoólico.' },
      { term: 'Apresentação', value: 'Tipo de embalagem e volume.' },
      { term: 'Avaliação', value: 'Ficha individual do mesmo rótulo e edição no Untappd.' },
    ] },
    links: [{ path: '/cervejarias', title: 'Explorar cervejarias' }, { path: '/cervejas', title: 'Consultar fichas de rótulos' },
      { path: '/guias/como-ler-nota-untappd', title: 'Como interpretar a nota do Untappd' },
      { path: '/guias/weiss-e-witbier-diferencas', title: 'Reconhecer Weissbier e Witbier' }],
    sections: [
      { title: 'Separe identidade e embalagem', text: 'Cervejaria, rótulo e edição identificam a cerveja. Lata, garrafa e volume descrevem sua apresentação. Anote os dois conjuntos de dados para encontrar a oferta que corresponde ao produto que você procura.' },
      { title: 'Preste atenção nas variantes', text: 'Termos como safra, envelhecimento, colaboração e ingredientes podem distinguir edições. Uma diferença no teor alcoólico pede conferência na ficha da loja e no rótulo antes de reunir avaliações ou comparar preços.' },
      { title: 'Confira se as duas lojas oferecem a mesma apresentação', text: 'Compare o volume por unidade, o tipo de embalagem e a quantidade anunciada. Uma lata de 473 ml e um pack com quatro latas de 473 ml são apresentações diferentes. Se a descrição e a foto divergirem, confirme os dados com a loja antes de usar a oferta na comparação.' },
      { title: 'Leia a avaliação junto com a origem', text: 'Uma nota é mais útil quando aponta para a ficha do mesmo produto. Confira o link, a cervejaria e a edição. Na Rota, uma nota só aparece quando a correspondência foi confirmada.' },
    ],
  },
  {
    slug: 'como-conferir-estoque-e-frete',
    title: 'Como conferir estoque e frete de cervejas online',
    description: 'Compare o valor que chega ao seu CEP e saiba onde confirmar disponibilidade, quantidade e prazo.',
    topic: 'Estoque e entrega', image: '/rota-cerveja-hero.jpg',
    summary: { title: 'Da oferta ao total da compra', entries: [
      { term: 'Confirme estoque', value: 'Abra a ficha da loja e confira a quantidade disponível.' },
      { term: 'Informe o CEP', value: 'Consulte frete e prazo para o endereço da entrega.' },
      { term: 'Some o total', value: 'Preço por unidade × quantidade + frete, após os descontos aplicáveis.' },
    ] },
    links: [{ path: '/lojas', title: 'Ver lojas no catálogo' }, { path: '/guias/como-comparar-preco-de-cerveja', title: 'Comparar preço por apresentação' }],
    sections: [
      { title: 'Leia a hora da consulta', text: 'Estoque é uma observação de um momento. Uma loja pode vender as últimas unidades depois da coleta. Prefira uma observação recente e abra a ficha da loja para conferir a disponibilidade no endereço da entrega.' },
      { title: 'Compare os custos na mesma situação', text: 'O preço por unidade pode variar por região, forma de pagamento ou oferta da loja. Monte a comparação com o mesmo rótulo, volume e quantidade. Inclua frete, regras de entrega e eventuais condições de desconto.' },
      { title: 'Use o catálogo para reduzir a busca', text: 'Escolha o estilo ou a cervejaria, abra o rótulo e compare as apresentações encontradas pela Rota. A loja informa as condições finais da compra.' },
    ],
  },
  {
    slug: 'diferenca-ipa-neipa-double-ipa',
    title: 'Qual é a diferença entre IPA, NEIPA e Double IPA?',
    description: 'Descubra o que muda no amargor, na textura e no teor alcoólico dessas três cervejas lupuladas.',
    topic: 'Estilos', image: '/rota-degustacao.jpg',
    summary: { title: 'Três estilos lado a lado', entries: [
      { term: 'American IPA', value: 'Amargor perceptível e aromas cítricos, tropicais ou resinosos.' },
      { term: 'Hazy IPA ou NEIPA', value: 'Aparência turva, perfil frutado e textura mais cheia.' },
      { term: 'Double IPA', value: 'Maior teor alcoólico e presença intensa de lúpulo.' },
    ] },
    links: [
      { path: '/estilos/ipa', title: 'Ver IPAs no catálogo' },
      { path: '/guias/o-que-e-ibu-na-cerveja', title: 'O que significa IBU?' },
      { path: 'https://www.bjcp.org/style/2021/21/', title: 'BJCP · American IPA e Hazy IPA' },
      { path: 'https://www.bjcp.org/style/2021/22/', title: 'BJCP · Double IPA' },
    ],
    sections: [
      { title: 'Comece pela American IPA', text: 'A American IPA tem caráter de lúpulo marcado e amargor perceptível. O aroma varia com a receita e pode lembrar frutas cítricas, frutas tropicais ou resina.' },
      { title: 'Identifique a NEIPA', text: 'New England IPA é um nome usado para a Hazy IPA, de aparência turva, perfil frutado e textura mais cheia. O amargor percebido costuma ser mais suave que numa American IPA.' },
      { title: 'Confira o ABV de uma Double IPA', text: 'Double IPA é um estilo de maior teor alcoólico, com presença intensa de lúpulo. Consulte o ABV e a edição na ficha. Rótulos diferentes da mesma cervejaria podem ter nomes parecidos.' },
    ],
  },
];

export const stylePages = [
  { slug: 'ipa', name: 'IPA', description: 'Encontre IPAs pelo rótulo, teor alcoólico e apresentação. Confira também as variantes identificadas nas fichas.', matches: /\bipa\b/i },
  { slug: 'pilsen', name: 'Pilsen', description: 'Compare cervejas Pilsen e confirme o volume da lata, da garrafa ou do growler antes de seguir para a loja.', matches: /pils/i },
  { slug: 'stout', name: 'Stout', description: 'Explore rótulos Stout e diferencie as versões clássicas, imperiais e com ingredientes adicionais.', matches: /stout/i },
  { slug: 'sour', name: 'Sour', description: 'Encontre cervejas Sour e compare edições e apresentações. Confira os ingredientes na ficha da loja quando forem importantes para a escolha.', matches: /sour|berliner|gose/i },
];
