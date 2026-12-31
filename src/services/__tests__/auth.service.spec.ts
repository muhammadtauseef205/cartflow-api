import { beforeEach, describe, expect, it } from "vitest";
import { REFRESH_GRACE_WINDOW_MS } from "../../lib/tokens.js";
import type {
  IAuthRepository,
  RefreshTokenRecord,
  RotateRefreshTokenInput,
  RotateRefreshTokenResult,
  UserRecord,
} from "../../repositories/auth.repository.js";
import { AuthService } from "../auth.service.js";

function createInMemoryAuthRepo(getNow: () => Date): IAuthRepository {
  const users: UserRecord[] = [];
  const tokens: Array<{
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedById: string | null;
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
        createdAt: getNow(),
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
        replacedById: null,
      });
    },
    async findRefreshToken(tokenHash): Promise<RefreshTokenRecord | null> {
      const row = tokens.find((t) => t.tokenHash === tokenHash);
      if (!row) return null;
      const user = users.find((u) => u.id === row.userId)!;
      return { ...row, user };
    },
    async findRefreshTokenById(id): Promise<RefreshTokenRecord | null> {
      const row = tokens.find((t) => t.id === id);
      if (!row) return null;
      const user = users.find((u) => u.id === row.userId)!;
      return { ...row, user };
    },
    async rotateRefreshToken(
      data: RotateRefreshTokenInput,
    ): Promise<RotateRefreshTokenResult> {
      const current = tokens.find((t) => t.id === data.tokenId);
      if (!current || current.revokedAt !== null) {
        return { rotated: false };
      }

      current.revokedAt = data.now;
      const nextId = `rt_${tokens.length + 1}`;
      tokens.push({
        id: nextId,
        tokenHash: data.nextTokenHash,
        userId: data.userId,
        expiresAt: data.nextExpiresAt,
        revokedAt: null,
        replacedById: null,
      });
      current.replacedById = nextId;
      return { rotated: true, nextTokenId: nextId };
    },
    async revokeRefreshToken(id) {
      const row = tokens.find((t) => t.id === id);
      if (row) {
        row.revokedAt = getNow();
        row.replacedById = null;
      }
    },
    async revokeAllUserRefreshTokens(userId) {
      const now = getNow();
      for (const t of tokens) {
        if (t.userId === userId) {
          t.revokedAt = now;
          t.replacedById = null;
        }
      }
    },
  };
}

describe("AuthService (JWT + Atomic Refresh Token Rotation & Grace Window)", () => {
  let currentTimeMs: number;
  let service: AuthService;

  beforeEach(() => {
    currentTimeMs = Date.now();
    const getNow = () => new Date(currentTimeMs);
    service = new AuthService(createInMemoryAuthRepo(getNow), getNow);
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

  it("allows two sequential refreshes with the same token within the 10-second grace window without logging out", async () => {
    const first = await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    // Tab 1 rotates T1 -> T2
    const rotated = await service.refresh(first.refreshToken);
    expect(rotated.refreshToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(first.refreshToken);

    // Tab 2 still sends T1 4 seconds later -> served from grace window (no new cookie overwrite)
    currentTimeMs += 4_000;
    const grace = await service.refresh(first.refreshToken);
    expect(grace.accessToken.length).toBeGreaterThan(20);
    expect(grace.refreshToken).toBeNull();

    // T2 remains completely valid afterwards
    const next = await service.refresh(rotated.refreshToken!);
    expect(next.refreshToken).toBeTruthy();
    expect(next.refreshToken).not.toBe(rotated.refreshToken);
  });

  it("handles two concurrent refreshes atomically without logging the user out", async () => {
    const first = await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    const [resA, resB] = await Promise.all([
      service.refresh(first.refreshToken),
      service.refresh(first.refreshToken),
    ]);

    const issuedTokens = [resA.refreshToken, resB.refreshToken].filter(Boolean);
    expect(issuedTokens).toHaveLength(1);
    expect(resA.accessToken.length).toBeGreaterThan(20);
    expect(resB.accessToken.length).toBeGreaterThan(20);

    // The single newly-issued replacement token works normally
    const followUp = await service.refresh(issuedTokens[0]!);
    expect(followUp.refreshToken).toBeTruthy();
  });

  it("detects token reuse after the 10-second grace window and revokes all user sessions", async () => {
    const first = await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    const rotated = await service.refresh(first.refreshToken);
    expect(rotated.refreshToken).toBeTruthy();

    // Advance past the 10-second grace window
    currentTimeMs += REFRESH_GRACE_WINDOW_MS + 1_000;

    // Replaying T1 after 10s triggers reuse detection & wipes all tokens
    await expect(service.refresh(first.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: "TOKEN_REUSE_DETECTED",
    });

    // The newer T2 token is also revoked
    await expect(service.refresh(rotated.refreshToken!)).rejects.toMatchObject({
      statusCode: 401,
      code: "SESSION_REVOKED",
    });
  });

  it("ends the whole session on logout, including tokens inside the 10-second grace window", async () => {
    const first = await service.register({
      name: "Alex",
      email: "alex@example.com",
      password: "Password1!",
    });

    const rotated = await service.refresh(first.refreshToken);
    expect(rotated.refreshToken).toBeTruthy();

    // Logout within the 10s window using T2
    currentTimeMs += 2_000;
    await service.logout(rotated.refreshToken!);

    // Neither T2 nor grace-window T1 can refresh anymore
    await expect(service.refresh(rotated.refreshToken!)).rejects.toMatchObject({
      statusCode: 401,
      code: "SESSION_REVOKED",
    });
    await expect(service.refresh(first.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: "SESSION_REVOKED",
    });
  });
});
