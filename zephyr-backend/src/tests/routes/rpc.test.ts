// zephyr-backend/src/tests/routes/rpc.test.ts
//
// Unit tests for the RPC proxy's caching + coalescing layer (see
// src/routes/rpc.ts). These verify we reduce upstream/Helius calls — the whole
// point of the 429 fix — without mocking React (this is backend, Jest).
import { fetchUpstream, _resetRpcCachesForTests } from "../../routes/rpc";

jest.mock("@zephyr/core", () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    http: jest.fn(),
  },
}));

// Keep a handle on the real fetch so we can restore it after the suite.
const originalFetch = globalThis.fetch;

function mockUpstreamResponses(status: number, body: unknown): jest.Mock {
  const mock = jest.fn().mockResolvedValue({
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });
  globalThis.fetch = mock as unknown as typeof fetch;
  return mock;
}

describe("rpc proxy caching + coalescing", () => {
  beforeEach(() => {
    _resetRpcCachesForTests();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it("serves a repeated identical read from cache instead of hitting upstream again", async () => {
    const fetchMock = mockUpstreamResponses(200, {
      jsonrpc: "2.0",
      result: 1234567890,
      id: 1,
    });

    const first = await fetchUpstream("getBalance", ["AjRyzCdgFr"], 1);

    expect(first.status).toBe(200);
    expect((first.data as { result: number }).result).toBe(1234567890);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Same method + params within the TTL: served from cache, no upstream call.
    const second = await fetchUpstream("getBalance", ["AjRyzCdgFr"], 2);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("coalesces concurrent identical requests into a single upstream call", async () => {
    const fetchMock = mockUpstreamResponses(200, {
      jsonrpc: "2.0",
      result: { amount: "1000000", decimals: 9 },
      id: 1,
    });

    const results = await Promise.all([
      fetchUpstream("getTokenAccountBalance", ["ATADvAuA"], 1),
      fetchUpstream("getTokenAccountBalance", ["ATADvAuA"], 2),
    ]);

    // Both resolved by the SAME shared upstream promise.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results[0].status).toBe(200);
    expect(results[1]).toEqual(results[0]);
  });

  it("does NOT cache non-200 (e.g. 429) upstream responses", async () => {
    const fetchMock = mockUpstreamResponses(429, JSON.stringify({ error: "Too Many Requests" }));

    const first = await fetchUpstream("getBalance", ["AjRyzCdgFr"], 1);
    expect(first.status).toBe(429);

    const second = await fetchUpstream("getBalance", ["AjRyzCdgFr"], 2);
    expect(second.status).toBe(429);

    // Not cached → both hit upstream.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does NOT cache or coalesce non-cacheable methods (sendTransaction)", async () => {
    const fetchMock = mockUpstreamResponses(200, {
      jsonrpc: "2.0",
      result: "signature-abc",
      id: 1,
    });

    await fetchUpstream("sendTransaction", ["rawTx"], 1);
    await fetchUpstream("sendTransaction", ["rawTx"], 2);

    // sendTransaction is never cached / coalesced — each goes upstream.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses distinct cache entries for different parameters", async () => {
    const fetchMock = mockUpstreamResponses(200, {
      jsonrpc: "2.0",
      result: "ok",
      id: 1,
    });

    await fetchUpstream("getBalance", ["AAA"], 1);
    await fetchUpstream("getBalance", ["BBB"], 2);

    // Different pubkeys → different cache keys → two upstream calls.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
