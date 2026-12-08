// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FRAMEWORK_CONFIG,
  UX_BACKGROUND_SYNC_EVENT,
  UX_PROMPT_NEGATIVE_GUARDRAIL,
  normalizeFrameworkConfig,
  type FrameworkConfig,
  type IdentityUser,
} from "@dianzi/shared";
import App, { LoginPage } from "./App";
import { ConfirmDialog, type ConfirmDialogRequest } from "./components/ConfirmDialog";
import { adminEpisodeLogger } from "./lib/ux";
import { ConfigPage } from "./pages/ConfigPage";
import { FlagsPage } from "./pages/FlagsPage";
import { UsersPage } from "./pages/UsersPage";

type FetchInitLike = { method?: string; body?: string; signal?: AbortSignal | null };

const currentDir = dirname(fileURLToPath(import.meta.url));
const EMOJI_RE = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/;

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|css|html)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const adminUser: IdentityUser = {
  id: "u-admin",
  accountId: "a-admin",
  profileId: "p-admin",
  username: "admin",
  email: "admin@dianzi.test",
  name: "管理员",
  site: "default",
  role: "admin",
  globalLevel: "admin",
  emailVerified: true,
};

describe("admin-console Minimal UX Motion Guard & pure framework invariants", () => {
  beforeEach(() => {
    localStorage.clear();
    adminEpisodeLogger.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("enforces novalidate focus, never-disabled CTA, IME 500ms guard, and prompt guardrail on LoginPage", () => {
    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} />);

    const form = document.querySelector("#admin-login-form") as HTMLFormElement | null;
    const username = document.querySelector("#admin-login-username") as HTMLInputElement | null;
    const password = document.querySelector("#admin-login-password") as HTMLInputElement | null;
    const submitBtn = document.querySelector("#admin-login-submit") as HTMLButtonElement | null;
    const checkupDrawer = document.querySelector("#admin-checkup-drawer") as HTMLDialogElement | null;
    const aiPrompt = document.querySelector("#admin-ai-prompt") as HTMLElement | null;

    expect(form).not.toBeNull();
    expect(form?.noValidate).toBe(true);
    expect(form?.classList.contains("stage-shell")).toBe(true);
    expect(submitBtn).not.toBeNull();
    expect(submitBtn?.disabled).toBe(false);
    expect(checkupDrawer?.open).toBe(false);
    expect(aiPrompt?.textContent).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);

    // Default single workspace renders quiet indicator instead of redundant 1-option select
    expect(document.querySelector("#admin-login-workspace-indicator")).not.toBeNull();
    expect(document.querySelector("#admin-login-workspace")).toBeNull();

    // No error alerts visible at rest
    expect(document.querySelector('[role="alert"]')).toBeNull();

    // Empty submit focuses username and reveals accessible inline error
    fireEvent.click(submitBtn!);
    expect(document.activeElement).toBe(username);
    expect(username?.getAttribute("aria-invalid")).toBe("true");
    expect(username?.getAttribute("aria-describedby")).toBe("admin-login-username-error");
    expect(document.querySelector("#admin-login-username-error")?.textContent).toContain("请输入用户名或邮箱");

    // Fill username and submit with empty password -> focuses password
    fireEvent.change(username!, { target: { value: "admin" } });
    expect(username?.getAttribute("aria-invalid")).toBe("false");
    fireEvent.click(submitBtn!);
    expect(document.activeElement).toBe(password);
    expect(password?.getAttribute("aria-invalid")).toBe("true");
    expect(password?.getAttribute("aria-describedby")).toBe("admin-login-password-error");

    // WebKit 500ms IME Enter guard: non-Enter keys during composition MUST NOT be prevented,
    // while Enter during composition and the first Enter < 500ms after compositionend ARE prevented once
    fireEvent.compositionStart(username!);
    for (const nonEnterKey of ["a", "Backspace", " "]) {
      const nonEnterEvent = new KeyboardEvent("keydown", {
        key: nonEnterKey,
        bubbles: true,
        cancelable: true,
        isComposing: true,
      });
      username!.dispatchEvent(nonEnterEvent);
      expect(
        nonEnterEvent.defaultPrevented,
        `Non-Enter key "${nonEnterKey}" should not be prevented during composition`,
      ).toBe(false);
    }

    const composingEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    username!.dispatchEvent(composingEnter);
    expect(composingEnter.defaultPrevented).toBe(true);

    fireEvent.compositionEnd(username!);
    const postCompFirstEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: false,
    });
    username!.dispatchEvent(postCompFirstEnter);
    expect(postCompFirstEnter.defaultPrevented).toBe(true);

    const postCompSecondEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: false,
    });
    username!.dispatchEvent(postCompSecondEnter);
    expect(postCompSecondEnter.defaultPrevented).toBe(false);
    expect(onLogin).not.toHaveBeenCalled();
  });

  it("pins dirty login username against ux:background-sync clobbering (TB-06)", () => {
    render(<LoginPage onLogin={vi.fn()} />);
    const username = document.querySelector("#admin-login-username") as HTMLInputElement;

    username.value = "203.0.113.199";
    username.dispatchEvent(new Event("input", { bubbles: true }));
    expect(username.getAttribute("data-user-dirty")).toBe("true");

    act(() => {
      window.dispatchEvent(
        new CustomEvent(UX_BACKGROUND_SYNC_EVENT, { detail: { incomingValue: "clobbered-by-sync" } }),
      );
    });

    expect(username.value).toBe("203.0.113.199");
  });

  it("aborts in-flight login via AbortController in <= 200ms", async () => {
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: FetchInitLike) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise(() => {
        // intentionally pending until aborted
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const onLogin = vi.fn();
    render(<LoginPage onLogin={onLogin} />);

    fireEvent.change(document.querySelector("#admin-login-username")!, { target: { value: "admin" } });
    fireEvent.change(document.querySelector("#admin-login-password")!, { target: { value: "pass1234" } });
    fireEvent.click(document.querySelector("#admin-login-submit")!);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "取消登录" })).toBeTruthy();
    });

    const started = performance.now();
    fireEvent.click(screen.getByRole("button", { name: "取消登录" }));
    const elapsed = performance.now() - started;

    expect(elapsed).toBeLessThan(200);
    expect(capturedSignal?.aborted).toBe(true);
    expect(onLogin).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "取消登录" })).toBeNull();
  });

  it("collapses secondary admin navigation at rest and renders single-workspace indicator when 1 workspace is configured", async () => {
    localStorage.setItem("admin_session", JSON.stringify({ token: "jwt-ok", user: adminUser }));
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/api/framework/config")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: DEFAULT_FRAMEWORK_CONFIG }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: { reviewPendingCount: 3, auditLogCount: 12, userCount: 8, contentCount: 25 },
          }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText("点子框架控制台")).toBeTruthy();
    expect(document.querySelector("#admin-workspace-indicator")?.textContent).toContain("默认空间");
    expect(document.querySelector("#admin-workspace-switcher")).toBeNull();

    const secondaryNav = document.querySelector("#admin-secondary-nav") as HTMLElement | null;
    expect(secondaryNav).not.toBeNull();
    expect(secondaryNav?.hidden).toBe(true);

    const moreButtons = screen.getAllByRole("button", { name: "更多" });
    fireEvent.click(moreButtons[0]);
    expect(secondaryNav?.hidden).toBe(false);
  });

  it("renders dynamic brand title and multi-workspace switcher from FrameworkConfig", async () => {
    localStorage.setItem("admin_session", JSON.stringify({ token: "jwt-ok", user: adminUser }));
    const multiWorkspaceConfig: FrameworkConfig = normalizeFrameworkConfig({
      brand: {
        name: "Nebula Studio",
        shortName: "Nebula",
        tagline: "可扩展研发协作框架",
      },
      workspaces: [
        { id: "default", label: "主工作区" },
        { id: "lab", label: "实验空间" },
      ],
    });

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/api/framework/config")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: multiWorkspaceConfig }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: { reviewPendingCount: 1, auditLogCount: 2, userCount: 3, contentCount: 4 },
          }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Nebula Studio 控制台")).toBeTruthy();
      expect(document.querySelector("#admin-workspace-switcher")).not.toBeNull();
    });

    const labButton = screen.getByRole("button", { name: "实验空间" });
    const allButton = screen.getByRole("button", { name: "全部" });
    expect(labButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(labButton);
    expect(labButton.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(allButton);
    expect(allButton.getAttribute("aria-pressed")).toBe("true");
  });

  it("shows workspace selector on LoginPage when multiple workspaces are configured", () => {
    const multiConfig = normalizeFrameworkConfig({
      brand: { name: "Orbit Framework" },
      workspaces: [
        { id: "default", label: "主工作区" },
        { id: "staging", label: "预发空间" },
      ],
    });
    render(<LoginPage onLogin={vi.fn()} frameworkConfig={multiConfig} />);
    expect(screen.getByText("Orbit Framework 控制台")).toBeTruthy();
    const select = document.querySelector("#admin-login-workspace") as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    expect(select?.options.length).toBe(2);
    expect(select?.value).toBe("default");
    fireEvent.change(select!, { target: { value: "staging" } });
    expect(select?.value).toBe("staging");
  });

  it("handles L3 ConfirmDialog cancel (ESC / button) losslessly in <= 200ms and confirms explicitly", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const req: ConfirmDialogRequest = {
      title: "确认禁用账号",
      impactScope: "禁用后用户将立即退出登录并无法访问系统。",
      targetSummary: "用户 demo · ID 42",
      confirmLabel: "确认禁用",
      tone: "danger",
      actionName: "test_disable",
    };

    const { rerender } = render(
      <ConfirmDialog request={req} onConfirm={onConfirm} onCancel={onCancel} />,
    );

    const dialog = document.querySelector("dialog[data-ux-confirm-dialog]") as HTMLDialogElement;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("禁用后用户将立即退出登录");

    const cancelStart = performance.now();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(performance.now() - cancelStart).toBeLessThan(200);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    // Reopen and cancel via native ESC cancel event
    rerender(<ConfirmDialog request={null} onConfirm={onConfirm} onCancel={onCancel} />);
    rerender(<ConfirmDialog request={req} onConfirm={onConfirm} onCancel={onCancel} />);
    act(() => {
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();

    // Reopen and confirm
    rerender(<ConfirmDialog request={null} onConfirm={onConfirm} onCancel={onCancel} />);
    rerender(<ConfirmDialog request={req} onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "确认禁用" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("edits live FrameworkConfig in ConfigPage with novalidate, IME guard, data-user-dirty anti-clobber, and L3 confirm PUT", async () => {
    let serverConfig: FrameworkConfig = normalizeFrameworkConfig({
      brand: {
        name: "Alpha Framework",
        tagline: "初始标语",
      },
    });
    const onFrameworkConfigChange = vi.fn();

    const fetchMock = vi.fn().mockImplementation((url: string, init?: FetchInitLike) => {
      if (url.includes("/api/admin/framework-config") && init?.method === "PUT") {
        serverConfig = normalizeFrameworkConfig(JSON.parse(init.body ?? "{}"));
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: serverConfig }),
        });
      }
      if (url.includes("/api/framework/config")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: serverConfig }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ ok: true, data: { items: [] } }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ConfigPage
        site="default"
        token="jwt-ok"
        onFrameworkConfigChange={onFrameworkConfigChange}
      />,
    );

    const brandInput = (await waitFor(() => {
      const el = document.querySelector("#admin-fw-brand-name") as HTMLInputElement | null;
      expect(el?.value).toBe("Alpha Framework");
      return el;
    })) as HTMLInputElement;

    const form = document.querySelector("#admin-framework-config-form") as HTMLFormElement | null;
    expect(form?.noValidate).toBe(true);

    // WebKit 500ms IME Enter guard on FrameworkConfig input
    fireEvent.compositionStart(brandInput);
    const composingEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    brandInput.dispatchEvent(composingEnter);
    expect(composingEnter.defaultPrevented).toBe(true);
    fireEvent.compositionEnd(brandInput);

    // novalidate validation: empty brand name focuses input and blocks PUT
    fireEvent.change(brandInput, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "保存框架配置" }));
    expect(document.activeElement).toBe(brandInput);
    expect(brandInput.getAttribute("aria-invalid")).toBe("true");
    expect(brandInput.getAttribute("aria-describedby")).toBe("admin-fw-brand-name-error");
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PUT")).toHaveLength(0);

    // Dirty input anti-clobber under ux:background-sync
    brandInput.value = "Beta Workspace";
    brandInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(brandInput.getAttribute("data-user-dirty")).toBe("true");

    serverConfig = normalizeFrameworkConfig({ brand: { name: "Server Overwrite Attempt" } });
    await act(async () => {
      window.dispatchEvent(new CustomEvent(UX_BACKGROUND_SYNC_EVENT));
      await Promise.resolve();
    });
    expect(brandInput.value).toBe("Beta Workspace");

    // Toggle a feature switch and add a post tag
    const ideasSwitch = document.querySelector("#admin-fw-feature-ideasEnabled") as HTMLButtonElement;
    expect(ideasSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(ideasSwitch);
    expect(ideasSwitch.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(document.querySelector("#admin-fw-add-tag")!);
    expect(document.querySelector("#admin-fw-tag-id-4")).not.toBeNull();

    // Submit -> opens L3 ConfirmDialog, does NOT immediately PUT
    fireEvent.click(screen.getByRole("button", { name: "保存框架配置" }));
    expect(screen.getByText("确认更新框架运行时配置")).toBeTruthy();
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PUT")).toHaveLength(0);

    // Cancel -> still 0 PUTs and human edit preserved
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PUT")).toHaveLength(0);
    expect(brandInput.value).toBe("Beta Workspace");

    // Save again and confirm -> sends PUT /api/admin/framework-config
    fireEvent.click(screen.getByRole("button", { name: "保存框架配置" }));
    fireEvent.click(screen.getByRole("button", { name: "确认应用" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PUT")).toHaveLength(1);
    });
    const putCall = fetchMock.mock.calls.find((c) => (c[1] as FetchInitLike | undefined)?.method === "PUT");
    const sentBody = JSON.parse((putCall?.[1] as FetchInitLike).body ?? "{}") as FrameworkConfig;
    expect(sentBody.brand.name).toBe("Beta Workspace");
    expect(sentBody.features.ideasEnabled).toBe(false);
    expect(sentBody.postTags.length).toBe(5);
    expect(onFrameworkConfigChange).toHaveBeenCalledTimes(1);
  });

  it("protects #admin-config-value dirty edits from ux:background-sync and requires L3 confirm before PATCH", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: FetchInitLike) => {
      if (init?.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: { id: "cfg-1" } }),
        });
      }
      if (url.includes("/api/framework/config")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, data: DEFAULT_FRAMEWORK_CONFIG }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: {
              items: [
                {
                  id: "cfg-1",
                  site: "default",
                  key: "workspace.banner",
                  value: { title: "server-v1" },
                  updatedAt: "2026-12-08T00:00:00.000Z",
                },
              ],
            },
          }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ConfigPage site="default" token="jwt-ok" />);

    const textarea = (await waitFor(() => {
      const el = document.querySelector("#admin-config-value") as HTMLTextAreaElement | null;
      expect(el).not.toBeNull();
      return el;
    })) as HTMLTextAreaElement;

    const editedJson = '{\n  "title": "human-edit"\n}';
    textarea.value = editedJson;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    expect(textarea.getAttribute("data-user-dirty")).toBe("true");

    // Trigger background sync returning server-v1 -> must NOT overwrite human edit
    await act(async () => {
      window.dispatchEvent(new CustomEvent(UX_BACKGROUND_SYNC_EVENT));
      await Promise.resolve();
    });
    expect(textarea.value).toBe(editedJson);

    // Click Save -> opens L3 ConfirmDialog, does NOT immediately PATCH
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);
    expect(screen.getByText("确认覆写工作区配置")).toBeTruthy();

    // Cancel -> still 0 PATCH calls
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);

    // Save again and confirm -> executes PATCH
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    fireEvent.click(screen.getByRole("button", { name: "确认保存" }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(1);
    });
  });

  it("gates destructive user disable and feature flag toggle behind L3 ConfirmDialog", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: FetchInitLike) => {
      if (init?.method === "PATCH") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, data: {} }) });
      }
      if (url.includes("/api/admin/users")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              ok: true,
              data: {
                items: [
                  {
                    id: "u-2",
                    username: "alice",
                    email: "alice@dianzi.test",
                    name: "Alice",
                    site: "default",
                    role: "user",
                    disabled: false,
                  },
                ],
              },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: {
              items: [
                {
                  id: "flag-1",
                  site: "default",
                  key: "ai.search",
                  enabled: true,
                  description: "AI 检索",
                  updatedAt: "2026-12-08T00:00:00.000Z",
                },
              ],
            },
          }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(<UsersPage site="default" token="jwt-ok" currentUser={adminUser} />);
    const disableBtn = await screen.findByRole("button", { name: "禁用" });
    fireEvent.click(disableBtn);
    expect(screen.getByText("确认禁用用户账号")).toBeTruthy();
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);
    unmount();

    render(<FlagsPage site="default" token="jwt-ok" />);
    const flagBtns = await screen.findAllByRole("button", { name: "关闭 ai.search" });
    fireEvent.click(flagBtns[0]);
    expect(screen.getByText("确认关闭功能开关")).toBeTruthy();
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(fetchMock.mock.calls.filter((c) => (c[1] as FetchInitLike | undefined)?.method === "PATCH")).toHaveLength(0);
  });

  it("contains zero emojis across all admin-console source files", () => {
    const packageRoot = resolve(currentDir, "..");
    const files = collectSourceFiles(packageRoot);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(EMOJI_RE.test(content), `Emoji found in ${file}`).toBe(false);
    }
  });
});
