import type { TokenController } from './tokenController.js';
import type { IUserRepository, IPasswordHasher } from './ports/user.repository.js';
import type { TokenPayload, TokenPair } from './types/token.types.js';

export class AuthController {
  constructor(
    private readonly tokenController: TokenController,
    private readonly userRepo: IUserRepository,
    private readonly hasher: IPasswordHasher,
  ) {}

  async login(email: string, password: string): Promise<TokenPair> {
    const user = await this.userRepo.findByEmail(email);
    if (!user) throw new Error('Invalid credentials');

    const valid = await this.hasher.verify(password, user.passwordHash);
    if (!valid) throw new Error('Invalid credentials');

    const [accessToken, refreshToken] = await Promise.all([
      this.tokenController.createAccessToken({ userId: user.id }),
      this.tokenController.createRefreshToken(user.id),
    ]);

    return { accessToken, refreshToken };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokenController.revokeRefreshToken(refreshToken);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokenController.updateToken('refresh', refreshToken);
  }

  async verifyAccess(accessToken: string): Promise<TokenPayload> {
    return this.tokenController.verifyAccess(accessToken);
  }
}
