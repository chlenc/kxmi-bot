import TelegramBot from 'node-telegram-bot-api';
import { config } from '../config';

/**
 * Render the welcome message with stats and leaderboard
 */
export function renderWelcomeMessage(
  user: any,
  globalTotal: bigint,
  leaderboard: Array<{ username: string | null; clicks: bigint }>,
  isActive: boolean
): { text: string; keyboard: TelegramBot.InlineKeyboardMarkup } {
  const username = user.username 
    ? user.username.charAt(0).toUpperCase() + user.username.slice(1).toLowerCase()
    : 'Anonymous';
  const userClicks = user.clicks.toString();
  const totalClicks = globalTotal.toString();

  // Render leaderboard
  let leaderboardText = '';
  if (leaderboard.length === 0) {
    leaderboardText = '_No one has clicked yet. Be the first!_';
  } else {
    leaderboardText = leaderboard
      .map((entry, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
        const name = entry.username 
          ? entry.username.charAt(0).toUpperCase() + entry.username.slice(1).toLowerCase()
          : 'Anonymous';
        const clicks = entry.clicks.toString();
        return `${medal} *${name}*: ${clicks}`;
      })
      .join('\n');
  }

  const text = `
👋 *Welcome, ${username}!*

🎯 *Your Clicks:* ${userClicks}
🌍 *Global Total:* ${totalClicks}

📊 *Top 20 Clickers:*
${leaderboardText}

${isActive ? '🟢 _Active_' : '⚪ _Paused_'}
`.trim();

  // Build keyboard
  const keyboard: TelegramBot.InlineKeyboardButton[][] = [];

  if (isActive) {
    // Active state: Play Game and Change Name
    keyboard.push([
      {
        text: '🎮 Play Game',
        web_app: { url: `${config.telegram.webAppUrl}/game` },
      },
    ]);
    keyboard.push([{ text: '📝 Change Name', callback_data: 'change_name' }]);
  } else {
    // Inactive state: Refresh, Play Game, and Change Name
    keyboard.push([{ text: '🔄 Refresh / Reactivate', callback_data: 'refresh' }]);
    keyboard.push([
      {
        text: '🎮 Play Game',
        web_app: { url: `${config.telegram.webAppUrl}/game` },
      },
    ]);
    keyboard.push([{ text: '📝 Change Name', callback_data: 'change_name' }]);
  }

  return {
    text,
    keyboard: { inline_keyboard: keyboard },
  };
}

