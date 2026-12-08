import { Controller, Get, Query } from '@nestjs/common';
import { searchQuerySchema, type SearchQuery, type SearchResponse } from '@pg-search/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  search(
    @Query(new ZodValidationPipe(searchQuerySchema)) query: SearchQuery,
  ): Promise<SearchResponse> {
    return this.searchService.search(query);
  }
}
