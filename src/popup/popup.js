import { ERROR_CODE_HINTS, MESSAGE_TYPES } from '../shared/constants.js';

const els = {
  versionBadge: document.getElementById('versionBadge'),
  toggleSettingsBtn: document.getElementById('toggleSettingsBtn'),
  settingsSection: document.getElementById('settingsSection'),
  configForm: document.getElementById('configForm'),
  apiBaseUrlInput: document.getElementById('apiBaseUrlInput'),
  apiTokenInput: document.getElementById('apiTokenInput'),
  toggleTokenVisibilityBtn: document.getElementById('toggleTokenVisibilityBtn'),
  configStatus: document.getElementById('configStatus'),
  screenBadge: document.getElementById('screenBadge'),
  apiStatusRow: document.getElementById('apiStatusRow'),
  apiStatusBadge: document.getElementById('apiStatusBadge'),
  screenHint: document.getElementById('screenHint'),
  syncBtn: document.getElementById('syncBtn'),
  syncSpinner: document.getElementById('syncSpinner'),
  syncBtnText: document.getElementById('syncBtnText'),
  progressText: document.getElementById('progressText'),
  errorBanner: document.getElementById('errorBanner'),
  resultSection: document.getElementById('resultSection'),
  resultMeta: document.getElementById('resultMeta'),
  kpiTotal: document.getElementById('kpiTotal'),
  kpiSuccess: document.getElementById('kpiSuccess'),
  kpiFailed: document.getElementById('kpiFailed'),
  kpiUpsert: document.getElementById('kpiUpsert'),
  skuGuidanceBox: document.getElementById('skuGuidanceBox'),
  errorsContainer: document.getElementById('errorsContainer'),
  errorCount: document.getElementById('errorCount'),
  errorTableBody: document.getElementById('errorTableBody'),
  warningsDetails: document.getElementById('warningsDetails'),
  warningCount: document.getElementById('warningCount'),
  warningsList: document.getElementById('warningsList'),
};

const state = {
  detected: null,
  hasToken: false,
  isSyncing: false,
};

function updateSyncButtonState() {
  const canSync = Boolean(state.detected?.supported && state.hasToken && !state.isSyncing);
  els.syncBtn.disabled = !canSync;
}

function showError(message) {
  els.errorBanner.textContent = message;
  els.errorBanner.classList.remove('hidden');
}

function clearError() {
  els.errorBanner.textContent = '';
  els.errorBanner.classList.add('hidden');
}

function setLoading(loading, progressLabel = '') {
  state.isSyncing = loading;
  els.syncSpinner.classList.toggle('hidden', !loading);
  els.syncBtnText.textContent = loading ? 'Đang đồng bộ...' : 'Sync Trang Hiện Tại';
  if (progressLabel) {
    els.progressText.textContent = progressLabel;
    els.progressText.classList.remove('hidden');
  } else {
    els.progressText.textContent = '';
    els.progressText.classList.add('hidden');
  }
  updateSyncButtonState();
}

function renderDetectedPage(detected) {
  state.detected = detected;
  els.screenBadge.textContent = detected.label;
  els.screenBadge.className = `badge ${detected.supported ? 'badge-supported' : 'badge-unsupported'}`;

  if (detected.supported && detected.usesApi) {
    els.apiStatusRow.classList.remove('hidden');
    const capture = detected.apiCapture;
    if (capture?.hasData) {
      const timeStr = capture.capturedAt
        ? new Date(capture.capturedAt).toLocaleTimeString('vi-VN', { hour12: false })
        : '';
      els.apiStatusBadge.textContent = `✓ Đã bắt (${capture.rawCount} mục${timeStr ? ` • ${timeStr}` : ''})`;
      els.apiStatusBadge.className = 'badge badge-supported';
    } else {
      els.apiStatusBadge.textContent = 'Chưa bắt được API';
      els.apiStatusBadge.className = 'badge badge-warning';
    }
  } else {
    els.apiStatusRow.classList.add('hidden');
  }

  if (!detected.supported) {
    els.screenHint.textContent =
      'Hãy mở một trong 3 màn hình hỗ trợ trên TikTok Seller Center: Sản phẩm, Khuyến mãi hoặc Đơn hàng.';
    els.screenHint.classList.remove('hidden');
  } else if (detected.needsReload) {
    els.screenHint.textContent =
      'Mẹo: Nếu bạn vừa cài/cập nhật Extension, hãy tải lại (F5) tab này để bắt dữ liệu API trước khi bấm Sync.';
    els.screenHint.classList.remove('hidden');
  } else if (detected.usesApi && !detected.apiCapture?.hasData) {
    els.screenHint.textContent =
      'Chưa bắt được phản hồi API. Hãy nhấn F5 tải lại trang (hoặc đổi bộ lọc/chuyển trang) rồi mở lại Popup.';
    els.screenHint.classList.remove('hidden');
  } else {
    els.screenHint.classList.add('hidden');
  }

  updateSyncButtonState();
}

function renderSyncResult(result) {
  if (!result || !result.summary) return;
  const { summary, pageLabel, dataSource, syncedAt, warnings = [] } = result;

  els.resultSection.classList.remove('hidden');
  const timeStr = syncedAt
    ? new Date(syncedAt).toLocaleTimeString('vi-VN', { hour12: false })
    : '';
  const sourceTag = dataSource ? `[${String(dataSource).toUpperCase()}] ` : '';
  els.resultMeta.textContent = `${sourceTag}${pageLabel || ''}${timeStr ? ` • ${timeStr}` : ''}`;

  els.kpiTotal.textContent = String(summary.total ?? 0);
  els.kpiSuccess.textContent = String(summary.success_count ?? 0);
  els.kpiFailed.textContent = String(summary.failed_count ?? 0);
  els.kpiUpsert.textContent = `${summary.inserted ?? 0} / ${summary.updated ?? 0}`;

  const errors = Array.isArray(summary.errors) ? summary.errors : [];

  // Actionable guidance for missing product/SKU or category
  const errorCodes = new Set(errors.map((e) => e.error_code).filter(Boolean));
  const hints = [];
  for (const code of [
    'PRODUCT_NOT_FOUND',
    'PRODUCT_MISSING_CATEGORY',
    'SKU_NOT_FOUND',
    'SKU_MISSING_CATEGORY',
  ]) {
    if (errorCodes.has(code) && ERROR_CODE_HINTS[code]) {
      hints.push(ERROR_CODE_HINTS[code]);
    }
  }

  if (hints.length > 0) {
    els.skuGuidanceBox.innerHTML = '';
    for (const hint of hints) {
      const p = document.createElement('p');
      p.textContent = `⚠ ${hint}`;
      els.skuGuidanceBox.appendChild(p);
    }
    els.skuGuidanceBox.classList.remove('hidden');
  } else {
    els.skuGuidanceBox.classList.add('hidden');
  }

  // Error details table
  if (errors.length > 0) {
    els.errorCount.textContent = String(errors.length);
    els.errorTableBody.innerHTML = '';
    for (const err of errors) {
      const tr = document.createElement('tr');

      const tdRef = document.createElement('td');
      tdRef.className = 'ref-id';
      tdRef.textContent = err.reference_id || '-';

      const tdCode = document.createElement('td');
      const pill = document.createElement('span');
      pill.className = 'code-pill';
      pill.textContent = err.error_code || 'ERROR';
      tdCode.appendChild(pill);

      const tdMsg = document.createElement('td');
      tdMsg.textContent = err.message || '';

      tr.append(tdRef, tdCode, tdMsg);
      els.errorTableBody.appendChild(tr);
    }
    els.errorsContainer.classList.remove('hidden');
  } else {
    els.errorsContainer.classList.add('hidden');
  }

  // DOM parser warnings
  if (warnings.length > 0) {
    els.warningCount.textContent = String(warnings.length);
    els.warningsList.innerHTML = '';
    for (const w of warnings) {
      const li = document.createElement('li');
      li.textContent = w;
      els.warningsList.appendChild(li);
    }
    els.warningsDetails.classList.remove('hidden');
  } else {
    els.warningsDetails.classList.add('hidden');
  }
}

async function init() {
  const [configRes, detectRes] = await Promise.all([
    chrome.runtime.sendMessage({ type: MESSAGE_TYPES.GET_CONFIG }),
    chrome.runtime.sendMessage({ type: MESSAGE_TYPES.DETECT_PAGE }),
  ]);

  if (configRes?.ok) {
    els.versionBadge.textContent = `v${configRes.extensionVersion || '1.0.0'}`;
    els.apiBaseUrlInput.value = configRes.config.apiBaseUrl || '';
    els.apiTokenInput.value = configRes.config.apiToken || '';
    state.hasToken = Boolean(configRes.config.apiToken);

    // Auto-open settings panel if user hasn't entered an API token yet
    if (!state.hasToken) {
      els.settingsSection.classList.remove('hidden');
    }

    if (configRes.lastSync) {
      renderSyncResult(configRes.lastSync);
    }
  }

  if (detectRes?.ok) {
    renderDetectedPage(detectRes);
  }
}

els.toggleSettingsBtn.addEventListener('click', () => {
  els.settingsSection.classList.toggle('hidden');
});

els.toggleTokenVisibilityBtn.addEventListener('click', () => {
  const isPassword = els.apiTokenInput.type === 'password';
  els.apiTokenInput.type = isPassword ? 'text' : 'password';
  els.toggleTokenVisibilityBtn.textContent = isPassword ? 'Ẩn' : 'Hiện';
});

els.configForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();
  const apiBaseUrl = els.apiBaseUrlInput.value.trim();
  const apiToken = els.apiTokenInput.value.trim();

  const res = await chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.SAVE_CONFIG,
    payload: { apiBaseUrl, apiToken },
  });

  if (res?.ok) {
    state.hasToken = Boolean(res.config.apiToken);
    els.configStatus.textContent = 'Đã lưu!';
    updateSyncButtonState();
    setTimeout(() => {
      els.configStatus.textContent = '';
    }, 2000);
  } else {
    showError(res?.error || 'Không thể lưu cấu hình.');
  }
});

els.syncBtn.addEventListener('click', async () => {
  clearError();
  setLoading(true, 'Đang đọc dữ liệu từ trang TikTok Seller Center...');

  try {
    const res = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.SYNC_CURRENT_PAGE });
    if (res?.ok) {
      renderSyncResult(res);
    } else {
      showError(res?.error || 'Đồng bộ thất bại.');
    }
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Lỗi giao tiếp với Service Worker.');
  } finally {
    setLoading(false);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === MESSAGE_TYPES.SYNC_PROGRESS && message.progress) {
    if (message.progress.message) {
      setLoading(true, message.progress.message);
      return;
    }
    const { batchIndex, totalBatches, sentSoFar, totalItems } = message.progress;
    setLoading(
      true,
      `Đang đồng bộ đợt ${batchIndex}/${totalBatches} (${sentSoFar}/${totalItems} bản ghi)...`,
    );
  }
});

init().catch((err) => {
  showError(err instanceof Error ? err.message : 'Không thể khởi tạo Popup.');
});
