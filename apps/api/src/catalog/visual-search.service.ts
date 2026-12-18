import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ProductMediaType, ProductStatus, PrismaClient } from '@prisma/client';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_CANDIDATES = 100;

interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
}

interface SearchResult {
  product_id: string;
  score: number;
}

function isSearchResult(value: unknown): value is SearchResult {
  return typeof value === 'object'
    && value !== null
    && 'product_id' in value
    && typeof value.product_id === 'string'
    && 'score' in value
    && typeof value.score === 'number';
}

@Injectable()
export class VisualSearchService {
  constructor(private readonly prisma: PrismaClient) {}

  async search(file?: UploadedImage) {
    if (!file) throw new BadRequestException('Upload an image to search.');
    if (file.buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('Image exceeds the 5 MB limit.');
    }

    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        shop: { status: 'APPROVED' },
        media: { some: { type: ProductMediaType.IMAGE } }
      },
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        media: {
          where: { type: ProductMediaType.IMAGE },
          orderBy: { position: 'asc' },
          take: 1
        },
        variants: {
          select: {
            id: true,
            sku: true,
            name: true,
            attributes: true,
            priceVnd: true,
            stockQuantity: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_CANDIDATES
    });

    if (products.length === 0) return [];

    const serviceUrl = process.env.IMAGE_SEARCH_SERVICE_URL ?? 'http://127.0.0.1:8000';
    const apiKey = process.env.IMAGE_SEARCH_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException('Visual search is not configured.');
    }

    const form = new FormData();
    const imageBytes = new ArrayBuffer(file.buffer.byteLength);
    new Uint8Array(imageBytes).set(file.buffer);
    form.append(
      'file',
      new Blob([imageBytes], { type: file.mimetype }),
      'query-image'
    );
    form.append(
      'candidates',
      JSON.stringify({
        items: products.map((product) => ({
          product_id: product.id,
          media_url: product.media[0].url
        }))
      })
    );

    let response: Response;
    try {
      response = await fetch(`${serviceUrl.replace(/\/+$/, '')}/search`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(120_000)
      });
    } catch {
      throw new ServiceUnavailableException('Visual search service is unavailable.');
    }
    if (!response.ok) {
      throw new ServiceUnavailableException('Visual search could not process this image.');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException('Visual search service returned an invalid response.');
    }
    if (typeof payload !== 'object' || payload === null || !('results' in payload)) {
      throw new ServiceUnavailableException('Visual search service returned an invalid response.');
    }
    const results = payload.results;
    if (!Array.isArray(results)) {
      throw new ServiceUnavailableException('Visual search service returned an invalid response.');
    }
    const scores = new Map<string, number>(
      results
        .filter(isSearchResult)
        .filter((result) => Number.isFinite(result.score) && result.score >= -1 && result.score <= 1)
        .map((result) => [result.product_id, result.score] as const)
    );
    if (scores.size === 0) return [];

    const matchedProducts = await this.prisma.product.findMany({
      where: {
        id: { in: [...scores.keys()] },
        status: ProductStatus.ACTIVE,
        shop: { status: 'APPROVED' }
      },
      include: {
        shop: { select: { id: true, name: true, slug: true } },
        media: { orderBy: { position: 'asc' } },
        variants: {
          select: {
            id: true,
            sku: true,
            name: true,
            attributes: true,
            priceVnd: true,
            stockQuantity: true
          }
        }
      }
    });

    return matchedProducts
      .map((product) => ({
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          description: product.description,
          brand: product.brand,
          categoryId: product.categoryId,
          shop: product.shop,
          media: product.media,
          variants: product.variants.map((variant) => ({
            ...variant,
            inStock: variant.stockQuantity > 0
          }))
        },
        similarityScore: scores.get(product.id) ?? 0
      }))
      .sort((left, right) => right.similarityScore - left.similarityScore);
  }
}
