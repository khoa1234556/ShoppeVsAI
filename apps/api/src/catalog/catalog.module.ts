import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { VisualSearchService } from './visual-search.service';

@Module({
  controllers: [CatalogController],
  providers: [CatalogService, VisualSearchService]
})
export class CatalogModule {}
