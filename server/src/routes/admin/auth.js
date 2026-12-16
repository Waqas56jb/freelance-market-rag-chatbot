import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { query } from "../../db.js";
import { requireAdmin, revokeToken, signToken } from "../../middleware/auth.js";
import { HttpError, handle } from "../../middleware/errors.js";
import { loginLimit } from "../../middleware/limits.js";
import { getMarket } from "../../settings.js";
import { budgetStatus, live, providerStatus } from "./shared.js";

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

/* Same work whether or not the e-mail exists, so timing does not reveal accounts. */
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const initials = (email) => email.split("@")[0].replace(/[^a-z]/gi, "").slice(0, 2).toUpperCase() || "AD";
const userView = (user) => ({ email: user.email, initials: initials(user.email), title: "Signed in as admin" });

/* Markets in the database, plus the ones planned for phase 2. */
const PLANNED = [{ name: "Germany (Phase 2)", available: false }, { name: "New Zealand (Phase 2)", available: false }];
const MARKET_NAME = { au: "Australia" };

export function authRoutes() {
  const r = Router();

  r.post("/login", loginLimit, handle(async (req, res) => {
    const body = loginBody.parse(req.body ?? {});
    const { rows } = await query("select id, email, password_hash from fmrc_admin_users where lower(email) = $1", [body.email]);
    const user = rows[0];
    const ok = await bcrypt.compare(body.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, "The e-mail or password is not correct.");
    await query("update fmrc_admin_users set last_login_at = now() where id = $1", [user.id]);
    res.json({ token: signToken(user), expiresInHours: 12, user: userView(user) });
  }));

  r.post("/logout", requireAdmin, handle(async (req, res) => {
    await revokeToken(req.admin);
    res.json({ ok: true });
  }));

  r.get("/me", requireAdmin, handle(async (req, res) => {
    const { rows } = await query("select id, email from fmrc_admin_users where id = $1", [Number(req.admin.sub)]);
    if (!rows[0]) throw new HttpError(401, "Please sign in.");
    const markets = (await query("select code, name from fmrc_markets order by id")).rows.map((m) => ({
      code: m.code,
      name: MARKET_NAME[m.code] ?? m.name,
      available: true,
    }));
    /* Sidebar badge: "Not helpful" ratings nobody has reviewed yet. */
    const badge = await query(
      `select count(*)::int as n from fmrc_feedback f join fmrc_messages m on m.id = f.message_id
       join fmrc_conversations c on c.id = m.conversation_id where f.rating = 'down' and not f.reviewed${live("c")}`
    );
    /* Banner in the admin from 80% of the monthly AI budget. */
    const market = await getMarket(String(req.query.market ?? "au")).catch(() => null);
    res.json({
      user: userView(rows[0]),
      markets: [...markets, ...PLANNED],
      budget: market ? await budgetStatus(market.id) : null,
      provider: market ? await providerStatus(market.id) : null,
      navBadges: badge.rows[0].n ? { "/feedback": badge.rows[0].n } : {},
    });
  }));

  return r;
}
