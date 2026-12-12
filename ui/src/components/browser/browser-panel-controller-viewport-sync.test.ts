import { beforeEach, expect, it, vi } from "vitest";
import { resizeBrowserViewport } from "./browser-client.ts";
import {
  createBrowserClient,
  createView,
  setupBrowserPanelTestCleanup,
  stubScreenshotMedia,
  TestBrowserPanelHost,
  type BrowserRequestEnvelope,
} from "./browser-panel-controller-test-support.ts";
import { panelScenario } from "./browser-panel-stream.test-support.ts";

setupBrowserPanelTestCleanup();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  stubScreenshotMedia();
});

const url = "https://example.test/t";
const targetId = "tab-a";
const tab = { targetId, url };
const metrics = (cssWidth: number, cssHeight: number) => ({ result: { cssWidth, cssHeight, url } });
const screenshot = (id: string) => ({ path: "/fresh.png", targetId: id, url });

function scenario(
  routes: Record<string, (request: BrowserRequestEnvelope) => unknown>,
  activeTargetId?: string,
) {
  const state = panelScenario(activeTargetId, undefined, routes);
  if (activeTargetId) {
    state.controller.canAutoResizeViewport = true;
  }
  return state;
}

it.each([false, true, undefined])(
  "only auto-fits a browser whose owner allows it (canAutoResizeViewport=%s)",
  async (canAutoResizeViewport) => {
    const { client, request, host, controller, actions } = scenario({
      "/tabs": () => ({ running: true, canAutoResizeViewport, tabs: [tab] }),
      "/screenshot": () => screenshot(targetId),
      evaluate: () => metrics(1200, 800),
      resize: () => ({ ok: true }),
      clickCoords: () => ({ ok: true }),
    });
    controller.handleViewportResize(600, 400);
    await controller.refreshAll();
    await vi.advanceTimersByTimeAsync(300);
    expect(controller.view?.metrics).toMatchObject({ cssWidth: 1200, cssHeight: 800 });
    expect(actions("resize")).toHaveLength(canAutoResizeViewport ? 1 : 0);

    controller.handleViewportResize(300, 200);
    await vi.advanceTimersByTimeAsync(300);
    expect(actions("resize")).toHaveLength(canAutoResizeViewport ? 2 : 0);

    // Local scaling still maps a quarter-frame click to the original CSS viewport.
    const stage = host.renderRoot.querySelector<HTMLElement>(".bp-stage")!;
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 200));
    controller.input.handleStageClick(new MouseEvent("click", { clientX: 75, clientY: 50 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(actions("clickCoords")).toEqual([{ kind: "clickCoords", targetId, x: 300, y: 200 }]);

    // The preview policy must not suppress an intentional resize command.
    request.mockClear();
    await resizeBrowserViewport(client, { targetId, width: 900, height: 600 });
    expect(actions("resize")).toEqual([{ kind: "resize", targetId, width: 900, height: 600 }]);
    controller.suspendView();
  },
);

it("forwards shared page input without fitting the remote viewport to the viewer", async () => {
  const actions: BrowserRequestEnvelope[] = [];
  const { client } = createBrowserClient(
    async (request) => {
      if (request.path === "/screenshot") {
        return screenshot(targetId);
      }
      if (request.body?.kind === "resize" || request.query?.operatorInput) {
        actions.push(request);
        return { ok: true, sent: 1 };
      }
      return metrics(700, 800);
    },
    { sessionScoped: true },
  );
  const host = new TestBrowserPanelHost(client);
  host.dashboardTarget = { name: "shared", sessionKey: "s", instanceId: "i", sessionScoped: true };
  const panel = host.createPanel();
  panel.synchronizeClient();
  panel.activeTargetId = targetId;
  panel.canAutoResizeViewport = true;
  const frame = (width: number) =>
    panel.setState("view", {
      ...createView(targetId),
      metrics: { cssWidth: width, cssHeight: 800, url, title: "Test" },
    });
  frame(1280);
  panel.handleViewportResize(450, 800);
  await vi.advanceTimersByTimeAsync(300);
  frame(450);
  await vi.advanceTimersByTimeAsync(300);
  frame(700);
  await vi.advanceTimersByTimeAsync(600);
  expect(actions).toHaveLength(1);
  panel.input.handleStageClick(new MouseEvent("click", { clientX: 25, clientY: 50 }));
  panel.input.handleWheel(new WheelEvent("wheel", { deltaY: 60, cancelable: true }));
  await vi.advanceTimersByTimeAsync(600);
  expect(actions).toMatchObject([
    { body: { kind: "resize", width: 450, height: 800 }, query: { operatorInput: false } },
    { path: "/operator/input", body: { inputs: [{ kind: "clickCoords", x: 175, y: 400 }] } },
    { body: { kind: "evaluate" }, query: { operatorInput: true } },
  ]);
  panel.handleViewportResize(640, 800);
  await vi.advanceTimersByTimeAsync(300);
  expect(actions[3]).toMatchObject({
    body: { kind: "resize", width: 640, height: 800 },
    query: { operatorInput: false },
  });
  panel.suspendView();
});

it("drops a debounced resize when the dock closes before it fires", async () => {
  const { host, controller, actions } = scenario({ resize: () => ({ ok: true }) }, targetId);

  controller.handleViewportResize(640, 480);
  host.open = false;
  await vi.advanceTimersByTimeAsync(300);

  expect(actions("resize")).toHaveLength(0);
});

it("re-syncs a revisited tab after its document changed size elsewhere", async () => {
  let revisitedA = false;
  const { controller, actions } = scenario(
    {
      "/screenshot": (request) => screenshot(String(request.body?.targetId)),
      "/tabs/focus": () => ({ ok: true }),
      resize: () => ({ ok: true }),
      evaluate: (request) =>
        request.body?.targetId === targetId && revisitedA ? metrics(900, 600) : metrics(700, 500),
    },
    targetId,
  );

  controller.handleViewportResize(700, 500);
  await vi.advanceTimersByTimeAsync(300);
  expect(actions("resize")).toHaveLength(1);

  async function selectTab(id: string) {
    const pending = controller.selectTab(id);
    await vi.advanceTimersByTimeAsync(0);
    await pending;
    await vi.advanceTimersByTimeAsync(300);
  }
  await selectTab("tab-b");
  revisitedA = true;
  await selectTab(targetId);

  const resizes = actions("resize");
  expect(resizes.at(-1)).toEqual({ kind: "resize", targetId, width: 700, height: 500 });
  expect(resizes.filter((body) => body?.targetId === targetId)).toHaveLength(2);
});
