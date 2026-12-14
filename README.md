# VILLORA — Community platform MVP

A runnable first version of Villora: a community platform beginning in Umuagwo, with a path to expand globally.

## Included
- Account registration and login (JWT + bcrypt password hashing)
- Persistent JSON-file data store (no database server required for the first run)
- User profiles
- Community feed: create and view posts
- Community/business directory: create and browse listings
- One-to-one direct messages with Socket.IO live updates
- Responsive React interface
- Seeded demo users and sample listings

## Requirements
- Node.js 20 or newer
- npm

## Run locally
Open two terminals.

### Terminal 1 — API
```bash
cd server
npm install
npm run dev
```
API runs at http://localhost:5000

### Terminal 2 — React app
```bash
cd client
npm install
npm run dev
```
Open the URL Vite prints (normally http://localhost:5173).

Register your own account to start. To test direct messaging, register a second account in another browser or private/incognito window.

## Important before public launch
This is a functional MVP for local development and testing, not a production-hardened global service. Before opening it to the public, configure HTTPS and production hosting, use a managed database (PostgreSQL/MySQL), add email verification and password reset, rate limiting, moderation/reporting, backups, privacy/terms, secure cookie/session strategy, logging, monitoring, and a proper file-storage provider. Do not put real financial or highly sensitive information in this MVP.

## Project structure
- `client/` React + Vite + JavaScript
- `server/` Express + Socket.IO API
- `server/data/db.json` persistent local data (created automatically)

## Notes
- No TypeScript, MUI, or Chakra UI.
- The initial launch community is Umuagwo. The community selector is intentionally simple and can be expanded to more towns/countries.
