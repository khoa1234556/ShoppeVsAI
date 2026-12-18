import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { SessionRevocationService } from './session-revocation.service';

const jwtSecret = process.env.JWT_SECRET ?? 'local-development-secret-change-me';
if (process.env.NODE_ENV === 'production' && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters in production.');
}

@Module({
  imports: [
    JwtModule.register({
      secret: jwtSecret,
      signOptions: { expiresIn: '12h' }
    })
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionGuard, SessionRevocationService],
  exports: [SessionGuard, SessionRevocationService, JwtModule]
})
export class AuthModule {}
