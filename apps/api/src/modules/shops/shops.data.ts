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
  { id: 'mundo-da-cerveja', name: 'Mundo da Cerveja', countryCode: 'BR', websiteUrl: 'https://mundodacerveja.com/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Domínio indicado no escopo; resultados associam conteúdo a itens colecionáveis/decoração, sem catálogo cervejeiro confirmado.', note: 'Candidata visível; não tratar como revenda/oferta elegível.' },
  { id: 'loja-da-cerveja-br', name: 'Loja da Cerveja (Brasil)', countryCode: 'BR', websiteUrl: 'https://www.lojacerveja.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Página Sobre Nós identifica operação da Companhia Brasileira de Cerveja Artesanal.', note: 'Vínculo com grupo produtor; não confirmada como revenda independente multimarcas.' },
  { id: 'vale-beer', name: 'Vale Beer', countryCode: 'BR', websiteUrl: 'https://valebeer.com.br/', directoryStatus: 'candidate', inventoryStatus: 'not_checked', provenance: 'Lead identificado nas capturas do usuário; evidência suficiente apenas para inclusão como candidata.', note: 'Inventário, termos e estoque não verificados.' },
];

for (const candidate of directoryCandidates) {
  if (!shops.some(shop => shop.id === candidate.id)) shops.push(candidate);
}
