import { CatalogService } from './catalog.service';

describe('CatalogService', () => {
  it('filters catalog results by category and search term together', async () => {
    const prisma = {
      product: { findMany: jest.fn().mockResolvedValue([]) }
    };
    const service = new CatalogService(prisma as never);

    await expect(service.list('shoe', 'category-1')).resolves.toEqual([]);

    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        categoryId: 'category-1',
        OR: expect.arrayContaining([
          { name: { contains: 'shoe' } }
        ])
      })
    }));
  });
});
