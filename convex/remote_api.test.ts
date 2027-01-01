import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function addRegisteredServer(
  t: ReturnType<typeof convexTest>,
  endpointHost = "api.example.com",
  registered = true,
) {
  return await t.run((ctx) =>
    ctx.db.insert("network_servers", {
      name: "Remote server",
      endpointHost,
      wireguardPort: 51820,
      tunnelSubnet: "10.200.0.0/24",
      serverTunnelIp: "10.200.0.1",
      radiusSecret: "radius-secret",
      registrationToken: "server-token",
      ...(registered ? { registeredAt: new Date().toISOString() } : {}),
      createdAt: new Date().toISOString(),
    }),
  );
}

describe("remote server REST requests", () => {
  it("sends authenticated JSON requests to the configured HTTPS host", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t);
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response('{"status":"ok"}', {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await t.action(internal.servers.requestRemoteApi, {
      id,
      path: "/api/v1/status",
      method: "POST",
      query: { detail: "full" },
      body: '{"probe":true}',
    });

    expect(result).toEqual({
      status: 200,
      ok: true,
      contentType: "application/json",
      body: '{"status":"ok"}',
    });
    const [requestUrl, requestInit] = fetchMock.mock.calls[0];
    expect(String(requestUrl)).toBe(
      "https://api.example.com/api/v1/status?detail=full",
    );
    expect(requestInit).toMatchObject({
      method: "POST",
      redirect: "manual",
      body: '{"probe":true}',
    });
    const requestHeaders = new Headers(requestInit?.headers);
    expect(requestHeaders.get("authorization")).toBe("Bearer server-token");
    expect(requestHeaders.get("content-type")).toBe("application/json");
  });

  it("rejects paths outside the versioned API namespace", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      t.action(internal.servers.requestRemoteApi, {
        id,
        path: "https://attacker.example/api/v1/status",
        method: "GET",
      }),
    ).rejects.toThrow(/paths must be under \/api\/v1/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call a server until it has registered", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t, "api.example.com", false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      t.action(internal.servers.requestRemoteApi, {
        id,
        path: "/api/v1/health",
        method: "GET",
      }),
    ).rejects.toThrow(/has not registered yet/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON request bodies before making a request", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      t.action(internal.servers.requestRemoteApi, {
        id,
        path: "/api/v1/status",
        method: "POST",
        body: "{invalid",
      }),
    ).rejects.toThrow(/valid JSON/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects private server addresses instead of making an outbound request", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t, "127.0.0.1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      t.action(internal.servers.requestRemoteApi, {
        id,
        path: "/api/v1/health",
        method: "GET",
      }),
    ).rejects.toThrow(/public HTTPS hostname/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not follow redirects returned by a remote server", async () => {
    const t = convexTest(schema, modules);
    const id = await addRegisteredServer(t);
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://other.example/path" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await t.action(internal.servers.requestRemoteApi, {
      id,
      path: "/api/v1/health",
      method: "GET",
    });

    expect(result.status).toBe(302);
    const [, requestInit] = fetchMock.mock.calls[0];
    expect(requestInit?.redirect).toBe("manual");
  });
});
