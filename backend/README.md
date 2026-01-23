# 🚀 Zephyr Backend

Backend API for Zephyr - A decentralized copy trading platform on Solana.

## 📋 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Prerequisites](#-prerequisites)
- [Installation](#-installation)
- [Configuration](#️-configuration)
- [Running the Application](#-running-the-application)
- [API Documentation](#-api-documentation)
- [Project Structure](#-project-structure)
- [Development](#-development)
- [Testing](#-testing)
- [Deployment](#-deployment)
- [License](#-license)

---

## ✨ Features

### Milestone 1 (Completed)

- ✅ **Wallet Authentication**: Solana wallet signature verification
- ✅ **User Management**: Profile creation and updates
- ✅ **Vault System**: Create and manage copy trading vaults
- ✅ **Blockchain Indexer**: Real-time monitoring of on-chain transactions
- ✅ **Database Integration**: PostgreSQL with Prisma ORM
- ✅ **JWT Authentication**: Secure API access
- ✅ **REST API**: Comprehensive endpoints for all operations

### Coming Soon

- 🔜 **Copy Trading Engine** (Milestone 2)
- 🔜 **WebSocket Support** (Milestone 2)
- 🔜 **Analytics & Leaderboard** (Milestone 3)
- 🔜 **Social Features** (Milestone 3)

---

## 🛠 Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL 14+
- **ORM**: Prisma
- **Blockchain**: Solana (Anchor framework)
- **Authentication**: JWT + Wallet Signature Verification
- **Libraries**:
  - `@solana/web3.js` - Solana blockchain interaction
  - `@coral-xyz/anchor` - Anchor framework client
  - `tweetnacl` - Cryptographic signature verification
  - `jsonwebtoken` - JWT token management

---

## 📦 Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** >= 18.0.0
- **npm** or **yarn**
- **PostgreSQL** >= 14.0
- **Solana CLI** (for smart contract interaction)
- **Git**

---

## 🚀 Installation

### 1. Clone the Repository

```bash
git clone https://github.com/patoski-patoski/zephyr.git
cd zephyr/backend
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up Database

```bash
# Create PostgreSQL database
createdb zephyr_dev

# Or using psql
psql -U postgres
CREATE DATABASE zephyr_dev;
\q
```

### 4. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Edit `.env` with your configuration (see [Configuration](#%EF%B8%8F-configuration) section).

### 5. Run Database Migrations

```bash
npx prisma migrate dev
npx prisma generate
```

---

## ⚙️ Configuration

Create a `.env` file in the backend directory with the following variables:

```.env
# Server Configuration
PORT=3000
NODE_ENV=development

# Database
DATABASE_URL="postgresql://username:password@localhost:5432/zephyr_dev?schema=public"

# JWT Authentication
JWT_SECRET="your-super-secret-jwt-key-change-in-production"

# Solana Configuration
SOLANA_RPC_URL="https://api.devnet.solana.com"
SOLANA_WS_URL="wss://api.devnet.solana.com"
PROGRAM_ID="6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3"

# Optional: Helius RPC (for better performance)
# HELIUS_API_KEY="your-helius-api-key"
# SOLANA_RPC_URL="https://devnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}"
```

### Environment Variables Explained

| Variable | Description | Required | Default |
| ----------- | -------------- | ------------- | ----------- |
| `PORT` | Server port | No | `3000` |
| `NODE_ENV` | Environment (development/production) | No | `development` |
| `DATABASE_URL` | PostgreSQL connection string | Yes | - |
| `JWT_SECRET` | Secret key for JWT signing | Yes | - |
| `SOLANA_RPC_URL` | Solana RPC endpoint | Yes | devnet URL |
| `SOLANA_WS_URL` | Solana WebSocket endpoint | Yes | devnet WS |
| `PROGRAM_ID` | Deployed Zephyr program ID | Yes | - |

---

## 🏃 Running the Application

### Development Mode

```bash
npm run dev
```

The server will start with hot-reload enabled at `http://localhost:3000`.

### Production Mode

```bash
# Build TypeScript
npm run build

# Start production server
npm start
```

### Verify Server is Running

```bash
curl http://localhost:3000/health

# Expected response:
# {"status":"ok","database":"connected","indexer":"running","timestamp":"..."}
```

---

## 📚 API Documentation

### Base URL

```zsh
http://localhost:3000/api-docs
```

### Authentication

Most endpoints require a JWT token. Include it in the `Authorization` header:

```zsh
Authorization: Bearer <your-jwt-token>
```

### Endpoints Overview

| Method | Endpoint | Description | Auth Required |
| -------- | ---------- | ------------- | --------------- |
| `POST` | `/auth/nonce` | Get nonce for signing | No |
| `POST` | `/auth/verify` | Verify signature & get JWT | No |
| `GET` | `/auth/me` | Get current user | Yes |
| `POST` | `/auth/refresh` | Refresh JWT token | Yes |
| `GET` | `/users/:address` | Get user profile | No |
| `PUT` | `/users/:address` | Update user profile | Yes (owner) |
| `GET` | `/users/:address/vaults` | Get user's vaults | No |
| `POST` | `/vaults/initialize` | Prepare vault creation | Yes |
| `POST` | `/vaults/confirm` | Confirm vault creation | Yes |
| `GET` | `/vaults` | List all vaults | No |
| `GET` | `/vaults/:address` | Get vault details | No |
| `GET` | `/vaults/:address/balance` | Get vault balance | No |
| `POST` | `/vaults/:address/sync` | Sync vault from blockchain | No |

For detailed API documentation, see [openapi.yaml](./openapi.yaml) or visit `/api-docs` when running the server.

---

## 📁 Project Structure

```python
backend/
├── prisma/
│   ├── schema.prisma          # Database schema
│   └── migrations/            # Database migrations
├── src/
│   ├── config/                # Configuration files
│   ├── database/
│   │   └── client.ts          # Prisma client instance
│   ├── middleware/
│   │   └── auth.ts            # Authentication middleware
│   ├── routes/
│   │   ├── auth.ts            # Auth endpoints
│   │   ├── users.ts           # User endpoints
│   │   └── vaults.ts          # Vault endpoints
│   ├── services/
│   │   ├── solana.ts          # Solana blockchain service
│   │   ├── vault.ts           # Vault business logic
│   │   └── indexer.ts         # Blockchain indexer
│   ├── utils/
│   │   ├── auth.ts            # Auth utilities
│   │   └── jwt.ts             # JWT utilities
│   └── index.ts               # Application entry point
├── public/
│   └── vault-test.html        # Test UI
├── target/                    # Anchor IDL files (symlinked)
├── .env                       # Environment variables (not committed)
├── .env.example               # Example environment file
├── package.json               # Dependencies
├── tsconfig.json              # TypeScript config
├── openapi.yaml               # API specification
└── README.md                  # This file
```

---

## 👨‍💻 Development

### Database Management

```bash
# Create a new migration
npx prisma migrate dev --name migration_name

# Reset database (WARNING: deletes all data)
npx prisma migrate reset

# Open Prisma Studio (database GUI)
npx prisma studio
```

### Code Quality

```bash
# Format code
npm run format

# Lint code
npm run lint

# Type check
npm run type-check
```

### Debugging

The application uses console logging. For structured logging in production, consider integrating:

- Winston
- Pino
- Morgan (for HTTP request logging)

---

## 🧪 Testing

### Manual Testing

1. **Test Authentication Flow:**

   Open `http://localhost:3000/vault-test.html` in your browser and:
   - Connect Phantom wallet
   - Sign authentication message
   - View your profile

2. **Test API Endpoints:**

```bash
   # Get nonce
   curl -X POST http://localhost:3000/api/auth/nonce \
     -H "Content-Type: application/json" \
     -d '{"walletAddress":"YOUR_WALLET_ADDRESS"}'
   
   # List vaults
   curl http://localhost:3000/api/vaults
```

### Automated Testing

```bash
# Run tests (when implemented)
npm test
```

---

## 🚀 Deployment

### Environment Setup

1. Set `NODE_ENV=production` in your environment
2. Use a production-grade PostgreSQL instance
3. Use a mainnet Solana RPC endpoint (or premium devnet like Helius)
4. Generate a secure JWT secret: `openssl rand -base64 32`

### Deployment Options

#### Option 1: Traditional VPS (AWS EC2, DigitalOcean, etc.)

```bash
# SSH into server
ssh user@your-server

# Clone repository
git clone https://github.com/your-org/zephyr.git
cd zephyr/backend

# Install dependencies
npm install

# Build
npm run build

# Use PM2 for process management
npm install -g pm2
pm2 start dist/index.js --name zephyr-backend
pm2 save
pm2 startup
```

#### Option 2: Docker

```dockerfile
# Dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 3000

CMD ["node", "dist/index.js"]
```

```bash
# Build and run
docker build -t zephyr-backend .
docker run -p 3000:3000 --env-file .env zephyr-backend
```

#### Option 3: Cloud Platforms

- **Vercel**: Configure as Node.js app
- **Railway**: Auto-deploy from GitHub
- **Render**: Web service with PostgreSQL add-on
- **Fly.io**: Deploy with flyctl

### Health Checks

Configure your load balancer/monitoring to check:

```zsh
GET /health
```

Expected response: `200 OK` with JSON status.

---

## 🔒 Security Considerations

- ✅ All passwords/secrets in `.env` (never commit)
- ✅ JWT tokens expire after 7 days
- ✅ Signature verification prevents wallet impersonation
- ✅ Ownership middleware protects user resources
- ✅ Database queries use Prisma (SQL injection protection)
- ⚠️ Add rate limiting for production (e.g., express-rate-limit)
- ⚠️ Add HTTPS in production (use nginx/cloudflare)
- ⚠️ Enable CORS only for trusted domains in production

---

## 🐛 Troubleshooting

### Database Connection Issues

```bash
# Check PostgreSQL is running
pg_isready

# Check connection string
psql "postgresql://user:pass@localhost:5432/zephyr_dev"
```

### Prisma Issues

```bash
# Regenerate Prisma client
npx prisma generate

# Reset database if corrupted
npx prisma migrate reset
```

### Solana RPC Issues

```bash
# Test RPC connection
curl https://api.devnet.solana.com -X POST -H "Content-Type: application/json" -d '
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "getHealth"
}'
```

### Indexer Not Running

Check logs for:

- `✅ Indexer started successfully`
- If missing, check `PROGRAM_ID` in `.env` is correct

---

## 📄 License

MIT License - see LICENSE file for details

---

## 👥 Team

**Developer:** Okafor Patrick C.  
**Client:** Zephyr Limited (Paul Gift Eleojo)

---

## 📞 Support

For issues and questions:

- GitHub Issues: [github.com/patoski-patoski/zephyr/issues](https://github.com/patoski-paoski/zephyr/issues)
- Email: [support@zephyr.com](mailto:support@zephyr.com)

---

## 🗺️ Roadmap

- [x] **Milestone 1**: Core infrastructure (Jan 14 - Feb 12, 2025)
- [ ] **Milestone 2**: Copy trading engine (Feb 13 - Mar 12, 2025)
- [ ] **Milestone 3**: Analytics & social (Mar 13 - Apr 12, 2025)
- [ ] **Milestone 4**: Mainnet launch (Apr 13 - May 12, 2025)

---

### Built with ❤️ using Solana, TypeScript, and Express
