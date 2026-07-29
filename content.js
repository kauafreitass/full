// ============================================
// ML Full - Content Script
// Extracts product data from the ML Full labeling
// page and generates a print-friendly layout where
// cards are NEVER cut across pages.
//
// IMPORTANT: Content scripts run in Chrome's
// "isolated world" — we CANNOT access window._n
// directly. We parse the inline <script> tag instead.
// ============================================

(function () {
  'use strict';

  // ───────────────────────────────────────────
  // 1. DATA EXTRACTION
  // ───────────────────────────────────────────

  /**
   * Primary: Parse embedded data from the <script id="__NORDIC_RENDERING_CTX__"> tag.
   */
  function extractFromScriptTag() {
    try {
      const scriptEl = document.getElementById('__NORDIC_RENDERING_CTX__');
      if (!scriptEl) {
        console.warn('[ML Full Print] Script tag __NORDIC_RENDERING_CTX__ not found');
        return null;
      }

      const raw = (scriptEl.textContent || '').trim();
      console.log('[ML Full Print] Script tag length:', raw.length);

      // Find the start of the JSON object after "_n.ctx.r="
      const prefix = '_n.ctx.r=';
      const prefixIdx = raw.indexOf(prefix);
      if (prefixIdx === -1) {
        console.warn('[ML Full Print] Could not find _n.ctx.r= in script tag');
        return null;
      }

      const jsonStart = raw.indexOf('{', prefixIdx + prefix.length);
      if (jsonStart === -1) {
        console.warn('[ML Full Print] Could not find opening { after _n.ctx.r=');
        return null;
      }

      // Use brace-matching to find the exact end of the JSON object.
      // The script tag may contain ADDITIONAL JS code after the JSON,
      // so we can't just parse everything to the end.
      const jsonEnd = findMatchingBrace(raw, jsonStart);
      if (jsonEnd === -1) {
        console.warn('[ML Full Print] Could not find matching closing }');
        return null;
      }

      const jsonStr = raw.substring(jsonStart, jsonEnd + 1);
      console.log('[ML Full Print] Extracted JSON length:', jsonStr.length);

      const ctx = JSON.parse(jsonStr);
      const data = ctx && ctx.appProps && ctx.appProps.pageProps && ctx.appProps.pageProps.data;
      if (!data || !data.units || data.units.length === 0) {
        console.warn('[ML Full Print] No units found in embedded data');
        return null;
      }

      console.log('[ML Full Print] Found', data.units.length, 'products from script tag');

      // Extract Header Data
      let userName = '';
      if (ctx.req && ctx.req.user && ctx.req.user.name) userName = ctx.req.user.name;
      else if (ctx.user && ctx.user.name) userName = ctx.user.name;
      else if (ctx.app && ctx.app.user && ctx.app.user.name) userName = ctx.app.user.name;

      // Extract master account userId (pageProps.user.userId is always the account owner,
      // even when a collaborator is logged in)
      let masterUserId = '';
      if (ctx.appProps && ctx.appProps.pageProps && ctx.appProps.pageProps.user && ctx.appProps.pageProps.user.userId) {
        masterUserId = String(ctx.appProps.pageProps.user.userId);
      }

      // Extract inbound ID from URL
      let inboundId = '';
      const urlMatch = window.location.pathname.match(/\/inbounds\/(\d+)/);
      if (urlMatch) inboundId = urlMatch[1];

      // Extract scheduled date by recursive search
      let scheduledDate = findKey(ctx, 'date') || findKey(ctx, 'scheduled_date') || findKey(ctx, 'appointment') || '';
      if (typeof scheduledDate === 'object') scheduledDate = ''; // avoid printing object object

      const header = { userName, masterUserId, inboundId, scheduledDate: String(scheduledDate) };
      console.log('[ML Full Print] Header data:', header);

      // Debug log
      const firstUnit = data.units[0];
      console.log('[ML Full Print] First unit SKU:', firstUnit.sku);
      console.log('[ML Full Print] First unit title:', firstUnit.item_title);

      return { products: data.units.map(mapUnit), header };
    } catch (e) {
      console.error('[ML Full Print] Error parsing script tag:', e);
      return null;
    }
  }

  // Recursive search helper for the date
  function findKey(obj, keyToFind) {
    if (!obj || typeof obj !== 'object') return null;
    if (keyToFind in obj) return obj[keyToFind];
    for (let key in obj) {
      const result = findKey(obj[key], keyToFind);
      if (result !== null) return result;
    }
    return null;
  }

  /**
   * Finds the position of the closing '}' that matches the opening '{'
   * at position startPos, correctly handling nested braces and strings.
   */
  function findMatchingBrace(str, startPos) {
    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = startPos; i < str.length; i++) {
      const ch = str[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (ch === '\\' && inString) {
        escape = true;
        continue;
      }

      if (ch === '"') {
        inString = !inString;
        continue;
      }

      if (inString) continue;

      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  /**
   * Maps a raw unit object from the page data into our product format.
   */
  function mapUnit(unit) {
    const picture = (unit.pictures && unit.pictures.length > 0)
      ? unit.pictures[0].secure_url
      : '';

    // Build identifiers list (only Cód. ML)
    const identifiers = [];
    if (unit.inventory_id) {
      identifiers.push({ label: 'Cód. ML', value: unit.inventory_id });
    }

    return {
      title: unit.item_title || 'Sem título',
      image: picture,
      itemId: unit.item_id || '',
      sku: unit.sku || '',
      quantity: unit.quantity || 0,
      labelsQty: (unit.labeling && unit.labeling.quantity) || 0,
      status: unit.status || 'pending',
      identifiers,
    };
  }

  /**
   * Last-resort fallback: scrape visible DOM rows
   */
  function extractFromDOM() {
    const products = [];
    const rows = document.querySelectorAll('.andes-table__body > .andes-table__row');

    if (rows.length === 0) {
      console.warn('[ML Full Print] No table rows found in DOM');
      return products;
    }

    console.log('[ML Full Print] Found', rows.length, 'rows in DOM');

    rows.forEach((row) => {
      const titleEl = row.querySelector('[class*="title"]') || row.querySelector('p') || row.querySelector('span');
      const imgEl = row.querySelector('img');

      const title = titleEl ? titleEl.textContent.trim() : 'Sem título';
      const image = imgEl ? imgEl.src : '';

      const identifiers = [];
      row.querySelectorAll('dl').forEach((dl) => {
        const dt = dl.querySelector('dt');
        const dd = dl.querySelector('dd');
        if (dt && dd) {
          identifiers.push({
            label: dt.textContent.trim().replace(/:$/, ''),
            value: dd.textContent.trim(),
          });
        }
      });

      products.push({
        title,
        image,
        itemId: '',
        sku: '',
        quantity: 0,
        labelsQty: 0,
        status: 'unknown',
        identifiers,
      });
    });

    return { products, header: { userName: '', inboundId: '', scheduledDate: '' } };
  }

  /**
   * Fetches the master account nickname via the background service worker.
   * Content scripts can't fetch cross-origin APIs directly (CORS),
   * so we route through the background script which has full host_permissions.
   */
  async function fetchMasterNickname(userId) {
    try {
      console.log('[ML Full Print] Requesting master nickname for userId:', userId);
      const response = await chrome.runtime.sendMessage({
        action: 'fetchUserNickname',
        userId: userId,
      });
      if (response && response.nickname) {
        console.log('[ML Full Print] Master account nickname:', response.nickname);
        return response.nickname;
      }
    } catch (e) {
      console.error('[ML Full Print] Failed to fetch master nickname:', e);
    }
    return null;
  }

  async function enrichHeaderData(header) {
    if (!header.inboundId) {
      const urlMatch = window.location.pathname.match(/\/inbounds\/(\d+)/);
      if (urlMatch) header.inboundId = urlMatch[1];
    }
    if (!header.inboundId) return;

    // 1. Fetch the master account nickname from the ML API
    //    This is the most reliable way to get the correct name,
    //    especially when a collaborator is logged in.
    if (header.masterUserId) {
      const masterNick = await fetchMasterNickname(header.masterUserId);
      if (masterNick) {
        header.userName = masterNick;
      }
    }

    // 2. Fallback: Try to find user name in the current page HTML via regex
    if (!header.userName) {
      const html = document.documentElement.innerHTML;
      const nickMatch = html.match(/["']?nickname["']?\s*:\s*["']([^"']+)["']/i);
      if (nickMatch) header.userName = nickMatch[1];
      else {
        const nameMatch = html.match(/["']?name["']?\s*:\s*["']([^"']+)["']/i);
        if (nameMatch) header.userName = nameMatch[1];
      }
    }

    // 3. Fetch the summary page to get the scheduled date
    try {
      console.log('[ML Full Print] Fetching inbound summary for date/user...');
      const res = await fetch(`/shipping/inbounds/${header.inboundId}/hub-v2`);
      const text = await res.text();

      // Fallback user name (only if still empty)
      if (!header.userName) {
        const nm = text.match(/["']?nickname["']?\s*:\s*["']([^"']+)["']/i);
        if (nm) header.userName = nm[1];
      }

      // Try to parse the NORDIC ctx from the fetched page
      const prefix = '_n.ctx.r=';
      const prefixIdx = text.indexOf(prefix);
      if (prefixIdx !== -1) {
        const jsonStart = text.indexOf('{', prefixIdx + prefix.length);
        if (jsonStart !== -1) {
          const jsonEnd = findMatchingBrace(text, jsonStart);
          if (jsonEnd !== -1) {
            const jsonStr = text.substring(jsonStart, jsonEnd + 1);
            const fetchedCtx = JSON.parse(jsonStr);

            const appointment = findKey(fetchedCtx, 'appointment');
            if (appointment && appointment.date) {
              header.scheduledDate = appointment.date;
            } else {
              const schedDate = findKey(fetchedCtx, 'scheduled_date') || findKey(fetchedCtx, 'date');
              if (schedDate && typeof schedDate === 'string') header.scheduledDate = schedDate;
            }
          }
        }
      }

      // Broad regex fallback for date if still missing
      if (!header.scheduledDate) {
        const dateMatch = text.match(/["'](?:scheduled_date|appointment_date|date|reservation_date|time_window)["']\s*:\s*["']([^"']+)["']/i);
        if (dateMatch) header.scheduledDate = dateMatch[1];
      }

      // Format date if it's an ISO string
      if (header.scheduledDate && header.scheduledDate.includes('T')) {
        try {
          const d = new Date(header.scheduledDate);
          if (!isNaN(d.getTime())) {
            // Only keep the date (DD/MM/YYYY), remove the time
            header.scheduledDate = d.toLocaleDateString('pt-BR');
          }
        } catch (e) {
          // ignore
        }
      }

    } catch (e) {
      console.error('[ML Full Print] Failed to enrich header data:', e);
    }
  }

  /**
   * Main extraction — tries strategies in order
   */
  async function extractProducts() {
    let result = null;

    // Strategy 1: Parse <script> tag
    const scriptResult = extractFromScriptTag();
    if (scriptResult && scriptResult.products && scriptResult.products.length > 0) {
      console.log('[ML Full Print] ✓ Using script tag data. Products:', scriptResult.products.length);
      result = scriptResult;
    } else {
      // Strategy 2: DOM scraping
      result = extractFromDOM();
      console.log('[ML Full Print] ✓ Using DOM data. Products:', result.products.length);
    }

    // Enrich header data asynchronously
    if (result && result.header) {
      await enrichHeaderData(result.header);
    }

    return result;
  }

  // ───────────────────────────────────────────
  // 2. FLOATING ACTION BUTTON
  // ───────────────────────────────────────────

  function createFAB() {
    if (document.getElementById('ml-full-print-fab')) return;

    const fab = document.createElement('button');
    fab.id = 'ml-full-print-fab';
    fab.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
        <path d="M4 1h8v3H4V1zm-1 4a2 2 0 0 0-2 2v4h3v3h8v-3h3V7a2 2 0 0 0-2-2H3zm1 6H3V9h1v2zm7 2H5v-3h6v3zm2-4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" fill="currentColor"/>
      </svg>
      Imprimir Produtos
    `;
    fab.addEventListener('click', async () => {
      const result = await extractProducts();
      if (!result.products || result.products.length === 0) {
        alert('Nenhum produto encontrado na página.');
        return;
      }
      // Check for configured vendor name and override if available
      chrome.storage.sync.get(['mlFullVendorName'], (syncResult) => {
        if (syncResult.mlFullVendorName) {
          result.header.userName = syncResult.mlFullVendorName;
        }
        // Save to storage and open print page (same as popup)
        chrome.storage.local.set({ mlFullPrintData: result.products, mlFullHeaderData: result.header }, () => {
          chrome.runtime.sendMessage({ action: 'openPrintPage' });
        });
      });
    });
    document.body.appendChild(fab);
  }

  // ───────────────────────────────────────────
  // 3. MESSAGE LISTENER
  // ───────────────────────────────────────────

  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'getProducts') {
        extractProducts().then((result) => {
          console.log('[ML Full Print] Sending', result.products.length, 'products to popup');
          if (result.products.length > 0) {
            console.log('[ML Full Print] Sample product:', JSON.stringify(result.products[0]).substring(0, 200));
          }
          sendResponse({ products: result.products, header: result.header });
        }).catch((err) => {
          console.error('[ML Full Print] Error extracting products:', err);
          sendResponse({ products: [], header: {} });
        });
        return true; // Keep channel open for async response
      }
    });
  }

  // ───────────────────────────────────────────
  // 4. INIT
  // ───────────────────────────────────────────

  setupMessageListener();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createFAB);
  } else {
    createFAB();
  }
})();
