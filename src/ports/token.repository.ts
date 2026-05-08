export interface StoredRefreshToken {
  userId: string;
  expiresAt: Date;
}

export interface ITokenRepository {
  saveRefreshToken(userId: string, token: string, expiresAt: Date): Promise<void>;
  findRefreshToken(token: string): Promise<StoredRefreshToken | null>;
  deleteRefreshToken(token: string): Promise<void>;
  deleteAllUserTokens(userId: string): Promise<void>;
}
