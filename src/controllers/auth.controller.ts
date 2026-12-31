import type { Request, Response } from "express";
import {
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
} from "../lib/tokens.js";
import type { LoginInput, RegisterInput } from "../schemas/auth.schema.js";
import { authService } from "../services/auth.service.js";

export async function register(req: Request, res: Response) {
  const input = req.body as RegisterInput;
  const session = await authService.register(input);

  setRefreshCookie(res, session.refreshToken);

  res.status(201).json({
    success: true,
    requestId: req.requestId,
    data: {
      user: session.user,
      accessToken: session.accessToken,
    },
  });
}

export async function login(req: Request, res: Response) {
  const input = req.body as LoginInput;
  const session = await authService.login(input);

  setRefreshCookie(res, session.refreshToken);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: {
      user: session.user,
      accessToken: session.accessToken,
    },
  });
}

export async function refresh(req: Request, res: Response) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  const session = await authService.refresh(rawToken);

  if (session.refreshToken) {
    setRefreshCookie(res, session.refreshToken);
  }

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: {
      user: session.user,
      accessToken: session.accessToken,
    },
  });
}

export async function logout(req: Request, res: Response) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  await authService.logout(rawToken);
  clearRefreshCookie(res);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: { loggedOut: true },
  });
}

export async function getMe(req: Request, res: Response) {
  const user = await authService.getProfile(req.user!.sub);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: { user },
  });
}
