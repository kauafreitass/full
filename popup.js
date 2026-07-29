// ============================================
// ML Full - Popup Script
// Controls the extension popup for selecting
// products and triggering print.
//
// Print flow:
//   1. Save selected products to chrome.storage.local
//   2. Open print.html as a new tab via chrome.tabs.create
//   3. print.html reads the data and renders cards
//   → No popup blocker issues!
// ============================================

(function () {
  'use strict';

  const statusContainer = document.getElementById('status-container');
  const statusMessage = document.getElementById('status-message');
  const productList = document.getElementById('product-list');
  const productsDiv = document.getElementById('products');
  const actionsDiv = document.getElementById('actions');
  const selectAllCheckbox = document.getElementById('select-all');
  const counterSpan = document.getElementById('counter');
  const btnPrint = document.getElementById('btn-print');
  const vendorNameInput = document.getElementById('vendor-name');
  const btnSaveVendor = document.getElementById('btn-save-vendor');

  let allProducts = [];
  let headerData = {};
  let selectedSet = new Set();

  // ─── Vendor Name Config ───
  chrome.storage.sync.get(['mlFullVendorName'], (result) => {
    if (result.mlFullVendorName) {
      vendorNameInput.value = result.mlFullVendorName;
    }
  });

  btnSaveVendor.addEventListener('click', () => {
    const name = vendorNameInput.value.trim();
    chrome.storage.sync.set({ mlFullVendorName: name }, () => {
      btnSaveVendor.textContent = '✅';
      setTimeout(() => { btnSaveVendor.textContent = '💾'; }, 1500);
    });
  });

  // ─── Init ───
  init();

  async function init() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab || !tab.url || !tab.url.includes('mercadolivre.com.br/shipping/inbounds')) {
        showStatus('Abra a página de etiquetagem do Mercado Livre para usar esta extensão.', 'error');
        return;
      }

      // Inject content script + CSS
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js'],
        });
      } catch (_) { /* already injected */ }

      try {
        await chrome.scripting.insertCSS({
          target: { tabId: tab.id },
          files: ['content.css'],
        });
      } catch (_) { /* already injected */ }

      // Wait for content script to initialize, then request products
      setTimeout(() => requestProducts(tab.id), 500);
    } catch (err) {
      showStatus('Erro ao acessar a aba: ' + err.message, 'error');
    }
  }

  function requestProducts(tabId, retryCount) {
    retryCount = retryCount || 0;

    chrome.tabs.sendMessage(tabId, { action: 'getProducts' }, (response) => {
      if (chrome.runtime.lastError) {
        if (retryCount < 3) {
          setTimeout(() => requestProducts(tabId, retryCount + 1), 600);
        } else {
          showStatus('Não foi possível conectar à página. Recarregue e tente novamente.', 'error');
        }
        return;
      }

      if (response && response.products && response.products.length > 0) {
        allProducts = response.products;
        headerData = response.header || {};
        renderProducts();
      } else {
        if (retryCount < 3) {
          setTimeout(() => requestProducts(tabId, retryCount + 1), 600);
        } else {
          showStatus('Nenhum produto encontrado nesta página.', 'error');
        }
      }
    });
  }

  // ─── Status ───
  function showStatus(text, type) {
    statusContainer.style.display = 'flex';
    statusMessage.className = 'status-message';
    if (type === 'error') statusMessage.classList.add('status-error');
    else if (type === 'success') statusMessage.classList.add('status-success');
    statusMessage.innerHTML = `<span>${text}</span>`;
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ─── Render product list ───
  function renderProducts() {
    statusContainer.style.display = 'none';
    productList.style.display = 'flex';
    actionsDiv.style.display = 'block';

    productsDiv.innerHTML = '';

    allProducts.forEach((product, index) => {
      const item = document.createElement('div');
      item.className = 'product-item';
      item.dataset.index = index;

      // Truncate title for popup
      const shortTitle = product.title.length > 55
        ? product.title.slice(0, 55) + '…'
        : product.title;

      // Status dot
      const statusDot = product.status === 'downloaded'
        ? '<span style="color:#2e7d32;font-size:10px;">●</span>'
        : '<span style="color:#e65100;font-size:10px;">●</span>';

      // SKU display
      const skuDisplay = product.sku
        ? `<span style="font-size:10px;color:#6a1b9a;font-family:'Inter',sans-serif;font-weight:600;background:#f3e5f5;padding:2px 6px;border-radius:3px;">${escapeHTML(product.sku)}</span>`
        : '';

      item.innerHTML = `
        <label class="checkbox-label" onclick="event.stopPropagation()">
          <input type="checkbox" data-index="${index}" />
          <span class="custom-checkbox"></span>
        </label>
        ${product.image
          ? `<img src="${product.image}" class="product-img" alt="" />`
          : '<div class="product-img" style="display:flex;align-items:center;justify-content:center;font-size:18px;background:#f5f5f5;border-radius:6px;">📦</div>'}
        <div class="product-info">
          <div class="product-title">${shortTitle}</div>
          <div class="product-meta">
            ${skuDisplay}
            ${statusDot}
            ${product.quantity > 0 ? `<span>×${product.quantity}</span>` : ''}
          </div>
        </div>
      `;

      // Click row to toggle
      item.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT') return;
        const cb = item.querySelector('input[type="checkbox"]');
        cb.checked = !cb.checked;
        toggleProduct(index, cb.checked);
      });

      const cb = item.querySelector('input[type="checkbox"]');
      cb.addEventListener('change', () => toggleProduct(index, cb.checked));

      productsDiv.appendChild(item);
    });

    updateUI();
  }

  // ─── Selection logic ───
  function toggleProduct(index, checked) {
    if (checked) selectedSet.add(index);
    else selectedSet.delete(index);

    const item = productsDiv.querySelector(`[data-index="${index}"]`);
    if (item) item.classList.toggle('selected', checked);

    updateUI();
  }

  function updateUI() {
    const count = selectedSet.size;
    const total = allProducts.length;

    counterSpan.textContent = `${count} de ${total}`;
    btnPrint.disabled = count === 0;

    // Dynamic button text
    const btnLabel = count > 0
      ? ` Imprimir ${count} Produto${count > 1 ? 's' : ''}`
      : ' Selecione produtos';

    // Preserve the SVG icon
    const svgIcon = btnPrint.querySelector('svg');
    if (svgIcon) {
      const clone = svgIcon.cloneNode(true);
      btnPrint.innerHTML = '';
      btnPrint.appendChild(clone);
      btnPrint.appendChild(document.createTextNode(btnLabel));
    } else {
      btnPrint.textContent = btnLabel;
    }

    // Select-all checkbox state
    selectAllCheckbox.checked = count === total && total > 0;
    selectAllCheckbox.indeterminate = count > 0 && count < total;
  }

  // ─── Select All ───
  selectAllCheckbox.addEventListener('change', () => {
    const checked = selectAllCheckbox.checked;
    productsDiv.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = checked;
      const idx = parseInt(cb.dataset.index, 10);
      if (checked) selectedSet.add(idx);
      else selectedSet.delete(idx);

      const item = cb.closest('.product-item');
      if (item) item.classList.toggle('selected', checked);
    });
    updateUI();
  });

  // ─── Print ───
  // Save data to chrome.storage.local then open print.html as a new tab.
  // This avoids ALL popup-blocker and isolated-world issues.
  btnPrint.addEventListener('click', async () => {
    if (selectedSet.size === 0) return;

    btnPrint.disabled = true;

    const selectedIndices = Array.from(selectedSet).sort((a, b) => a - b);
    const productsToPrint = selectedIndices.map(i => allProducts[i]).filter(Boolean);

    if (productsToPrint.length === 0) {
      alert('Nenhum produto selecionado.');
      btnPrint.disabled = false;
      return;
    }

    // Override userName with configured vendor name if available
    const finalHeader = Object.assign({}, headerData);
    const vendorName = vendorNameInput.value.trim();
    if (vendorName) {
      finalHeader.userName = vendorName;
    }

    // Store products for the print page to read
    chrome.storage.local.set({ mlFullPrintData: productsToPrint, mlFullHeaderData: finalHeader }, () => {
      // Open the print page as a new tab
      chrome.tabs.create({
        url: chrome.runtime.getURL('print.html'),
      });
    });
  });
})();
