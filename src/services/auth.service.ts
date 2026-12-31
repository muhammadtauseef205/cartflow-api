import bcrypt from "bcryptjs";
import { AppError } from "../errors/AppError.js";
import {
  generateRefreshToken,
  hashToken,
  REFRESH_GRACE_WINDOW_MS,
  signAccessToken,
} from "../lib/tokens.js";
import {
  authRepository,
  type IAuthRepository,
  type RefreshTokenRecord,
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
  constructor(
    private readonly repo: IAuthRepository,
    private readonly nowFn: () => Date = () => new Date(),
  ) {}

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

  private async tryServeGraceWindow(
    token: RefreshTokenRecord,
    now: Date,
  ): Promise<{
    user: ReturnType<typeof toPublicUser>;
    accessToken: string;
    refreshToken: null;
  } | null> {
    if (!token.revokedAt || !token.replacedById) {
      return null;
    }

    const elapsedMs = now.getTime() - token.revokedAt.getTime();
    if (elapsedMs < 0 || elapsedMs > REFRESH_GRACE_WINDOW_MS) {
      return null;
    }

    const replacement = await this.repo.findRefreshTokenById(
      token.replacedById,
    );
    if (
      !replacement ||
      replacement.revokedAt !== null ||
      replacement.expiresAt.getTime() <= now.getTime()
    ) {
      return null;
    }

    const accessToken = signAccessToken({
      sub: token.user.id,
      email: token.user.email,
      role: token.user.role,
    });

    return {
      user: toPublicUser(token.user),
      accessToken,
      refreshToken: null,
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
   * Atomic Refresh Token Rotation with a 10-second multi-tab grace window:
   * - Concurrent or rapid duplicate refreshes within 10s of rotation receive a
   *   fresh access token without overwriting the newer cookie or logging the user out.
   * - Reusing a rotated token after 10s triggers reuse detection and revokes all sessions.
   * - Logout clears `replacedById` and revokes all tokens, ending the session immediately.
   */
  async refresh(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) {
      throw AppError.unauthorized(
        "Missing refresh token cookie",
        "MISSING_REFRESH_TOKEN",
      );
    }

    const now = this.nowFn();
    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.repo.findRefreshToken(tokenHash);

    if (!stored) {
      throw AppError.unauthorized(
        "Invalid refresh token",
        "INVALID_REFRESH_TOKEN",
      );
    }

    if (stored.revokedAt !== null) {
      const graceSession = await this.tryServeGraceWindow(stored, now);
      if (graceSession) {
        return graceSession;
      }

      await this.repo.revokeAllUserRefreshTokens(stored.userId);
      if (stored.replacedById !== null) {
        throw AppError.unauthorized(
          "Refresh token reuse detected. All sessions revoked — please sign in again.",
          "TOKEN_REUSE_DETECTED",
        );
      }
      throw AppError.unauthorized(
        "Session has been revoked. Please sign in again.",
        "SESSION_REVOKED",
      );
    }

    if (stored.expiresAt.getTime() <= now.getTime()) {
      await this.repo.revokeRefreshToken(stored.id);
      throw AppError.unauthorized(
        "Refresh token has expired. Please sign in again.",
        "REFRESH_TOKEN_EXPIRED",
      );
    }

    const nextRefresh = generateRefreshToken();
    const rotation = await this.repo.rotateRefreshToken({
      tokenId: stored.id,
      userId: stored.userId,
      nextTokenHash: nextRefresh.hash,
      nextExpiresAt: nextRefresh.expiresAt,
      now,
    });

    if (!rotation.rotated) {
      // Another concurrent tab rotated or logged out this token first.
      const latest = await this.repo.findRefreshToken(tokenHash);
      if (latest) {
        const graceSession = await this.tryServeGraceWindow(latest, now);
        if (graceSession) {
          return graceSession;
        }
      }

      await this.repo.revokeAllUserRefreshTokens(stored.userId);
      throw AppError.unauthorized(
        "Session has been revoked. Please sign in again.",
        "SESSION_REVOKED",
      );
    }

    const accessToken = signAccessToken({
      sub: stored.user.id,
      email: stored.user.email,
      role: stored.user.role,
    });

    return {
      user: toPublicUser(stored.user),
      accessToken,
      refreshToken: nextRefresh.raw,
    };
  }

  async logout(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) return;
    const stored = await this.repo.findRefreshToken(hashToken(rawRefreshToken));
    if (!stored) return;
    await this.repo.revokeAllUserRefreshTokens(stored.userId);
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
