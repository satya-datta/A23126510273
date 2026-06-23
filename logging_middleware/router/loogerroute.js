import express from "express";
import { Log } from "../logger.js";

const router = express.Router();

function requestLogger(req, res, next) {
  Log("backend", "info", "middleware", `Incoming ${req.method} ${req.originalUrl}`).catch(() => {});
  next();
}

router.use(requestLogger);

router.post("/log", async (req, res) => {
  const { source = "backend", level = "info", category = "route", message = "" } = req.body || {};
  try {
    await Log(source, level, category, message);
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: "Unable to log message" });
  }
});

export default router;
