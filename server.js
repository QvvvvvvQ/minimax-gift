const express = require("express");
const crypto = require("crypto");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// --- Config ---
const CLIENT_ID = "78257093-7e40-4613-99e0-527b14b39113";
const SCOPE = "group_id profile model.completion";
const GRANT_TYPE = "urn:ietf:params:oauth:grant-type:user_code";
const BASE_URLS = {
  cn: "https://api.minimaxi.com",
  global: "https://api.minimax.io",
};

// --- In-memory session store ---
const sessions = new Map();

// Clean expired sessions every 60s
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.createdAt > 10 * 60 * 1000) sessions.delete(id);
  }
}, 60_000);

// --- Simple rate limiter ---
const rateLimits = new Map();
function rateLimit(ip, maxPerMin) {
  const now = Date.now();
  const entry = rateLimits.get(ip) || { count: 0, resetAt: now + 60_000 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 60_000;
  }
  entry.count++;
  rateLimits.set(ip, entry);
  return entry.count > maxPerMin;
}

// --- PKCE helpers ---
function generatePkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  const state = crypto.randomBytes(16).toString("base64url");
  return { verifier, challenge, state };
}

// --- POST /api/auth/start ---
app.post("/api/auth/start", async (req, res) => {
  const ip = req.ip;
  if (rateLimit(ip, 10)) {
    return res.status(429).json({ error: "Too many requests" });
  }

  const region = req.body.region === "global" ? "global" : "cn";
  const baseUrl = BASE_URLS[region];
  const { verifier, challenge, state } = generatePkce();

  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    scope: SCOPE,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });

  try {
    const resp = await fetch(`${baseUrl}/oauth/code`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        "x-request-id": crypto.randomUUID(),
      },
      body: params.toString(),
    });

    const data = await resp.json();

    if (!data.user_code || !data.verification_uri) {
      return res
        .status(502)
        .json({ error: "Invalid response from MiniMax OAuth" });
    }

    if (data.state !== state) {
      return res.status(502).json({ error: "State mismatch" });
    }

    const sessionId = crypto.randomUUID();
    sessions.set(sessionId, {
      verifier,
      userCode: data.user_code,
      region,
      expiredIn: data.expired_in,
      interval: data.interval || 2000,
      createdAt: Date.now(),
      token: null,
    });

    res.json({
      sessionId,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      expiredIn: data.expired_in,
    });
  } catch (err) {
    console.error("OAuth code error:", err);
    res.status(502).json({ error: "Failed to contact MiniMax OAuth" });
  }
});

// --- GET /api/auth/poll/:sessionId ---
app.get("/api/auth/poll/:sessionId", async (req, res) => {
  const ip = req.ip;
  if (rateLimit(ip, 60)) {
    return res.status(429).json({ error: "Too many requests" });
  }

  const session = sessions.get(req.params.sessionId);
  if (!session) {
    return res.json({ status: "expired" });
  }

  // Already got token
  if (session.token) {
    return res.json({
      status: "success",
      accessToken: session.token.access_token,
      expiresAt: session.token.expired_in,
      notificationMessage: session.token.notification_message,
    });
  }

  // Check expiry
  if (Date.now() / 1000 > session.expiredIn) {
    sessions.delete(req.params.sessionId);
    return res.json({ status: "expired" });
  }

  const baseUrl = BASE_URLS[session.region];
  const params = new URLSearchParams({
    grant_type: GRANT_TYPE,
    client_id: CLIENT_ID,
    user_code: session.userCode,
    code_verifier: session.verifier,
  });

  try {
    const resp = await fetch(`${baseUrl}/oauth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: params.toString(),
    });

    const data = await resp.json();

    if (data.status === "success" && data.access_token) {
      session.token = data;
      return res.json({
        status: "success",
        accessToken: data.access_token,
        expiresAt: data.expired_in,
        notificationMessage: data.notification_message,
      });
    }

    if (data.status === "pending") {
      return res.json({ status: "pending" });
    }

    // Error
    const msg =
      data.base_resp?.status_msg || data.message || "Authorization failed";
    return res.json({ status: "error", message: msg });
  } catch (err) {
    console.error("OAuth token poll error:", err);
    return res.json({ status: "error", message: "Failed to poll token" });
  }
});

// --- Fallback to index.html ---
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
