Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
let jose = require("jose");
//#region src/tokenController.ts
const DURATION_MS = {
	s: 1e3,
	m: 6e4,
	h: 36e5,
	d: 864e5
};
var TokenController = class {
	constructor(repo, config) {
		this.repo = repo;
		this.secret = new TextEncoder().encode(config.secret);
		this.accessTokenExpiry = config.accessTokenExpiry;
		this.refreshTokenExpiry = config.refreshTokenExpiry;
	}
	async createAccessToken(payload) {
		return new jose.SignJWT({ ...payload }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(this.accessTokenExpiry).sign(this.secret);
	}
	async createRefreshToken(userId) {
		const expiresAt = this.setExpireTime(this.refreshTokenExpiry);
		const token = await new jose.SignJWT({ userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(this.refreshTokenExpiry).sign(this.secret);
		await this.repo.saveRefreshToken(userId, token, expiresAt);
		return token;
	}
	async updateToken(type, refreshToken) {
		const { payload } = await (0, jose.jwtVerify)(refreshToken, this.secret);
		const stored = await this.repo.findRefreshToken(refreshToken);
		if (!stored) throw new Error("Refresh token not found or revoked");
		if (stored.expiresAt < /* @__PURE__ */ new Date()) throw new Error("Refresh token expired");
		const userId = payload["userId"];
		if (type === "access") return this.createAccessToken({ userId });
		await this.repo.deleteRefreshToken(refreshToken);
		const [accessToken, newRefreshToken] = await Promise.all([this.createAccessToken({ userId }), this.createRefreshToken(userId)]);
		return {
			accessToken,
			refreshToken: newRefreshToken
		};
	}
	async revokeRefreshToken(token) {
		await this.repo.deleteRefreshToken(token);
	}
	async verifyAccess(accessToken) {
		const { payload } = await (0, jose.jwtVerify)(accessToken, this.secret);
		return payload;
	}
	setExpireTime(duration) {
		const match = duration.match(/^(\d+)([smhd])$/);
		if (!match) throw new Error(`Invalid duration format: "${duration}". Use e.g. "15m", "7d"`);
		const ms = parseInt(match[1]) * DURATION_MS[match[2]];
		return new Date(Date.now() + ms);
	}
};
//#endregion
//#region src/authController.ts
var AuthController = class {
	constructor(tokenController, userRepo, hasher) {
		this.tokenController = tokenController;
		this.userRepo = userRepo;
		this.hasher = hasher;
	}
	async login(email, password) {
		const user = await this.userRepo.findByEmail(email);
		if (!user) throw new Error("Invalid credentials");
		if (!await this.hasher.verify(password, user.passwordHash)) throw new Error("Invalid credentials");
		const [accessToken, refreshToken] = await Promise.all([this.tokenController.createAccessToken({ userId: user.id }), this.tokenController.createRefreshToken(user.id)]);
		return {
			accessToken,
			refreshToken
		};
	}
	async logout(refreshToken) {
		await this.tokenController.revokeRefreshToken(refreshToken);
	}
	async refresh(refreshToken) {
		return this.tokenController.updateToken("refresh", refreshToken);
	}
	async verifyAccess(accessToken) {
		return this.tokenController.verifyAccess(accessToken);
	}
};
//#endregion
exports.AuthController = AuthController;
exports.TokenController = TokenController;

//# sourceMappingURL=index.cjs.map