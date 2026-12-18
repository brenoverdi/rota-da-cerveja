export const catalogDemoStores = Object.freeze([
  { id: 'demo-store-a', name: 'Loja Exemplo A' },
  { id: 'demo-store-b', name: 'Loja Exemplo B' },
  { id: 'demo-store-c', name: 'Loja Exemplo C' },
  { id: 'demo-store-d', name: 'Loja Exemplo D' },
  { id: 'demo-store-e', name: 'Loja Exemplo E' },
])

// Synthetic rows are isolated from commercial adapters and never leave this demo view.
export const catalogDemoOffers = Object.freeze([
  { id: 'demo-offer-01', beerId: 'example-pilsen-01', storeId: 'demo-store-a', price: 12.5, inStock: true },
  { id: 'demo-offer-02', beerId: 'example-ipa-02', storeId: 'demo-store-b', price: 19.9, inStock: true },
  { id: 'demo-offer-03', beerId: 'example-wheat-03', storeId: 'demo-store-c', price: 15, inStock: false },
  { id: 'demo-offer-04', beerId: 'example-amber-04', storeId: 'demo-store-d', price: 22, inStock: true },
  { id: 'demo-offer-05', beerId: 'example-pilsen-01', storeId: 'demo-store-e', price: 13.25, inStock: false },
])
