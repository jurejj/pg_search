import { Controller, Get, Query } from '@nestjs/common';
import {
  searchQuerySchema,
  type NoteSearchResponse,
  type SearchQuery,
  type UserSearchResponse,
} from '@pg-search/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SearchService } from './search.service';

const queryPipe = new ZodValidationPipe(searchQuerySchema);

/** Search by user name: users themselves, or notes through their author. */
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /** Users whose name matches q. */
  @Get()
  searchUsers(@Query(queryPipe) query: SearchQuery): Promise<UserSearchResponse> {
    return this.searchService.searchUsers(query);
  }

  /** Notes whose author's name matches q. */
  @Get('notes')
  searchNotes(@Query(queryPipe) query: SearchQuery): Promise<NoteSearchResponse> {
    return this.searchService.searchNotes(query);
  }
}
