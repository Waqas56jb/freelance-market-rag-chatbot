import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { query } from "../db.js";
import { HttpError } from "./errors.js";

const requireSecret = () => {
  if (!config.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  return config.JWT_SECRET;
};

const TOKEN_HOURS = 12;
/* Signed-out tokens are stored in fmrc_revoked_tokens until they expire, so a logout holds on every server instance.
   This instance also remembers them, to skip the database check next time. */
const revokedHere = new Set();
export const revokedHereForTests = revokedHere;

export function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email, jti: crypto.randomUUID() }, requireSecret(), { expiresIn: `${TOKEN_HOURS}h` });
}

export async function revokeToken(payload) {
  revokedHere.add(payload.jti);
  await query("insert into fmrc_revoked_tokens (jti, expires_at) values ($1, to_timestamp($2)) on conflict do nothing", [payload.jti, payload.exp]);
  await query("delete from fmrc_revoked_tokens where expires_at < now()");
}

async function isRevoked(jti) {
  if (revokedHere.has(jti)) return true;
  const { rows } = await query("select 1 from fmrc_revoked_tokens where jti = $1", [jti]);
  if (rows.length) revokedHere.add(jti);
  return rows.length > 0;
}

/* Admin routes: "Authorization: Bearer <token>". 401 without a valid token. */
export async function requireAdmin(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, "Please sign in."));
  let payload;
  try {
    payload = jwt.verify(token, requireSecret());
  } catch {
    return next(new HttpError(401, "Your session has expired. Please sign in again."));
  }
  try {
    if (await isRevoked(payload.jti)) return next(new HttpError(401, "You are signed out. Please sign in again."));
  } catch (err) {
    return next(err);
  }
  req.admin = payload;
  next();
}
