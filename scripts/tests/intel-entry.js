async page => {
  // Run from the repository root after a Hugo build, in a fresh playwright-cli session:
  // playwright-cli run-code --filename=scripts/tests/intel-entry.js
  const origin = "https://library.test";
  let mode;
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(mode + " " + message); };
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (mode === "cached" && url.pathname === "/collections/" && !url.search) {
      return route.fulfill({ contentType: "text/html", body: "<h1>收藏</h1>" });
    }
    if (mode === "offline-script" && url.pathname.startsWith("/js/intel.")) return route.abort();
    return route.fulfill({ path: "public" + url.pathname + (url.pathname.endsWith("/") ? "index.html" : "") });
  });
  await page.addInitScript(() => {
    localStorage.setItem("uiLanguage", "zh");
    if (sessionStorage.getItem("mode") === "older") Object.hasOwn = undefined;
  });
  const entry = page.getByRole("link", { name: "技术情报库", exact: true });
  for (mode of ["desktop", "mobile", "cached", "older", "offline-script"]) {
    await page.setViewportSize({ width: mode === "mobile" ? 390 : 1280, height: 840 });
    await page.goto(origin + "/");
    await page.evaluate(value => sessionStorage.setItem("mode", value), mode);
    if (mode === "mobile") await page.getByRole("button", { name: "菜单" }).click();
    await entry.click();
    await page.waitForLoadState("load");
    check(new URL(page.url()).pathname === "/collections/", "did not enter the library");
    if (mode === "desktop") {
      await entry.hover();
      check(!await page.locator(".nav-children").isVisible(), "submenu covers the directory");
      await page.locator(".nav-disclosure summary").click();
      check(await page.locator(".nav-children").isVisible(), "submenu arrow does not open");
      await page.keyboard.press("Escape");
      check(!await page.locator(".nav-children").isVisible(), "submenu does not dismiss");
    }
    const total = await page.locator("#intel-data").evaluateAll(els =>
      els.length ? JSON.parse(els[0].textContent).directions.length : 0);
    if (mode === "offline-script") {
      check(total && await page.locator(".intel-fallback summary:visible").count() === total,
        "no readable directory without the script");
      check(!await page.locator("#intel-search").isVisible(), "inactive search is visible");
      await page.locator("#intel-results > details > summary").click();
      check(await page.locator("#intel-results li a:visible").count() > 0, "no accessible sources");
    } else {
      check(total && await page.locator(".intel-topic-link:visible").count() === total,
        "missing interactive directions");
    }
  }
  if (failures.length) throw Error(failures.join(", "));
  return "Library entry OK";
}
