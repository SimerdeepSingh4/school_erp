import { AppError } from "./requestContext.js";

export function publicLimit() {
  const clients = new Map();
  return function limit(req, res, next) {
    const now = Date.now();
    const key = req.ip;
    for (const [ip, value] of clients) if (value.expires <= now) clients.delete(ip);
    const entry = clients.get(key) || { count: 0, expires: now + 60000 };
    entry.count += 1;
    clients.set(key, entry);
    if (entry.count > 30) {
      res.set("Retry-After", String(Math.ceil((entry.expires - now) / 1000)));
      throw new AppError(429, "TOO_MANY_REQUESTS", "Please try again in a minute.");
    }
    next();
  };
}

