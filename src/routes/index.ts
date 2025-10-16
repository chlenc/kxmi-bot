import express from "express";
import path from "path";

const router = express.Router();

/**
 * Serve the Mini App game page
 */
router.get("/game", (req, res) => {
  res.sendFile(path.join(__dirname, "../../public/game.html"));
});

export default router;
