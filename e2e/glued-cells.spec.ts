import { expect, test, type Page } from "@playwright/test";

async function openDavisView(page: Page, exampleId: string) {
  await page.goto("/");
  await page.getByLabel("Source Coxeter system").selectOption(exampleId);
  await page
    .getByRole("group", { name: "Mathematical model" })
    .getByRole("button", { name: "Davis complex", exact: true })
    .click();
}

function davisView(page: Page, name: string) {
  return page
    .getByRole("group", { name: "Davis view" })
    .getByRole("button", { name, exact: true });
}

test("glued cells show the ideal cube cover as 24 cubes with paired faces", async ({
  page,
}) => {
  await openDavisView(page, "ideal_hyperbolic_3_cube_m3");
  await davisView(page, "Glued cells").click();
  await expect(page.getByLabel("Drawing status")).toContainText(
    "24 cells, 49 face pairings, 20 cusps (Klein model)",
  );
  await expect(
    page.getByTestId("scene-canvas").locator("canvas"),
  ).toBeVisible();
  // The dual complex is an overlay; turning it on keeps the same cells.
  await page.getByLabel("Show the dual complex").check();
  await expect(page.getByLabel("Drawing status")).toContainText("24 cells");
});

test("the cusp view lists twenty torus cusps with paired sides", async ({
  page,
}) => {
  await openDavisView(page, "ideal_hyperbolic_3_cube_m3");
  await davisView(page, "Cusps").click();
  const panel = page.getByRole("region", { name: "Cusp cross-sections" });
  await expect(panel).toContainText("20 cusps, 192 triangles");
  await expect(panel.locator("figure")).toHaveCount(20);
  await expect(panel.locator("figcaption").first()).toContainText("torus");
  // Clicking a triangle selects that chamber's bar X vertex.
  await panel.locator(".cusp-view-triangle").first().click();
  await davisView(page, "Unit cell").click();
  await expect(page.locator("#unit-cell-chamber")).not.toHaveValue("");
});

test("a closed cover has glued cells but no cusps", async ({ page }) => {
  await openDavisView(page, "compact_3_tetrahedron_c44_2233");
  await davisView(page, "Glued cells").click();
  await expect(page.getByLabel("Drawing status")).toContainText("336 cells");
  await davisView(page, "Cusps").click();
  await expect(
    page.getByText("This polyhedron has no ideal vertices."),
  ).toBeVisible();
});

test("the inside view flies between cells of the manifold", async ({
  page,
}) => {
  await openDavisView(page, "ideal_hyperbolic_3_cube_m3");
  await davisView(page, "Inside").click();
  const hud = page.locator(".inside-view-hud strong");
  await expect(hud).toHaveText("In cell e");
  const canvas = page.locator(".inside-view-canvas");
  await canvas.focus();
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("KeyW");
  // Flying forward leaves the starting chamber and enters a glued neighbour.
  await expect(hud).not.toHaveText("In cell e", { timeout: 15_000 });
  await page.keyboard.up("KeyW");
  await page.keyboard.up("ShiftLeft");
  // Entering a cell selects its bar X vertex in the other views.
  await davisView(page, "Unit cell").click();
  await expect(page.locator("#unit-cell-chamber")).not.toHaveValue("");
});
