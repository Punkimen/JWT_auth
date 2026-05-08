import { SignJWT, jwtVerify } from 'jose';
import type { ITokenRepository } from './ports/token.repository.js';
import type { TokenControllerConfig, TokenPayload, TokenPair } from './types/token.types.js';

const DURATION_MS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export class TokenController {
  private readonly secret: Uint8Array;
  private readonly accessTokenExpiry: string;
  private readonly refreshTokenExpiry: string;

  constructor(
    private readonly repo: ITokenRepository,
    config: TokenControllerConfig,
  ) {
    this.secret = new TextEncoder().encode(config.secret);
    this.accessTokenExpiry = config.accessTokenExpiry;
    this.refreshTokenExpiry = config.refreshTokenExpiry;
  }

  async createAccessToken(payload: TokenPayload): Promise<string> {
    return new SignJWT({ ...payload })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(this.accessTokenExpiry)
      .sign(this.secret);
  }

  async createRefreshToken(userId: string): Promise<string> {
    const expiresAt = this.setExpireTime(this.refreshTokenExpiry);

    const token = await new SignJWT({ userId })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(this.refreshTokenExpiry)
      .sign(this.secret);

    await this.repo.saveRefreshToken(userId, token, expiresAt);
    return token;
  }

  async updateToken(type: 'access', refreshToken: string): Promise<string>;
  async updateToken(type: 'refresh', refreshToken: string): Promise<TokenPair>;
  async updateToken(type: 'access' | 'refresh', refreshToken: string): Promise<string | TokenPair> {
    const { payload } = await jwtVerify(refreshToken, this.secret);
    const stored = await this.repo.findRefreshToken(refreshToken);

    if (!stored) throw new Error('Refresh token not found or revoked');
    if (stored.expiresAt < new Date()) throw new Error('Refresh token expired');

    const userId = payload['userId'] as string;

    if (type === 'access') {
      return this.createAccessToken({ userId });
    }

    // rotate: delete old refresh token, issue new pair
    await this.repo.deleteRefreshToken(refreshToken);
    const [accessToken, newRefreshToken] = await Promise.all([
      this.createAccessToken({ userId }),
      this.createRefreshToken(userId),
    ]);

    return { accessToken, refreshToken: newRefreshToken };
  }

  async revokeRefreshToken(token: string): Promise<void> {
    await this.repo.deleteRefreshToken(token);
  }

  async verifyAccess(accessToken: string): Promise<TokenPayload> {
    const { payload } = await jwtVerify(accessToken, this.secret);
    return payload as TokenPayload;
  }

  // Converts a duration string (e.g. "7d", "15m") to an absolute Date
  setExpireTime(duration: string): Date {
    const match = duration.match(/^(\d+)([smhd])$/);
    if (!match) throw new Error(`Invalid duration format: "${duration}". Use e.g. "15m", "7d"`);
    const ms = parseInt(match[1]) * DURATION_MS[match[2]];
    return new Date(Date.now() + ms);
  }
}
