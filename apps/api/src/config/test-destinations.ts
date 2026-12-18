export const TEST_DESTINATIONS = [
  {
    cep: '01310-100',
    city: 'São Paulo',
    state: 'SP',
    purpose: 'sample_destination_only',
    sourceUrl:
      'https://www2.correios.com.br/institucional/licitacoes/download_editais.cfm?arquivo=EDI_CP000001_2022_131306.pdf&cod=131306&dr=28&origem=CP000001%2F2022#page=111',
    productionAllowed: false,
    deliveryProof: false,
  },
  {
    cep: '50010-000',
    city: 'Recife',
    state: 'PE',
    purpose: 'sample_destination_only',
    sourceUrl: 'https://dome.recife.pe.gov.br/upload_dome/MIOLO_extra_028_30_12_2020-assinado.pdf',
    productionAllowed: false,
    deliveryProof: false,
  },
] as const;
