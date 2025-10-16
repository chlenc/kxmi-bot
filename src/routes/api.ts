import express from "express";
import { validate } from "@telegram-apps/init-data-node";
import { config } from "../config";
import { userService } from "../services/userService";

const router = express.Router();

/**
 * Validate Telegram Web App init data
 */
function validateTelegramWebAppData(initData: string): any {
  try {
    validate(initData, config.telegram.botToken, {
      expiresIn: 3600, // 1 hour
    });

    // Parse init data
    const params = new URLSearchParams(initData);
    const userParam = params.get("user");

    if (userParam) {
      return JSON.parse(userParam);
    }

    return null;
  } catch (error) {
    console.error("Invalid Telegram Web App data:", error);
    return null;
  }
}

/**
 * POST /api/clicks
 * Submit batch of clicks from Mini App
 */
router.post("/clicks", async (req, res) => {
  try {
    const { initData, clicks } = req.body;

    if (!initData || !clicks) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Validate Telegram data
    const user = validateTelegramWebAppData(initData);

    if (!user) {
      return res.status(401).json({ error: "Invalid Telegram data" });
    }

    const telegramId = BigInt(user.id);

    // Increment clicks in database
    await userService.incrementClicks(telegramId, clicks);

    // Touch user session
    await userService.touchUser(telegramId);

    res.json({ success: true });
  } catch (error) {
    console.error("Error processing clicks:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /api/stats
 * Get user stats
 */
router.get("/stats", async (req, res) => {
  try {
    const initData = req.query.initData as string;

    if (!initData) {
      return res.status(400).json({ error: "Missing initData" });
    }

    const user = validateTelegramWebAppData(initData);

    if (!user) {
      return res.status(401).json({ error: "Invalid Telegram data" });
    }

    const telegramId = BigInt(user.id);

    // Get user from database
    const dbUser = await userService.getOrCreateUser(
      telegramId,
      BigInt(user.id)
    );

    res.json({
      clicks: dbUser.clicks.toString(),
      username: dbUser.username,
    });
  } catch (error) {
    console.error("Error getting stats:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
