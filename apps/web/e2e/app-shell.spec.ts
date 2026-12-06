import { join } from "node:path";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
import { repoStore, type StoreHost, storeHost } from "../test/host-stores.ts";
import { expect, type Served, serve, test } from "./fixtures.ts";

interface Size {
  width: number;
  height: number;
}

const WIDE: readonly Size[] = [
  { width: 1470, height: 956 },
  { width: 1280, height: 800 },
];
const NARROW: readonly (Size & { touch?: boolean })[] = [
  { width: 735, height: 800 },
  { width: 390, height: 844, touch: true },
  { width: 320, height: 800 },
];
const COARSE_WIDE = { width: 1280, height: 800, touch: true };

const BASE_UI_ANIMATIONS_OFF = "BASE_UI_ANIMATIONS_DISABLED";
const REPOSITORY = "shell-store";
const COOKIE = "sidebar_state";
const OPEN_WIDTH = 200;
const RAIL_WIDTH = 64;

let host: StoreHost;
let root: Served;
let mounted: Served;
let issueId: string;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  host = await storeHost();
  const store = await repoStore(join(host.root, REPOSITORY), { prefix: "shell" });
  issueId = await store.create("A card on the board");
  const options = { allowRepos: [REPOSITORY], env: { HOME: host.home } };
  root = await serve(store.dir, join(host.root, "config-root"), options);
  mounted = await serve(store.dir, join(host.root, "config-mounted"), {
    ...options,
    extra: '[web]\nbase_path = "/beads"\n',
  });
});

test.afterAll(async () => {
  await root?.stop();
  await mounted?.stop();
  await host?.remove();
});

const rootUrl = () => root.url;
const mountedUrl = () => new URL("/beads/", mounted.url).href;

async function context(
  browser: Browser,
  size: Size & { touch?: boolean },
  init?: () => void,
): Promise<BrowserContext> {
  const created = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    hasTouch: size.touch === true,
    isMobile: size.touch === true,
  });
  await created.addInitScript((flag) => {
    Object.assign(globalThis, { [flag]: true });
  }, BASE_UI_ANIMATIONS_OFF);
  if (init !== undefined) await created.addInitScript(init);
  return created;
}

async function open(target: BrowserContext, url = rootUrl()): Promise<Page> {
  const page = await target.newPage();
  await page.goto(url);
  await expect(board(page)).toBeVisible();
  return page;
}

const board = (page: Page) => page.getByRole("region", { name: "Board columns" });
const views = (page: Page) => page.getByRole("navigation", { name: "Views" });
const toggle = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: "Toggle Sidebar" });
const pin = (page: Page) => page.getByRole("button", { name: "Pin sidebar" });
const viewLink = (page: Page, name: string) => views(page).getByRole("link", { name, exact: true });

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("no box");
  return box;
}

const navWidth = async (page: Page) => (await boxOf(views(page))).width;

async function expectPanel(page: Page, state: "open" | "rail", message?: string) {
  await expect
    .poll(() => navWidth(page), { message: message ?? `the sidebar is ${state}` })
    [state === "open" ? "toBeGreaterThan" : "toBeLessThan"](
      state === "open" ? OPEN_WIDTH : RAIL_WIDTH,
    );
}

async function geometry(page: Page) {
  const box = await boxOf(board(page));
  const scroll = await board(page).evaluate((element) => ({
    left: element.scrollLeft,
    top: element.scrollTop,
    page: window.scrollY,
  }));
  return { x: box.x, y: box.y, width: box.width, height: box.height, ...scroll };
}

/** Unpins the sidebar and moves the pointer onto the page so it settles on the rail. */
async function toRail(page: Page) {
  if ((await pin(page).count()) === 0 || !(await pin(page).isVisible())) {
    await toggle(page).click();
  }
  if ((await pin(page).getAttribute("aria-pressed")) === "true") await pin(page).click();
  await page.mouse.move(900, 500);
  await expectPanel(page, "rail");
}

async function pinValue(target: BrowserContext, path: string) {
  return (await target.cookies()).filter(
    (cookie) => cookie.name === COOKIE && cookie.path === path,
  );
}

async function focusInside(dialog: Locator) {
  return dialog.evaluate((element) => element.contains(document.activeElement));
}

test.describe("the sidebar at wide widths with a fine pointer", () => {
  test.skip(({ isMobile }) => isMobile, "each test sets its own device");

  for (const size of WIDE) {
    test(`exposes named rail items with matching tooltips at ${size.width}`, async ({
      browser,
    }) => {
      const target = await context(browser, size);
      try {
        const page = await open(target);
        await toRail(page);
        for (const name of ["Board", "Backlog", "Review"]) {
          await expect(viewLink(page, name)).toHaveAccessibleName(name);
        }
        await toggle(page).focus();
        const backlog = viewLink(page, "Backlog");
        for (let step = 0; step < 20; step += 1) {
          await page.keyboard.press("Shift+Tab");
          if (await backlog.evaluate((element) => element === document.activeElement)) break;
        }
        await expect(viewLink(page, "Backlog")).toBeFocused();
        await expect(page.getByRole("tooltip")).toHaveText("Backlog");
        await expectPanel(page, "rail", "keyboard focus on the rail leaves it collapsed");
        await expect(pin(page), "expanded-only controls leave the rail's tab order").toBeHidden();
      } finally {
        await target.close();
      }
    });

    test(`previews without changing board geometry at ${size.width}`, async ({ browser }) => {
      const target = await context(browser, size);
      try {
        const page = await open(target);
        await toRail(page);
        const before = await geometry(page);
        await viewLink(page, "Backlog").hover();
        await expectPanel(page, "open", "hovering the rail previews the panel");
        await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
        expect(await geometry(page), "the preview overlays the board").toEqual(before);
        await page.mouse.move(900, 500);
        await expectPanel(page, "rail", "leaving the sidebar collapses the preview");
        expect(await geometry(page)).toEqual(before);
        await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
      } finally {
        await target.close();
      }
    });

    test(`dismisses hover with Escape and waits for re-entry at ${size.width}`, async ({
      browser,
    }) => {
      const target = await context(browser, size);
      try {
        const page = await open(target);
        await toRail(page);
        const link = await boxOf(viewLink(page, "Backlog"));
        await page.mouse.move(link.x + 10, link.y + link.height / 2);
        await expectPanel(page, "open");
        await page.keyboard.press("Escape");
        await expectPanel(page, "rail", "Escape closes the preview");
        await page.mouse.move(link.x + 16, link.y + link.height / 2 + 4, { steps: 4 });
        await page.waitForTimeout(300);
        await expectPanel(page, "rail", "moving inside the rail does not reopen it");
        await page.mouse.move(900, 500);
        await page.mouse.move(link.x + 10, link.y + link.height / 2, { steps: 4 });
        await expectPanel(page, "open", "re-entering the rail opens it again");
      } finally {
        await target.close();
      }
    });

    test(`keeps focus or pointer inside a preview at ${size.width}`, async ({ browser }) => {
      const target = await context(browser, size);
      try {
        const page = await open(target);
        await toRail(page);
        const link = await boxOf(viewLink(page, "Backlog"));
        const y = link.y + link.height / 2;
        await page.mouse.move(link.x + 10, y);
        await expectPanel(page, "open");
        await page.mouse.move(link.x + 200, y, { steps: 8 });
        await page.waitForTimeout(300);
        await expectPanel(page, "open", "travelling from rail to panel keeps the preview");

        await viewLink(page, "Backlog").focus();
        await page.keyboard.press("Tab");
        await expect(viewLink(page, "Roadmap")).toBeFocused();
        await page.mouse.move(900, 500);
        await page.waitForTimeout(300);
        await expectPanel(page, "open", "focus inside keeps the preview after the pointer leaves");

        await page.keyboard.press("Escape");
        await expectPanel(page, "rail");
        await expect(toggle(page), "Escape returns focus to the toggle").toBeFocused();

        await toggle(page).click();
        await expectPanel(page, "open", "the toggle opens the panel explicitly");
        await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
        const controls = await toggle(page).getAttribute("aria-controls");
        expect(controls).toBeTruthy();
        await viewLink(page, "Roadmap").focus();
        for (let step = 0; step < 20; step += 1) {
          await page.keyboard.press("Tab");
          if (!(await views(page).evaluate((nav) => nav.contains(document.activeElement)))) break;
        }
        await expectPanel(page, "rail", "the panel yields once focus leaves it");
      } finally {
        await target.close();
      }
    });
  }

  test("scopes pin persistence and restores it after drawer mode", async ({ browser }) => {
    const target = await context(browser, WIDE[1] as Size);
    try {
      const page = await open(target);
      await expect(pin(page)).toHaveAttribute("aria-pressed", "true");
      const pinned = await boxOf(board(page));
      expect(pinned.x, "the pin reserves the panel's width").toBeGreaterThanOrEqual(250);

      await pin(page).click();
      await expect(pin(page)).toHaveAttribute("aria-pressed", "false");
      await page.mouse.move(900, 500);
      await expectPanel(page, "rail");
      await expect
        .poll(async () => (await boxOf(board(page))).x, { message: "unpinning releases the space" })
        .toBeLessThan(60);
      expect(await pinValue(target, "/")).toHaveLength(1);
      const stored = (await pinValue(target, "/"))[0]?.value;

      await viewLink(page, "Board").hover();
      await expectPanel(page, "open");
      await page.mouse.move(900, 500);
      await expectPanel(page, "rail");
      expect((await pinValue(target, "/"))[0]?.value, "a preview leaves the pin alone").toBe(
        stored,
      );

      await page.reload();
      await expect(board(page)).toBeVisible();
      await page.mouse.move(900, 500);
      await expectPanel(page, "rail", "the unpinned preference survives a reload");

      const beads = await open(target, mountedUrl());
      await expectPanel(beads, "open", "the /beads mount ignores the root mount's preference");
      await expect(pin(beads)).toHaveAttribute("aria-pressed", "true");
      await pin(beads).click();
      await pin(beads).click();
      expect(await pinValue(target, "/beads/"), "the /beads mount scopes its cookie").toHaveLength(
        1,
      );
      await beads.close();

      await toggle(page).click();
      await pin(page).click();
      await expect(pin(page)).toHaveAttribute("aria-pressed", "true");
      await page.setViewportSize({ width: 735, height: 800 });
      await expect(views(page), "the drawer replaces the rail").toHaveCount(0);
      await expect
        .poll(async () => (await boxOf(board(page))).x, { message: "the drawer takes no width" })
        .toBeLessThan(30);
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(pin(page)).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(async () => (await boxOf(board(page))).x, { message: "the pin returns" })
        .toBeGreaterThanOrEqual(250);
    } finally {
      await target.close();
    }
  });

  test("preserves bold in the composer", async ({ browser }) => {
    const target = await context(browser, WIDE[1] as Size);
    try {
      const page = await target.newPage();
      await page.goto(new URL(`issues/${encodeURIComponent(issueId)}`, rootUrl()).href);
      await page.getByRole("button", { name: "Write a prompt" }).click();
      const editor = page.getByRole("textbox", { name: "Prompt text" });
      await editor.click();
      const before = await navWidth(page);
      await page.keyboard.type("bold words");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("ControlOrMeta+b");
      await expect
        .poll(() => editor.evaluate((element) => element.innerHTML), {
          message: "Ctrl/Cmd+B applies bold in the composer",
        })
        .toContain("<strong");
      expect(await navWidth(page), "the sidebar keeps its state").toBe(before);
    } finally {
      await target.close();
    }
  });

  test("works when preference storage is unavailable", async ({ browser }) => {
    const target = await context(browser, WIDE[1] as Size, () => {
      Object.defineProperty(Document.prototype, "cookie", {
        configurable: true,
        get() {
          throw new DOMException("cookies are blocked", "SecurityError");
        },
        set() {
          throw new DOMException("cookies are blocked", "SecurityError");
        },
      });
    });
    try {
      const errors: string[] = [];
      const page = await target.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(rootUrl());
      await expect(board(page)).toBeVisible();
      await expect(pin(page)).toHaveAttribute("aria-pressed", "true");
      await pin(page).click();
      await expect(pin(page)).toHaveAttribute("aria-pressed", "false");
      await page.mouse.move(900, 500);
      await expectPanel(page, "rail", "unpinning works without storage");
      await toggle(page).click();
      await pin(page).click();
      await page.mouse.move(900, 500);
      await expectPanel(page, "open", "pinning works without storage");
      expect(errors).toEqual([]);
    } finally {
      await target.close();
    }
  });
});

test.describe("the navigation drawer", () => {
  test.skip(({ isMobile }) => isMobile, "each test sets its own device");

  for (const size of [...NARROW, COARSE_WIDE]) {
    const name = `${size.width}${size.touch === true ? " with a coarse pointer" : ""}`;
    test(`traps focus in the Sheet and returns it on dismissal at ${name}`, async ({ browser }) => {
      const target = await context(browser, size);
      try {
        const page = await open(target);
        await expect(views(page), "no rail takes board width").toHaveCount(0);
        expect((await boxOf(board(page))).x).toBeLessThan(30);
        await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");

        await toggle(page).click();
        const drawer = page.getByRole("dialog", { name: "Navigation" });
        await expect(drawer).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Toggle Sidebar", includeHidden: true }),
          "the toggle, hidden behind the modal, reports the drawer open",
        ).toHaveAttribute("aria-expanded", "true");
        expect((await boxOf(drawer)).width).toBeLessThanOrEqual(Math.min(256, size.width) + 1);
        for (let step = 0; step < 14; step += 1) {
          await page.keyboard.press("Tab");
          await expect
            .poll(() => focusInside(drawer), {
              timeout: 2_000,
              message: `Tab ${step + 1} stays in the drawer`,
            })
            .toBe(true);
        }
        for (let step = 0; step < 14; step += 1) {
          await page.keyboard.press("Shift+Tab");
          await expect
            .poll(() => focusInside(drawer), {
              timeout: 2_000,
              message: `Shift+Tab ${step + 1} stays in the drawer`,
            })
            .toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
        await expect(toggle(page), "Escape returns focus to the toggle").toBeFocused();

        await toggle(page).click();
        await drawer.getByRole("button", { name: "Close" }).click();
        await expect(drawer).toBeHidden();
        await expect(toggle(page), "Close returns focus to the toggle").toBeFocused();

        await toggle(page).click();
        await drawer.getByRole("link", { name: "Roadmap", exact: true }).click();
        await expect(drawer).toBeHidden();
        await expect(page).toHaveURL(/\/roadmap$/);
        await expect(
          page.getByRole("heading", { level: 1, name: /Roadmap/ }),
          "navigating focuses the destination heading",
        ).toBeFocused();
      } finally {
        await target.close();
      }
    });
  }
});
