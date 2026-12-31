import { beforeEach, describe, expect, it } from "vitest";
import type {
  IAuthRepository,
  RefreshTokenRecord,
  UserRecord,
} from "../../repositories/auth.repository.js";
import { AuthService } from "../auth.service.js";

function createInMemoryAuthRepo(): IAuthRepository {
  const users: UserRecord[] = [];
  const tokens: Array<{
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    revokedAt: Date | null;
  }> = [];

  return {
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findUserById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async createUser(data) {
      const user: UserRecord = {
        id: `usr_${users.length + 1}`,
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: "CUSTOMER",
        createdAt: new Date(),
      };
      users.push(user);
      return user;
    },
    async createRefreshToken(data) {
      tokens.push({
        id: `rt_${tokens.length + 1}`,
        tokenHash: data.tokenHash,
        userId: data.userId,
        expiresAt: data.expiresAt,
        revokedAt: null,
      });
    },
    async findRefreshToken(tokenHash): Promise<RefreshTokenRecord | null> {
      const row = tokens.find((t) => t.tokenHash === tokenHash);
      if (!row) return null;
      const user = users.find((u) => u.id === row.userId)!;
      return { ...row, user };
    },
    async revokeRefreshToken(id) {
      const row = tokens.find((t) => t.id === id);
      if (row) row.revokedAt = new Date();
    },
    async revokeRefreshTokenByHash(tokenHash) {
      for (const t of tokens) {
        if (t.tokenHash === tokenHash && !t.revokedAt) t.revokedAt = new Date();
      }
    },
    async revokeAllUserRefreshTokens(userId) {
      for (const t of tokens) {
        if (t.userId === userId && !t.revokedAt) t.revokedAt = new Date();
      }
    },
  };
}

describe("AuthService (JWT + Refresh Token Rotation)", () => {
  let service: AuthService;

  beforeEach(() => {
    service = new AuthService(createInMemoryAuthRepo());
  });

  it("registers user with hashed password, returns access & refresh tokens, and prevents duplicate email", async () => {
    const session = await service.register({
      name: "Tauseef",
      email: "tauseef@example.com",
      password: "Password1!",
    });

    expect(session.user.role).toBe("CUSTOMER");
    expect(session.accessToken.length).toBeGreaterThan(20);
    expect(session.refreshToken.length).toBeGreaterThan(40);

    await expect(
      service.register({
        name: "Duplicate",
        email: "tauseef@example.com",
        password: "Password1!",
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: "EMAIL_ALREADY_REGISTERED" });
  });

  it("rotates refresh token and detects stolen token reuse", async () => {
    const first = await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    // Legitimate rotation -> issues new refresh token & revokes old one
    const rotated = await service.refresh(first.refreshToken);
    expect(rotated.refreshToken).not.toBe(first.refreshToken);

    // Replaying the already-used token triggers reuse detection & revokes ALL sessions
    await expect(service.refresh(first.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: "TOKEN_REUSE_DETECTED",
    });

    // Even the newer rotated token is now revoked for safety
    await expect(service.refresh(rotated.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: "TOKEN_REUSE_DETECTED",
    });
  });

  it("rejects wrong password with generic 401 error", async () => {
    await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    await expect(
      service.login({ email: "alex@example.com", password: "WrongPassword1!" }),
    ).rejects.toMatchObject({ statusCode: 401, code: "INVALID_CREDENTIALS" });
  });
});
