export interface TokenPayload {
  userId: string;
  [key: string]: unknown;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface TokenControllerConfig {
  secret: string;
  accessTokenExpiry: string;  // e.g. "15m"
  refreshTokenExpiry: string; // e.g. "7d"
}
