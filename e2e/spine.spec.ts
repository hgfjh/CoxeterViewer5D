import { expect, test } from "@playwright/test";

const SHOTS = process.env.SPINE_SHOTS;

test("bar X of the ideal 3-cube cover can be drawn as the spine of M", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "CoxeterViewer5D" }),
  ).toBeVisible();
  await page
    .getByLabel("Source Coxeter system")
    .selectOption("ideal_hyperbolic_3_cube_m3");
  const relationFamily = page.getByLabel("Relation family in bar X");
  await expect(relationFamily).toHaveValue("0:1");

  const spine = page.getByLabel("Geometric layout (spine of M)");
  await expect(spine).not.toBeChecked();
  await spine.check();
  await expect(spine).toBeChecked();
  // The layout belongs to the compact complex, so walls become readable.
  await expect(relationFamily).toHaveValue("shared-complex");
  await expect(page.getByLabel("Select a wall")).toBeVisible();
  await expect(page.getByLabel("Show the chambers")).toBeChecked();
  if (SHOTS) {
    await page.waitForTimeout(2500);
    await page
      .getByTestId("scene-canvas")
      .screenshot({ path: `${SHOTS}/spine-01-default.png` });
    await page.getByLabel("Show the chambers").uncheck();
    await page.waitForTimeout(500);
    await page
      .getByTestId("scene-canvas")
      .screenshot({ path: `${SHOTS}/spine-02-no-chambers.png` });
    await page.getByLabel("Show the chambers").check();
    const canvasBox = (await page.getByTestId("scene-canvas").boundingBox())!;
    await page.mouse.click(canvasBox.x + 245, canvasBox.y + 335);
    await page.waitForTimeout(1500);
    await page
      .getByTestId("scene-canvas")
      .screenshot({ path: `${SHOTS}/spine-04-selected.png` });
    const box = (await page.getByTestId("scene-canvas").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + 160,
      box.y + box.height / 2 + 60,
      { steps: 12 },
    );
    await page.mouse.up();
    await page.waitForTimeout(800);
    await page
      .getByTestId("scene-canvas")
      .screenshot({ path: `${SHOTS}/spine-03-orbit.png` });
  }

  // Going back to a spread family turns the geometric layout off.
  await relationFamily.selectOption("all");
  await expect(spine).not.toBeChecked();
  expect(errors).toEqual([]);
});
