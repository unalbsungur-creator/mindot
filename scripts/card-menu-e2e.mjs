/**
 * Browser test of the card menu on /me/cards, with real engines and real
 * input: touch taps on emulated phones (WebKit = iPhone Safari, Chromium =
 * Android Chrome) and mouse clicks on desktop.
 *
 *   npx playwright install webkit chromium   (once)
 *   npm run test:e2e:card-menu               (needs Docker and postgres:16-alpine)
 *
 * Builds the app (E2E_SKIP_BUILD=1 reuses .next), starts it on a free port
 * against a throwaway database, signs in with a session cookie it mints
 * itself. Never reads or touches any other database: DATABASE_URL is set here,
 * and neither Next nor drizzle lets an .env file override it.
 * E2E_SHOTS=<folder> also saves screenshots of the steps.
 *
 * Why it exists: WebKit does not focus a button on tap or click, so a menu
 * that closed on blur vanished before its "Delete" could be clicked — on
 * every iPhone, while Chromium-only checks passed.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { encode } from "next-auth/jwt";
import { chromium, devices, webkit } from "playwright";
import postgres from "postgres";

const NEXT = "node_modules/next/dist/bin/next";
const container = `mindot-e2e-${randomBytes(4).toString("hex")}`;
const password = randomBytes(18).toString("hex");
const desktop = { viewport: { width: 1440, height: 900 } };
const iPhone = { ...devices["iPhone 13"], viewport: { width: 375, height: 812 } };
const android = { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } };
const CASES = [
  { name: "iPhone (WebKit, touch)", slug: "iphone-375", engine: webkit, device: iPhone, touch: true },
  { name: "Android (Chromium, touch)", slug: "android-375", engine: chromium, device: android, touch: true },
  { name: "desktop Safari (WebKit, mouse)", slug: "masaustu-safari", engine: webkit, device: desktop, touch: false },
  { name: "desktop Chrome (Chromium, mouse)", slug: "masaustu-chrome", engine: chromium, device: desktop, touch: false },
];
const ORDER_MESSAGE = "devam eden bir siparişin var";
const DELETE_ERROR = "Kart silinemedi";

function run(command, args, env) {
  const result = spawnSync(command, args, { env, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`${command} ${args[0]} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function waitFor(check, what) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function seed(sql, userId) {
  await sql`insert into users (id, email, role, name, public_id)
    values (${userId}, ${`${userId}@example.test`}, 'user', 'Deniz Test', ${userId.replaceAll("-", "")})`;
  const cards = { pending: "İncelemedeki kart", rejected: "Yayınlanmayan kart", ordered: "Siparişli kart", published: "Yayındaki kart" };
  for (const [key, content] of Object.entries(cards)) {
    const status = key === "pending" || key === "rejected" ? key : "approved";
    const placed = status === "approved" ? 0.2 : null;
    await sql`insert into messages (id, content, author_id, author_name, is_anonymous, language, template_id, status, tile_x, tile_y, position_x, position_y, rotation)
      values (${`${userId}-${key}`}, ${content}, ${userId}, 'Deniz Test', false, 'tr', 'standard-classic', ${status}, ${placed && 9}, ${placed && 9}, ${placed}, ${placed}, ${placed && 0})`;
  }
  await sql`insert into memory_projects (id, message_id, created_by, capture_mode, output_type)
    values (${`${userId}-project`}, ${`${userId}-ordered`}, ${userId}, 'note_only', 'physical_gift')`;
  await sql`insert into physical_orders (id, memory_project_id, order_number, status, created_by)
    values (${`${userId}-order`}, ${`${userId}-project`}, ${`MND-${userId}`}, 'in_production', ${userId})`;
  return cards;
}

async function scenario({ browser, device, touch, slug }, { base, secret, sql, userId }) {
  const cards = await seed(sql, userId);
  const salt = "authjs.session-token";
  const token = await encode({ salt, secret, token: { sub: userId, role: "user", authProvider: "google", name: "Deniz Test" } });
  const context = await browser.newContext(device);
  await context.addCookies([{ name: salt, value: token, url: base }]);
  await context.addInitScript(() => {
    localStorage.setItem("mindot-locale", "tr");
    localStorage.setItem("mindot:onboarding:v1", "completed");
  });
  // The app asks browsers to upgrade http to https; WebKit applies that to
  // localhost too and would load no JavaScript from this plain-http server.
  await context.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const headers = response.headers();
    if (headers["content-security-policy"]) {
      headers["content-security-policy"] = headers["content-security-policy"].replace("upgrade-insecure-requests", "");
    }
    await route.fulfill({ response, headers });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(`${base}/me/cards`, { waitUntil: "networkidle" });

  const act = (locator) => (touch ? locator.tap() : locator.click());
  const card = (key) => page.locator("li", { has: page.locator("summary") }).filter({ hasText: cards[key] });
  const dialog = page.locator("dialog[open]");
  const exists = async (key) => (await sql`select 1 from messages where id = ${`${userId}-${key}`} and content <> ''`).length === 1;
  const shots = process.env.E2E_SHOTS;
  const taken = new Set();
  // The first time only: a later pass over the same step must not replace it.
  const shot = async (step) => {
    if (!shots || taken.has(step)) return;
    taken.add(step);
    await page.screenshot({ path: `${shots}/${slug}-${step}.png` });
  };
  const chooseDelete = async (key) => {
    await act(card(key).locator("summary"));
    if (key === "pending") await shot("1-menu");
    await act(card(key).getByRole("button", { name: "Sil", exact: true }));
    await dialog.waitFor();
    if (key === "pending") await shot("2-onay");
  };
  const confirm = () => act(dialog.getByRole("button", { name: "Kartı sil" }));
  const check = (condition, what) => {
    if (!condition) throw new Error(what);
  };

  // Cancel keeps the card.
  await chooseDelete("pending");
  await act(dialog.getByRole("button", { name: "Vazgeç" }));
  await dialog.waitFor({ state: "detached" });
  check(await exists("pending"), "cancel deleted the card");

  // A tap elsewhere closes the menu.
  await act(card("pending").locator("summary"));
  await act(page.locator("h1"));
  await card("pending").getByRole("button", { name: "Sil", exact: true }).waitFor({ state: "hidden" });

  // A failed request says so.
  const failPost = (route) => (route.request().method() === "POST" ? route.abort() : route.fallback());
  await page.route("**/me/cards*", failPost);
  await chooseDelete("pending");
  await confirm();
  await card("pending").getByRole("alert").filter({ hasText: DELETE_ERROR }).waitFor();
  check(await exists("pending"), "a failed request deleted the card");
  await shot("3-hata");
  await page.unroute("**/me/cards*", failPost);

  // Delete → confirm → gone, for a card under review and a rejected one.
  for (const key of ["pending", "rejected"]) {
    await chooseDelete(key);
    await confirm();
    await card(key).waitFor({ state: "detached" });
    check(!(await exists(key)), `${key} card is still in the database`);
  }

  await shot("4-silindi");

  // Blocked by an unfinished order: still tappable, and it says why.
  await chooseDelete("ordered");
  await confirm();
  await card("ordered").getByRole("alert").filter({ hasText: ORDER_MESSAGE }).waitFor();
  check(await exists("ordered"), "a card with an open order was deleted");
  await shot("5-siparis-engeli");

  // The card's other actions.
  const published = card("published");
  await act(published.getByRole("button", { name: "Kişisel duvardan kaldır" }));
  await published.getByRole("button", { name: "Kişisel duvara ekle" }).waitFor();
  await act(published.getByRole("button", { name: "Düzenle" }));
  await dialog.waitFor();
  await act(dialog.getByRole("button", { name: "Vazgeç" }));
  await dialog.waitFor({ state: "hidden" });
  await act(published.getByRole("link", { name: "Paylaş" }));
  await page.waitForURL(`**/share/${userId}-published`);

  await context.close();
}

let server;
let sql;
let failed = false;
try {
  run("docker", ["run", "-d", "--rm", "--name", container, "-e", `POSTGRES_PASSWORD=${password}`, "-e", "POSTGRES_DB=mindot_e2e",
    "-p", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data", "postgres:16-alpine"]);
  const dbPort = run("docker", ["port", container, "5432/tcp"]).split(":").pop();
  const databaseUrl = `postgresql://postgres:${password}@127.0.0.1:${dbPort}/mindot_e2e`;
  sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  await waitFor(async () => (await sql`select 1`).length === 1, "the database");

  const port = await freePort();
  const base = `http://localhost:${port}`;
  const secret = randomBytes(32).toString("hex");
  const env = { ...process.env, DATABASE_URL: databaseUrl, AUTH_SECRET: secret, AUTH_URL: base, NEXT_PUBLIC_APP_URL: base,
    AUTH_TRUST_HOST: "true", GOOGLE_CLIENT_ID: "e2e", GOOGLE_CLIENT_SECRET: "e2e" };
  run(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "migrate"], env);
  if (!process.env.E2E_SKIP_BUILD) run(process.execPath, [NEXT, "build"], env);
  server = spawn(process.execPath, [NEXT, "start", "-p", String(port)], { env, stdio: "ignore" });
  await waitFor(async () => (await fetch(`${base}/how-it-works`)).ok, "the server");

  for (const [index, testCase] of CASES.entries()) {
    const browser = await testCase.engine.launch();
    try {
      await scenario({ ...testCase, browser }, { base, secret, sql, userId: `e2e-${index}` });
      console.log(`✔ ${testCase.name}`);
    } catch (error) {
      failed = true;
      console.log(`✖ ${testCase.name}: ${error.message.split("\n").slice(0, 4).join("\n    ")}`);
    } finally {
      await browser.close();
    }
  }
} catch (error) {
  failed = true;
  console.error(error.message);
} finally {
  server?.kill();
  await sql?.end({ timeout: 2 });
  spawnSync("docker", ["rm", "-f", container]);
}
process.exit(failed ? 1 : 0);
