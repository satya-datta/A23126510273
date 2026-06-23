import { Log } from "./logger.js";

function requestLogger(req, res, next) {
  Log("backend", "info", "middleware", `Incoming ${req.method} ${req.originalUrl}`).catch(() => {});
  next();
}

export { requestLogger };
