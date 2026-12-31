import bcrypt from "bcryptjs";
import { AppError } from "../errors/AppError.js";
import {
  generateRefreshToken,
  hashToken,
  signAccessToken,
} from "../lib/tokens.js";
import {
  authRepository,
  type IAuthRepository,
  type UserRecord,
} from "../repositories/auth.repository.js";
import type { LoginInput, RegisterInput } from "../schemas/auth.schema.js";

const BCRYPT_ROUNDS = 12;

function toPublicUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  constructor(private readonly repo: IAuthRepository) {}

  private async issueSession(user: UserRecord) {
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    const refresh = generateRefreshToken();

    await this.repo.createRefreshToken({
      userId: user.id,
      tokenHash: refresh.hash,
      expiresAt: refresh.expiresAt,
    });

    return {
      user: toPublicUser(user),
      accessToken,
      refreshToken: refresh.raw,
    };
  }

  async register(input: RegisterInput) {
    const existing = await this.repo.findUserByEmail(input.email);
    if (existing) {
      throw AppError.conflict(
        "An account with this email already exists",
        "EMAIL_ALREADY_REGISTERED",
      );
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await this.repo.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
    });

    return this.issueSession(user);
  }

  async login(input: LoginInput) {
    const user = await this.repo.findUserByEmail(input.email);
    if (!user) {
      throw AppError.unauthorized(
        "Invalid email or password",
        "INVALID_CREDENTIALS",
      );
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw AppError.unauthorized(
        "Invalid email or password",
        "INVALID_CREDENTIALS",
      );
    }

    return this.issueSession(user);
  }

  /**
   * Refresh Token Rotation with Reuse Detection:
   * - If a previously-revoked refresh token is presented again, someone may have
   *   stolen the token -> immediately revoke ALL sessions for that user.
   */
  async refresh(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) {
      throw AppError.unauthorized(
        "Missing refresh token cookie",
        "MISSING_REFRESH_TOKEN",
      );
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.repo.findRefreshToken(tokenHash);

    if (!stored) {
      throw AppError.unauthorized(
        "Invalid refresh token",
        "INVALID_REFRESH_TOKEN",
      );
    }

    if (stored.revokedAt !== null) {
      await this.repo.revokeAllUserRefreshTokens(stored.userId);
      throw AppError.unauthorized(
        "Refresh token reuse detected. All sessions revoked — please sign in again.",
        "TOKEN_REUSE_DETECTED",
      );
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      await this.repo.revokeRefreshToken(stored.id);
      throw AppError.unauthorized(
        "Refresh token has expired. Please sign in again.",
        "REFRESH_TOKEN_EXPIRED",
      );
    }

    // Rotate: revoke current token and issue a fresh pair
    await this.repo.revokeRefreshToken(stored.id);
    return this.issueSession(stored.user);
  }

  async logout(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) return;
    await this.repo.revokeRefreshTokenByHash(hashToken(rawRefreshToken));
  }

  async getProfile(userId: string) {
    const user = await this.repo.findUserById(userId);
    if (!user) {
      throw AppError.notFound("User account not found", "USER_NOT_FOUND");
    }
    return toPublicUser(user);
  }
}

export const authService = new AuthService(authRepository);
