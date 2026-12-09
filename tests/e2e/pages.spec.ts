// Every section opens on every screen size with no errors, nothing wider than the screen and no error toasts.
import { test, expect } from "@playwright/test";
import { fakeSupabase } from "./fake";
import { ROUTES } from "./routes";

for (const path of ROUTES) {
  test(`opens ${path}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource|favicon|ERR_|Permissions policy violation: unload/.test(m.text())) errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push("page error: " + e.message));
    await fakeSupabase(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    const vw = page.viewportSize()!.width;
    expect(width, "page is wider than the screen").toBeLessThanOrEqual(vw + 1);
    await expect(page.locator(".toast.err")).toHaveCount(0);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: `test-results/shots/${info.project.name}-${path === "/" ? "today" : path.slice(1).replace(/\//g, "-")}.png`,
    });
  });
}
