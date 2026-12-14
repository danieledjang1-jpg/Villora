import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, "../data");
const dbFile = path.join(dataDir, "db.json");

const initial = {
  users: [],
  posts: [],
  listings: [],
  messages: []
};

function ensureStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(dbFile)) {
    const demo = {
      ...initial,
      posts: [{
        id: randomUUID(),
        userId: "community",
        text: "Welcome to Villora! Let's connect our community, support local businesses and share opportunities.",
        community: "Umuagwo",
        createdAt: new Date().toISOString()
      }],
      listings: [{
        id: randomUUID(),
        ownerId: "community",
        title: "Add your business to Villora",
        category: "Community notice",
        description: "This is a sample listing. Create an account and publish your own business or service.",
        location: "Umuagwo, Imo State",
        contact: "Send a Villora message",
        createdAt: new Date().toISOString()
      }]
    };
    fs.writeFileSync(dbFile, JSON.stringify(demo, null, 2));
  }
}
ensureStore();

export function readDb() {
  ensureStore();
  return JSON.parse(fs.readFileSync(dbFile, "utf8"));
}
export function writeDb(db) {
  fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}
export function publicUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}
