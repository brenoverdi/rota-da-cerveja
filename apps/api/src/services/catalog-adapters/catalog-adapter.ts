export interface CatalogAdapter {
  readonly shopId: string;
  readonly enabled: false;
  readonly accessStatus: 'permission_review_pending';
  collect(): Promise<never>;
}

export const createDisabledCatalogAdapter = (shopId: string): CatalogAdapter => ({
  shopId,
  enabled: false,
  accessStatus: 'permission_review_pending',
  async collect(): Promise<never> {
    throw new Error(`Catalog adapter for ${shopId} is disabled pending source authorization.`);
  },
});
