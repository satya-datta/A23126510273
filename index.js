import express from "express";
import { runScheduler } from "./vehicle_maintenance/index.js";
import { Log } from "./logging_middleware/logger.js";

const app = express();
const router = express.Router();

function requestLogger(req, res, next) {
  Log(
    "backend",
    "info",
    "middleware",
    `Incoming ${req.method} ${req.originalUrl}`,
  ).catch(() => {});
  next();
}

router.use(requestLogger);

router.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

router.post("/log", async (req, res) => {
  const {
    source = "backend",
    level = "info",
    category = "route",
    message = "",
  } = req.body || {};
  try {
    await Log(source, level, category, message);
    res.status(200).json({ success: true });
  } catch (error) {
    console.error("Log endpoint failure:", error);
    res.status(500).json({
      success: false,
      error: error?.message || "Unable to log message",
    });
  }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(router);

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

// call scheduler at startup (place after server is created / listening)
(async function startScheduler() {
  try {
    const result = await runScheduler();
    await Log(
      "backend",
      "info",
      "service",
      `runScheduler completed: processed ${Object.keys(result || {}).length} depot(s)`,
    );
  } catch (err) {
    await Log(
      "backend",
      "error",
      "service",
      `runScheduler startup error: ${String(err)}`,
    );
  }
})();
