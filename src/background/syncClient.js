import {
  EXTENSION_VERSION,
  MAX_BATCH_SIZE,
  PAYLOAD_KEYS,
  SYNC_ENDPOINTS,
} from '../shared/constants.js';

export class SyncClientError extends Error {
  constructor(message, { code = 'SYNC_ERROR', status = null, details = null } = {}) {
    super(message);
    this.name = 'SyncClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/**
 * Split an array into chunks of at most `size` elements.
 */
export function chunkArray(items, size = MAX_BATCH_SIZE) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Sync parsed items to the corresponding backend endpoint.
 * Automatically chunks >100 items into sequential requests and aggregates responses/errors.
 */
export async function syncItems({
  pageType,
  items,
  apiBaseUrl,
  apiToken,
  extensionVersion = EXTENSION_VERSION,
  batchSize = MAX_BATCH_SIZE,
  fetchFn = typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null,
  onBatchProgress = null,
}) {
  const endpointPath = SYNC_ENDPOINTS[pageType];
  const payloadKey = PAYLOAD_KEYS[pageType];

  if (!endpointPath || !payloadKey) {
    throw new SyncClientError(`Loại màn hình không hỗ trợ đồng bộ: ${pageType}`, {
      code: 'UNSUPPORTED_PAGE_TYPE',
    });
  }

  if (!apiBaseUrl || !/^https?:\/\/.+/i.test(apiBaseUrl.trim())) {
    throw new SyncClientError(
      'API Base URL không hợp lệ. Vui lòng nhập URL bắt đầu bằng http:// hoặc https://.',
      { code: 'INVALID_API_URL' },
    );
  }

  if (!apiToken || !apiToken.trim()) {
    throw new SyncClientError(
      'Chưa cấu hình API Token. Vui lòng dán EXT_API_TOKEN lấy từ Web App.',
      { code: 'MISSING_TOKEN' },
    );
  }

  if (!fetchFn) {
    throw new SyncClientError('Môi trường không hỗ trợ fetch API.', { code: 'NO_FETCH' });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return {
      total: 0,
      success_count: 0,
      failed_count: 0,
      inserted: 0,
      updated: 0,
      errors: [],
      batches: 0,
    };
  }

  const effectiveBatchSize = Math.min(Math.max(1, batchSize), MAX_BATCH_SIZE);
  const chunks = chunkArray(items, effectiveBatchSize);
  const url = `${apiBaseUrl.trim().replace(/\/+$/, '')}${endpointPath}`;

  const aggregated = {
    total: 0,
    success_count: 0,
    failed_count: 0,
    inserted: 0,
    updated: 0,
    errors: [],
    batches: chunks.length,
  };

  let sentSoFar = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (typeof onBatchProgress === 'function') {
      onBatchProgress({
        batchIndex: i + 1,
        totalBatches: chunks.length,
        batchLength: chunk.length,
        sentSoFar,
        totalItems: items.length,
      });
    }

    const body = {
      extension_version: extensionVersion,
      [payloadKey]: chunk,
    };

    let response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken.trim()}`,
          'X-Extension-Version': extensionVersion,
        },
        body: JSON.stringify(body),
      });
    } catch (networkErr) {
      throw new SyncClientError(
        `Không thể kết nối tới server (${url}). Kiểm tra lại URL, CORS hoặc trạng thái Backend.`,
        {
          code: 'NETWORK_ERROR',
          details: networkErr instanceof Error ? networkErr.message : String(networkErr),
        },
      );
    }

    const responseData = await safeParseJson(response);

    if (!response.ok) {
      throw buildHttpError(response.status, responseData, i + 1, chunks.length);
    }

    aggregated.total += Number(responseData?.total ?? chunk.length);
    aggregated.success_count += Number(responseData?.success_count ?? 0);
    aggregated.failed_count += Number(responseData?.failed_count ?? 0);
    aggregated.inserted += Number(responseData?.inserted ?? 0);
    aggregated.updated += Number(responseData?.updated ?? 0);

    if (Array.isArray(responseData?.errors)) {
      aggregated.errors.push(...responseData.errors);
    }

    sentSoFar += chunk.length;
  }

  return aggregated;
}

async function safeParseJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function buildHttpError(status, data, batchIndex, totalBatches) {
  const serverMessage =
    (typeof data?.message === 'string' && data.message) ||
    (Array.isArray(data?.message) && data.message.join('; ')) ||
    data?.error ||
    '';

  if (status === 401 || status === 403) {
    return new SyncClientError(
      'API Token không hợp lệ, đã hết hạn hoặc bị thu hồi (HTTP ' +
        status +
        '). Vui lòng kiểm tra lại token trên Web App.',
      { code: 'AUTH_ERROR', status, details: serverMessage },
    );
  }

  if (status === 400) {
    return new SyncClientError(
      `Dữ liệu gửi lên không đúng định dạng (HTTP 400 - Đợt ${batchIndex}/${totalBatches})${serverMessage ? `: ${serverMessage}` : '.'}`,
      { code: 'BAD_REQUEST', status, details: serverMessage },
    );
  }

  return new SyncClientError(
    `Server trả về lỗi HTTP ${status} (Đợt ${batchIndex}/${totalBatches})${serverMessage ? `: ${serverMessage}` : '.'}`,
    { code: 'HTTP_ERROR', status, details: serverMessage },
  );
}
