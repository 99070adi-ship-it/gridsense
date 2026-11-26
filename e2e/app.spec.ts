import { expect, test, type Page } from "@playwright/test";

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} ${m.text()}`));
  page.on("response", (r) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
  return errors;
}
async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Explore demo factory" }).click();
  await page.waitForURL("**/dashboard");
}

test("signed-out visitors cannot reach the app or its APIs", async ({ page, request }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/sign-in/);
  expect((await request.get("/api/machines/live")).status()).toBe(401);
  expect((await request.post("/api/chat", { data: {} })).status()).toBe(401);
  expect((await request.get("/api/cron/rollup")).status()).toBe(401);
  expect(
    (await request.get("/api/cron/alerts", { headers: { authorization: "Bearer wrong" } })).status(),
  ).toBe(401);
});

test("landing page scrolls through its story and opens the sign-in sheet", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your machines are talking");
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(60);
  }
  await page.getByRole("button", { name: "Get started" }).last().click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeHidden();
  expect(errors).toEqual([]);
});

test("scroll the whole story, then enter the demo from the last button", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const final = page.getByRole("button", { name: "Get started" }).last();
  for (
    let i = 0;
    i < 80 && !(await final.evaluate((el) => el.getBoundingClientRect().top < window.innerHeight - 80));
    i++
  ) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(800);
  await final.click();
  await page.getByRole("dialog").getByRole("button", { name: "Explore demo factory" }).click();
  await expect(page.getByText("Daily energy against output")).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("reduced motion and phone width: all content, no sideways scroll", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });
  await page.goto("http://localhost:3218/");
  for (const name of ["Three leaks hiding on one floor", "How it works", "The same plant, running cool"]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await signIn(page);
  for (const path of ["/dashboard", "/machines", "/costs", "/chat"]) {
    await page.goto(`http://localhost:3218${path}`);
    await expect(page.locator("main")).toBeVisible();
    expect(await overflow(), path).toBeLessThanOrEqual(0);
  }
  await page.close();
});

test("every app page renders with seeded data", async ({ page }) => {
  const errors = watch(page);
  await signIn(page);
  const pages: [string, string][] = [
    ["/dashboard", "Daily energy against output"],
    ["/machines", "Induction Furnace"],
    ["/production", "Energy per unit by month"],
    ["/costs", "Demand peaks"],
    ["/customers", "Order value by month"],
    ["/alerts", "Unresolved alerts"],
    ["/uploads", "Drop a file"],
    ["/chat", "NVIDIA_API_KEY"],
    ["/settings/tariffs", "Time-of-day slabs"],
  ];
  for (const [path, text] of pages) {
    await page.goto(path);
    await expect(page.locator("main"), path).toContainText(text);
  }
  expect(errors).toEqual([]);
});

test("floor → machine → next machine → pull back", async ({ page }) => {
  await signIn(page);
  await page.goto("/machines");
  const lite = page.getByRole("button", { name: "Lite mode" });
  if (await lite.isVisible().catch(() => false)) await lite.click();
  await page.getByRole("button", { name: /^Compressor 3,/ }).click();
  await expect(page).toHaveURL(/focus=machine/);
  await page.getByRole("link", { name: "Open machine" }).click();
  const film = page.getByRole("dialog", { name: "Opening Compressor 3" });
  await expect(film).toBeVisible();
  await expect(film).toBeHidden({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Compressor 3", exact: true })).toBeVisible();
  await expect(page.getByText("Average kWh by hour and weekday")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(2000); // let the chapter card clear
  const first = page.url();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.url()).not.toBe(first);
  await expect(page.getByRole("heading", { name: "Compressor 3", exact: true })).toBeHidden();
  await page.waitForTimeout(2000);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/machines(\?|$)/);
});

test("3D floor renders and can be focused", async ({ page }) => {
  const errors = watch(page);
  await signIn(page);
  await page.goto("/machines");
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "test-results/floor.png" });
  // Focusing, switching plant and toggling modes must not crash the page.
  const label = page.getByRole("button", { name: /^Compressor 3,/ });
  if (await label.isVisible().catch(() => false)) {
    await label.click();
    await expect(page).toHaveURL(/focus=machine/);
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Pull back (Esc)" }).click();
  }
  await page.getByRole("button", { name: /^Chennai/ }).click();
  await page.waitForTimeout(1500);
  for (const mode of ["Lite mode", "3D mode"]) {
    const toggle = page.getByRole("button", { name: mode });
    if (await toggle.isVisible().catch(() => false)) await toggle.click();
    await page.waitForTimeout(1500);
  }
  await page.locator('nav[aria-label=Main] a[href="/dashboard"]').click();
  await expect(page.getByText("Daily energy against output")).toBeVisible();
  expect(errors.filter((e) => !/GPU stall|GL Driver/.test(e))).toEqual([]);
});

test("costs simulator, ask-AI pill and alert resolution", async ({ page }) => {
  await signIn(page);
  await page.goto("/costs");
  await page.getByRole("button", { name: "Estimate saving" }).click();
  await expect(page.getByText("estimated saving per month")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Ask AI" }).first().click();
  await expect(page.getByRole("complementary", { name: "Analyst chat" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "NVIDIA_API_KEY" })).toBeVisible();

  await page.goto("/alerts");
  const open = page.getByRole("link", { name: /warning ·|critical ·/i });
  const before = await open.count();
  await open.first().click();
  await page.getByRole("button", { name: /^resolve$/i }).click();
  await expect(open).toHaveCount(before - 1);
});

test("opening a demand peak shows that day's curve", async ({ page }) => {
  await signIn(page);
  await page.goto("/costs");
  await page.waitForLoadState("networkidle");
  await page.locator('a[href*="day="]').first().click();
  await expect(page.getByText("Demand curve on")).toBeVisible();
});

test("a manager cannot open admin settings", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/users");
  await expect(page).toHaveURL(/dashboard\?denied=1/);
});

test("upload a CSV, then import it", async ({ page }) => {
  await signIn(page);
  await page.goto("/uploads");
  await page.waitForLoadState("networkidle");
  await page.locator('input[type="file"]').setInputFiles({
    name: "crm.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Customer ID,Customer Name,City\nE2E-1,E2E Forgings,Pune\n"),
  });
  await expect(page.getByRole("heading", { name: "Preview" })).toBeVisible();
  await page.getByRole("button", { name: "Check and import" }).click();
  await expect(page.getByRole("status")).toContainText("Imported 1 rows");
  await page.getByRole("button", { name: "Delete upload" }).click();
  await expect(page).toHaveURL(/\/uploads$/);
});

test("cron jobs run with the secret", async ({ request }) => {
  const headers = { authorization: "Bearer e2e-cron" };
  expect((await request.get("/api/cron/rollup", { headers })).status()).toBe(200);
  expect((await request.get("/api/cron/alerts", { headers })).status()).toBe(200);
});
