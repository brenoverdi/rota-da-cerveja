interface ReviewedLabel {
  id: string;
  name: string;
  brewery: string;
  abv: number;
  style: string;
  volumeMl: number;
  container: string;
  offers: readonly { url: string; name: string; imageUrl: string; comparisonExcluded?: boolean }[];
}

// A retailer may reuse a URL. An exact title and product image keep a changed offer out of this group.
export const reviewedLabels: readonly ReviewedLabel[] = [
  {
    id: 'dogma-estigma',
    name: 'Estigma Hazy IPA',
    brewery: 'Cervejaria Dogma',
    abv: 6,
    style: 'Hazy IPA',
    volumeMl: 473,
    container: 'Lata',
    offers: [
      {
        url: 'https://beerclubstore.com/products/cerveja-dogma-estigma-hazy-473ml',
        name: 'Dogma Estigma Hazy IPA 473ml',
        imageUrl: 'https://beerclubstore.com/cdn/shop/files/0bc33ad9f8f0c36a8f6f45c7e82dfca3.jpg?v=1786675013&width=1200',
      },
      {
        url: 'https://vitrinedacerveja.com.br/produtos/cerveja-dogma-estigma-473ml/',
        // This description lists a different recipe from the confirmed Beer Club offer.
        comparisonExcluded: true,
        name: 'CERVEJA DOGMA ESTIGMA - 473ML',
        imageUrl: 'https://dcdn-us.mitiendanube.com/stores/002/305/625/products/166433469004132574994797770113511335257-3c35ab589373cf585f16978996015131-640-0.webp',
      },
    ],
  },
  {
    id: 'dogma-hazy-ipa',
    name: 'Hazy IPA',
    brewery: 'Cervejaria Dogma',
    abv: 6.2,
    style: 'Hazy IPA',
    volumeMl: 355,
    container: 'Lata',
    offers: [
      {
        url: 'https://beerclubstore.com/products/dogma-hazy-ipa-355ml',
        name: 'Dogma Hazy IPA 355ML',
        imageUrl: 'https://beerclubstore.com/cdn/shop/files/efb9d8b395e07b5adb7ab664795e5458.png?v=1794194916&width=1200',
      },
      {
        url: 'https://vitrinedacerveja.com.br/produtos/cerveja-dogma-hazy-ipa-355ml/',
        name: 'CERVEJA DOGMA HAZY IPA - 355ML',
        imageUrl: 'https://dcdn-us.mitiendanube.com/stores/002/305/625/products/16176392832919675766708939017189728255-5c8f0e9327c31c05e017585539628477-640-0.webp',
      },
    ],
  },
];
