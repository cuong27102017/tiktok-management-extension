import { describe, expect, it, vi } from 'vitest';
import { chunkArray, syncItems } from '../src/background/syncClient.js';
import { PAGE_TYPES } from '../src/shared/constants.js';

describe('syncClient.js (EXT-04)', () => {
  it('chunks arrays into batches of at most 100 items', () => {
    const arr = Array.from({ length: 245 }, (_, i) => ({ id: i }));
    const chunks = chunkArray(arr, 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 45]);
  });

  it('auto-chunks >100 items, sends Bearer + X-Extension-Version headers, and aggregates partial success', async () => {
    const items = Array.from({ length: 120 }, (_, i) => ({
      platform_order_id: `577000${i}`,
    }));

    const calls = [];
    const mockFetch = vi.fn(async (url, opts) => {
      const parsedBody = JSON.parse(opts.body);
      calls.push({ url, headers: opts.headers, body: parsedBody });
      const batchLen = parsedBody.orders.length;

      if (calls.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            total: batchLen,
            success_count: 98,
            failed_count: 2,
            inserted: 90,
            updated: 8,
            errors: [
              {
                reference_id: '5770001',
                error_code: 'SKU_NOT_FOUND',
                message: 'SKU chưa tồn tại',
              },
              {
                reference_id: '5770002',
                error_code: 'SKU_MISSING_CATEGORY',
                message: 'SKU chưa gán category',
              },
            ],
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          total: batchLen,
          success_count: 20,
          failed_count: 0,
          inserted: 15,
          updated: 5,
          errors: [],
        }),
      };
    });

    const progressEvents = [];
    const result = await syncItems({
      pageType: PAGE_TYPES.ORDERS,
      items,
      apiBaseUrl: 'http://localhost:4000/',
      apiToken: 'ext_secret_token_123',
      extensionVersion: '1.0.0',
      fetchFn: mockFetch,
      onBatchProgress: (p) => progressEvents.push(p),
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(calls[0].url).toBe('http://localhost:4000/api/v1/sync/orders');
    expect(calls[0].headers.Authorization).toBe('Bearer ext_secret_token_123');
    expect(calls[0].headers['X-Extension-Version']).toBe('1.0.0');
    expect(calls[0].body.extension_version).toBe('1.0.0');
    expect(calls[0].body.orders).toHaveLength(100);
    expect(calls[1].body.orders).toHaveLength(20);

    expect(progressEvents).toHaveLength(2);
    expect(result).toEqual({
      total: 120,
      success_count: 118,
      failed_count: 2,
      inserted: 105,
      updated: 13,
      errors: [
        {
          reference_id: '5770001',
          error_code: 'SKU_NOT_FOUND',
          message: 'SKU chưa tồn tại',
        },
        {
          reference_id: '5770002',
          error_code: 'SKU_MISSING_CATEGORY',
          message: 'SKU chưa gán category',
        },
      ],
      batches: 2,
    });
  });

  it('throws clear AUTH_ERROR on HTTP 401/403 (invalid or revoked token)', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Token revoked' }),
    }));

    await expect(
      syncItems({
        pageType: PAGE_TYPES.PRODUCTS,
        items: [{ platform_product_id: '1' }],
        apiBaseUrl: 'https://api.inoxshop.vn',
        apiToken: 'bad_token',
        fetchFn: mockFetch,
      }),
    ).rejects.toMatchObject({
      code: 'AUTH_ERROR',
      status: 401,
    });
  });

  it('throws MISSING_TOKEN if apiToken is empty', async () => {
    await expect(
      syncItems({
        pageType: PAGE_TYPES.PRODUCTS,
        items: [{ platform_product_id: '1' }],
        apiBaseUrl: 'http://localhost:4000',
        apiToken: '',
        fetchFn: vi.fn(),
      }),
    ).rejects.toMatchObject({
      code: 'MISSING_TOKEN',
    });
  });
});
