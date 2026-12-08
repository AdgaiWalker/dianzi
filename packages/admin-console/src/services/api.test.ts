import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKSPACE_HEADER } from "@dianzi/shared";

describe("admin api client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("uses VITE_API_BASE_URL and sends the framework workspace header", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ ok: true, data: { id: "1" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { requestApi } = await import("./api");

    await requestApi("/api/identity/me", "team-alpha", "token");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/api/identity/me",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          [WORKSPACE_HEADER]: "team-alpha",
          Authorization: "Bearer token",
        }),
      }),
    );
  });

  it("reads and updates FrameworkConfig via canonical framework endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: { brand: { name: "Acme Hub" } },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            data: { brand: { name: "Acme Hub v2" } },
          }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const { getFrameworkConfig, updateFrameworkConfig } = await import("./api");

    const loaded = await getFrameworkConfig("default");
    expect(loaded.brand.name).toBe("Acme Hub");
    expect(loaded.workspaces.length).toBeGreaterThan(0);

    const saved = await updateFrameworkConfig("default", "jwt-admin", {
      brand: { ...loaded.brand, name: "Acme Hub v2" },
    });
    expect(saved.brand.name).toBe("Acme Hub v2");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/framework/config",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/admin/framework-config",
      expect.objectContaining({ method: "PUT" }),
    );
  });
});
