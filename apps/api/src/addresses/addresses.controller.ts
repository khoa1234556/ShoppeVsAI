import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { CustomerAddressDto } from './addresses.dto';
import { AddressesService } from './addresses.service';

@ApiTags('addresses')
@Controller('me/addresses')
@UseGuards(SessionGuard)
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách địa chỉ giao hàng đã lưu' })
  list(@Req() request: AuthenticatedRequest) {
    return this.addresses.list(request.user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Thêm địa chỉ giao hàng' })
  create(@Req() request: AuthenticatedRequest, @Body() input: CustomerAddressDto) {
    return this.addresses.create(request.user.sub, input);
  }

  @Patch(':addressId')
  @ApiOperation({ summary: 'Cập nhật địa chỉ giao hàng' })
  update(
    @Req() request: AuthenticatedRequest,
    @Param('addressId') addressId: string,
    @Body() input: CustomerAddressDto
  ) {
    return this.addresses.update(request.user.sub, addressId, input);
  }

  @Delete(':addressId')
  @ApiOperation({ summary: 'Xóa địa chỉ giao hàng' })
  remove(@Req() request: AuthenticatedRequest, @Param('addressId') addressId: string) {
    return this.addresses.remove(request.user.sub, addressId);
  }
}
