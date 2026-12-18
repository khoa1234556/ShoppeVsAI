import {
  Body,
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpException,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UnauthorizedException,
  UseGuards,
  UseInterceptors
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AuthService } from './auth.service';
import { ChangePasswordDto, DeleteAccountDto, LoginDto, RegisterDto, WorkspaceDto } from './auth.dto';
import { AuthenticatedRequest, SessionGuard } from './session.guard';
import { avatarUploadOptions } from '../shops/media-storage';
import { validateUploadedMedia } from '../shops/media-storage';
import { SessionRevocationService } from './session-revocation.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly revocations: SessionRevocationService
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Đăng ký tài khoản khách hàng mới' })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.register(dto.fullName, dto.email, dto.password);
    this.setSessionCookie(response, result.token);
    return { user: result.user };
  }

  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Đăng nhập bằng email và mật khẩu' })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(dto.email, dto.password);
    this.setSessionCookie(response, result.token);
    return { user: result.user };
  }

  @Get('google')
  @ApiOperation({ summary: 'Bắt đầu đăng nhập bằng Google' })
  startGoogleLogin(@Res() response: Response) {
    return this.startOAuth('google', response);
  }

  @Get('google/callback')
  @ApiOperation({ summary: 'Hoàn tất đăng nhập bằng Google' })
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') providerError: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response
  ) {
    return this.completeOAuth('google', code, state, providerError, request, response);
  }

  @Get('facebook')
  @ApiOperation({ summary: 'Bắt đầu đăng nhập bằng Facebook' })
  startFacebookLogin(@Res() response: Response) {
    return this.startOAuth('facebook', response);
  }

  @Get('facebook/callback')
  @ApiOperation({ summary: 'Hoàn tất đăng nhập bằng Facebook' })
  async facebookCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') providerError: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response
  ) {
    return this.completeOAuth('facebook', code, state, providerError, request, response);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Đăng xuất, thu hồi phiên và xóa cookie phiên' })
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.revocations.revoke(request.cookies?.shoppe_session);
    response.clearCookie('shoppe_session', { httpOnly: true, sameSite: 'lax', path: '/' });
    return { success: true };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Lấy người dùng và không gian làm việc hiện tại' })
  me(@Req() request: AuthenticatedRequest) {
    return this.auth.getProfile(request.user);
  }

  @Post('workspace')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Chuyển không gian làm việc mà tài khoản có quyền truy cập' })
  async switchWorkspace(
    @Req() request: AuthenticatedRequest,
    @Body() dto: WorkspaceDto,
    @Res({ passthrough: true }) response: Response
  ) {
    const result = await this.auth.switchWorkspace(request.user, dto.workspaceId);
    this.setSessionCookie(response, result.token);
    return { user: result.user };
  }

  @Post('password')
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Đổi mật khẩu của tài khoản đang đăng nhập' })
  changePassword(@Req() request: AuthenticatedRequest, @Body() input: ChangePasswordDto) {
    return this.auth.changePassword(request.user.sub, input.currentPassword, input.newPassword);
  }

  @Delete('account')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Vô hiệu hóa và ẩn danh tài khoản khách hàng, giữ lịch sử đơn đã hoàn tất' })
  async deleteAccount(
    @Req() request: AuthenticatedRequest,
    @Body() input: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response
  ) {
    const result = await this.auth.deleteAccount(
      request.user.sub,
      input.currentPassword,
      input.confirmation
    );
    response.clearCookie('shoppe_session', { httpOnly: true, sameSite: 'lax', path: '/' });
    return result;
  }

  @Post('avatar')
  @UseGuards(SessionGuard)
  @UseInterceptors(FileInterceptor('file', avatarUploadOptions))
  @ApiOperation({ summary: 'Tải ảnh đại diện tài khoản lên' })
  async updateAvatar(
    @Req() request: AuthenticatedRequest,
    @UploadedFile() file: { filename: string; mimetype: string; path: string } | undefined
  ) {
    if (!file) throw new BadRequestException('Chọn một ảnh đại diện trước khi tải lên.');
    await validateUploadedMedia([file]);
    await this.auth.updateAvatar(request.user.sub, `/uploads/${file.filename}`);
    return this.auth.getProfile(request.user);
  }

  private setSessionCookie(response: Response, token: string) {
    const production = process.env.NODE_ENV === 'production';
    response.cookie('shoppe_session', token, {
      httpOnly: true,
      secure: production,
      sameSite: 'lax',
      path: '/',
      maxAge: 12 * 60 * 60 * 1000
    });
  }

  private async startOAuth(provider: 'google' | 'facebook', response: Response) {
    const state = randomBytes(32).toString('base64url');
    const authorizationUrl = this.auth.oauthAuthorizationUrl(provider, state);
    response.cookie('shoppe_oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 5 * 60 * 1000
    });
    response.redirect(authorizationUrl);
  }

  private async completeOAuth(
    provider: 'google' | 'facebook',
    code: string | undefined,
    state: string | undefined,
    providerError: string | undefined,
    request: AuthenticatedRequest,
    response: Response
  ) {
    const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
    const loginUrl = new URL('/login', webOrigin);
    response.clearCookie('shoppe_oauth_state', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth'
    });
    if (providerError) {
      loginUrl.searchParams.set('oauthError', 'cancelled');
      response.redirect(loginUrl.toString());
      return;
    }

    const cookieState = request.cookies?.shoppe_oauth_state;
    if (!code || !state || typeof cookieState !== 'string' || !safeEqual(state, cookieState)) {
      throw new UnauthorizedException('Phiên đăng nhập OAuth không hợp lệ hoặc đã hết hạn.');
    }
    try {
      const result = await this.auth.completeOAuth(provider, code);
      this.setSessionCookie(response, result.token);
      response.redirect(webOrigin);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      loginUrl.searchParams.set('oauthError', error instanceof ConflictException ? 'account' : 'failed');
      response.redirect(loginUrl.toString());
    }
  }
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}
