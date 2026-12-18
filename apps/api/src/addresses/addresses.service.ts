import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { CustomerAddressDto } from './addresses.dto';

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaClient) {}

  list(userId: string) {
    return this.prisma.customerAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }]
    });
  }

  async create(userId: string, input: CustomerAddressDto) {
    return this.prisma.$transaction(async (transaction) => {
      const count = await transaction.customerAddress.count({ where: { userId } });
      const isDefault = input.isDefault === true || count === 0;
      if (isDefault) {
        await transaction.customerAddress.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return transaction.customerAddress.create({
        data: { ...input, userId, isDefault }
      });
    });
  }

  async update(userId: string, addressId: string, input: CustomerAddressDto) {
    const address = await this.prisma.customerAddress.findFirst({
      where: { id: addressId, userId }
    });
    if (!address) throw new NotFoundException('Không tìm thấy địa chỉ giao hàng.');

    return this.prisma.$transaction(async (transaction) => {
      if (input.isDefault) {
        await transaction.customerAddress.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return transaction.customerAddress.update({
        where: { id: addressId },
        data: { ...input, isDefault: input.isDefault ?? address.isDefault }
      });
    });
  }

  async remove(userId: string, addressId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const address = await transaction.customerAddress.findFirst({
        where: { id: addressId, userId }
      });
      if (!address) throw new NotFoundException('Không tìm thấy địa chỉ giao hàng.');
      await transaction.customerAddress.delete({ where: { id: address.id } });
      if (address.isDefault) {
        const nextDefault = await transaction.customerAddress.findFirst({
          where: { userId },
          orderBy: { createdAt: 'asc' }
        });
        if (nextDefault) {
          await transaction.customerAddress.update({
            where: { id: nextDefault.id },
            data: { isDefault: true }
          });
        }
      }
      return { success: true };
    });
  }
}
