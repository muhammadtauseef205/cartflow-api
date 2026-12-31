import type { Request, Response } from "express";
import { prisma } from "../lib/prisma.js";

export async function getHealth(req: Request, res: Response) {
  let database: "connected" | "disconnected" = "disconnected";
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = "connected";
  } catch {
    database = "disconnected";
  }

  const statusCode = database === "connected" ? 200 : 503;

  res.status(statusCode).json({
    success: database === "connected",
    requestId: req.requestId,
    data: {
      service: "cartflow-api",
      status: database === "connected" ? "ok" : "degraded",
      database,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
    },
  });
}

export async function triggerAsyncErrorDemo(_req: Request, _res: Response) {
  await Promise.resolve();
  throw new Error("Simulated unexpected async failure");
}
