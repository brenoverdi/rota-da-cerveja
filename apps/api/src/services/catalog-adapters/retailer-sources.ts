export type CatalogSource = {
  id: string;
  name: string;
  listing: string;
  websiteUrl?: string;
  productLinks: string;
  logoUrl: string;
  format?: 'bierbrau' | 'cervejabox' | 'imigrantes' | 'nuvemshop-brand-prefix' | 'structured-product' | 'vtex-classic';
  verifyBeerCategory?: boolean;
  productPages?: readonly string[];
  publicBeerMenu?: true;
  candidate?: true;
  infinitePayCategory?: string;
};

export type CatalogScope = {
  paths?: readonly string[];
  productSitemap?: true;
  sitemapProductPrefix?: string;
  lojaIntegrada?: true;
  vtexCount?: true;
  vtexClassicPaging?: true;
  trayPaging?: true;
  trayCategoryOffers?: true;
};

// Each entry traces the whole public beer category or the site's published index of products.
export const completeCatalogScopes: Record<string, CatalogScope> = {
  'costi-bebidas': { paths: ['/cervejas', '/cervejas-nacionais', '/cervejas-importadas', '/cerveja-sem-gluten', '/cerveja-sem-alcool'] },
  cellars: { paths: ['/', '/cervejas', '/cervejas-nacionais', '/cervejas-importadas', '/cervejas-sem-alcool', '/cervejas-alemas', '/cervejas-belgas', '/cervejas-la-birra'] },
  'kraken-cervejas-especiais': {},
  'emporio-telmar': { trayPaging: true },
  'grab-beer': { productSitemap: true, lojaIntegrada: true },
  delibeery: { paths: ['/novidades-16870456'], lojaIntegrada: true },
  'boutique-do-cervejeiro': { paths: ['/cervejas', '/importadas'], lojaIntegrada: true },
  'beer-club-store': {},
  'vitrine-da-cerveja': { paths: ['/produtos/'] },
  cervejabox: { vtexClassicPaging: true },
  'sociedade-do-malte': {},
  'apaixonados-por-cerveja': { trayPaging: true },
  'nono-bier': { trayPaging: true },
  'chopp-sm': { trayPaging: true, trayCategoryOffers: true },
  'bierhaus-presentes': { paths: ['/cervejas-nacionais', '/cervejas-nacionais-2', '/cervejas-importadas'] },
  ebrejas: { paths: ['/cervejas'], lojaIntegrada: true },
  boxerbeers: { lojaIntegrada: true },
  'jimmys-beer-store': { paths: ['/cerveja-artesanal', '/cervejaria'], trayPaging: true },
  'emporio-manfre': { lojaIntegrada: true },
  bierbrau: { productSitemap: true, sitemapProductPrefix: '/cervejas/' },
  'paraiso-das-cervejas': { trayPaging: true, trayCategoryOffers: true },
  'cerveja-lenta-market': { paths: [], productSitemap: true, sitemapProductPrefix: '/produto/' },
};

export const priorityCatalogSources = ['grab-beer', 'delibeery'] as const;

// Admit stores focused on beer with individual offers from different breweries.
export const publicCatalogSources: CatalogSource[] = [
  { id: 'cellars', name: 'GRAT Cellars', listing: 'https://www.gratcellars.com.br/cervejas', productLinks: '.product-default a[href*="cerveja-"][href*="ml"]', logoUrl: 'https://www.gratcellars.com.br/favicon.ico' },
  { id: 'costi-bebidas', name: 'Costi Bebidas', listing: 'https://www.costibebidas.com.br/cervejas', productLinks: '.product-link[href^="/cerveja-"]', logoUrl: 'https://www.costibebidas.com.br/favicon.ico' },
  { id: 'kraken-cervejas-especiais', name: 'Kraken Cervejas Especiais', listing: 'https://krakencervejasespeciais.com.br/24-cervejas', productLinks: '.product-miniature a.product-thumbnail', logoUrl: 'https://krakencervejasespeciais.com.br/favicon.ico' },
  { id: 'grampian', name: 'Grampian', listing: 'https://grampian.com.br/cervejas-artesanais/', productLinks: 'a.js-product-item-image-link-private[href*="/produtos/"][href*="cerveja-"]', logoUrl: 'https://grampian.com.br/favicon.ico' },
  { id: 'emporio-telmar', name: 'Empório Telmar', listing: 'https://www.emporiotelmar.com.br/cervejaartesanal', productLinks: '.showcase-catalog .product a[href*="/cerveja-"]:not([href*="presente"]):not([href*="caixa"])', logoUrl: 'https://www.emporiotelmar.com.br/favicon.ico' },
  { id: 'mamae-bebidas', name: 'Mamãe Bebidas', listing: 'https://mamaebebidas.com.br/produtos/estilos-cerveja', productLinks: '.item a.image-adjust', logoUrl: 'https://mamaebebidas.com.br/favicon.ico' },
  { id: 'clube-do-malte', name: 'Clube do Malte', listing: 'https://www.clubedomalte.com.br/cervejas', productLinks: 'a[href^="/produto/"]', logoUrl: 'https://www.clubedomalte.com.br/favicon.ico' },
  { id: 'boutique-do-cervejeiro', name: 'Boutique do Cervejeiro', listing: 'https://www.boutiquedocervejeiro.com.br/', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://cdn.awsli.com.br/400x300/605/605197/logo/b6747de4e9.png' },
  { id: 'grab-beer', name: 'Grab Beer', listing: 'https://www.grabbeer.store/', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://cdn.awsli.com.br/400x300/1603/1603519/logo/91bd83a01b.png' },
  { id: 'delibeery', name: 'DeliBEERy', listing: 'https://www.delibeery.com.br/', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://cdn.awsli.com.br/400x300/2009/2009282/logo/231e91d880.png' },
  { id: 'beer-club-store', name: 'Beer Club Store', listing: 'https://beerclubstore.com/collections/cervejas', productLinks: 'a[href*="/products/"]', logoUrl: 'https://beerclubstore.com/cdn/shop/t/58/assets/beerclub-logo.webp?v=182477296092820649111794764444' },
  { id: 'vitrine-da-cerveja', name: 'Vitrine da Cerveja', listing: 'https://vitrinedacerveja.com.br/cervejas/', productLinks: 'a[href*="/produtos/"]:not([href$="/produtos/"])', logoUrl: 'https://dcdn-us.mitiendanube.com/stores/002/305/625/themes/common/logo-1407115532-1658961789-4b5999e74fe67bb64f4ce74b564e36391658961789-480-0.png?0' },
  { id: 'cervejabox', name: 'CervejaBox', listing: 'https://www.cervejabox.com.br/cerveja', productLinks: 'a[href$="/p"]', logoUrl: 'https://www.cervejabox.com.br/arquivos/cerveja-box-logo_lata.png?v=637287889064070000', format: 'cervejabox' },
  { id: 'sociedade-do-malte', name: 'Sociedade do Malte', listing: 'https://sociedadedomalte.com.br/cervejas/', productLinks: 'a[href*="/produtos/"]:not([href$="/produtos/"])', logoUrl: 'https://dcdn-us.mitiendanube.com/stores/005/382/150/themes/common/logo-44643555-1729801073-bf2e46b8f511b0db5cc082d03e14e8e51729801073-640-0.webp', format: 'nuvemshop-brand-prefix' },
  { id: 'beer4u', name: 'Beer4U', listing: 'https://www.beer4u.com.br/loja/', productLinks: 'a.product-info', logoUrl: 'https://images.tcdn.com.br/img/img_prod/1515038/1782585345_beer4u_marca_slogan.png', verifyBeerCategory: true },
  { id: 'hop-door', name: 'Hop Door', listing: 'https://www.hopdoor.com.br/', productLinks: 'a.product-info', logoUrl: 'https://images.tcdn.com.br/files/1485361/themes/7/img/settings/ug4i-1776188541624-logo-hopdoor.jpg', verifyBeerCategory: true },
  { id: 'apaixonados-por-cerveja', name: 'Apaixonados por Cerveja', listing: 'https://www.apaixonadosporcerveja.com/cervejas', productLinks: '[itemtype$="/Product"] a[href]', logoUrl: 'https://images.tcdn.com.br/img/img_prod/663188/1539994936_logo_para_loja_integrada.jpg', verifyBeerCategory: true },
  { id: 'nono-bier', name: 'Nono Bier', listing: 'https://www.nonobier.com.br/cervejas-por-pais', productLinks: 'a.product-info[href*="cerveja"]', logoUrl: 'https://images.tcdn.com.br/files/1053976/themes/25/img/settings/nononobier.png', verifyBeerCategory: true },
  { id: 'ebrejas', name: 'eBrejas', listing: 'https://www.ebrejas.com.br/', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://cdn.awsli.com.br/400x300/2688/2688201/logo/ebrejas-cervejas-artesanais-logo-ygxy734zta.png', verifyBeerCategory: true },
  { id: 'boxerbeers', name: 'BoxerBeers', listing: 'https://www.boxerbeers.com/cervejas', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://cdn.awsli.com.br/400x300/2808/2808363/logo/logo-boxerbeers-link-7icratldhh.png', verifyBeerCategory: true },
  { id: 'jimmys-beer-store', name: 'Jimmy’s Beer Store', listing: 'https://www.jimmysbeerstore.com.br/cerveja-artesanal', productLinks: 'a.product-info[href*="/cerveja-"]', logoUrl: 'https://images.tcdn.com.br/img/img_prod/1483373/1776794249_cpia_de_jimmys_1.png', verifyBeerCategory: true },
  { id: 'hops-cervejas-especiais', name: 'Hops Cervejas Especiais', listing: 'https://hops.meucardapio.ai/', productLinks: 'a[href^="/?c="]', logoUrl: 'https://hops.meucardapio.ai/images/empresa/60063560-a1df-11ea-8f48-1338448f3cf1.png', publicBeerMenu: true },
  { id: 'bierbrau', name: 'Bierbrau', listing: 'https://www.bierbrau.com.br/', productLinks: 'a[href^="/cervejas/"]', logoUrl: '/rota-bierbrau.svg', format: 'bierbrau' },
  {
    id: 'chopp-sm', name: 'Chopp SM', listing: 'https://www.choppsm.com.br/cervejarias',
    productLinks: 'a.product-info[href]', logoUrl: 'https://images.tcdn.com.br/files/1559491/themes/1/img/settings/logoheader_trilha-taVKSZLGug.png',
    verifyBeerCategory: true,
  },
  {
    id: 'bierhaus-presentes', name: 'Bierhaus Presentes', listing: 'https://bierhauspresentes.ola.click/cervejas-importadas',
    websiteUrl: 'https://bierhauspresentes.ola.click/products', format: 'structured-product',
    productLinks: 'a[href^="/cervejas-nacionais/"], a[href^="/cervejas-nacionais-2/"], a[href^="/cervejas-importadas/"]',
    logoUrl: 'https://assets.olaclick.app/companies/logos/c1b33e9e-4c54-45ac-b64b-478e34afdeb7.jpeg',
  },
  { id: 'emporio-manfre', name: 'Empório Manfré', listing: 'https://emporiomanfre.lojaintegrada.com.br/', productLinks: '.listagem-item a.nome-produto', logoUrl: 'https://emporiomanfre.lojaintegrada.com.br/favicon.ico', verifyBeerCategory: true, candidate: true },
  {
    id: 'paraiso-cervejeiro', name: 'Paraíso Cervejeiro', listing: 'https://loja.infinitepay.io/paraisocervejeiro',
    websiteUrl: 'https://loja.infinitepay.io/paraisocervejeiro', productLinks: 'a[href^="/paraisocervejeiro/"]',
    logoUrl: '/rota-paraiso-cervejeiro.png', infinitePayCategory: '1563934-cervejas',
  },
  {
    id: 'paraiso-das-cervejas', name: 'Paraíso das Cervejas', listing: 'https://www.paraisodascervejas.com.br/cervejas',
    websiteUrl: 'https://www.paraisodascervejas.com.br/', productLinks: 'a.product-info[href*="/cervejas/"]',
    logoUrl: 'https://images.tcdn.com.br/img/img_prod/1247921/1693405275_logo-topo.svg', verifyBeerCategory: true,
  },
  {
    id: 'cerveja-lenta-market', name: 'Cerveja Lenta Market', listing: 'https://cervejalentamarket.com.br/',
    productLinks: 'a[href^="/produto/"]', logoUrl: 'https://cervejalentamarket.com.br/favicon.png', format: 'structured-product', verifyBeerCategory: true,
  },
];
