import { sqltag, type Sql } from '@prisma/client/runtime/library';

/** Narrow database surface: this module can only SELECT a fixed gateway function. */
export interface PrismaCatalogGatewayClient {
  $queryRaw<T = unknown>(query: Sql): Promise<T>;
}

/** Fail-closed switch. Keep false until SQL grants and app deployment are reviewed. */
export const CATALOG_WRITE_GATEWAY_CONNECTED = false;

const requireGatewayEnabled = (): void => {
  if (!CATALOG_WRITE_GATEWAY_CONNECTED) {
    throw new Error('Catalog persistence is disabled until the controlled SQL gateway is enabled');
  }
};

const INT4_MIN = -2_147_483_648;
const INT4_MAX = 2_147_483_647;

const assertNullableInt4 = (value: number | null, field: string): void => {
  if (value !== null && (!Number.isInteger(value) || value < INT4_MIN || value > INT4_MAX)) {
    throw new RangeError(`${field} must be a PostgreSQL int4 value`);
  }
};

const assertInt4 = (value: number, field: string): void => {
  if (!Number.isInteger(value) || value < INT4_MIN || value > INT4_MAX) {
    throw new RangeError(`${field} must be a PostgreSQL int4 value`);
  }
};

export interface ActivateOfferCommand {
  offerId: string;
  verifiedAt: Date;
}

export interface VerifyPresentationCommand {
  presentationId: string;
  volumeMl: number | null;
  packageUnit: 'UNKNOWN' | 'CAN' | 'BOTTLE' | 'KEG' | 'OTHER';
  unitsPerPack: number | null;
  verificationState: 'UNVERIFIED' | 'VERIFIED';
  verifiedAt: Date | null;
}

export interface AppendObservationCommand {
  id: string;
  offerId: string;
  observedAt: Date;
  stockState: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN' | 'CHECK_FAILED';
  priceBrl: number | null;
  paymentCondition: 'PIX' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'BOLETO' | 'OTHER' | null;
  freshnessUntil: Date | null;
}

export interface AppendFreightQuoteCommand {
  id: string;
  offerObservationId: string;
  destinationCep: string;
  quantity: number;
  state: 'QUOTED' | 'UNAVAILABLE' | 'UNKNOWN' | 'CHECK_FAILED';
  amountBrl: number | string | null;
  quotedAt: Date | null;
  observedAt: Date;
  sourceUrl: string | null;
  failureCode: string | null;
}

export const createPrismaCatalogWriteGateway = (client: PrismaCatalogGatewayClient) => ({
  // The SQL functions return PostgreSQL `void`; return a scalar to Prisma instead.
  activateOffer(command: ActivateOfferCommand): Promise<unknown> {
    requireGatewayEnabled();
    return client.$queryRaw(sqltag([
      'SELECT 1 FROM beer_catalog_api."catalog_writer_activate_offer"(', ', ', '::timestamp(3))',
    ], command.offerId, command.verifiedAt));
  },

  verifyPresentation(command: VerifyPresentationCommand): Promise<unknown> {
    assertNullableInt4(command.volumeMl, 'volumeMl');
    assertNullableInt4(command.unitsPerPack, 'unitsPerPack');
    requireGatewayEnabled();
    return client.$queryRaw(sqltag([
      'SELECT 1 FROM beer_catalog_api."catalog_writer_verify_presentation"(',
      ', ',
      '::integer, ',
      '::public."PackageUnit", ',
      '::integer, ',
      '::public."CatalogVerificationState", ',
      '::timestamp(3))',
    ], command.presentationId, command.volumeMl, command.packageUnit,
    command.unitsPerPack, command.verificationState, command.verifiedAt));
  },

  appendObservation(command: AppendObservationCommand): Promise<unknown> {
    requireGatewayEnabled();
    return client.$queryRaw(sqltag([
      'SELECT 1 FROM beer_catalog_api."catalog_writer_append_observation"(',
      ', ',
      ', ',
      '::timestamp(3), ',
      '::public."OfferStockState", ',
      '::numeric, ',
      '::public."PaymentCondition", ',
      '::timestamp(3))',
    ], command.id, command.offerId, command.observedAt, command.stockState,
    command.priceBrl, command.paymentCondition, command.freshnessUntil));
  },

  appendFreightQuote(command: AppendFreightQuoteCommand): Promise<unknown> {
    assertInt4(command.quantity, 'quantity');
    requireGatewayEnabled();
    return client.$queryRaw(sqltag([
      'SELECT 1 FROM beer_catalog_api."catalog_writer_append_freight_quote"(',
      ', ',
      ', ',
      ', ',
      '::integer, ',
      '::public."FreightQuoteState", ',
      '::numeric, ',
      '::timestamp(3), ',
      '::timestamp(3), ',
      '::text, ',
      '::text)',
    ], command.id, command.offerObservationId, command.destinationCep, command.quantity,
    command.state, command.amountBrl, command.quotedAt, command.observedAt,
    command.sourceUrl, command.failureCode));
  },
});
