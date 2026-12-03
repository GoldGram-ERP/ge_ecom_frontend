import { type NextFetchEvent, NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readLocaleSegment } from "./lib/seo";
import { proxy } from "./proxy";

const call = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost${path}`, { headers }), {} as NextFetchEvent);

// What the backend receives: Next passes the request headers the proxy chose as x-middleware-request-*.
async function forwarded(headers: Record<string, string>) {
  const response = await call("/api/auth/login", headers);
  const kept = response.headers.get("x-middleware-override-headers")!.split(",");
  const sent = (name: string) => (kept.includes(name) ? response.headers.get(`x-middleware-request-${name}`) : null);
  return { ip: sent("x-gg-client-ip"), key: sent("x-gg-proxy-key"), cookie: sent("cookie") };
}

const forged = { "x-gg-client-ip": "6.6.6.6", "x-gg-proxy-key": "forged" };

describe("calls forwarded to the backend", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("carry the first x-forwarded-for entry and the shared key, never the browser's own", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "s3cret");
    expect(await forwarded({ ...forged, "x-forwarded-for": "203.0.113.7, 10.0.0.1", cookie: "gg_session=a" })).toEqual({ ip: "203.0.113.7", key: "s3cret", cookie: "gg_session=a" });
  });

  it("fall back to x-real-ip", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "s3cret");
    expect(await forwarded({ ...forged, "x-real-ip": "198.51.100.4" })).toMatchObject({ ip: "198.51.100.4", key: "s3cret" });
  });

  it("carry nothing extra without the secret, and still drop what the browser sent", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "");
    expect(await forwarded({ ...forged, "x-forwarded-for": "203.0.113.7" })).toMatchObject({ ip: null, key: null });
  });

  it("never include the staff API, in any letter case", async () => {
    for (const path of ["/api/admin", "/api/admin/orders", "/api/Admin/auth/login", "/api/ADMIN/"]) {
      expect((await call(path)).status, path).toBe(404);
    }
    for (const path of ["/api/administrator", "/api/products/1/images/2"]) {
      expect((await call(path)).status, path).toBe(200);
    }
  });
});

describe("the session check of a guest", () => {
  it("is answered here as a guest, without asking the backend and without an error", async () => {
    const response = await call("/api/auth/me");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-middleware-next")).toBeNull();
  });

  it("goes to the backend once there is a session cookie, and for every other call", async () => {
    expect((await call("/api/auth/me", { cookie: "gg_session=a" })).headers.get("x-middleware-next")).toBe("1");
    expect((await call("/api/orders/mine")).headers.get("x-middleware-next")).toBe("1");
    const post = await proxy(new NextRequest("http://localhost/api/auth/me", { method: "POST" }), {} as NextFetchEvent);
    expect(post.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("pages are cached by their path (TEC-02)", () => {
  // Where the page is rendered from: the internal path of the rewrite, null when the address is kept.
  const rendered = async (path: string) => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no backend in tests")));
    const response = await call(path);
    vi.unstubAllGlobals();
    const to = response.headers.get("x-middleware-rewrite");
    return { to: to ? new URL(to).pathname : null, query: response.headers.get("x-middleware-request-x-gg-query") };
  };

  it("a clean address, with or without tracking parameters, is one shared page", async () => {
    expect((await rendered("/gold-bars")).to).toBe("/ar/gold-bars");
    expect((await rendered("/gold-bars?utm_source=news&gclid=1")).to).toBe("/ar/gold-bars");
    expect((await rendered("/")).to).toBe("/ar");
    expect((await rendered("/en/faq?fbclid=x&page=1")).to).toBeNull();
  });

  it("a filter or a page number is its own page, told apart by the language segment", async () => {
    const page2 = await rendered("/en/guides?utm_source=x&page=2");
    expect(page2.to).toMatch(/^\/en~[A-Za-z0-9_-]+\/guides$/);
    expect(readLocaleSegment(page2.to!.split("/")[1])).toEqual({ locale: "en", query: "page=2" });
    const shop = await rendered("/shop?w=small&m=gold");
    expect(readLocaleSegment(shop.to!.split("/")[1])).toEqual({ locale: "ar", query: "m=gold&w=small" });
  });

  it("an invented query gets the clean page and a noindex header, never a cached copy of its own", async () => {
    expect((await rendered("/?x=1")).to).toBe("/ar");
    expect((await rendered("/gold-bars?zz=junk&page=2")).to).toBe("/ar/gold-bars");
    expect((await rendered("/en/shop?c=coin&id=7")).to).toBeNull();
    const junk = await proxy(new NextRequest("https://goldgram.eg/gold-bars?zz=junk"), {} as NextFetchEvent);
    expect(junk.headers.get("x-robots-tag")).toBe("noindex, follow");
    const real = await proxy(new NextRequest("https://goldgram.eg/shop?m=gold"), {} as NextFetchEvent);
    expect(real.headers.get("x-robots-tag")).toBeNull();
    const clean = await proxy(new NextRequest("https://goldgram.eg/gold-bars?utm_source=x"), {} as NextFetchEvent);
    expect(clean.headers.get("x-robots-tag")).toBeNull();
  });

  it("a private page is never a cached copy: its query stays in the request", async () => {
    expect(await rendered("/sign-up?next=checkout&email=a%40b.co")).toEqual({ to: "/ar/sign-up", query: "email=a%40b.co&next=checkout" });
    expect(await rendered("/en/reset-password?token=abc")).toEqual({ to: null, query: "token=abc" });
    expect((await rendered("/account?tab=profile")).to).toBe("/ar/account");
  });

  it("an internal segment cannot be asked for from outside", async () => {
    expect((await rendered("/en~cGFnZT0y/guides")).to).toBe("/ar/en~cGFnZT0y/guides");
  });
});

describe("plain http (TEC-03)", () => {
  it("goes to https on the bare domain in one hop, path and query kept", async () => {
    for (const host of ["goldgram.eg", "www.goldgram.eg"]) {
      const response = await call("/en/shop?page=2", { host, "cf-visitor": '{"scheme":"http"}' });
      expect(response.status, host).toBe(308);
      expect(response.headers.get("location"), host).toBe("https://goldgram.eg/en/shop?page=2");
    }
    const viaProto = await call("/", { host: "goldgram.eg", "x-forwarded-proto": "http" });
    expect(viaProto.headers.get("location")).toBe("https://goldgram.eg/");
  });

  it("leaves https, unknown schemes and other hosts alone", async () => {
    expect((await call("/en", { host: "goldgram.eg", "cf-visitor": '{"scheme":"https"}', "x-forwarded-proto": "http" })).status).not.toBe(308);
    expect((await call("/en", { host: "goldgram.eg" })).status).not.toBe(308);
    expect((await call("/en", { host: "localhost:3100", "x-forwarded-proto": "http" })).status).not.toBe(308);
  });
});

describe("the dashboard's redirect rules on Cloudflare Workers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  // A fresh copy of the module: a new isolate that has never loaded the rules.
  const freshProxy = async () => {
    vi.resetModules();
    return (await import("./proxy")).proxy;
  };
  const rulesResponse = () => new Response(JSON.stringify([{ from: "/old", to: "/new", type: 301 }]), { status: 200 });

  it("never makes a request wait on another request's fetch (Workers kills it with a 500)", async () => {
    const pending: Array<(r: Response) => void> = [];
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => pending.push(resolve)));
    const fresh = await freshProxy();
    const event = { waitUntil: vi.fn() } as unknown as NextFetchEvent;
    const a = fresh(new NextRequest("http://localhost/old"), event);
    const b = fresh(new NextRequest("http://localhost/gold-bars"), event);
    await vi.waitFor(() => expect(pending).toHaveLength(2)); // one fetch per request, none shared
    pending.forEach((resolve) => resolve(rulesResponse()));
    expect((await a).headers.get("location")).toBe("http://localhost/new");
    expect((await b).headers.get("x-middleware-rewrite")).toContain("/ar/gold-bars");
  });

  it("refreshes in the background through waitUntil, once a minute", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, rulesResponse()));
    vi.useFakeTimers({ toFake: ["Date"] });
    const fresh = await freshProxy();
    const waitUntil = vi.fn();
    const event = { waitUntil } as unknown as NextFetchEvent;
    await fresh(new NextRequest("http://localhost/gold-bars"), event);
    expect(calls).toBe(1);
    vi.setSystemTime(Date.now() + 61_000);
    await fresh(new NextRequest("http://localhost/gold-bars"), event);
    await fresh(new NextRequest("http://localhost/gold-bars"), event);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(calls).toBe(2);
  });
});
