import express from "express";
import cors from "cors";
import path from "path";
import { config } from "./config";
import { connectDatabase, disconnectDatabase } from "./db";
import { Bot } from "./bot";
import apiRoutes from "./routes/api";
import webRoutes from "./routes/web";

async function main() {
  console.log("🚀 Starting Telegram Clicker Bot...\n");

  // Connect to database
  await connectDatabase();

  // Create Express app
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Serve static files
  app.use(express.static(path.join(__dirname, "../public")));

  // Routes
  app.use("/api", apiRoutes);
  app.use("/", webRoutes);

  // Health check
  app.get("/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Start Express server
  const server = app.listen(config.server.port, config.server.host, () => {
    console.log(
      `✅ Express server listening on ${config.server.host}:${config.server.port}`
    );
  });

  // Start Telegram bot
  const bot = new Bot();
  await bot.start();

  // Graceful shutdown
  const shutdown = async () => {
    console.log("\n🛑 Shutting down gracefully...");

    // Stop bot
    await bot.stop();

    // Close server
    server.close(() => {
      console.log("Express server closed");
    });

    // Disconnect database
    await disconnectDatabase();

    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  console.log("\n✅ All systems operational!\n");
  console.log("Bot is ready to receive messages.");
  console.log(`Web App URL: ${config.telegram.webAppUrl}/game\n`);
}

main().catch((error) => {
  console.error("❌ Fatal error:", error);
  process.exit(1);
});
