import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn("DATABASE_URL is not configured.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name VARCHAR(70) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio VARCHAR(240) DEFAULT '',
      location VARCHAR(100) DEFAULT 'Umuagwo, Imo State',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      community VARCHAR(80) DEFAULT 'Umuagwo',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title VARCHAR(100) NOT NULL,
      category VARCHAR(60),
      description VARCHAR(800) NOT NULL,
      location VARCHAR(100),
      contact VARCHAR(120),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL,
      receiver_id TEXT NOT NULL,
      text VARCHAR(2000) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS posts_created_idx
      ON posts(created_at DESC);

    CREATE INDEX IF NOT EXISTS listings_created_idx
      ON listings(created_at DESC);

    CREATE INDEX IF NOT EXISTS messages_conversation_idx
      ON messages(sender_id, receiver_id, created_at);
  `);

  await pool.query(`
    INSERT INTO posts (id, user_id, text, community)
    VALUES (
      'villora-welcome-post',
      'community',
      'Welcome to Villora! Let us connect our community, support local businesses and share opportunities.',
      'Umuagwo'
    )
    ON CONFLICT (id) DO NOTHING;
  `);

  await pool.query(`
    INSERT INTO listings
      (id, owner_id, title, category, description, location, contact)
    VALUES (
      'villora-welcome-listing',
      'community',
      'Add your business to Villora',
      'Community notice',
      'Create an account and publish your own business or service.',
      'Umuagwo, Imo State',
      'Send a Villora message'
    )
    ON CONFLICT (id) DO NOTHING;
  `);

  console.log("Villora PostgreSQL database initialized.");
}

export function publicUser(user) {
  if (!user) return null;

  const {
    password_hash,
    passwordHash,
    created_at,
    ...safe
  } = user;

  return {
    ...safe,
    createdAt: created_at || user.createdAt
  };
}
