// Run with a fresh Playwright page against either the local or hosted app.
// Keep the worker and its real result. Hold just the request until pointer down.
export async function removeDuringCheck(page, url) {
  await page.goto(url);
  const click = (selector) => page.locator(selector).first().click();
  const wait = (text) => page.locator("dialog[open]").filter({ hasText: text }).first().waitFor();
  await click('[data-do="document"]:visible');
  await click('[data-do="examples"]:visible');
  await page.locator("dialog button").filter({ hasText: /Star Battle/ }).first().click();
  await wait("Unique solution");
  await click("#sr-goals");
  await click('#intent-grid [data-cell="3"]');
  await click("#intent-save");
  await wait("1 answer meets all intentions");
  await click('#sr-grid button[data-cell="0"]');
  await wait("1 conflict with intentions");
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data, ...args) {
      if (data.job?.op !== "intentions") return send.call(this, data, ...args);
      Worker.prototype.postMessage = send;
      window.resumeCheck = () => send.call(this, data, ...args);
    };
  });
  await click("#sr-goals");
  const remove = page.getByRole("button", { name: "Remove intention 1" });
  await remove.click({ trial: true });
  const { x, y, width, height } = await remove.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  try {
    await page.evaluate(() => window.resumeCheck());
    await wait("Compatible");
  } finally {
    await page.mouse.up();
  }
  await wait("No intentions yet");
  await click("#intent-save");
  await wait("3 viable edits");
}
