import { injectable } from 'tsyringe';
import { AppError } from '../../../middlewares/error.middleware';

/** URL fetching remains disabled until destination access can be safely constrained. */
@injectable()
export class SearchBeersFromUrlUseCase {
  public async execute(_url: string, _userId: number | undefined): Promise<never> {
    throw new AppError(410, 'URL-based beer search is disabled until destination access can be safely restricted.');
  }
}
