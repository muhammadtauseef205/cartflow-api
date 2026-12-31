import { Router } from "express";
import {
  getHealth,
  triggerAsyncErrorDemo,
} from "../controllers/health.controller.js";

export const healthRouter = Router();

healthRouter.get("/", getHealth);
healthRouter.get("/async-error-demo", triggerAsyncErrorDemo);
