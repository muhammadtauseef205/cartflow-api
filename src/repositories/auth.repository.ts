import { UserRole } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: "CUSTOMER" | "ADMIN";
  createdAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  user: UserRecord;
}

export interface RotateRefreshTokenInput {
  tokenId: string;
  userId: string;
  nextTokenHash: string;
  nextExpiresAt: Date;
  now: Date;
}

export type RotateRefreshTokenResult =
  | { rotated: true; nextTokenId: string }
  | { rotated: false };

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(data: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<UserRecord>;
  createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  findRefreshTokenById(id: string): Promise<RefreshTokenRecord | null>;
  rotateRefreshToken(
    data: RotateRefreshTokenInput,
  ): Promise<RotateRefreshTokenResult>;
  revokeRefreshToken(id: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string): Promise<void>;
}

export class PrismaAuthRepository implements IAuthRepository {
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async createUser(data: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<UserRecord> {
    return prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: UserRole.CUSTOMER,
      },
    });
  }

  async createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await prisma.refreshToken.create({ data });
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  }

  async findRefreshTokenById(id: string): Promise<RefreshTokenRecord | null> {
    return prisma.refreshToken.findUnique({
      where: { id },
      include: { user: true },
    });
  }

  async rotateRefreshToken(
    data: RotateRefreshTokenInput,
  ): Promise<RotateRefreshTokenResult> {
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: data.tokenId, revokedAt: null },
        data: { revokedAt: data.now },
      });

      if (claimed.count === 0) {
        return { rotated: false };
      }

      const next = await tx.refreshToken.create({
        data: {
          userId: data.userId,
          tokenHash: data.nextTokenHash,
          expiresAt: data.nextExpiresAt,
        },
      });

      await tx.refreshToken.update({
        where: { id: data.tokenId },
        data: { replacedById: next.id },
      });

      return { rotated: true, nextTokenId: next.id };
    });
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await prisma.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date(), replacedById: null },
    });
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await prisma.refreshToken.updateMany({
      where: { userId },
      data: { revokedAt: new Date(), replacedById: null },
    });
  }
}

export const authRepository: IAuthRepository = new PrismaAuthRepository();
