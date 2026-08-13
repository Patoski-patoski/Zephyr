// backend/tests/services/JupiterService.test.ts

const mockFetch = jest.fn();

import { BadRequestError } from "@zephyr/core";
import { jupiterService } from "../../services/JupiterService";

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      }),
    },
  };
});

const VALID_QUOTE = {
  inputMint: "So11111111111111111111111111111111111111112",
  outputMint: "CWZ6BsdnjkDVTGkmL6bGbJXXig6ceef12KvyGQW14cMt",
  inAmount: "30000000",
  outAmount: "53845724",
  otherAmountThreshold: "53576496",
  slippageBps: 50,
  priceImpactPct: "0",
  routePlan: [{ swapInfo: { label: "Deriverse" } }],
};

function quoteResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("JupiterService.getQuote", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockFetch.mockReset();
    global.fetch = mockFetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("requests onlyDirectRoutes=true when requested", async () => {
    mockFetch.mockResolvedValueOnce(quoteResponse(VALID_QUOTE));

    const service = jupiterService as any;
    await service.getQuote(
      "So11111111111111111111111111111111111111112",
      "CWZ6BsdnjkDVTGkmL6bGbJXXig6ceef12KvyGQW14cMt",
      BigInt(30000000),
      50,
      true,
    );

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("onlyDirectRoutes=true");
  });

  it("falls back to multi-leg when direct route returns no routes found", async () => {
    mockFetch
      .mockResolvedValueOnce(
        quoteResponse({ error: "No routes found", errorCode: "NO_ROUTES_FOUND" }, 400),
      )
      .mockResolvedValueOnce(quoteResponse(VALID_QUOTE));

    const service = jupiterService as any;
    const result = await service.getQuote(
      "So11111111111111111111111111111111111111112",
      "CWZ6BsdnjkDVTGkmL6bGbJXXig6ceef12KvyGQW14cMt",
      BigInt(30000000),
      50,
      true,
    );

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1][0] as string).toContain("onlyDirectRoutes=false");
    expect(result.outAmount).toBe("53845724");
  });

  it("throws BadRequestError when both attempts find no routes", async () => {
    mockFetch
      .mockResolvedValueOnce(
        quoteResponse({ error: "No routes found", errorCode: "NO_ROUTES_FOUND" }, 400),
      )
      .mockResolvedValueOnce(
        quoteResponse({ error: "No routes found", errorCode: "NO_ROUTES_FOUND" }, 400),
      );

    const service = jupiterService as any;
    await expect(
      service.getQuote(
        "So11111111111111111111111111111111111111112",
        "CWZ6BsdnjkDVTGkmL6bGbJXXig6ceef12KvyGQW14cMt",
        BigInt(30000000),
        50,
        true,
      ),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it("does not fall back when a direct route exists", async () => {
    mockFetch.mockResolvedValueOnce(quoteResponse(VALID_QUOTE));

    const service = jupiterService as any;
    const result = await service.getQuote(
      "So11111111111111111111111111111111111111112",
      "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      BigInt(30000000),
      50,
      true,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.outAmount).toBe("53845724");
  });
});
