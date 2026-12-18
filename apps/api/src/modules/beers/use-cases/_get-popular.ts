import { injectable } from 'tsyringe';

/**
 * Popular-beer results previously depended on Untappd and a persistent cache.
 * Return no results until a compliant, authorized source is selected.
 */
@injectable()
export class GetPopularBeersUseCase {
  public async execute(): Promise<{ results: [] }> {
    return { results: [] };
  }
}
