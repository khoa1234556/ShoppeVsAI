import { BadRequestException, Controller, Get, Param, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { VisualSearchService } from './visual-search.service';
import { CatalogService } from './catalog.service';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

class ProductQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  categoryId?: string;
}

@ApiTags('products')
@Controller('products')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly visualSearchService: VisualSearchService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách sản phẩm đang bán; hỗ trợ tìm kiếm theo tên và SKU' })
  list(@Query() query: ProductQueryDto) {
    return this.catalog.list(query.q, query.categoryId);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Danh sách danh mục sản phẩm' })
  categories() {
    return this.catalog.categories();
  }

  @Post('visual-search')
  @ApiOperation({ summary: 'Tìm sản phẩm tương tự bằng ảnh với mô hình CLIP chạy nội bộ' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } }
    }
  })
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) {
        callback(new BadRequestException('Chỉ chấp nhận ảnh JPEG, PNG, WebP hoặc GIF.'), false);
        return;
      }
      callback(null, true);
    }
  }))
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  visualSearch(@UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined) {
    return this.visualSearchService.search(file);
  }

  @Get(':productId')
  @ApiOperation({ summary: 'Chi tiết sản phẩm cùng gợi ý liên quan và bán chạy' })
  detail(@Param('productId') productId: string) {
    return this.catalog.detail(productId);
  }
}
