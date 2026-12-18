import { randomUUID } from 'node:crypto';
import {
  CATALOG_WRITE_GATEWAY_CONNECTED,
  createPrismaCatalogWriteGateway,
  type PrismaCatalogGatewayClient,
  type VerifyPresentationCommand,
} from './catalog-write-gateway';
export { CATALOG_WRITE_GATEWAY_CONNECTED } from './catalog-write-gateway';

export type VerificationState = 'UNVERIFIED' | 'VERIFIED';
export type FreightState = 'QUOTED' | 'UNAVAILABLE' | 'UNKNOWN' | 'CHECK_FAILED';
export type ObservationStockState = 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN' | 'CHECK_FAILED';
export type ObservationPaymentCondition = 'PIX' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'BOLETO' | 'OTHER';

// Store offers can change quickly; require re-verification within 15 minutes.
// Keep this constant conservative until measured source-specific freshness is defined.
export const OFFER_VERIFICATION_MAX_AGE_MS = 15 * 60 * 1000;

/**
 * Commercial writes remain deliberately unavailable until the application uses
 * the reviewed SECURITY DEFINER gateway functions from the SQL draft. These
 * helpers must never perform direct Prisma DML: doing so can acquire row locks
 * before the global advisory lock and recreate a READ COMMITTED deadlock.
 */
const requireCatalogWriteGateway = (): never => {
  throw new Error('Catalog persistence is disabled until the controlled SQL gateway is integrated');
};

const allowedStockStates = new Set<ObservationStockState>([
  'IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN', 'CHECK_FAILED',
]);
const allowedPaymentConditions = new Set<ObservationPaymentCondition>([
  'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'OTHER',
]);

export interface PresentationEvidence {
  volumeMl: number | null;
  packageUnit: string;
  unitsPerPack: number | null;
  verificationState: VerificationState;
  verifiedAt: Date | null;
}

export interface OfferEvidence {
  enabled: boolean;
  shopSku: string | null;
  productUrl: string | null;
  verificationState: VerificationState;
  verifiedAt: Date | null;
  presentation: PresentationEvidence;
}

const isValidDate = (value: unknown): value is Date =>
  value instanceof Date && Number.isFinite(value.getTime());

const requireNotFutureDate = (value: unknown, now: Date, fieldName: string): Date => {
  if (!isValidDate(value) || value.getTime() > now.getTime()) {
    throw new Error(`${fieldName} must be a valid date no later than now`);
  }
  return value;
};

const assertFreshVerification = (value: Date | null, now: Date, fieldName: string): void => {
  const verifiedAt = requireNotFutureDate(value, now, fieldName);
  if (now.getTime() - verifiedAt.getTime() > OFFER_VERIFICATION_MAX_AGE_MS) {
    throw new Error(`${fieldName} is stale; maximum age is ${OFFER_VERIFICATION_MAX_AGE_MS}ms`);
  }
};

const isHttpUrl = (value: string | null): value is string => {
  if (!value?.trim()) return false;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

export const assertOfferCanBeEnabled = (offer: OfferEvidence, now = new Date()): void => {
  const presentation = offer.presentation;
  if (!offer.shopSku?.trim() || !isHttpUrl(offer.productUrl)) {
    throw new Error('Enabled offers require a verified store SKU and product URL');
  }
  if (offer.verificationState !== 'VERIFIED') {
    throw new Error('Offer verification must be current and timestamped');
  }
  assertFreshVerification(offer.verifiedAt, now, 'Offer verification');
  if (
    presentation.verificationState !== 'VERIFIED' ||
    !Number.isInteger(presentation.volumeMl) ||
    (presentation.volumeMl ?? 0) <= 0 ||
    !Number.isInteger(presentation.unitsPerPack) ||
    (presentation.unitsPerPack ?? 0) <= 0 ||
    presentation.packageUnit === 'UNKNOWN'
  ) {
    throw new Error('Enabled offers require a verified, complete presentation');
  }
  assertFreshVerification(presentation.verifiedAt, now, 'Presentation verification');
};

export const assertFreightQuoteInvariant = (quote: {
  state: FreightState;
  amountBrl: number | string | null;
  quotedAt: Date | null;
}): void => {
  if (quote.state === 'QUOTED') {
    const amount = quote.amountBrl === null ? Number.NaN : Number(quote.amountBrl);
    if (!Number.isFinite(amount) || amount < 0 || !isValidDate(quote.quotedAt)) {
      throw new Error('QUOTED freight requires a non-negative amount (zero means free) and quotedAt');
    }
    return;
  }
  if (quote.amountBrl !== null || quote.quotedAt !== null) {
    throw new Error('Non-QUOTED freight states cannot carry an amount or quotedAt');
  }
};

export const assertObservationInvariant = (observation: {
  observedAt: Date;
  stockState: ObservationStockState;
  priceBrl: number | null;
  paymentCondition: ObservationPaymentCondition | null;
}, now = new Date()): void => {
  if (!isValidDate(observation.observedAt)) throw new Error('Observation requires a valid observedAt');
  if (observation.observedAt.getTime() > now.getTime()) throw new Error('Observation observedAt cannot be in the future');
  if (observation.priceBrl !== null && (!Number.isFinite(observation.priceBrl) || observation.priceBrl < 0)) {
    throw new Error('Observation priceBrl must be finite and non-negative');
  }
  if (!allowedStockStates.has(observation.stockState)) {
    throw new Error('Observation stockState is invalid');
  }
  if (observation.paymentCondition !== null && !allowedPaymentConditions.has(observation.paymentCondition)) {
    throw new Error('Observation paymentCondition is invalid');
  }
};

export type FreightQuoteWriteClient = PrismaCatalogGatewayClient;

export const appendFreightQuote = async (
  client: FreightQuoteWriteClient,
  quote: {
    offerObservationId: string;
    destinationCep: string;
    quantity: number;
    state: FreightState;
    amountBrl: number | string | null;
    quotedAt: Date | null;
    observedAt: Date;
    sourceUrl: string | null;
    failureCode: string | null;
  },
): Promise<unknown> => {
  assertFreightQuoteInvariant(quote);
  if (!/^\d{5}-?\d{3}$/.test(quote.destinationCep) || !Number.isInteger(quote.quantity) || quote.quantity <= 0) {
    throw new Error('Freight quote requires a valid destination CEP and positive quantity');
  }
  if (!isValidDate(quote.observedAt)) throw new Error('Freight quote requires observedAt');
  if (!CATALOG_WRITE_GATEWAY_CONNECTED) return requireCatalogWriteGateway();
  return createPrismaCatalogWriteGateway(client).appendFreightQuote({ id: randomUUID(), ...quote });
};

export type CatalogObservationClient = PrismaCatalogGatewayClient;
export type CatalogOfferActivationClient = PrismaCatalogGatewayClient;

export const activateCatalogOffer = async (
  client: CatalogOfferActivationClient,
  offerId: string,
): Promise<unknown> => {
  if (!CATALOG_WRITE_GATEWAY_CONNECTED) return requireCatalogWriteGateway();
  return createPrismaCatalogWriteGateway(client).activateOffer({ offerId, verifiedAt: new Date() });
};

export const verifyCatalogPresentation = async (
  client: PrismaCatalogGatewayClient,
  command: VerifyPresentationCommand,
): Promise<unknown> => {
  if (!CATALOG_WRITE_GATEWAY_CONNECTED) return requireCatalogWriteGateway();
  return createPrismaCatalogWriteGateway(client).verifyPresentation(command);
};

/**
 * Append-only write boundary. Deliberately exposes create only; no observation
 * update/delete operation exists here. The copied snapshot prevents later
 * offer/presentation edits from rewriting what was observed.
 */
export const appendOfferObservation = async (
  client: CatalogObservationClient,
  offerId: string,
  observation: {
    observedAt: Date;
    stockState: ObservationStockState;
    priceBrl: number | null;
    paymentCondition: ObservationPaymentCondition | null;
    freshnessUntil: Date | null;
  },
): Promise<unknown> => {
  assertObservationInvariant(observation);
  if (!CATALOG_WRITE_GATEWAY_CONNECTED) return requireCatalogWriteGateway();
  return createPrismaCatalogWriteGateway(client).appendObservation({
    id: randomUUID(),
    offerId,
    ...observation,
  });
};

