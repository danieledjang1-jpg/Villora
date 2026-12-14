import "dotenv/config";
import express from "express";
import cors from "cors";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { readDb, writeDb, publicUser } from "./store.js";

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "local-development-secret-change-before-deploy";
const allowedOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";

app.use(cors({ origin: allowedOrigin.split(","), credentials: true }));
app.use(express.json({ limit: "1mb" }));

const io = new Server(server, { cors: { origin: allowedOrigin.split(","), methods: ["GET", "POST"] } });

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Please sign in." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Your session has expired. Please sign in again." });
  }
}
function issueToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
}
function fail(res, status, message) { return res.status(status).json({ message }); }

app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "Villora API" }));

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, location } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return fail(res, 400, "Name, email and password are required.");
  if (password.length < 8) return fail(res, 400, "Use a password with at least 8 characters.");
  const db = readDb();
  const normalized = email.trim().toLowerCase();
  if (db.users.some(u => u.email === normalized)) return fail(res, 409, "An account with this email already exists.");
  const user = {
    id: randomUUID(), name: name.trim(), email: normalized,
    passwordHash: await bcrypt.hash(password, 12),
    bio: "", location: location?.trim() || "Umuagwo, Imo State",
    createdAt: new Date().toISOString()
  };
  db.users.push(user); writeDb(db);
  res.status(201).json({ token: issueToken(user), user: publicUser(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const db = readDb();
  const user = db.users.find(u => u.email === String(email || "").trim().toLowerCase());
  if (!user || !await bcrypt.compare(password || "", user.passwordHash)) return fail(res, 401, "Email or password is incorrect.");
  res.json({ token: issueToken(user), user: publicUser(user) });
});

app.get("/api/me", auth, (req, res) => {
  const user = readDb().users.find(u => u.id === req.user.id);
  if (!user) return fail(res, 404, "Account not found.");
  res.json({ user: publicUser(user) });
});

app.patch("/api/me", auth, (req, res) => {
  const db = readDb();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return fail(res, 404, "Account not found.");
  user.name = String(req.body.name ?? user.name).trim().slice(0, 70);
  user.bio = String(req.body.bio ?? user.bio).trim().slice(0, 240);
  user.location = String(req.body.location ?? user.location).trim().slice(0, 100);
  writeDb(db);
  res.json({ user: publicUser(user) });
});

app.get("/api/users", auth, (_req, res) => {
  const db = readDb();
  res.json({ users: db.users.map(publicUser) });
});

app.get("/api/posts", auth, (_req, res) => {
  const db = readDb();
  const posts = db.posts.map(p => ({ ...p, author: publicUser(db.users.find(u => u.id === p.userId) || { id:p.userId, name:"Villora member" }) }));
  res.json({ posts: posts.sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)) });
});

app.post("/api/posts", auth, (req, res) => {
  const text = String(req.body.text || "").trim();
  if (!text) return fail(res, 400, "Write something before posting.");
  if (text.length > 1200) return fail(res, 400, "Posts must be 1,200 characters or fewer.");
  const db = readDb();
  const post = { id: randomUUID(), userId: req.user.id, text, community: String(req.body.community || "Umuagwo").slice(0, 80), createdAt: new Date().toISOString() };
  db.posts.push(post); writeDb(db);
  const result = { ...post, author: publicUser(db.users.find(u => u.id === req.user.id)) };
  io.emit("post:new", result);
  res.status(201).json({ post: result });
});

app.get("/api/listings", auth, (_req, res) => {
  const db = readDb();
  res.json({ listings: db.listings.map(l => ({ ...l, owner: publicUser(db.users.find(u => u.id === l.ownerId) || {id:l.ownerId,name:"Villora member"}) })).sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)) });
});

app.post("/api/listings", auth, (req, res) => {
  const { title, category, description, location, contact } = req.body || {};
  if (!title?.trim() || !description?.trim()) return fail(res, 400, "A title and description are required.");
  const db = readDb();
  const listing = { id: randomUUID(), ownerId: req.user.id, title: title.trim().slice(0,100), category: String(category || "General").slice(0,60), description: description.trim().slice(0,800), location: String(location || "Umuagwo, Imo State").slice(0,100), contact: String(contact || "Message me on Villora").slice(0,120), createdAt: new Date().toISOString() };
  db.listings.push(listing); writeDb(db);
  res.status(201).json({ listing: { ...listing, owner: publicUser(db.users.find(u => u.id === req.user.id)) } });
});

app.get("/api/messages/:userId", auth, (req, res) => {
  const db = readDb();
  const messages = db.messages.filter(m =>
    (m.senderId === req.user.id && m.receiverId === req.params.userId) ||
    (m.receiverId === req.user.id && m.senderId === req.params.userId)
  ).sort((a,b) => new Date(a.createdAt)-new Date(b.createdAt));
  res.json({ messages });
});

app.post("/api/messages", auth, (req, res) => {
  const { receiverId, text } = req.body || {};
  const body = String(text || "").trim();
  if (!receiverId || !body) return fail(res, 400, "Choose a person and enter a message.");
  if (receiverId === req.user.id) return fail(res, 400, "You cannot message yourself.");
  if (body.length > 2000) return fail(res, 400, "Messages must be 2,000 characters or fewer.");
  const db = readDb();
  if (!db.users.some(u => u.id === receiverId)) return fail(res, 404, "That member could not be found.");
  const message = { id: randomUUID(), senderId: req.user.id, receiverId, text: body, createdAt: new Date().toISOString() };
  db.messages.push(message); writeDb(db);
  io.to(`user:${receiverId}`).emit("message:new", message);
  io.to(`user:${req.user.id}`).emit("message:new", message);
  res.status(201).json({ message });
});

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { next(new Error("Unauthorized")); }
});
io.on("connection", socket => socket.join(`user:${socket.user.id}`));

server.listen(PORT, () => console.log(`Villora API listening on http://localhost:${PORT}`));
