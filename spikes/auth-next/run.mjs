// Faza 0 spike: Better Auth + Next 16 + nextCookies + Sharp na stvarnom runtime-u (ne samo peer metapodaci).
// Pokretanje: npm run spike:auth            (SPIKE_MODE=prod, podrazumijevano: next build + next start)
//             SPIKE_MODE=dev npm run spike:auth
// Traži: docker compose up -d. Radi samo nad aleksic_capital_test (tests/db/guard.ts). Tabele spike_* se brišu na kraju.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { randomBytes, randomFillSync } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import sharp from "sharp";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const SPIKE = path.join(ROOT, "spikes/auth-next");
if (existsSync(path.join(ROOT, ".env")))
  process.loadEnvFile(path.join(ROOT, ".env"));

const { testUrls } = await import("../../tests/db/guard.ts");
const urls = testUrls();

const MODE = process.env.SPIKE_MODE ?? "prod";
const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const MAILPIT = "http://localhost:8026";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
};
const info = (name, detail) => {
  results.push({ name, ok: null, detail });
  console.log(`INFO  ${name} — ${detail}`);
};

const ownerSql = postgres(urls.owner, { max: 1, onnotice: () => {} });
const appSql = postgres(urls.app, { max: 1, onnotice: () => {} });

const TABLES = [
  "spike_rate_limit",
  "spike_verification",
  "spike_account",
  "spike_session",
  "spike_user",
];

const DDL = `
CREATE TABLE spike_user (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false,
  image text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now(),
  role text NOT NULL DEFAULT 'admin', banned boolean NOT NULL DEFAULT false);
CREATE TABLE spike_session (
  id text PRIMARY KEY, expires_at timestamp NOT NULL, token text NOT NULL UNIQUE, created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(), ip_address text, user_agent text,
  user_id text NOT NULL REFERENCES spike_user(id) ON DELETE CASCADE);
CREATE TABLE spike_account (
  id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL, user_id text NOT NULL REFERENCES spike_user(id) ON DELETE CASCADE,
  access_token text, refresh_token text, id_token text, access_token_expires_at timestamp, refresh_token_expires_at timestamp,
  scope text, password text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now());
CREATE TABLE spike_verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now());
CREATE TABLE spike_rate_limit (id text PRIMARY KEY, key text NOT NULL UNIQUE, count integer NOT NULL, last_request bigint NOT NULL);
`;

async function dropSpikeTables() {
  await ownerSql.unsafe(`DROP TABLE IF EXISTS ${TABLES.join(", ")} CASCADE`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strongPassword = () => `Sp1ke-${randomBytes(12).toString("hex")}!`;
const OWNER_EMAIL = "spike-owner@example.test";
const ADMIN_EMAIL = "spike-admin@example.test";

function run(cmd, args, env, label) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out, label }));
  });
}

const NEXT_BIN = path.join(ROOT, "node_modules/next/dist/bin/next");
let server = null;
let serverLog = "";

async function startServer(env) {
  const args =
    MODE === "dev"
      ? [NEXT_BIN, "dev", SPIKE, "-p", String(PORT)]
      : [NEXT_BIN, "start", SPIKE, "-p", String(PORT)];
  server = spawn(process.execPath, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => (serverLog += d));
  server.stderr.on("data", (d) => (serverLog += d));
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/`, { redirect: "manual" });
      if (r.status < 500) return true;
    } catch {}
    await sleep(1000);
  }
  return false;
}

const cookiePair = (res) => {
  const sc = res.headers.getSetCookie();
  const raw = sc.find(
    (c) =>
      c.startsWith("ac.session_token=") ||
      c.startsWith("__Secure-ac.session_token="),
  );
  return { raw, pair: raw?.split(";")[0] };
};

async function signIn(email, password, ip) {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      "x-forwarded-for": ip,
    },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  return { res, body, ...cookiePair(res) };
}

const getSession = async (cookie) => {
  const res = await fetch(`${BASE}/api/auth/get-session`, {
    headers: { cookie },
  });
  const body = await res.json().catch(() => null);
  return body;
};

async function mailTo(address) {
  for (let i = 0; i < 10; i++) {
    const r = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    );
    const j = await r.json();
    if (j.messages?.length) {
      const m = await (
        await fetch(`${MAILPIT}/api/v1/message/${j.messages[0].ID}`)
      ).json();
      return m;
    }
    await sleep(500);
  }
  return null;
}
const deleteMail = (address) =>
  fetch(
    `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    { method: "DELETE" },
  ).catch(() => {});

/** Valjana JPEG fotografija ~14 MB (šum se loše kompresuje), orijentacija 6 i GPS u EXIF-u. */
async function bigJpeg() {
  const width = 4000;
  const height = 3000;
  const raw = Buffer.alloc(width * height * 3);
  randomFillSync(raw);
  for (let q = 100; q >= 80; q -= 1) {
    const buf = await sharp(raw, { raw: { width, height, channels: 3 } })
      .withMetadata({
        orientation: 6,
        exif: {
          IFD3: {
            GPSLatitudeRef: "N",
            GPSLatitude: "44/1 47/1 0/1",
            GPSLongitudeRef: "E",
            GPSLongitude: "20/1 28/1 0/1",
          },
        },
      })
      .jpeg({ quality: q })
      .toBuffer();
    if (buf.length <= 14.6 * 1048576 && buf.length >= 13.5 * 1048576) return { buf, q };
  }
  throw new Error("nije uspjelo napraviti JPEG ~14 MB");
}

async function upload(
  pathname,
  buf,
  cookie,
  { origin = BASE, type = "image/jpeg", name = "foto.jpg" } = {},
) {
  const fd = new FormData();
  fd.set("file", new Blob([buf], { type }), name);
  const headers = { origin };
  if (cookie) headers.cookie = cookie;
  if (!origin) delete headers.origin;
  const t = performance.now();
  try {
    const res = await fetch(`${BASE}${pathname}`, {
      method: "POST",
      headers,
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body, ms: Math.round(performance.now() - t) };
  } catch (e) {
    return {
      status: 0,
      body: { error: String(e.message ?? e) },
      ms: Math.round(performance.now() - t),
    };
  }
}

let exitCode = 0;
try {
  console.log(
    `Spike mod: ${MODE}; Node ${process.version}; baza ${new URL(urls.app).pathname.slice(1)}`,
  );
  await dropSpikeTables();
  await ownerSql.unsafe(DDL);
  await deleteMail(OWNER_EMAIL);

  // G: Sharp runtime (bez Next-a)
  info(
    "sharp runtime",
    `sharp ${sharp.versions.sharp}, libvips ${sharp.versions.vips}, ${process.platform}-${process.arch}`,
  );
  const webp = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#c00" },
  })
    .webp({ quality: 80 })
    .toBuffer();
  const wm = await sharp(webp).metadata();
  check(
    "G1 sharp kodira i čita WebP",
    wm.format === "webp" && wm.width === 64,
    `${webp.length} B`,
  );
  const heifIn = sharp.format.heif?.input?.buffer;
  info(
    "sharp heif ulaz",
    `heif input buffer: ${heifIn}; HEIC (HEVC) se ne podržava u prebuild-u i ionako se odbija po ftyp brand-u`,
  );

  // A: hibp plugin uvoz (bez mrežnog poziva)
  const hibp = await import("better-auth/plugins/haveibeenpwned").catch(
    (e) => e,
  );
  check(
    "A2 haveIBeenPwned plugin se uvozi",
    typeof hibp.haveIBeenPwned === "function",
  );

  // A1: build bez dostupne baze (prod), odnosno prvi start (dev)
  const childEnv = {
    DATABASE_URL: urls.app,
    SPIKE_BASE_URL: BASE,
    SMTP_HOST: "localhost",
    SMTP_PORT: "1026",
    PORT: String(PORT),
  };
  if (MODE === "prod") {
    const b = await run(
      process.execPath,
      [NEXT_BIN, "build", SPIKE],
      {
        ...childEnv,
        DATABASE_URL: "postgres://nobody:nopass@127.0.0.1:1/nodb",
        NODE_ENV: "production",
      },
      "build",
    );
    check(
      "A1 next build prolazi bez dostupne baze (DATABASE_URL pokazuje na zatvoren port)",
      b.code === 0,
      b.code === 0 ? "" : b.out.slice(-600),
    );
    if (b.code !== 0) throw new Error("build pao");
  }

  // B: owner i admin nalozi bez javne registracije (u procesu, isti auth modul kao Next)
  process.env.DATABASE_URL = urls.app;
  process.env.SPIKE_BASE_URL = BASE;
  process.env.SMTP_HOST = "localhost";
  process.env.SMTP_PORT = "1026";
  const { auth } = await import("./lib/auth.ts");
  const ctx = await auth.$context;

  let signUpBlocked = false;
  let signUpMsg = "";
  try {
    await auth.api.signUpEmail({
      body: {
        email: "public-signup@example.test",
        password: strongPassword(),
        name: "X",
      },
    });
  } catch (e) {
    signUpBlocked = true;
    signUpMsg = e?.body?.message ?? e?.message ?? "";
  }
  check(
    "B2 server-side auth.api.signUpEmail je takođe odbijen uz disableSignUp (ne može kao CLI put)",
    signUpBlocked,
    signUpMsg,
  );

  const ownerPw = strongPassword();
  const adminPw = strongPassword();
  const mk = async (email, name, role, pw) => {
    const u = await ctx.internalAdapter.createUser({
      email,
      name,
      emailVerified: true,
      role,
    });
    await ctx.internalAdapter.linkAccount({
      userId: u.id,
      providerId: "credential",
      accountId: u.id,
      password: await ctx.password.hash(pw),
    });
    return u;
  };
  const owner = await mk(OWNER_EMAIL, "Spike Owner", "owner", ownerPw);
  const admin = await mk(ADMIN_EMAIL, "Spike Admin", "admin", adminPw);
  const rows =
    await appSql`select email, role, banned from spike_user order by email`;
  check(
    "B3 owner kreiran kroz internalAdapter.createUser + linkAccount + ctx.password.hash, role=owner",
    rows.find((r) => r.email === OWNER_EMAIL)?.role === "owner",
  );
  check(
    "B4 admin (put pozivnice) kreiran istim mehanizmom, role=admin",
    rows.find((r) => r.email === ADMIN_EMAIL)?.role === "admin",
  );

  // Server
  const ok = await startServer({
    ...childEnv,
    NODE_ENV: MODE === "dev" ? "development" : "production",
  });
  check(`A3 Next ${MODE} server startuje`, ok, ok ? "" : serverLog.slice(-800));
  if (!ok) throw new Error("server nije startovao");

  // B1: javni sign-up preko HTTP
  const pub = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      "x-forwarded-for": "203.0.113.1",
    },
    body: JSON.stringify({
      email: "public-signup@example.test",
      password: strongPassword(),
      name: "X",
    }),
  });
  const pubRows =
    await appSql`select count(*)::int as n from spike_user where email = 'public-signup@example.test'`;
  check(
    "B1 javni POST /api/auth/sign-up/email odbijen i nalog nije napravljen",
    pub.status >= 400 && pubRows[0].n === 0,
    `status ${pub.status}`,
  );

  // B5: prijava, kolačić
  const si = await signIn(OWNER_EMAIL, ownerPw, "203.0.113.2");
  const attrs = (si.raw ?? "").toLowerCase();
  check(
    "B5 prijava owner-a: 200, kolačić ac.session_token",
    si.res.status === 200 && Boolean(si.pair),
    `status ${si.res.status}`,
  );
  check(
    "B5a kolačić HttpOnly, SameSite=Lax, Path=/",
    attrs.includes("httponly") &&
      attrs.includes("samesite=lax") &&
      attrs.includes("path=/"),
    `Secure=${attrs.includes("secure")} (http://localhost, očekivano false)`,
  );
  const maxAge = Number(/max-age=(\d+)/.exec(attrs)?.[1]);
  check(
    "B5b trajanje kolačića/sesije = 24 h",
    maxAge === 86400,
    `Max-Age=${maxAge}`,
  );

  const sess = await getSession(si.pair);
  check(
    "B6 get-session vraća owner-a sa role=owner (additionalField)",
    sess?.user?.email === OWNER_EMAIL && sess?.user?.role === "owner",
  );

  const page = await (
    await fetch(`${BASE}/`, { headers: { cookie: si.pair } })
  ).text();
  check(
    "B6a server komponenta čita sesiju (auth.api.getSession + headers())",
    page.includes(OWNER_EMAIL),
  );

  const bad1 = await signIn(OWNER_EMAIL, "pogresna-Lozinka1!", "203.0.113.3");
  const bad2 = await signIn(
    "nepostojeci@example.test",
    "pogresna-Lozinka1!",
    "203.0.113.4",
  );
  check(
    "B7 pogrešna lozinka i nepostojeći email: isti status i kod (bez enumeracije)",
    bad1.res.status === bad2.res.status && bad1.body.code === bad2.body.code,
    `${bad1.res.status} ${bad1.body.code}`,
  );

  const evil = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://evil.example",
      "x-forwarded-for": "203.0.113.5",
    },
    body: JSON.stringify({ email: OWNER_EMAIL, password: ownerPw }),
  });
  check(
    "B9 Better Auth odbija tuđi Origin (trustedOrigins)",
    evil.status === 403,
    `status ${evil.status}`,
  );

  const adminSi = await signIn(ADMIN_EMAIL, adminPw, "203.0.113.6");
  await fetch(`${BASE}/api/auth/update-user`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      cookie: adminSi.pair,
    },
    body: JSON.stringify({ role: "owner", banned: false }),
  });
  const roleAfter = (
    await appSql`select role from spike_user where id = ${admin.id}`
  )[0].role;
  check(
    "B8 admin ne može sam sebi podići ulogu preko update-user (input:false)",
    roleAfter === "admin",
    `role=${roleAfter}`,
  );

  await ctx.internalAdapter.deleteUserSessions(admin.id);
  const afterRevoke = await getSession(adminSi.pair);
  check(
    "B10 internalAdapter.deleteUserSessions odmah poništava sesiju (deaktivacija)",
    afterRevoke === null || !afterRevoke?.user,
  );

  // C: rate limit
  const statuses = [];
  for (let i = 0; i < 7; i++)
    statuses.push(
      (await signIn(OWNER_EMAIL, "pogresna-Lozinka1!", "198.51.100.7")).res
        .status,
    );
  const rl = await appSql`select key, count from spike_rate_limit order by key`;
  check(
    "C1 rate limit /sign-in/email: prvih 5 prolazi, zatim 429",
    statuses.slice(0, 5).every((s) => s !== 429) &&
      statuses.slice(5).every((s) => s === 429),
    statuses.join(","),
  );
  check(
    "C2 rate limit je u bazi (spike_rate_limit), upis kao ac_app",
    rl.length > 0,
    `${rl.length} redova`,
  );

  // D: reset lozinke preko Mailpit-a
  const second = await signIn(OWNER_EMAIL, ownerPw, "203.0.113.8");
  const rr = await fetch(`${BASE}/api/auth/request-password-reset`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      "x-forwarded-for": "203.0.113.9",
    },
    body: JSON.stringify({
      email: OWNER_EMAIL,
      redirectTo: `${BASE}/nova-lozinka`,
    }),
  });
  const mail = await mailTo(OWNER_EMAIL);
  const token = /reset-password\/([^?\s"<]+)/.exec(mail?.Text ?? "")?.[1];
  check(
    "D1 reset lozinke: poruka stiže u Mailpit sa tokenom",
    rr.status === 200 && Boolean(token),
    `status ${rr.status}, token ${token ? "da" : "ne"}`,
  );
  const newPw = strongPassword();
  const reset = await fetch(`${BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      "x-forwarded-for": "203.0.113.10",
    },
    body: JSON.stringify({ newPassword: newPw, token }),
  });
  check(
    "D2 reset-password sa tokenom uspijeva",
    reset.status === 200,
    `status ${reset.status}`,
  );
  const oldSess = await getSession(second.pair);
  check(
    "D3 revokeSessionsOnPasswordReset: stara sesija više ne važi",
    !oldSess?.user,
  );
  const reuse = await fetch(`${BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      "x-forwarded-for": "203.0.113.11",
    },
    body: JSON.stringify({ newPassword: strongPassword(), token }),
  });
  check(
    "D4 token za reset je jednokratan",
    reuse.status >= 400,
    `status ${reuse.status}`,
  );
  const withNew = await signIn(OWNER_EMAIL, newPw, "203.0.113.12");
  const withOld = await signIn(OWNER_EMAIL, ownerPw, "203.0.113.13");
  check(
    "D5 prijava novom lozinkom radi, starom ne",
    withNew.res.status === 200 && withOld.res.status !== 200,
  );

  // E: browser, Server Action + nextCookies
  try {
    const { chromium } = await import("@playwright/test");
    const browser = await chromium.launch();
    const bctx = await browser.newContext();
    const pg = await bctx.newPage();
    await pg.goto(`${BASE}/`);
    await pg.fill("#email", ADMIN_EMAIL);
    await pg.fill("#password", adminPw);
    await Promise.all([
      pg.waitForSelector("#who", { timeout: 15000 }),
      pg.click("#login"),
    ]);
    const who = await pg.textContent("#who");
    const cks = (await bctx.cookies()).filter((c) =>
      c.name.endsWith("session_token"),
    );
    check(
      "E1 Server Action prijava (auth.api.signInEmail + nextCookies) postavlja kolačić i sesija se vidi u RSC",
      who?.includes(ADMIN_EMAIL) && cks.length === 1,
      who ?? "",
    );
    check(
      "E2 kolačić iz Server Action-a: ac prefiks, HttpOnly, SameSite=Lax",
      cks[0]?.name === "ac.session_token" &&
        cks[0]?.httpOnly &&
        cks[0]?.sameSite === "Lax",
      JSON.stringify({
        name: cks[0]?.name,
        httpOnly: cks[0]?.httpOnly,
        sameSite: cks[0]?.sameSite,
        secure: cks[0]?.secure,
      }),
    );
    await Promise.all([
      pg.waitForSelector("#login", { timeout: 15000 }),
      pg.click("#logout"),
    ]);
    const left = (await bctx.cookies()).filter(
      (c) => c.name.endsWith("session_token") && c.value,
    );
    check("E3 odjava (Server Action) briše kolačić", left.length === 0);
    await browser.close();
  } catch (e) {
    check("E browser test", false, String(e.message ?? e).slice(0, 300));
  }

  // F: upload kroz Route Handler
  const { buf: big, q } = await bigJpeg();
  info(
    "F0 test fotografija",
    `JPEG ${(big.length / 1048576).toFixed(2)} MB (q${q}), 4000x3000, orientation 6, EXIF sa GPS-om`,
  );
  const adminCookie = (await signIn(ADMIN_EMAIL, adminPw, "203.0.113.14")).pair;

  const noAuth = await upload("/api/admin/photos", big, null);
  check(
    "F1 upload bez sesije → 401",
    noAuth.status === 401,
    `status ${noAuth.status}`,
  );
  const badOrigin = await upload("/api/admin/photos", big, adminCookie, {
    origin: "https://evil.example",
  });
  check(
    "F2 upload sa tuđim Origin → 403",
    badOrigin.status === 403,
    `status ${badOrigin.status}`,
  );
  const noOrigin = await upload("/api/admin/photos", big, adminCookie, {
    origin: "",
  });
  check(
    "F2a upload bez Origin zaglavlja → 403",
    noOrigin.status === 403,
    `status ${noOrigin.status}`,
  );

  const good = await upload("/api/admin/photos", big, adminCookie);
  const v = good.body.variants ?? [];
  check(
    "F3 valjana fotografija ~14 MB prolazi cijeli pipeline kroz /api/admin/photos",
    good.status === 200 && v.length > 0,
    `status ${good.status}, ${good.ms} ms, rss ${good.body.rssMB} MB`,
  );
  check(
    "F3a proxy NIJE obradio /api/admin/photos (matcher ga isključuje)",
    good.body.viaProxy === false,
  );
  check(
    "F3b varijante su WebP širina 480/960/1440/1920/2560 bez upscale-a",
    JSON.stringify(v.map((x) => x.w)) === "[480,960,1440,1920,2560]" &&
      v.every((x) => x.format === "webp"),
    v.map((x) => `${x.w}:${(x.bytes / 1024) | 0}KB q${x.quality}`).join(" "),
  );
  check(
    "F3c EXIF/GPS i orijentacija uklonjeni iz izlaza (ulaz ih je imao)",
    good.body.input?.exif === true &&
      good.body.input?.orientation === 6 &&
      v.every((x) => x.exif === false && x.orientation === null),
  );
  check(
    "F3d automatska korekcija orijentacije: ulaz 4000x3000 (o=6) → izlaz portret 3000 visina 4000 pri punoj širini",
    v.every((x) => x.outHeight > x.outWidth),
    v.map((x) => `${x.outWidth}x${x.outHeight}`).join(" "),
  );

  const over = Buffer.concat([big, Buffer.alloc(16 * 1048576)]);
  const tooBig = await upload("/api/admin/photos", over, adminCookie);
  check(
    "F4 fajl preko 15 MB odbijen (413)",
    tooBig.status === 413,
    `status ${tooBig.status}, ${(over.length / 1048576).toFixed(1)} MB`,
  );

  const text = await upload(
    "/api/admin/photos",
    Buffer.from("ovo nije slika, samo tekst"),
    adminCookie,
    { type: "image/jpeg", name: "lazna.jpg" },
  );
  check(
    "F5 tekst sa .jpg imenom i image/jpeg tipom odbijen po stvarnom sadržaju (415)",
    text.status === 415,
    `status ${text.status}: ${text.body.error}`,
  );

  const heic = Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from("ftypheic"),
    Buffer.alloc(40),
  ]);
  const heicRes = await upload("/api/admin/photos", heic, adminCookie, {
    type: "image/heic",
    name: "IMG_0001.HEIC",
  });
  check(
    "F6 HEIC odbijen jasnom porukom (415)",
    heicRes.status === 415 && /HEIC/.test(heicRes.body.error ?? ""),
    `${heicRes.status}: ${heicRes.body.error}`,
  );

  const bomb = await sharp({
    create: { width: 8000, height: 8000, channels: 3, background: "#fff" },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const bombRes = await upload("/api/admin/photos", bomb, adminCookie, {
    type: "image/png",
    name: "bomba.png",
  });
  check(
    "F7 mali fajl sa ogromnim dimenzijama (64 MP PNG, limit 50 MP) odbijen (413)",
    bombRes.status === 413,
    `status ${bombRes.status}, fajl ${(bomb.length / 1024) | 0} KB`,
  );

  const other = await upload("/api/other-upload", big, adminCookie);
  info(
    "F8 isti upload na putanji koju proxy obuhvata",
    `status ${other.status}, viaProxy=${other.body.viaProxy}, ${other.body.error ?? `varijanti ${other.body.variants?.length}`}`,
  );
} catch (e) {
  console.log(`GREŠKA spike-a: ${e?.stack || e?.message || JSON.stringify(e)}`);
  exitCode = 1;
} finally {
  if (server) {
    server.kill("SIGTERM");
    await sleep(500);
  }
  await deleteMail(OWNER_EMAIL);
  await dropSpikeTables().catch((e) =>
    console.log(`čišćenje tabela nije uspjelo: ${e}`),
  );
  await appSql.end({ timeout: 5 });
  await ownerSql.end({ timeout: 5 });
}

const failed = results.filter((r) => r.ok === false);
console.log(
  `\nUkupno: ${results.filter((r) => r.ok === true).length} PASS, ${failed.length} FAIL, ${results.filter((r) => r.ok === null).length} INFO`,
);
if (failed.length || exitCode) {
  if (serverLog)
    console.log(
      `\n--- zadnje linije server loga ---\n${serverLog.slice(-1500)}`,
    );
  process.exit(1);
}
process.exit(0);
