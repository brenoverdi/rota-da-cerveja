import { publicCatalogSources } from '../../services/catalog-adapters/retailer-sources';

export interface ShopDirectoryEntry {
  id: string;
  name: string;
  countryCode: 'BR';
  websiteUrl: string;
  directoryStatus: 'listed' | 'candidate';
  inventoryStatus: 'not_checked';
  provenance: string;
  note?: string;
}

/** Public retailer directory only; the seed's unverified product rows are deliberately excluded. */
export const shops: ShopDirectoryEntry[] = publicCatalogSources.map(({ id, name, listing, candidate, websiteUrl }) => ({
  id,
  name,
  countryCode: 'BR',
  websiteUrl: websiteUrl ?? new URL('/', listing).href,
  directoryStatus: candidate ? 'candidate' : 'listed',
  inventoryStatus: 'not_checked',
  provenance: candidate
    ? 'Fonte candidata em diagnóstico manual. A coleta automática está desativada.'
    : 'Fonte de coleta já cadastrada; presença no diretório não confirma oferta atual.',
}));

// Directory candidates have no approved automatic collection source.
const directoryCandidates: ShopDirectoryEntry[] = [
  { id: 'costi-bebidas', name: 'Costi Bebidas', countryCode: 'BR', websiteUrl: 'https://www.costibebidas.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Fonte anterior: docs/source-access-review.md; fichas de diferentes produtores foram reportadas, sem nova validação de estoque nesta etapa.', note: 'Sem oferta/preço/estoque verificados no snapshot elegível.' },
  { id: 'cellars', name: 'Cellars Cervejas Especiais', countryCode: 'BR', websiteUrl: 'https://cellars.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Site institucional consultado; menciona Guinness e importação de Obolon. Não confirma oferta individual em estoque.', note: 'Sem preço/estoque ou oferta elegível verificados.' },
  { id: 'mundo-da-cerveja', name: 'Mundo da Cerveja', countryCode: 'BR', websiteUrl: 'https://mundodacerveja.com/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Domínio indicado no escopo; resultados associam conteúdo a itens colecionáveis/decoração, sem catálogo cervejeiro confirmado.', note: 'Candidata visível; não tratar como revenda/oferta elegível.' },
  { id: 'loja-da-cerveja-br', name: 'Loja da Cerveja (Brasil)', countryCode: 'BR', websiteUrl: 'https://www.lojacerveja.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Página Sobre Nós identifica operação da Companhia Brasileira de Cerveja Artesanal.', note: 'Vínculo com grupo produtor; não confirmada como revenda independente multimarcas.' },
  { id: 'kraken-cervejas-especiais', name: 'Kraken Cervejas Especiais', countryCode: 'BR', websiteUrl: 'https://krakencervejasespeciais.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
  { id: 'grampian', name: 'Grampian', countryCode: 'BR', websiteUrl: 'https://grampian.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
  { id: 'mamae-bebidas', name: 'Mamãe Bebidas', countryCode: 'BR', websiteUrl: 'https://mamaebebidas.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
  { id: 'vale-beer', name: 'Vale Beer', countryCode: 'BR', websiteUrl: 'https://valebeer.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
  { id: 'emporio-telmar', name: 'Empório Telmar', countryCode: 'BR', websiteUrl: 'https://emporiotelmar.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
];

for (const candidate of directoryCandidates) {
  if (!shops.some(shop => shop.id === candidate.id)) shops.push(candidate);
}
