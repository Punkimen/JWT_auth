//#region src/ports/token.repository.d.ts
interface StoredRefreshToken {
  userId: string;
  expiresAt: Date;
}
interface ITokenRepository {
  saveRefreshToken(userId: string, token: string, expiresAt: Date): Promise<void>;
  findRefreshToken(token: string): Promise<StoredRefreshToken | null>;
  deleteRefreshToken(token: string): Promise<void>;
  deleteAllUserTokens(userId: string): Promise<void>;
}
//#endregion
//#region src/types/token.types.d.ts
interface TokenPayload {
  userId: string;
  [key: string]: unknown;
}
interface TokenPair {
  accessToken: string;
  refreshToken: string;
}
interface TokenControllerConfig {
  secret: string;
  accessTokenExpiry: string;
  refreshTokenExpiry: string;
}
//#endregion
//#region src/tokenController.d.ts
declare class TokenController {
  private readonly repo;
  private readonly secret;
  private readonly accessTokenExpiry;
  private readonly refreshTokenExpiry;
  constructor(repo: ITokenRepository, config: TokenControllerConfig);
  createAccessToken(payload: TokenPayload): Promise<string>;
  createRefreshToken(userId: string): Promise<string>;
  updateToken(type: 'access', refreshToken: string): Promise<string>;
  updateToken(type: 'refresh', refreshToken: string): Promise<TokenPair>;
  revokeRefreshToken(token: string): Promise<void>;
  verifyAccess(accessToken: string): Promise<TokenPayload>;
  setExpireTime(duration: string): Date;
}
//#endregion
//#region src/ports/user.repository.d.ts
interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
}
interface IUserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
}
interface IPasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}
//#endregion
//#region src/authController.d.ts
declare class AuthController {
  private readonly tokenController;
  private readonly userRepo;
  private readonly hasher;
  constructor(tokenController: TokenController, userRepo: IUserRepository, hasher: IPasswordHasher);
  login(email: string, password: string): Promise<TokenPair>;
  logout(refreshToken: string): Promise<void>;
  refresh(refreshToken: string): Promise<TokenPair>;
  verifyAccess(accessToken: string): Promise<TokenPayload>;
}
//#endregion
export { AuthController, type IPasswordHasher, type ITokenRepository, type IUserRepository, type StoredRefreshToken, type StoredUser, TokenController, type TokenControllerConfig, type TokenPair, type TokenPayload };
//# sourceMappingURL=index.d.mts.map