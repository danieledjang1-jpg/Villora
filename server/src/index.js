import "dotenv/config";
import express from "express";
import cors from "cors";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { pool, initDb, publicUser } from "./store.js";

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;
const origins = [...new Set([
  ...(process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map(x => x.trim()),
  "https://villora-platform.pages.dev"
])];

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("Configure a JWT_SECRET of at least 32 characters.");
}

app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: "1mb" }));

const io = new Server(server, {
  cors: { origin: origins, methods: ["GET", "POST"], credentials: true }
});

function fail(res, status, message) {
  return res.status(status).json({ message });
}

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return fail(res, 401, "Please sign in.");

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return fail(res, 401, "Your session has expired. Please sign in again.");
  }
}

function issueToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", app: "Villora API", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password, location } = req.body || {};

    if (!name?.trim() || !email?.trim() || !password)
      return fail(res, 400, "Name, email and password are required.");

    if (password.length < 8)
      return fail(res, 400, "Use a password with at least 8 characters.");

    const normalized = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, location)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        randomUUID(), name.trim().slice(0, 70), normalized,
        passwordHash, location?.trim() || "Umuagwo, Imo State"
      ]
    );

    const user = result.rows[0];
    res.status(201).json({ token: issueToken(user), user: publicUser(user) });
  } catch (error) {
    if (error.code === "23505")
      return fail(res, 409, "An account with this email already exists.");

    console.error(error);
    fail(res, 500, "Unable to create your account.");
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [String(req.body.email || "").trim().toLowerCase()]
    );

    const user = result.rows[0];

    if (!user || !await bcrypt.compare(req.body.password || "", user.password_hash))
      return fail(res, 401, "Email or password is incorrect.");

    res.json({ token: issueToken(user), user: publicUser(user) });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to sign in.");
  }
});

app.get("/api/me", auth, async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
    if (!result.rowCount) return fail(res, 404, "Account not found.");
    res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to load account.");
  }
});

app.patch("/api/me", auth, async (req, res) => {
  try {
    const current = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
    if (!current.rowCount) return fail(res, 404, "Account not found.");

    const old = current.rows[0];

    const result = await pool.query(
      `UPDATE users SET name=$1, bio=$2, location=$3
       WHERE id=$4 RETURNING *`,
      [
        String(req.body.name ?? old.name).trim().slice(0, 70),
        String(req.body.bio ?? old.bio).trim().slice(0, 240),
        String(req.body.location ?? old.location).trim().slice(0, 100),
        req.user.id
      ]
    );

    res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to update profile.");
  }
});

app.get("/api/users", auth, async (_req, res) => {
  try {
    const result = await pool.query("SELECT * FROM users ORDER BY created_at DESC");
    res.json({ users: result.rows.map(publicUser) });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to load members.");
  }
});

app.get("/api/posts", auth, async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.*, u.id AS author_id, u.name AS author_name,
             u.email AS author_email, u.bio AS author_bio,
             u.location AS author_location
      FROM posts p LEFT JOIN users u ON u.id=p.user_id
      ORDER BY p.created_at DESC
    `);

    const posts = result.rows.map(r => ({
      id: r.id,
      userId: r.user_id,
      text: r.text,
      community: r.community,
      createdAt: r.created_at,
      author: r.author_id
        ? { id: r.author_id, name: r.author_name, email: r.author_email,
            bio: r.author_bio, location: r.author_location }
        : { id: r.user_id, name: "Villora member" }
    }));

    res.json({ posts });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to load posts.");
  }
});

app.post("/api/posts", auth, async (req, res) => {
  try {
    const text = String(req.body.text || "").trim();
    if (!text) return fail(res, 400, "Write something before posting.");
    if (text.length > 1200) return fail(res, 400, "Posts must be 1,200 characters or fewer.");

    const result = await pool.query(
      `INSERT INTO posts (id,user_id,text,community)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [randomUUID(), req.user.id, text, String(req.body.community || "Umuagwo").slice(0, 80)]
    );

    const user = await pool.query("SELECT * FROM users WHERE id=$1", [req.user.id]);
    const r = result.rows[0];

    const post = {
      id: r.id, userId: r.user_id, text: r.text,
      community: r.community, createdAt: r.created_at,
      author: publicUser(user.rows[0])
    };

    io.emit("post:new", post);
    res.status(201).json({ post });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to publish post.");
  }
});

app.get("/api/listings", auth, async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT l.*, u.id AS owner_user_id, u.name AS owner_name,
             u.email AS owner_email, u.bio AS owner_bio,
             u.location AS owner_location
      FROM listings l LEFT JOIN users u ON u.id=l.owner_id
      ORDER BY l.created_at DESC
    `);

    const listings = result.rows.map(r => ({
      id: r.id, ownerId: r.owner_id, title: r.title,
      category: r.category, description: r.description,
      location: r.location, contact: r.contact,
      createdAt: r.created_at,
      owner: r.owner_user_id
        ? { id: r.owner_user_id, name: r.owner_name,
            email: r.owner_email, bio: r.owner_bio,
            location: r.owner_location }
        : { id: r.owner_id, name: "Villora member" }
    }));

    res.json({ listings });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to load listings.");
  }
});

app.post("/api/listings", auth, async (req, res) => {
  try {
    const { title, category, description, location, contact } = req.body || {};

    if (!title?.trim() || !description?.trim())
      return fail(res, 400, "A title and description are required.");

    const result = await pool.query(
      `INSERT INTO listings
       (id,owner_id,title,category,description,location,contact)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        randomUUID(), req.user.id, title.trim().slice(0, 100),
        String(category || "General").slice(0, 60),
        description.trim().slice(0, 800),
        String(location || "Umuagwo, Imo State").slice(0, 100),
        String(contact || "Message me on Villora").slice(0, 120)
      ]
    );

    const user = await pool.query("SELECT * FROM users WHERE id=$1", [req.user.id]);
    const r = result.rows[0];

    res.status(201).json({
      listing: {
        id: r.id, ownerId: r.owner_id, title: r.title,
        category: r.category, description: r.description,
        location: r.location, contact: r.contact,
        createdAt: r.created_at, owner: publicUser(user.rows[0])
      }
    });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to publish listing.");
  }
});

app.get("/api/messages/:userId", auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM messages
       WHERE (sender_id=$1 AND receiver_id=$2)
          OR (sender_id=$2 AND receiver_id=$1)
       ORDER BY created_at ASC`,
      [req.user.id, req.params.userId]
    );

    res.json({
      messages: result.rows.map(r => ({
        id: r.id, senderId: r.sender_id, receiverId: r.receiver_id,
        text: r.text, createdAt: r.created_at
      }))
    });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to load messages.");
  }
});

app.post("/api/messages", auth, async (req, res) => {
  try {
    const { receiverId, text } = req.body || {};
    const body = String(text || "").trim();

    if (!receiverId || !body)
      return fail(res, 400, "Choose a person and enter a message.");
    if (receiverId === req.user.id)
      return fail(res, 400, "You cannot message yourself.");
    if (body.length > 2000)
      return fail(res, 400, "Messages must be 2,000 characters or fewer.");

    const receiver = await pool.query("SELECT id FROM users WHERE id=$1", [receiverId]);
    if (!receiver.rowCount) return fail(res, 404, "That member could not be found.");

    const result = await pool.query(
      `INSERT INTO messages (id,sender_id,receiver_id,text)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [randomUUID(), req.user.id, receiverId, body]
    );

    const r = result.rows[0];
    const message = {
      id: r.id, senderId: r.sender_id, receiverId: r.receiver_id,
      text: r.text, createdAt: r.created_at
    };

    io.to(`user:${receiverId}`).emit("message:new", message);
    io.to(`user:${req.user.id}`).emit("message:new", message);

    res.status(201).json({ message });
  } catch (error) {
    console.error(error);
    fail(res, 500, "Unable to send message.");
  }
});

io.use((socket, next) => {
  try {
    socket.user = jwt.verify(socket.handshake.auth?.token, JWT_SECRET);
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

io.on("connection", socket => socket.join(`user:${socket.user.id}`));

async function start() {
  await initDb();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Villora API listening on port ${PORT}`);
  });
}

start().catch(error => {
  console.error("Villora startup failed:", error);
  process.exit(1);
});

