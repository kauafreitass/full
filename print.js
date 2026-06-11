// ============================================
// ML Full - Print Page Script
// Reads product data from chrome.storage.local
// and renders the cards for printing.
// ============================================

(function () {
  'use strict';

  const contentArea = document.getElementById('content-area');
  const productCountEl = document.getElementById('product-count');
  const btnPrint = document.getElementById('btn-print-page');

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderProducts(products) {
    if (!products || products.length === 0) {
      contentArea.innerHTML = '<div class="loading"><span>Nenhum produto encontrado.</span></div>';
      return;
    }

    productCountEl.textContent = `${products.length} produto${products.length !== 1 ? 's' : ''} · Envios Full`;
    btnPrint.disabled = false;

    const cardsHTML = products.map((p, index) => {
      const identifiersHTML = p.identifiers.map(id =>
        `<span class="id-chip"><span class="id-label">${escapeHTML(id.label)}</span><span class="id-value">${escapeHTML(id.value)}</span></span>`
      ).join('');

      const skuDisplay = p.sku
        ? `<span class="badge badge-sku">${escapeHTML(p.sku)}</span>`
        : '';

      const qtyBig = p.quantity > 0
        ? `<div class="qty-big"><span class="qty-big-label">Qtd</span><span class="qty-big-value">${p.quantity}</span></div>`
        : '';

      return `
        <div class="product-card">
          <div class="card-index">${index + 1}</div>
          <div class="card-body">
            <div class="card-left">
              <div class="card-img-container">
                ${p.image
                  ? `<img src="${escapeHTML(p.image)}" alt="" class="card-img" />`
                  : '<div class="card-img-empty">📦</div>'}
              </div>
              <div class="card-details">
                <h3 class="card-title">${escapeHTML(p.title)}</h3>
                <div class="card-chips">${identifiersHTML}</div>
                <div class="card-footer">
                  ${skuDisplay}
                </div>
              </div>
            </div>
            ${qtyBig}
          </div>
        </div>`;
    }).join('\n');

    contentArea.innerHTML = `<div class="cards-wrap">${cardsHTML}</div>`;
  }

  function renderHeader(headerData) {
    const headerEl = document.getElementById('print-header');
    if (!headerData || (!headerData.userName && !headerData.inboundId)) {
      headerEl.style.display = 'none';
      return;
    }

    const userNameDisplay = headerData.userName ? escapeHTML(decodeURIComponent(headerData.userName)) : '';
    const inboundDisplay = headerData.inboundId ? escapeHTML(headerData.inboundId) : '';
    const dateDisplay = headerData.scheduledDate ? escapeHTML(headerData.scheduledDate) : '';

    let infoHtml = '';
    if (userNameDisplay) infoHtml += `<span>Vendedor: <strong>${userNameDisplay}</strong></span>`;
    if (inboundDisplay) infoHtml += `<span>Envio: <strong>#${inboundDisplay}</strong></span>`;
    if (dateDisplay) infoHtml += `<span>Agendamento: <strong>${dateDisplay}</strong></span>`;

    headerEl.innerHTML = `
      <h2>Envios Full</h2>
      <div class="doc-info">${infoHtml}</div>
    `;
    headerEl.style.display = 'block';
  }

  // Load products and header from storage
  chrome.storage.local.get(['mlFullPrintData', 'mlFullHeaderData'], (result) => {
    const products = result.mlFullPrintData || [];
    const headerData = result.mlFullHeaderData || {};

    renderHeader(headerData);
    renderProducts(products);

    // Clean up after loading
    chrome.storage.local.remove(['mlFullPrintData', 'mlFullHeaderData']);
  });

  // Print button
  btnPrint.addEventListener('click', () => {
    window.print();
  });
})();
