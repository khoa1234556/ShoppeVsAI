import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';

@Injectable()
export class SessionRevocationService {
  private readonly listeners = new Set<(tokenHash: string) => void>();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaClient
  ) {}

  tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  async isRevoked(token: string) {
    const session = await this.prisma.revokedSession.findUnique({
      where: { tokenHash: this.tokenHash(token) },
      select: { tokenHash: true }
    });
    return Boolean(session);
  }

  async revoke(token: string | undefined) {
    if (!token) return;
    let payload: { exp?: number };
    try {
      payload = await this.jwt.verifyAsync<{ exp?: number }>(token);
    } catch {
      return;
    }
    if (!payload.exp || payload.exp * 1000 <= Date.now()) return;

    const tokenHash = this.tokenHash(token);
    await this.prisma.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await this.prisma.revokedSession.upsert({
      where: { tokenHash },
      update: {},
      create: { tokenHash, expiresAt: new Date(payload.exp * 1000) }
    });
    for (const listener of this.listeners) listener(tokenHash);
  }

  onRevoked(listener: (tokenHash: string) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
