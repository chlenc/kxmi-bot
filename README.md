# Telegram Clicker Bot

A scalable Telegram bot implementing a clicker game with real-time leaderboards and auto-updating messages. Built for the Telegram Technical Test.

## 🎯 Features

- **Clicker Game**: Tap-to-click game in Telegram Mini App
- **Real-time Updates**: Welcome messages auto-update with stats and leaderboard
- **Session Management**: 5-minute active sessions with automatic cleanup
- **Rate Limiting**: Token bucket + per-chat throttling to respect Telegram API limits
- **Graceful Degradation**: Performance adjusts based on active user count
- **Scalable Architecture**: Designed to handle 100k+ total users, 5k+ concurrent

## 🏗️ Architecture

### Core Components

1. **Session Manager** (`src/services/sessionManager.ts`)
   - Manages active user sessions (5-minute windows)
   - Auto-updates messages for active users
   - Implements dirty flag optimization
   - Handles session cleanup and deactivation

2. **Rate Limiter** (`src/services/rateLimiter.ts`)
   - Global token bucket (30 msg/sec)
   - Per-chat throttling (2-10s intervals)
   - Dynamic adjustment based on load

3. **User Service** (`src/services/userService.ts`)
   - User CRUD operations
   - Click counting and batching
   - Leaderboard queries
   - Change detection via hashing

4. **Bot** (`src/bot/index.ts`)
   - Command handlers (/start, /changename)
   - Callback query handling
   - Web App data processing
   - Username management

5. **Mini App** (`public/game.html`)
   - Click button with animations
   - Batch click submission (every 2s)
   - Visual feedback and particle effects
   - Telegram Web App integration

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- Docker & Docker Compose
- Telegram Bot Token (from [@BotFather](https://t.me/botfather))

### Installation

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd kxmi-bot
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` and set:
   - `TELEGRAM_BOT_TOKEN`: Your bot token from BotFather
   - `WEB_APP_URL`: Your public domain (e.g., `https://example.com`)

3. **Start with Docker Compose**
   ```bash
   docker-compose up -d
   ```

   This will:
   - Start PostgreSQL database
   - Run Prisma migrations
   - Build and start the bot

4. **View logs**
   ```bash
   docker-compose logs -f app
   ```

### Development Setup

1. **Install dependencies**
   ```bash
   pnpm install
   ```

2. **Setup local database**
   ```bash
   # Start PostgreSQL
   docker-compose up -d postgres
   
   # Run migrations
   pnpm prisma:migrate
   ```

3. **Start development server**
   ```bash
   pnpm dev
   ```

## 📋 Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `TELEGRAM_BOT_TOKEN` | Bot token from BotFather | `123456:ABC-DEF...` |
| `WEB_APP_URL` | Public URL for Mini App | `https://example.com` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/db` |
| `PORT` | HTTP server port | `3000` |
| `HOST` | HTTP server host | `0.0.0.0` |
| `NODE_ENV` | Environment | `production` or `development` |

## 🎮 How to Use

1. **Start the bot**: Send `/start` to your bot
2. **Set username**: Enter a unique username (3-20 characters)
3. **View stats**: See your clicks, global total, and leaderboard
4. **Play game**: Tap "🎮 Play Game" to open Mini App
5. **Click away**: Tap the button to increase your score
6. **Change name**: Use `/changename` or tap "📝 Change Name"

### Session Behavior

- **Active Session** (5 minutes):
  - Messages auto-update in real-time
  - Refreshes on any interaction (click, command, button)
  - Shows "🟢 Auto-updating..."

- **Inactive Session**:
  - No auto-updates
  - Shows "⚪ Session paused"
  - Tap "🔄 Refresh / Reactivate" to resume

## 🔧 Technical Details

### Session Management

- **Activation**: Any user action extends `activeUntil` by 5 minutes
- **Update Loop**: Runs every 1 second, processes dirty users
- **Cleanup Loop**: Runs every 30 seconds, deactivates expired sessions
- **Dirty Flag**: Marks users needing updates (click, name change, leaderboard change)

### Rate Limiting Strategy

1. **Global Rate Limiter**
   - Token bucket: 30 tokens, refills at 30/sec
   - Prevents exceeding Telegram's global limits

2. **Per-Chat Throttler**
   - Minimum 2s between updates per chat
   - Scales to 10s under heavy load (5k+ users)
   - Prevents spam to individual chats

3. **Graceful Degradation**
   - < 1k active: 2s intervals
   - 1k-3k active: 3s intervals
   - 3k-5k active: 4s intervals
   - 5k+ active: 10s intervals

### Change Detection

Messages only update when values change:
- User's click count
- Global total clicks
- Leaderboard composition (detected via MD5 hash)

Cached values stored per user to avoid unnecessary API calls.

## 📊 Database Schema

```prisma
model User {
  id         Int       @id @default(autoincrement())
  telegramId BigInt    @unique
  chatId     BigInt
  username   String?   @unique
  clicks     BigInt    @default(0)
  messageId  Int?
  lastSeen   DateTime?
  activeUntil DateTime?
  isDirty    Boolean   @default(false)
  lastRenderedClicks BigInt?
  lastRenderedGlobalTotal BigInt?
  lastRenderedLeaderboardHash String?
  createdAt  DateTime  @default(now())
  updatedAt  DateTime  @updatedAt
}
```

## 🧪 Testing

### Manual Testing

1. Create multiple users with different devices/accounts
2. Click at different rates in the Mini App
3. Verify leaderboard updates correctly
4. Test session expiration (wait 5+ minutes)
5. Verify refresh button reactivates session

### Load Testing

Use a load testing tool to simulate:
- 5k concurrent active sessions
- Various click rates
- Username changes
- Session expirations

## 📈 Scaling Considerations

### Current Implementation

- Single-instance bot with PostgreSQL
- Handles 5k active users comfortably
- Graceful degradation under load

### Future Enhancements

- **Horizontal Scaling**: Use Redis for session state
- **Queue System**: Bull/BullMQ for message processing
- **Caching**: Redis for leaderboard and stats
- **Sharding**: Multiple bot instances with load balancer
- **CDN**: Serve Mini App from CDN

## 🛠️ Development

### Project Structure

```
├── src/
│   ├── bot/              # Telegram bot logic
│   ├── services/         # Core services
│   │   ├── sessionManager.ts
│   │   ├── userService.ts
│   │   ├── rateLimiter.ts
│   │   └── messageRenderer.ts
│   ├── api/              # REST API for Mini App
│   ├── routes/           # Web routes
│   ├── db/               # Database connection
│   ├── config/           # Configuration
│   └── server.ts         # Main entry point
├── prisma/
│   └── schema.prisma     # Database schema
├── public/
│   └── game.html         # Mini App interface
└── docker-compose.yml    # Docker setup
```

### Commands

```bash
# Development
pnpm dev                  # Start with hot reload
pnpm build                # Build TypeScript
pnpm start                # Start production server

# Database
pnpm prisma:generate      # Generate Prisma Client
pnpm prisma:migrate       # Run migrations
pnpm prisma:studio        # Open Prisma Studio

# Code Quality
pnpm lint                 # Check formatting
```

## 📝 License

ISC

## 👤 Author

Created for Telegram Technical Test
