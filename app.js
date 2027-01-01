/* ==========================================================================
   ChatLedger — Interactive Workspace, Simulators, Pricing & Free Tools
   ========================================================================== */

(function () {
  const D = window.CHATLEDGER_DATA;
  let communityComposeResizeHandler = null;

  const state = {
    ccTab: "inbox",
    activeThreadId: D.inboxThreads[0].id,
    threads: JSON.parse(JSON.stringify(D.inboxThreads)),
    deals: JSON.parse(JSON.stringify(D.pipelineDeals)),
    heroQuoteSent: false,
    heroBroadcastSent: false,

    activeIndustry: "all",
    compareMode: "after",
    activeModule: "inbox",

    erpStage: "quote",
    erpDispatched: false,

    intCategory: "all",

    billing: "annual",
    currency: "INR",
    recNeed: "erp",
    recSeats: 6,
    compareTableOpen: false,

    otpLang: "curl",
    activeTool: "link",
    toolLinkPhone: "919773077274",
    toolLinkMsg: "Hi! I want a quote for bulk wholesale pricing.",
    roiLeads: 400,
    roiAov: 2400,
    roiConv: 12,
    rateMkt: 2000,
    rateUtil: 3500,
    rateSvc: 900,

    authMode: "signup",
    authLang: "en",
    demoSlot: "11:00 AM IST",
    currentUser: null,
    firebaseReady: false,
    webPushEnabled: false,
    webPushStatusLoaded: false,
    showConfigBox: false,
    activeView: "landing",
    dashTab: "feed",
    dashSearch: "",
    searchMode: "posts",
    feedHasMore: false,
    feedLoadingMore: false,
    conversations: [],
    conversationMessages: [],
    activeConversationId: null,
    activeConversationUser: null,
    messageFilter: "all",
    messageQuery: "",
    messageDraft: "",
    messageThreadScrollToBottom: false,
    editingMessageId: null,
    editingMessageText: "",
    sendingMessage: false,
    showNewMessage: false,
    newMessageQuery: "",
    newMessageMode: "direct",
    selectedNewMessageUids: [],
    newGroupName: "",
    creatingGroup: false,
    feedMode: "forYou",
    composerOpen: false,
    composerText: "",
    composerPreview: false,
    composerCodeMode: false,
    composerMedia: [],
    composerPoll: false,
    composerPollQuestion: "",
    composerPollOptions: ["", ""],
    profileTab: "posts",
    activityTab: "requests",
    notifications: [],
    followRequests: [],
    authorFollowRequests: {},
    followRequestsLoaded: false,
    followRequestsLoadError: null,
    pendingFollowRequestActions: {},
    followRequested: false,
    showProfileEditor: false,
    people: [],
    animatedPostId: null,
    emojiCat: "popular",
    emojiOpen: false,
    openComments: {},
    posts: [],
    demoData: null,
    demoDataLoadError: null,
    stories: [],
    postsMode: "local",
    firestoreError: ""
  };
  let activeMentionProfiles = [];
  let activeMentionIndex = -1;
  let previousDashboardScrollY = window.scrollY;

  function setFeedChromeHidden(hidden) {
    document.body.classList.toggle("dashboard-feed-chrome-hidden", hidden);
  }

  window.addEventListener("scroll", () => {
    const currentScrollY = window.scrollY;
    const isDashboard =
      state.activeView === "dashboard";
    if (!isDashboard || currentScrollY <= 16) {
      setFeedChromeHidden(false);
    } else if (currentScrollY > previousDashboardScrollY + 4) {
      setFeedChromeHidden(true);
    } else if (currentScrollY < previousDashboardScrollY - 4) {
      setFeedChromeHidden(false);
    }
    previousDashboardScrollY = currentScrollY;
  }, { passive: true });

  function showToast(msg, actionLabel, action) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    if (actionLabel) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "toast-undo"; btn.textContent = actionLabel;
      btn.addEventListener("click", () => { el.classList.remove("show"); action(); });
      el.appendChild(btn);
    }
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), actionLabel ? 7000 : 3200);
  }

  function markFollowRequestsRead() {
    const bridge = window.CHATLEDGER_FIRESTORE;
    const user = state.currentUser;
    if (!bridge || !bridge.markFollowRequestsRead || !user) return;
    const unread = state.followRequests.filter((request) =>
      request.read !== true && !request.demoPreview
    );
    const requestUids = unread
      .map((request) => request.uid)
      .filter((uid) => uid && !pendingRequestReadUids.has(uid));
    if (!requestUids.length) return;
    const requestUidSet = new Set(requestUids);
    for (const uid of requestUids) pendingRequestReadUids.add(uid);
    state.followRequests = state.followRequests.map((request) =>
      requestUidSet.has(request.uid) ? { ...request, read: true } : request
    );
    bridge.markFollowRequestsRead(user.uid, requestUids)
      .catch((err) => {
        console.error("[ChatLedger] Could not mark follow requests read:", err);
        state.followRequests = state.followRequests.map((request) =>
          requestUidSet.has(request.uid) ? { ...request, read: false } : request
        );
        if (state.activeView === "dashboard") renderDashboard();
        showToast("Could not mark requests read: " + ((err && (err.code || err.message)) || "error"));
      })
      .finally(() => {
        for (const uid of requestUids) pendingRequestReadUids.delete(uid);
      });
  }

  function scheduleDashboardRender() {
    if (dashboardRenderPending) return;
    dashboardRenderPending = true;
    requestAnimationFrame(() => {
      dashboardRenderPending = false;
      if (state.activeView === "dashboard") renderDashboard();
    });
  }

  async function respondToFollowRequest(requesterUid, action, button) {
    if (state.pendingFollowRequestActions[requesterUid]) return;
    state.pendingFollowRequestActions[requesterUid] = action;
    const row = button && button.closest(".activity-row");
    const previousLabel = button && button.textContent;
    if (row) row.querySelectorAll("button").forEach((item) => { item.disabled = true; });
    if (button) button.textContent = action === "accept" ? "Accepting…" : "Declining…";
    try {
      if (action === "accept") {
        const result = await window.CHATLEDGER_FIRESTORE.approveFollowRequest(
          state.currentUser.uid,
          requesterUid
        );
        if (result && result.notificationError) {
          showToast("Request accepted, but its notification failed: " + result.notificationError);
        }
      } else {
        await window.CHATLEDGER_FIRESTORE.rejectFollowRequest(
          state.currentUser.uid,
          requesterUid
        );
      }
      state.followRequests = state.followRequests.filter(
        (request) => request.uid !== requesterUid
      );
      delete state.pendingFollowRequestActions[requesterUid];
      renderDashboard();
    } catch (err) {
      delete state.pendingFollowRequestActions[requesterUid];
      if (row && row.isConnected) {
        row.querySelectorAll("button").forEach((item) => { item.disabled = false; });
        if (button) button.textContent = previousLabel;
      } else {
        renderDashboard();
      }
      showToast(
        `Could not ${action === "accept" ? "accept" : "decline"} this request: ` +
          ((err && (err.code || err.message)) || "error")
      );
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function paintRangeTrack(inputEl, accentColor) {
    if (!inputEl) return;
    const min = Number(inputEl.min || 0);
    const max = Number(inputEl.max || 100);
    const val = Number(inputEl.value || 0);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    const fill = accentColor || "var(--emerald-600)";
    inputEl.style.background = `linear-gradient(to right, ${fill} 0%, ${fill} ${pct}%, var(--bg-subtle) ${pct}%, var(--bg-subtle) 100%)`;
  }

  /* ------------------------------------------------------------------------
     0. Light / Dark Mode Theme Controller
     ------------------------------------------------------------------------ */
  function applyTheme(theme) {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const sun = document.getElementById("themeIconSun");
    const moon = document.getElementById("themeIconMoon");
    const btn = document.getElementById("themeToggleBtn");
    if (sun && moon) {
      sun.style.display = theme === "dark" ? "block" : "none";
      moon.style.display = theme === "dark" ? "none" : "block";
    }
    if (btn) {
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("title", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    }
  }

  (function initTheme() {
    let current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current);
    const toggleBtn = document.getElementById("themeToggleBtn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        current = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        try { localStorage.setItem("chatledger-theme", current); } catch (e) {}
        applyTheme(current);
        showToast(current === "dark" ? "Dark mode enabled" : "Light mode enabled");
      });
    }
  })();

  /* ------------------------------------------------------------------------
     1. Hero Interactive Command Center
     ------------------------------------------------------------------------ */
  function renderCommandCenter() {
    const body = document.getElementById("ccBody");
    document.querySelectorAll("[data-cc-tab]").forEach((btn) => {
      const active = btn.dataset.ccTab === state.ccTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    if (state.ccTab === "inbox") {
      const thread = state.threads.find((t) => t.id === state.activeThreadId) || state.threads[0];
      body.innerHTML = `
        <div class="inbox-split">
          <div class="inbox-list">
            ${state.threads.map((t) => `
              <button type="button" class="inbox-thread-btn ${t.id === thread.id ? "active" : ""}" data-thread-id="${t.id}">
                <div class="thread-top">
                  <span class="thread-name">${escapeHtml(t.name)}</span>
                  <span class="thread-time">${escapeHtml(t.time)}</span>
                </div>
                <div class="thread-preview">${escapeHtml(t.messages[t.messages.length - 1].text)}</div>
                <span class="thread-pill">${escapeHtml(t.stage)}</span>
              </button>
            `).join("")}
          </div>
          <div class="inbox-chat">
            <div class="chat-header">
              <div>
                <div style="font-size:14px; font-weight:700;">${escapeHtml(thread.name)} · <span style="font-weight:500; color:var(--ink-secondary);">${escapeHtml(thread.company)}</span></div>
                <div style="font-size:11.5px; color:var(--ink-muted);">Assigned: ${escapeHtml(thread.assigned)}</div>
              </div>
              <span class="chat-sla">⏱ ${escapeHtml(thread.sla)}</span>
            </div>
            <div class="chat-messages" id="heroChatMsgs">
              ${thread.messages.map((m) => `
                <div class="msg-bubble ${m.from === "in" ? "msg-in" : "msg-out"}">
                  ${escapeHtml(m.text)}
                  <span class="msg-meta">${escapeHtml(m.time)}</span>
                </div>
              `).join("")}
            </div>
            <div class="chat-composer">
              <div class="quick-replies">
                <button type="button" class="quick-chip" data-quick-reply="Sent Quote #QT-2048 PDF + UPI Pay Link ✓">⚡ Send PDF Quote</button>
                <button type="button" class="quick-chip" data-quick-reply="Stock reserved! Delivery in 48h via BlueDart.">📦 Confirm Stock</button>
                <button type="button" class="quick-chip" data-quick-reply="Transferred to Senior Account Desk.">↪ Transfer</button>
              </div>
              <form class="composer-row" id="heroReplyForm">
                <input type="text" class="composer-input" id="heroReplyInput" placeholder="Reply via Official Meta API..." />
                <button type="submit" class="btn btn-primary btn-sm">Send</button>
              </form>
            </div>
          </div>
        </div>
      `;

      const msgBox = document.getElementById("heroChatMsgs");
      if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

      body.querySelectorAll("[data-thread-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.activeThreadId = btn.dataset.threadId;
          renderCommandCenter();
        });
      });

      const sendHeroReply = (text) => {
        if (!text.trim()) return;
        thread.messages.push({ from: "out", text: text.trim(), time: "Just now ✓✓" });
        thread.time = "Now";
        renderCommandCenter();
      };

      body.querySelectorAll("[data-quick-reply]").forEach((chip) => {
        chip.addEventListener("click", () => sendHeroReply(chip.dataset.quickReply));
      });

      const form = document.getElementById("heroReplyForm");
      if (form) {
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const input = document.getElementById("heroReplyInput");
          sendHeroReply(input.value);
        });
      }
      return;
    }

    if (state.ccTab === "pipeline") {
      const stages = ["New Lead", "Quote Sent", "Won"];
      body.innerHTML = `
        <div class="cc-panel-pad">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="font-size:15px;">B2B Wholesale Pipeline</strong>
              <span style="font-size:12.5px; color:var(--ink-muted); margin-left:8px;">Click any deal to advance stage</span>
            </div>
            <span class="thread-pill">4 Active Deals · ₹4.2L</span>
          </div>
          <div class="mini-kanban">
            ${stages.map((stage) => {
              const items = state.deals.filter((d) => d.stage === stage);
              return `
                <div class="kanban-col">
                  <div class="kanban-col-head">
                    <span>${stage}</span>
                    <span>${items.length}</span>
                  </div>
                  ${items.map((d) => `
                    <div class="deal-card">
                      <div class="deal-title">${escapeHtml(d.title)}</div>
                      <div class="deal-val">${escapeHtml(d.value)}</div>
                      <div style="font-size:11px; color:var(--ink-muted); margin-top:2px;">Owner: ${escapeHtml(d.owner)}</div>
                      <button type="button" class="deal-move-btn" data-advance-deal="${d.id}">
                        ${stage === "Won" ? "↺ Reopen Lead" : "Advance Stage →"}
                      </button>
                    </div>
                  `).join("")}
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;

      body.querySelectorAll("[data-advance-deal]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const deal = state.deals.find((d) => d.id === btn.dataset.advanceDeal);
          if (!deal) return;
          deal.stage = deal.stage === "New Lead" ? "Quote Sent" : deal.stage === "Quote Sent" ? "Won" : "New Lead";
          renderCommandCenter();
        });
      });
      return;
    }

    if (state.ccTab === "quote") {
      body.innerHTML = `
        <div class="cc-panel-pad">
          <div class="quote-preview-card">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong style="font-size:16px;">Quotation #QT-2048</strong>
                <div style="font-size:12.5px; color:var(--ink-muted);">To: Apex Industrial Co. (Pune)</div>
              </div>
              <span class="doc-status">${state.heroQuoteSent ? "Delivered on WhatsApp ✓✓" : "Draft · Ready to Send"}</span>
            </div>
            <table class="quote-table">
              <thead><tr><th>SKU / Item</th><th>Qty</th><th>Tax</th><th style="text-align:right;">Amount</th></tr></thead>
              <tbody>
                <tr><td>Brass Pressure Valve (PV40)</td><td>25</td><td>18% GST</td><td style="text-align:right;">₹30,000</td></tr>
                <tr><td>GST (IGST 18%) + Insured Courier</td><td>1</td><td>—</td><td style="text-align:right;">₹5,400</td></tr>
              </tbody>
            </table>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong class="mono" style="font-size:18px;">Total: ₹35,400</strong>
              <button type="button" class="btn btn-primary btn-sm" id="heroSendQuoteBtn">
                ${state.heroQuoteSent ? "Convert to Tax Invoice →" : "Send PDF Quote on WhatsApp ✓✓"}
              </button>
            </div>
          </div>
          <div style="font-size:12.5px; color:var(--ink-secondary); background:var(--bg-elevated); padding:10px 14px; border-radius:10px; border:1px solid var(--border-light);">
            ✓ Auto-deducts reserved stock · Syncs to Customer Ledger &amp; Price List
          </div>
        </div>
      `;
      document.getElementById("heroSendQuoteBtn").addEventListener("click", () => {
        state.heroQuoteSent = !state.heroQuoteSent;
        showToast(state.heroQuoteSent ? "Quote #QT-2048 sent to Aarav Mehta on WhatsApp!" : "Reset quote preview to draft.");
        renderCommandCenter();
      });
      return;
    }

    // Broadcast tab
    body.innerHTML = `
      <div class="cc-panel-pad">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <strong style="font-size:15px;">Restock &amp; Pre-Order Broadcast</strong>
            <div style="font-size:12px; color:var(--ink-muted);">Template: dealer_restock_v3 (Utility + CTA)</div>
          </div>
          <span class="cc-live-badge">${state.heroBroadcastSent ? "DISPATCHED" : "SCHEDULED"}</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px;">
          <div class="kpi-tile"><strong>98.4%</strong><span>Delivered (4,211)</span></div>
          <div class="kpi-tile"><strong>74.5%</strong><span>Read Rate</span></div>
          <div class="kpi-tile"><strong>₹3.42L</strong><span>Attributed Orders</span></div>
        </div>
        <div style="background:var(--bg-elevated); border:1px solid var(--border-light); border-radius:12px; padding:14px; font-size:13px; color:var(--ink-secondary);">
          "Hi {{1}}, Brass Valve PV40 stock is back in Pune warehouse. Tap below to lock dealer pricing before Friday."
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:12px; color:var(--ink-muted);">Meta Cost: ₹0.12/msg · 0% Markup</span>
          <button type="button" class="btn btn-primary btn-sm" id="heroCastBtn">
            ${state.heroBroadcastSent ? "✓ Test Broadcast Sent" : "Run Test Broadcast"}
          </button>
        </div>
      </div>
    `;
    document.getElementById("heroCastBtn").addEventListener("click", () => {
      state.heroBroadcastSent = true;
      showToast("Simulated Meta template broadcast to test segment.");
      renderCommandCenter();
    });
  }

  document.querySelectorAll("[data-cc-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ccTab = btn.dataset.ccTab;
      renderCommandCenter();
    });
  });

  /* ------------------------------------------------------------------------
     2. Industries + Before/After Chaos vs Command
     ------------------------------------------------------------------------ */
  function renderIndustriesAndCompare() {
    const pillsWrap = document.getElementById("industryPills");
    const highlight = document.getElementById("industryHighlight");
    const activeInd = D.industries.find((i) => i.id === state.activeIndustry) || D.industries[0];
    highlight.textContent = activeInd.highlight;

    pillsWrap.innerHTML = D.industries.map((ind) => `
      <button type="button" class="industry-pill ${ind.id === state.activeIndustry ? "active" : ""}" data-ind="${ind.id}">
        ${escapeHtml(ind.label)}
      </button>
    `).join("");

    pillsWrap.querySelectorAll("[data-ind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeIndustry = btn.dataset.ind;
        renderIndustriesAndCompare();
      });
    });

    const cards = D.chaosVsCommand[state.compareMode];
    const isAfter = state.compareMode === "after";
    document.getElementById("compareCards").innerHTML = cards.map((c) => `
      <div class="pillar-card">
        <span class="pillar-badge ${isAfter ? "badge-command" : "badge-chaos"}">
          ${isAfter ? "✓ With ChatLedger" : "✕ Without Platform"} · ${escapeHtml(c.badge)}
        </span>
        <h3 style="font-size:20px;">${escapeHtml(c.title)}</h3>
        <ul class="pillar-list">
          ${c.points.map((p) => `
            <li>
              <span style="color:${isAfter ? "var(--emerald-600)" : "var(--rose-600)"}; font-weight:700;">${isAfter ? "✓" : "•"}</span>
              <span>${escapeHtml(p)}</span>
            </li>
          `).join("")}
        </ul>
      </div>
    `).join("");
  }

  document.querySelectorAll("[data-compare]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.compareMode = btn.dataset.compare;
      document.querySelectorAll("[data-compare]").forEach((b) => b.classList.toggle("active", b === btn));
      renderIndustriesAndCompare();
    });
  });

  /* ------------------------------------------------------------------------
     3. 8-Module Platform Explorer
     ------------------------------------------------------------------------ */
  function renderPlatformExplorer() {
    const rail = document.getElementById("moduleRail");
    const stage = document.getElementById("moduleStage");
    const active = D.platformModules.find((m) => m.id === state.activeModule) || D.platformModules[0];

    rail.innerHTML = D.platformModules.map((m) => `
      <button type="button" class="module-btn ${m.id === active.id ? "active" : ""}" data-mod-id="${m.id}">
        <span>${escapeHtml(m.name)}</span>
        <span style="opacity:0.6;">→</span>
      </button>
    `).join("");

    rail.querySelectorAll("[data-mod-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeModule = btn.dataset.modId;
        renderPlatformExplorer();
      });
    });

    stage.innerHTML = `
      <div>
        <span class="section-kicker">${escapeHtml(active.tag)}</span>
        <h3 style="font-size:26px; margin-bottom:12px;">${escapeHtml(active.title)}</h3>
        <p style="font-size:15px; color:var(--ink-secondary); line-height:1.65;">${escapeHtml(active.desc)}</p>
        <div class="module-kpis">
          ${active.kpis.map((k) => `
            <div class="kpi-tile">
              <strong>${escapeHtml(k.value)}</strong>
              <span>${escapeHtml(k.label)}</span>
            </div>
          `).join("")}
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-open-auth="signup">Try ${escapeHtml(active.name)} Free →</button>
      </div>
      <div class="module-visual-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <strong style="font-size:14px;">${escapeHtml(active.previewTitle)}</strong>
          <span class="cc-live-badge">SYNCED</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${active.previewItems.map((item, idx) => `
            <div class="module-preview-row">
              <span class="mono" style="color:var(--indigo-600); font-weight:700;">0${idx + 1}</span>
              <span style="color:var(--ink-primary); font-weight:500;">${escapeHtml(item)}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     4. Live Quote -> Order -> Tax Invoice ERP Simulator
     ------------------------------------------------------------------------ */
  function renderErpSimulator() {
    const qtyInput = document.getElementById("erpQty");
    const gstInput = document.getElementById("erpGst");
    const custInput = document.getElementById("erpCustomer");

    const qty = Math.max(1, Math.min(500, Number(qtyInput.value) || 25));
    const gstRate = Number(gstInput.value) || 0;
    const customer = custInput.value;

    const unitPrice = 1200;
    const subtotal = qty * unitPrice;
    const tax = Math.round(subtotal * (gstRate / 100));
    const total = subtotal + tax;

    const metaByStage = {
      quote: { docNo: "QT-2048", label: "QUOTATION", validity: "Valid for 14 days", ctaNote: "Approved quotes convert to Sales Orders in 1 click." },
      order: { docNo: "SO-9921", label: "SALES ORDER", validity: "Stock Reserved · Dispatch 48h", ctaNote: "Warehouse stock locked and delivery challan ready." },
      invoice: { docNo: "INV-4410", label: "TAX INVOICE", validity: "UPI / NEFT Payment Link Attached", ctaNote: "Syncs to AR/AP Ledger & Tally Connector." }
    }[state.erpStage];

    document.querySelectorAll("[data-erp-stage]").forEach((b) => {
      b.classList.toggle("active", b.dataset.erpStage === state.erpStage);
    });

    const fmt = (n) => "₹" + n.toLocaleString("en-IN");

    document.getElementById("erpDocPreview").innerHTML = `
      <div class="doc-header">
        <div>
          <span class="section-kicker" style="margin-bottom:4px;">${metaByStage.label} · #${metaByStage.docNo}</span>
          <h3 style="font-size:20px;">${escapeHtml(customer.split("(")[0].trim())}</h3>
          <div style="font-size:12.5px; color:var(--ink-muted);">${escapeHtml(customer)}</div>
        </div>
        <span class="doc-status">${state.erpDispatched ? "Sent on WhatsApp ✓✓" : escapeHtml(metaByStage.validity)}</span>
      </div>

      <table class="quote-table">
        <thead>
          <tr><th>Item Description</th><th>Qty</th><th>Unit</th><th style="text-align:right;">Line Total</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Brass Pressure Valve (SKU-PV40)</strong><br><span style="font-size:11.5px; color:var(--ink-muted);">HSN 8481 · Dealer Price List</span></td>
            <td class="mono">${qty}</td>
            <td class="mono">${fmt(unitPrice)}</td>
            <td class="mono" style="text-align:right;">${fmt(subtotal)}</td>
          </tr>
          <tr>
            <td colspan="3" style="color:var(--ink-secondary);">GST (${gstRate}%)</td>
            <td class="mono" style="text-align:right;">${fmt(tax)}</td>
          </tr>
        </tbody>
      </table>

      <div class="erp-total-box">
        <div>
          <div style="font-size:12px; color:var(--ink-muted);">Grand Total (INR)</div>
          <strong class="mono" style="font-size:24px; color:var(--ink-primary);">${fmt(total)}</strong>
        </div>
        <div style="text-align:right; font-size:12.5px; color:var(--emerald-700); max-width:230px;">
          ${escapeHtml(metaByStage.ctaNote)}
        </div>
      </div>
    `;
  }

  document.querySelectorAll("[data-erp-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.erpStage = btn.dataset.erpStage;
      state.erpDispatched = false;
      renderErpSimulator();
    });
  });

  ["erpQty", "erpGst", "erpCustomer"].forEach((id) => {
    document.getElementById(id).addEventListener("input", () => {
      state.erpDispatched = false;
      renderErpSimulator();
    });
  });

  document.getElementById("erpDispatchBtn").addEventListener("click", () => {
    state.erpDispatched = true;
    renderErpSimulator();
    showToast("PDF document + payment link delivered to customer WhatsApp!");
  });

  /* ------------------------------------------------------------------------
     5. Integrations Directory
     ------------------------------------------------------------------------ */
  function renderIntegrations() {
    const filtered = state.intCategory === "all"
      ? D.integrations
      : D.integrations.filter((i) => i.cat === state.intCategory);

    document.getElementById("integrationsGrid").innerHTML = filtered.map((item) => `
      <div class="int-card">
        <div class="int-top">
          <span class="int-icon mono">${escapeHtml(item.abbr)}</span>
          <span class="int-tier">${escapeHtml(item.tier)}</span>
        </div>
        <h3 style="font-size:17px;">${escapeHtml(item.name)}</h3>
        <p style="font-size:13.5px; color:var(--ink-secondary); line-height:1.55;">${escapeHtml(item.desc)}</p>
      </div>
    `).join("");
  }

  document.querySelectorAll("[data-int-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.intCategory = btn.dataset.intCat;
      document.querySelectorAll("[data-int-cat]").forEach((b) => b.classList.toggle("active", b === btn));
      renderIntegrations();
    });
  });

  /* ------------------------------------------------------------------------
     6. Pricing, Recommender & Comparison Table
     ------------------------------------------------------------------------ */
  function getRecommendedPlanId() {
    if (state.recNeed === "whitelabel" || state.recSeats > 15) return "enterprise";
    if (state.recNeed === "erp" || state.recNeed === "indiamart") return "business";
    if (state.recNeed === "broadcast" || state.recSeats > 1) return "starter";
    return "free";
  }

  function renderPricing() {
    const recId = getRecommendedPlanId();
    const recPlan = D.plans.find((p) => p.id === recId);
    document.getElementById("recResultBadge").textContent = `Recommended: ${recPlan.name}`;
    document.getElementById("recSeatsLabel").textContent = `${state.recSeats} ${state.recSeats === 1 ? "seat" : "seats"}`;

    const isInr = state.currency === "INR";
    const isAnnual = state.billing === "annual";
    const extraSeatPrice = isInr ? "₹500/mo" : "$7/mo";

    document.getElementById("pricingGrid").innerHTML = D.plans.map((p) => {
      const priceVal = isInr
        ? (isAnnual ? p.inrAnnual : p.inrMonthly)
        : (isAnnual ? p.usdAnnual : p.usdMonthly);

      const priceHtml = priceVal === null
        ? "Custom"
        : (isInr ? `₹${priceVal.toLocaleString("en-IN")}` : `$${priceVal}`);

      const periodText = priceVal === null
        ? "Tailored volume & SLA"
        : priceVal === 0
          ? "Free forever · 0% Meta markup"
          : `/month · ${isAnnual ? "billed annually (save 20%)" : "billed monthly"}`;

      const hit = p.id === recId;
      return `
        <div class="plan-card ${p.popular ? "popular" : ""} ${hit ? "recommended-hit" : ""}">
          ${p.popular ? `<span class="plan-badge">★ Most Popular</span>` : (hit ? `<span class="plan-badge" style="background:var(--indigo-600);">Best Fit For You</span>` : "")}
          <div>
            <h3 style="font-size:20px; margin-bottom:6px;">${escapeHtml(p.name)}</h3>
            <p style="font-size:13px; color:var(--ink-secondary); min-height:38px;">${escapeHtml(p.tagline)}</p>
            <div class="plan-price">${priceHtml}</div>
            <div class="plan-period">${periodText}</div>
            <ul class="plan-features">
              ${p.features.map((f) => `
                <li><span style="color:var(--emerald-600); font-weight:700;">✓</span><span>${escapeHtml(f)}</span></li>
              `).join("")}
            </ul>
            ${(p.id === "starter" || p.id === "business") ? `<div style="font-size:11.5px; color:var(--ink-muted); margin-top:12px;">Extra team seats: ${extraSeatPrice} each</div>` : ""}
          </div>
          <button type="button" class="btn ${p.popular || hit ? "btn-primary" : "btn-secondary"}" style="width:100%;" ${p.id === "enterprise" ? 'data-open-modal="demo"' : 'data-open-auth="signup"'}>
            ${escapeHtml(p.cta)}
          </button>
        </div>
      `;
    }).join("");

    document.getElementById("comparisonTbody").innerHTML = D.comparisonRows.map((row) => `
      <tr>
        <td style="font-weight:600;">${escapeHtml(row[0])}</td>
        <td>${escapeHtml(row[1])}</td>
        <td>${escapeHtml(row[2])}</td>
        <td style="font-weight:600; color:var(--emerald-700);">${escapeHtml(row[3])}</td>
        <td>${escapeHtml(row[4])}</td>
      </tr>
    `).join("");
  }

  document.querySelectorAll("[data-billing]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.billing = btn.dataset.billing;
      document.querySelectorAll("[data-billing]").forEach((b) => b.classList.toggle("active", b === btn));
      renderPricing();
    });
  });

  document.querySelectorAll("[data-currency]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.currency = btn.dataset.currency;
      document.querySelectorAll("[data-currency]").forEach((b) => b.classList.toggle("active", b === btn));
      renderPricing();
      renderTools();
    });
  });

  document.querySelectorAll("[data-need]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.recNeed = btn.dataset.need;
      document.querySelectorAll("[data-need]").forEach((b) => b.classList.toggle("active", b === btn));
      renderPricing();
    });
  });

  const seatsSliderEl = document.getElementById("recSeatsSlider");
  paintRangeTrack(seatsSliderEl, "var(--indigo-600)");
  seatsSliderEl.addEventListener("input", (e) => {
    state.recSeats = Number(e.target.value);
    paintRangeTrack(e.target, "var(--indigo-600)");
    renderPricing();
  });

  document.getElementById("toggleCompareTableBtn").addEventListener("click", (e) => {
    state.compareTableOpen = !state.compareTableOpen;
    document.getElementById("comparisonWrap").style.display = state.compareTableOpen ? "block" : "none";
    e.target.textContent = state.compareTableOpen ? "Hide feature comparison ↑" : "Compare every feature across plans ↓";
  });

  /* ------------------------------------------------------------------------
     7. WhatsApp OTP Developer Section
     ------------------------------------------------------------------------ */
  function renderOtpSection() {
    document.querySelectorAll("[data-otp-lang]").forEach((b) => {
      b.classList.toggle("active", b.dataset.otpLang === state.otpLang);
    });
    document.getElementById("otpCodePre").textContent = D.otpSnippets[state.otpLang];
  }

  document.querySelectorAll("[data-otp-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.otpLang = btn.dataset.otpLang;
      renderOtpSection();
    });
  });

  document.getElementById("copyOtpCodeBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText(D.otpSnippets[state.otpLang]).catch(() => {});
    showToast("OTP snippet copied to clipboard!");
  });

  document.getElementById("simulateOtpBtn").addEventListener("click", () => {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const formatted = code.slice(0, 3) + " " + code.slice(3);
    const ms = Math.floor(780 + Math.random() * 420);
    document.getElementById("otpSimCode").textContent = formatted;
    document.getElementById("otpSimStatus").textContent = `Delivered via Meta Cloud API in ${ms}ms · Webhook 200 OK`;
    showToast(`WhatsApp OTP ${formatted} delivered in ${ms}ms!`);
  });

  /* ------------------------------------------------------------------------
     8. Built-In Free Tools Hub (Link & QR, ROI Calculator, Meta Rates)
     ------------------------------------------------------------------------ */
  function buildDeterministicQrSvg(seedStr) {
    let hash = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const size = 21;
    let rects = "";
    const isFinder = (r, c) =>
      (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        let on = false;
        if (isFinder(r, c)) {
          const lr = r >= size - 7 ? r - (size - 7) : r;
          const lc = c >= size - 7 ? c - (size - 7) : c;
          on = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
        } else {
          hash = Math.imul(hash ^ (r * 31 + c), 16777619);
          on = ((hash >>> 0) % 10) > 4;
        }
        if (on) rects += `<rect x="${c * 6}" y="${r * 6}" width="5.5" height="5.5" rx="1" fill="#0f172a"/>`;
      }
    }
    return `<svg width="126" height="126" viewBox="0 0 ${size * 6} ${size * 6}" style="background:#fff; padding:8px; border-radius:12px; border:1px solid var(--border-light);">${rects}</svg>`;
  }

  function updateLinkToolOutputs() {
    const cleanPhone = state.toolLinkPhone.replace(/[^0-9]/g, "") || "919773077274";
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(state.toolLinkMsg)}`;
    const qrSlot = document.getElementById("toolQrSlot");
    const linkBox = document.getElementById("toolWaUrlBox");
    if (qrSlot) qrSlot.innerHTML = buildDeterministicQrSvg(waUrl);
    if (linkBox) linkBox.textContent = waUrl;
    return waUrl;
  }

  function updateRoiToolOutputs() {
    const extraOrders = Math.round(state.roiLeads * (state.roiConv / 100));
    const addedRev = extraOrders * state.roiAov;
    const planCost = state.currency === "INR" ? 2399 : 39;
    const netRoi = state.currency === "INR" ? Math.round(addedRev / planCost) : Math.round((addedRev / 83) / planCost);

    const leadsOut = document.getElementById("roiLeadsVal");
    const aovOut = document.getElementById("roiAovVal");
    const convOut = document.getElementById("roiConvVal");
    const revOut = document.getElementById("roiRevOut");
    const subOut = document.getElementById("roiSubOut");

    if (leadsOut) leadsOut.textContent = state.roiLeads.toLocaleString("en-IN");
    if (aovOut) aovOut.textContent = `₹${state.roiAov.toLocaleString("en-IN")}`;
    if (convOut) convOut.textContent = `${state.roiConv}%`;
    if (revOut) revOut.textContent = `+₹${addedRev.toLocaleString("en-IN")}/mo`;
    if (subOut) {
      subOut.innerHTML = `From <strong>${extraOrders} additional closed orders</strong> per month (~${netRoi}× return on the Business plan).`;
    }
  }

  function updateRatesToolOutputs() {
    const mktCost = Math.round(state.rateMkt * 0.82);
    const utilCost = Math.round(state.rateUtil * 0.12);
    const totalMeta = mktCost + utilCost;

    const mktVal = document.getElementById("rateMktVal");
    const utilVal = document.getElementById("rateUtilVal");
    const svcVal = document.getElementById("rateSvcVal");
    const totalOut = document.getElementById("ratesTotalOut");
    const breakdownOut = document.getElementById("ratesBreakdownOut");
    const savedOut = document.getElementById("ratesSavedOut");

    if (mktVal) mktVal.textContent = state.rateMkt.toLocaleString("en-IN");
    if (utilVal) utilVal.textContent = state.rateUtil.toLocaleString("en-IN");
    if (svcVal) svcVal.textContent = state.rateSvc.toLocaleString("en-IN");
    if (totalOut) totalOut.textContent = `₹${totalMeta.toLocaleString("en-IN")}/mo`;
    if (breakdownOut) {
      breakdownOut.textContent = `Marketing: ₹${mktCost.toLocaleString("en-IN")} · Utility: ₹${utilCost.toLocaleString("en-IN")} · Service: ₹0`;
    }
    if (savedOut) {
      savedOut.textContent = `Platform markup saved: ₹${Math.round(totalMeta * 0.2).toLocaleString("en-IN")}/mo vs marked-up BSPs`;
    }
  }

  function renderTools() {
    document.querySelectorAll("[data-tool]").forEach((b) => {
      b.classList.toggle("active", b.dataset.tool === state.activeTool);
    });
    const ws = document.getElementById("toolWorkspace");

    if (state.activeTool === "link") {
      ws.innerHTML = `
        <div>
          <h3 style="font-size:20px; margin-bottom:14px;">WhatsApp Click-to-Chat &amp; QR Generator</h3>
          <div class="field-group">
            <label class="field-label" for="toolPhoneIn">WhatsApp Number (with country code)</label>
            <input id="toolPhoneIn" class="field-input" value="${escapeHtml(state.toolLinkPhone)}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="toolMsgIn">Pre-filled Greeting Message</label>
            <textarea id="toolMsgIn" rows="3" class="field-input">${escapeHtml(state.toolLinkMsg)}</textarea>
          </div>
        </div>
        <div class="tool-result-card">
          <div style="display:flex; gap:18px; align-items:center; flex-wrap:wrap;">
            <div id="toolQrSlot"></div>
            <div style="flex:1; min-width:200px;">
              <div class="field-label" style="margin-bottom:6px;">Generated wa.me Link</div>
              <div id="toolWaUrlBox" class="mono tool-link-box"></div>
              <button type="button" class="btn btn-primary btn-sm" id="copyWaLinkBtn">Copy Link</button>
            </div>
          </div>
        </div>
      `;
      updateLinkToolOutputs();
      document.getElementById("toolPhoneIn").addEventListener("input", (e) => {
        state.toolLinkPhone = e.target.value;
        updateLinkToolOutputs();
      });
      document.getElementById("toolMsgIn").addEventListener("input", (e) => {
        state.toolLinkMsg = e.target.value;
        updateLinkToolOutputs();
      });
      document.getElementById("copyWaLinkBtn").addEventListener("click", () => {
        const currentUrl = updateLinkToolOutputs();
        navigator.clipboard?.writeText(currentUrl).catch(() => {});
        showToast("WhatsApp link copied!");
      });
      return;
    }

    if (state.activeTool === "roi") {
      ws.innerHTML = `
        <div>
          <h3 style="font-size:20px; margin-bottom:14px;">WhatsApp CRM &amp; Broadcast ROI Calculator</h3>
          <div class="field-group">
            <label class="field-label" for="roiLeadsIn">Monthly Inquiries / Leads: <strong id="roiLeadsVal" class="mono"></strong></label>
            <input id="roiLeadsIn" class="cl-range" type="range" min="50" max="5000" step="50" value="${state.roiLeads}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="roiAovIn">Average Order Value (₹): <strong id="roiAovVal" class="mono"></strong></label>
            <input id="roiAovIn" class="cl-range" type="range" min="500" max="25000" step="100" value="${state.roiAov}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="roiConvIn">Expected Conversion Lift via Instant Replies: <strong id="roiConvVal" class="mono"></strong></label>
            <input id="roiConvIn" class="cl-range" type="range" min="2" max="30" step="1" value="${state.roiConv}" />
          </div>
        </div>
        <div class="tool-result-card">
          <span class="section-kicker">Projected Monthly Impact</span>
          <div id="roiRevOut" style="font-family:var(--font-display); font-size:36px; font-weight:800; color:var(--emerald-700); margin:6px 0;"></div>
          <p id="roiSubOut" style="font-size:14px; color:var(--ink-secondary); margin-bottom:16px;"></p>
          <button type="button" class="btn btn-primary btn-sm" data-open-auth="signup">Lock in 14-day free trial →</button>
        </div>
      `;
      const leadsIn = document.getElementById("roiLeadsIn");
      const aovIn = document.getElementById("roiAovIn");
      const convIn = document.getElementById("roiConvIn");

      paintRangeTrack(leadsIn, "var(--emerald-600)");
      paintRangeTrack(aovIn, "var(--emerald-600)");
      paintRangeTrack(convIn, "var(--emerald-600)");
      updateRoiToolOutputs();

      leadsIn.addEventListener("input", (e) => {
        state.roiLeads = Number(e.target.value);
        paintRangeTrack(e.target, "var(--emerald-600)");
        updateRoiToolOutputs();
      });
      aovIn.addEventListener("input", (e) => {
        state.roiAov = Number(e.target.value);
        paintRangeTrack(e.target, "var(--emerald-600)");
        updateRoiToolOutputs();
      });
      convIn.addEventListener("input", (e) => {
        state.roiConv = Number(e.target.value);
        paintRangeTrack(e.target, "var(--emerald-600)");
        updateRoiToolOutputs();
      });
      return;
    }

    // Meta Message Cost Estimator
    ws.innerHTML = `
      <div>
        <h3 style="font-size:20px; margin-bottom:14px;">Meta Per-Message Cost Estimator (India · 0% Markup)</h3>
        <div class="field-group">
          <label class="field-label" for="rateMktIn">Marketing Broadcasts (~₹0.82/msg): <strong id="rateMktVal" class="mono"></strong></label>
          <input id="rateMktIn" class="cl-range indigo" type="range" min="0" max="25000" step="250" value="${state.rateMkt}" />
        </div>
        <div class="field-group">
          <label class="field-label" for="rateUtilIn">Utility Alerts — Orders / Invoices (~₹0.12/msg): <strong id="rateUtilVal" class="mono"></strong></label>
          <input id="rateUtilIn" class="cl-range indigo" type="range" min="0" max="25000" step="250" value="${state.rateUtil}" />
        </div>
        <div class="field-group">
          <label class="field-label" for="rateSvcIn">Inbound Customer Service Replies (First 1,000/mo FREE): <strong id="rateSvcVal" class="mono"></strong></label>
          <input id="rateSvcIn" class="cl-range indigo" type="range" min="0" max="1000" step="50" value="${state.rateSvc}" />
        </div>
      </div>
      <div class="tool-result-card">
        <span class="section-kicker">Estimated Direct Meta Bill</span>
        <div id="ratesTotalOut" style="font-family:var(--font-display); font-size:36px; font-weight:800; color:var(--ink-primary); margin:6px 0;"></div>
        <div style="font-size:13.5px; color:var(--ink-secondary); display:flex; flex-direction:column; gap:6px; margin-bottom:14px;">
          <span id="ratesBreakdownOut"></span>
          <strong id="ratesSavedOut" style="color:var(--emerald-700);"></strong>
        </div>
      </div>
    `;
    const mktIn = document.getElementById("rateMktIn");
    const utilIn = document.getElementById("rateUtilIn");
    const svcIn = document.getElementById("rateSvcIn");

    paintRangeTrack(mktIn, "var(--indigo-600)");
    paintRangeTrack(utilIn, "var(--indigo-600)");
    paintRangeTrack(svcIn, "var(--indigo-600)");
    updateRatesToolOutputs();

    mktIn.addEventListener("input", (e) => {
      state.rateMkt = Number(e.target.value);
      paintRangeTrack(e.target, "var(--indigo-600)");
      updateRatesToolOutputs();
    });
    utilIn.addEventListener("input", (e) => {
      state.rateUtil = Number(e.target.value);
      paintRangeTrack(e.target, "var(--indigo-600)");
      updateRatesToolOutputs();
    });
    svcIn.addEventListener("input", (e) => {
      state.rateSvc = Number(e.target.value);
      paintRangeTrack(e.target, "var(--indigo-600)");
      updateRatesToolOutputs();
    });
  }

  document.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTool = btn.dataset.tool;
      renderTools();
    });
  });

  document.querySelectorAll("[data-jump-tool]").forEach((link) => {
    link.addEventListener("click", () => {
      state.activeTool = link.dataset.jumpTool;
      renderTools();
    });
  });

  /* ------------------------------------------------------------------------
     9. Testimonials, Articles & FAQs
     ------------------------------------------------------------------------ */
  function renderSocialAndFaq() {
    document.getElementById("testimonialsGrid").innerHTML = D.testimonials.map((t) => `
      <div class="quote-card">
        <div>
          <span class="thread-pill" style="margin-bottom:12px;">${escapeHtml(t.metric)}</span>
          <p style="font-size:15px; line-height:1.65; color:var(--ink-primary);">"${escapeHtml(t.quote)}"</p>
        </div>
        <div>
          <strong style="font-size:14.5px; display:block;">${escapeHtml(t.author)}</strong>
          <span style="font-size:13px; color:var(--ink-muted);">${escapeHtml(t.role)}</span>
        </div>
      </div>
    `).join("");

    document.getElementById("articlesGrid").innerHTML = D.articles.map((a) => `
      <article class="pillar-card" style="justify-content:space-between;">
        <div>
          <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--ink-muted); margin-bottom:8px;">
            <strong style="color:var(--indigo-600);">${escapeHtml(a.tag)}</strong>
            <span>${escapeHtml(a.readTime)}</span>
          </div>
          <h3 style="font-size:19px; margin-bottom:10px;">${escapeHtml(a.title)}</h3>
          <p style="font-size:14px; color:var(--ink-secondary);">${escapeHtml(a.summary)}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" style="width:fit-content;" data-read-article="${a.id}">Read playbook →</button>
      </article>
    `).join("");

    document.getElementById("faqList").innerHTML = D.faqs.map((f, idx) => `
      <div class="faq-item ${idx === 0 ? "open" : ""}">
        <button type="button" class="faq-trigger">
          <span>${escapeHtml(f.q)}</span>
          <span class="mono" style="font-size:18px; color:var(--ink-muted);">${idx === 0 ? "−" : "+"}</span>
        </button>
        <div class="faq-body">${escapeHtml(f.a)}</div>
      </div>
    `).join("");

    document.querySelectorAll(".faq-trigger").forEach((trig) => {
      trig.addEventListener("click", () => {
        const item = trig.parentElement;
        const open = item.classList.toggle("open");
        trig.querySelector(".mono").textContent = open ? "−" : "+";
      });
    });

    document.querySelectorAll("[data-read-article]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const art = D.articles.find((a) => a.id === btn.dataset.readArticle);
        if (!art) return;
        openInfoModal(`
          <span class="section-kicker">${escapeHtml(art.tag)} · ${escapeHtml(art.readTime)}</span>
          <h3 style="font-size:24px; margin-bottom:12px;">${escapeHtml(art.title)}</h3>
          <p style="font-size:15.5px; line-height:1.7; color:var(--ink-secondary); margin-bottom:20px;">${escapeHtml(art.body)}</p>
          <button type="button" class="btn btn-primary" data-open-auth="signup">Try this workflow free →</button>
        `);
      });
    });
  }

  /* ------------------------------------------------------------------------
     10. Modals (Demo, Auth, Info/Partner/Legal, Cmd+K Search)
     ------------------------------------------------------------------------ */
  /* ------------------------------------------------------------------------
     10. Firebase Auth (Google Login, User Details & Sign Out) + Modals
     ------------------------------------------------------------------------ */
  const FIREBASE_RUNTIME_KEY = "chatledger-firebase-runtime";
  const POSTS_STORAGE_KEY = "chatledger-community-posts-v1";
  let firestoreDb = null;
  const postsUnsubscribe = new Map();
  const postCollections = new Map();
  const postOlderCollections = new Map();
  const postCollectionHasMore = new Map();
  const postCollectionHasLoadedMore = new Map();
  const recentlyPublishedPostKeys = new Set();
  let activePostPageSize;
  const FEED_PAGE_SIZE = 20;
  let storiesUnsubscribe = null;
  let notificationsUnsubscribe = null;
  let followRequestsUnsubscribe = null;
  let conversationsUnsubscribe = null;
  let conversationMessagesUnsubscribe = null;
  let profileFollowRequestUnsubscribe = null;
  let storyExpiryTimer = null;
  const pendingRequestReadUids = new Set();
  const pendingNotificationReadIds = new Set();
  let dashboardRenderPending = false;

  const EMOJI_CATEGORIES = {
    popular: ["😀", "🔥", "🚀", "💡", "👏", "❤️", "🎉", "✅", "💬", "🙌", "⚡", "✨", "😎", "🤩", "🙏", "👍"],
    business: ["💼", "📈", "🧾", "📦", "💰", "🤝", "📊", "🏷️", "🛒", "💳", "📅", "📞", "🏢", "🎯", "🔑", "⚙️"],
    reactions: ["😂", "🥹", "😍", "🤯", "🤔", "🫡", "🥳", "💪", "👀", "💯", "🫶", "🤞", "😅", "😇", "🤙", "🌟"],
    symbols: ["👉", "📌", "🔔", "⚠️", "🟢", "🟣", "🔒", "🔗", "📎", "📝", "⏱️", "📣", "⭐", "💎", "🏆", "🚩"]
  };

  const DEFAULT_COMMUNITY_POSTS = [];
  // Old sample posts may still be stored in Firestore or the browser.
  const isSample = (p) =>
    p.isExample === true ||
    String(p.authorUid || "").startsWith("seed-") ||
    String(p.id || "").startsWith("seed-");

  function demoTimestamp(ageMinutes) {
    const age = Math.max(0, Number(ageMinutes) || 0);
    return Date.now() - age * 60 * 1000;
  }

  function normalizeDemoData(data) {
    if (!data || !Array.isArray(data.users) || !Array.isArray(data.posts) ||
        !Array.isArray(data.communities) || !Array.isArray(data.conversations)) {
      throw new Error("demo-data-invalid");
    }
    return {
      ...data,
      users: data.users.map((person) => ({ ...person, demoPreview: true })),
      posts: data.posts.map((post) => ({
        ...post,
        demoPreview: true,
        createdAtMs: demoTimestamp(post.ageMinutes),
        comments: (post.comments || []).map((comment) => ({
          ...comment,
          createdAtMs: demoTimestamp(comment.ageMinutes)
        }))
      })),
      followRequests: (data.followRequests || []).map((request) => ({
        ...request,
        demoPreview: true,
        createdAtMs: demoTimestamp(request.ageMinutes)
      })),
      communities: data.communities.map((community) => ({
        ...community,
        createdAtMs: Date.now() - 30 * 24 * 60 * 60 * 1000,
        demoPreview: true
      })),
      conversations: data.conversations.map((conversation) => ({
        ...conversation,
        demoPreview: true,
        createdAtMs: demoTimestamp(conversation.createdAtAgeMinutes),
        updatedAtMs: demoTimestamp(conversation.updatedAtAgeMinutes),
        lastMessageAtMs: demoTimestamp(conversation.lastMessageAgeMinutes),
        messages: (conversation.messages || []).map((message) => ({
          ...message,
          createdAtMs: demoTimestamp(message.ageMinutes)
        }))
      }))
    };
  }

  function demoPostsFor(communityId = null, viewerUid = state.currentUser?.uid || "") {
    if (!state.demoData) return [];
    const viewerSavedIds = new Set((state.demoData.savedPosts || [])
      .filter((entry) => entry.ownerUid === "__viewer__")
      .map((entry) => entry.postId));
    return state.demoData.posts
      .filter((post) => (post.communityId || null) === (communityId || null))
      .map((post) => ({
        ...post,
        likes: [...(post.likes || [])],
        saves: viewerSavedIds.has(post.id)
          ? [...new Set([...(post.saves || []), viewerUid])]
          : [...(post.saves || [])],
        reposts: [...(post.reposts || [])],
        comments: (post.comments || []).map((comment) => ({ ...comment }))
      }));
  }

  function demoProfiles() {
    return state.demoData?.users || [];
  }

  function demoCommunities() {
    return state.demoData?.communities || [];
  }

  function demoFollowRequestsFor(uid) {
    return (state.demoData?.followRequests || [])
      .filter((request) => request.targetUid === "__viewer__" &&
        request.status === "pending")
      .map((request) => ({ ...request, uid: request.requesterUid, targetUid: uid }));
  }

  function remapDemoViewerMap(value, viewerUid) {
    const next = { ...(value || {}) };
    if (Object.prototype.hasOwnProperty.call(next, "__viewer__")) {
      next[viewerUid] = next.__viewer__;
      delete next.__viewer__;
    }
    return next;
  }

  function demoConversationsFor(uid) {
    return (state.demoData?.conversations || []).map((conversation) => ({
      ...conversation,
      participants: (conversation.participants || []).map((participant) =>
        participant === "__viewer__" ? uid : participant
      ),
      participantNames: remapDemoViewerMap(conversation.participantNames, uid),
      participantPhotos: remapDemoViewerMap(conversation.participantPhotos, uid),
      unreadCounts: remapDemoViewerMap(conversation.unreadCounts, uid),
      lastReadAtMs: {
        [uid]: demoTimestamp(conversation.lastReadAgeMinutes?.__viewer__),
        ...Object.fromEntries(Object.entries(conversation.lastReadAgeMinutes || {})
          .filter(([key]) => key !== "__viewer__")
          .map(([key, age]) => [key, demoTimestamp(age)]))
      }
    }));
  }

  function demoMessagesFor(conversationId, viewerUid) {
    const conversation = (state.demoData?.conversations || [])
      .find((item) => item.id === conversationId);
    return (conversation?.messages || []).map((message) => ({
      ...message,
      senderUid: message.senderUid === "__viewer__" ? viewerUid : message.senderUid
    }));
  }

  async function loadDemoData() {
    try {
      const sourceUrl = new URL("./chatledger_app/assets/demo_data.json", document.baseURI);
      const response = await fetch(sourceUrl);
      if (!response.ok) throw new Error(`demo-data-http-${response.status}`);
      state.demoData = normalizeDemoData(await response.json());
      applyDemoData();
    } catch (error) {
      state.demoDataLoadError = error;
      console.error("[ChatLedger] Demo preview data could not load:", error);
      if (state.currentUser && state.activeView === "dashboard") {
        showToast("Demo preview data could not load.");
      }
    }
  }

  function getActiveFirebaseConfig() {
    const base = Object.assign(
      {
        apiKey: "",
        authDomain: "chat-ledger-21b02.firebaseapp.com",
        projectId: "chat-ledger-21b02",
        storageBucket: "chat-ledger-21b02.firebasestorage.app",
        messagingSenderId: "",
        appId: ""
      },
      window.CHATLEDGER_FIREBASE_CONFIG || {}
    );
    try {
      const saved = JSON.parse(localStorage.getItem(FIREBASE_RUNTIME_KEY) || "null");
      if (saved && saved.apiKey && !base.apiKey) {
        Object.assign(base, saved);
      }
    } catch (e) {}
    return base;
  }

  function initFirebaseAuth() {
    if (typeof window.firebase === "undefined") return false;
    const cfg = getActiveFirebaseConfig();
    if (!cfg.apiKey) {
      state.firebaseReady = false;
      return false;
    }
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(cfg);
      }
      state.firebaseReady = true;
      if (!initFirebaseAuth._bound) {
        initFirebaseAuth._bound = true;
        firebase.auth().onAuthStateChanged((user) => {
          const wasSignedIn = Boolean(state.currentUser);
          const previousUid = state.currentUser && state.currentUser.uid;
          state.currentUser = user || null;
          if (previousUid && user && previousUid !== user.uid) {
            recentlyPublishedPostKeys.clear();
            state.authorFollowRequests = {};
            state.webPushEnabled = false;
            state.webPushStatusLoaded = false;
          }
          syncAuthUI();
          if (user) {
            const notificationDestination = new URLSearchParams(window.location.search).get("open");
            if (notificationDestination === "messages" || notificationDestination === "activity") {
              state.dashTab = notificationDestination;
              if (notificationDestination === "activity") state.activityTab = "notifications";
              try { history.replaceState(null, "", "#dashboard"); } catch (err) {
                console.warn("[ChatLedger] Could not clear notification navigation parameters:", err);
              }
            }
            subscribeCommunityPosts();
            if (!wasSignedIn && (window.location.hash === "#dashboard" || state.activeView === "dashboard")) {
              renderDashboard();
            }
          } else {
            recentlyPublishedPostKeys.clear();
            stopPostSubscriptions();
            if (conversationsUnsubscribe) {
              conversationsUnsubscribe();
              conversationsUnsubscribe = null;
            }
            if (conversationMessagesUnsubscribe) {
              conversationMessagesUnsubscribe();
              conversationMessagesUnsubscribe = null;
            }
            if (notificationsUnsubscribe) {
              notificationsUnsubscribe();
              notificationsUnsubscribe = null;
            }
            if (followRequestsUnsubscribe) {
              followRequestsUnsubscribe();
              followRequestsUnsubscribe = null;
            }
            if (profileFollowRequestUnsubscribe) {
              profileFollowRequestUnsubscribe();
              profileFollowRequestUnsubscribe = null;
            }
            if (state.peopleUnsubscribe) {
              state.peopleUnsubscribe();
              state.peopleUnsubscribe = null;
            }
            startUserSync._uid = null;
            state.notifications = [];
            state.followRequests = [];
            state.followRequestsLoaded = false;
            state.followRequestsLoadError = null;
            state.pendingFollowRequestActions = {};
            state.authorFollowRequests = {};
            state.conversations = [];
            state.conversationMessages = [];
            state.activeConversationId = null;
            state.activeConversationUser = null;
            state.messageDraft = "";
            state.sendingMessage = false;
            state.followRequested = false;
            if (storiesUnsubscribe) {
              storiesUnsubscribe();
              storiesUnsubscribe = null;
            }
            if (storyExpiryTimer !== null) {
              window.clearInterval(storyExpiryTimer);
              storyExpiryTimer = null;
            }
            state.stories = [];
            state.postsMode = "local";
            state.webPushEnabled = false;
            state.webPushStatusLoaded = false;
            if (state.activeView === "dashboard") renderDashboard();
          }
        });
      }
      return true;
    } catch (err) {
      console.error("Firebase init failed:", err);
      state.firebaseReady = false;
      return false;
    }
  }

  function renderAvatarContent(el, user) {
    if (!el) return;
    if (user && user.photoURL) {
      el.innerHTML = `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(user.displayName || "User")}" referrerpolicy="no-referrer" />`;
    } else {
      const source = (user && (user.displayName || "Member")) || "U";
      el.textContent = source.trim().charAt(0).toUpperCase();
    }
  }

  function syncAuthUI() {
    const user = state.currentUser;
    const signedIn = Boolean(user);

    const signInBtn = document.getElementById("headerSignInBtn");
    const startBtn = document.getElementById("headerStartFreeBtn");
    const userWrap = document.getElementById("headerUserWrap");
    const mobileGuest = document.getElementById("mobileAuthGuestRow");
    const mobileUser = document.getElementById("mobileAuthUserRow");
    const heroBanner = document.getElementById("heroSignedInBanner");

    if (signInBtn) signInBtn.style.display = signedIn ? "none" : "";
    if (startBtn) startBtn.style.display = signedIn ? "none" : "";
    if (userWrap) userWrap.classList.toggle("signed-in", signedIn);
    if (mobileGuest) mobileGuest.style.display = signedIn ? "none" : "flex";
    if (mobileUser) mobileUser.style.display = signedIn ? "flex" : "none";
    if (heroBanner) heroBanner.classList.toggle("visible", signedIn);

    if (signedIn) {
      const label = user.displayName || "Member" || "Google User";
      document.getElementById("headerUserName").textContent = label;
      document.getElementById("mobileUserName").textContent = label;
      document.getElementById("heroUserName").textContent = `Signed in as ${label}`;
      document.getElementById("heroUserEmail").textContent = "Google Account connected";
      renderAvatarContent(document.getElementById("headerUserAvatar"), user);
      renderAvatarContent(document.getElementById("mobileUserAvatar"), user);
      renderAvatarContent(document.getElementById("heroUserAvatar"), user);
      if (state.activeView === "dashboard") renderDashboard();
    }
  }

  /* ------------------------------------------------------------------------
     10B. Threads-Style Community Dashboard (Posts, Emoji, Format, Saved)
     ------------------------------------------------------------------------ */
  function loadLocalPosts() {
    if (state.community) return [];
    try {
      const raw = localStorage.getItem(POSTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          return parsed.filter((post) => !isSample(post) && !post.demoPreview);
        }
      }
    } catch (e) {}
    const seeded = JSON.parse(JSON.stringify(DEFAULT_COMMUNITY_POSTS));
    saveLocalPosts(seeded);
    return seeded;
  }

  function saveLocalPosts(posts) {
    if (state.community) return;
    try {
      localStorage.setItem(
        POSTS_STORAGE_KEY,
        JSON.stringify(posts.filter((post) => !post.communityId && !post.demoPreview))
      );
    } catch (e) {}
  }

  function mergePreviewRecords(liveRecords, previewRecords, key = "id") {
    const byId = new Map(previewRecords.map((record) => [record[key], record]));
    for (const record of liveRecords) byId.set(record[key], record);
    return [...byId.values()];
  }

  function applyDemoData() {
    if (!state.demoData) return;
    const uid = state.currentUser?.uid || "";
    state.people = mergePreviewRecords(state.people, demoProfiles(), "uid");
    state.communities = mergePreviewRecords(
      state.communities || [],
      demoCommunities()
    );
    state.conversations = mergePreviewRecords(
      state.conversations || [],
      uid ? demoConversationsFor(uid) : []
    );
    state.followRequests = mergePreviewRecords(
      state.followRequests || [],
      uid ? demoFollowRequestsFor(uid) : [],
      "uid"
    );
    for (const profile of demoProfiles()) {
      if (!state.users[profile.uid]) state.users[profile.uid] = profile;
    }

    if (uid && state.postsMode === "firestore") {
      syncPostSubscriptions();
      for (const [key, posts] of postCollections) {
        const communityId = key === "public" ? null : key.slice("community:".length);
        postCollections.set(key, mergePostCollections(new Map([
          ["current", posts],
          ["demo", demoPostsFor(communityId, uid)]
        ])));
      }
      state.posts = mergePostCollections(postOlderCollections, postCollections);
    } else if (state.postsMode === "local") {
      const demoPosts = [
        ...demoPostsFor(null, uid),
        ...state.demoData.communities.flatMap((community) =>
          demoPostsFor(community.id, uid)
        )
      ];
      state.posts = mergePostCollections(new Map([
        ["local", loadLocalPosts()],
        ["demo", demoPosts]
      ]));
    }
    if (state.activeView === "dashboard") renderDashboard();
  }

  function stopPostSubscriptions() {
    for (const unsubscribe of postsUnsubscribe.values()) unsubscribe();
    postsUnsubscribe.clear();
    postCollections.clear();
    postOlderCollections.clear();
    postCollectionHasMore.clear();
    postCollectionHasLoadedMore.clear();
    activePostPageSize = undefined;
    window.CHATLEDGER_FIRESTORE?.resetPostPagination?.();
    state.feedHasMore = false;
    state.posts = [];
  }

  function mergePostCollections(...collections) {
    const uniquePosts = new Map();
    for (const collection of collections) {
      for (const posts of collection.values()) {
        for (const post of posts) {
          const key = `${post.communityId || "posts"}/${post.id}`;
          uniquePosts.set(key, post);
        }
      }
    }
    return [...uniquePosts.values()].sort((a, b) =>
      (b.createdAtMs || 0) - (a.createdAtMs || 0) ||
      String(b.id).localeCompare(String(a.id))
    );
  }

  function syncPostSubscriptions(pageSize = state.dashTab === "feed" && !state.community
    ? FEED_PAGE_SIZE
    : null) {
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!firestoreDb || !bridge || !bridge.subscribePosts) return;
    if (activePostPageSize !== pageSize) {
      stopPostSubscriptions();
      activePostPageSize = pageSize;
    }
    const communityIds = state.community
      ? state.community.members.includes(state.currentUser.uid) || !state.community.isPrivate
        ? [state.community.id]
        : []
      : [
          null,
          ...(state.communities || [])
            .filter((community) =>
              community.demoPreview ||
              community.members.includes(state.currentUser.uid)
            )
            .map((community) => community.id)
        ];
    const desired = new Map(
      communityIds.map((id) => [id === null ? "public" : `community:${id}`, id])
    );
    let removedPosts = false;
    for (const [key, unsubscribe] of postsUnsubscribe) {
      if (!desired.has(key)) {
        unsubscribe();
        postsUnsubscribe.delete(key);
        postCollections.delete(key);
        postOlderCollections.delete(key);
        postCollectionHasMore.delete(key);
        postCollectionHasLoadedMore.delete(key);
        removedPosts = true;
      }
    }
    if (removedPosts) {
      state.posts = mergePostCollections(postOlderCollections, postCollections);
      state.feedHasMore = [...postCollectionHasMore.values()].some(Boolean);
      saveLocalPosts(state.posts);
      if (state.activeView === "dashboard") renderDashboard();
    }
    for (const [key, communityId] of desired) {
      if (postsUnsubscribe.has(key)) continue;
      const demoCommunity = communityId &&
        state.communities?.some((community) =>
          community.id === communityId && community.demoPreview
        );
      if (demoCommunity) {
        postCollections.set(key, demoPostsFor(communityId, state.currentUser?.uid || ""));
        postOlderCollections.delete(key);
        postCollectionHasMore.set(key, false);
        postCollectionHasLoadedMore.set(key, true);
        postsUnsubscribe.set(key, () => {});
        continue;
      }
      const unsubscribe = bridge.subscribePosts(
        (docs, isEmpty, fromCache, hasMore) => {
          if (fromCache && isEmpty) return;
          state.postsMode = "firestore";
          state.firestoreError = "";
          const eligiblePosts = mergePostCollections(new Map([
            ["live", docs.filter((post) => !isSample(post))],
            ["demo", demoPostsFor(communityId, state.currentUser?.uid || "")]
          ]));
          if (!postCollectionHasLoadedMore.get(key)) {
            postCollectionHasMore.set(key, pageSize !== null && hasMore);
          }
          postCollections.set(key, eligiblePosts);
          state.posts = mergePostCollections(postOlderCollections, postCollections);
          state.feedHasMore = [...postCollectionHasMore.values()].some(Boolean);
          saveLocalPosts(state.posts);
          if (state.activeView === "dashboard") renderDashboard();
        },
        (err) => {
          state.firestoreError = (err && err.code) || "unavailable";
          console.error("[ChatLedger] Could not sync posts:", err);
          showToast("Some posts could not be loaded.");
        },
        communityId,
        pageSize
      );
      postsUnsubscribe.set(key, unsubscribe);
    }

  }

  async function loadOlderPosts() {
    if (state.feedLoadingMore || !state.feedHasMore) return;
    if (state.community?.demoPreview) return;
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!bridge || !bridge.loadMorePosts) {
      showToast("Older posts are unavailable right now.");
      return;
    }
    state.feedLoadingMore = true;
    renderDashboard();
    const communityIds = state.community
      ? [state.community.id]
      : [
          null,
          ...(state.communities || [])
            .filter((community) =>
              !community.demoPreview &&
              community.members.includes(state.currentUser.uid)
            )
            .map((community) => community.id)
        ];
    try {
      const pages = await bridge.loadMorePosts(communityIds, FEED_PAGE_SIZE);
      for (const page of pages) {
        const existing = postOlderCollections.get(page.key) || [];
        const pagePosts = page.docs.filter((post) => !isSample(post));
        const combined = new Map(
          [...existing, ...pagePosts].map((post) => [
            `${post.communityId || "posts"}/${post.id}`,
            post
          ])
        );
        postOlderCollections.set(page.key, [...combined.values()]);
        postCollectionHasLoadedMore.set(page.key, true);
        postCollectionHasMore.set(page.key, page.hasMore);
      }
      state.posts = mergePostCollections(postOlderCollections, postCollections);
      state.feedHasMore = [...postCollectionHasMore.values()].some(Boolean);
    } catch (err) {
      console.error("[ChatLedger] Could not load older posts:", err);
      showToast("Could not load older posts: " + ((err && (err.code || err.message)) || "error"));
    } finally {
      state.feedLoadingMore = false;
      if (state.activeView === "dashboard") renderDashboard();
    }
  }

  function refreshStoriesSubscription() {
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!firestoreDb || !bridge || !bridge.subscribeStories) return;
    if (storiesUnsubscribe) storiesUnsubscribe();
    storiesUnsubscribe = bridge.subscribeStories(
      (stories) => {
        const now = Date.now();
        state.stories = stories.filter((story) =>
          story.expiresAtMs > now &&
          (!Array.isArray(story.visibleTo) || !story.visibleTo.length ||
            story.visibleTo.includes(state.currentUser.uid))
        );
        if (state.activeView === "dashboard") renderDashboard();
      },
      (err) => {
        console.error("[ChatLedger] Could not load stories:", err);
        showToast("Stories could not be loaded: " + ((err && (err.code || err.message)) || "error"));
      }
    );
  }

  async function subscribeCommunityPosts() {
    stopPostSubscriptions();
    if (state.community?.demoPreview) {
      state.posts = demoPostsFor(state.community.id, state.currentUser?.uid || "");
      state.postsMode = "firestore";
      if (state.activeView === "dashboard") renderDashboard();
      return;
    }
    state.posts = loadLocalPosts();
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!bridge || typeof firebase === "undefined" || !firebase.apps.length) {
      state.postsMode = "local";
      if (state.activeView === "dashboard") renderDashboard();
      return;
    }
    try {
      const db = await bridge.connect(firebase.app());
      if (!db) {
        state.postsMode = "local";
        if (state.activeView === "dashboard") renderDashboard();
        return;
      }
      firestoreDb = db;
      if (bridge.restorePush) {
        const uid = state.currentUser.uid;
        state.webPushStatusLoaded = false;
        bridge.restorePush(uid).then((enabled) => {
          if (state.currentUser?.uid !== uid) return;
          state.webPushEnabled = Boolean(enabled);
          state.webPushStatusLoaded = true;
          if (state.dashTab === "settings") scheduleDashboardRender();
        }).catch((err) => {
          console.error("[ChatLedger] Could not restore browser push listener:", err);
          if (state.currentUser?.uid !== uid) return;
          state.webPushEnabled = false;
          state.webPushStatusLoaded = true;
          if (state.dashTab === "settings") {
            showToast("Push notification status could not be loaded.");
            scheduleDashboardRender();
          }
        });
      } else {
        state.webPushEnabled = false;
        state.webPushStatusLoaded = true;
      }
      state.postsMode = "firestore";
      watchCommunities();
      startUserSync();
      syncPostSubscriptions();
      refreshStoriesSubscription();
      if (storyExpiryTimer === null) {
        storyExpiryTimer = window.setInterval(refreshStoriesSubscription, 30000);
      }
      if (!state.peopleUnsubscribe && bridge.subscribeUsers) {
        state.peopleUnsubscribe = bridge.subscribeUsers((people) => {
          state.people = mergePreviewRecords(people, demoProfiles(), "uid");
          if (state.activeView === "dashboard" && !state.showProfileEditor) {
            const editor = document.getElementById("postComposerInput");
            if (editor && document.activeElement === editor) updateMentionSuggestions(editor);
            else scheduleDashboardRender();
          }
        }, (err) => {
          console.error("[ChatLedger] Could not load community members:", err);
          if (!state.peopleErrorShown) showToast("People suggestions could not load.");
          state.peopleErrorShown = true;
        });
      }
      if (!notificationsUnsubscribe && bridge.subscribeNotifications) {
        notificationsUnsubscribe = bridge.subscribeNotifications(
          state.currentUser.uid,
          (items) => {
            state.notifications = items;
            if (state.activeView === "dashboard") scheduleDashboardRender();
          },
          (err) => console.error("[ChatLedger] Could not load activity:", err)
        );
      }
      if (!followRequestsUnsubscribe && bridge.subscribeFollowRequests) {
        state.followRequestsLoaded = false;
        state.followRequestsLoadError = null;
        followRequestsUnsubscribe = bridge.subscribeFollowRequests(
          state.currentUser.uid,
          (items) => {
            state.followRequests = mergePreviewRecords(
              items,
              demoFollowRequestsFor(state.currentUser.uid),
              "uid"
            );
            state.followRequestsLoaded = true;
            state.followRequestsLoadError = null;
            if (state.activeView === "dashboard") {
              if (state.dashTab === "activity" && state.activityTab === "requests") {
                markFollowRequestsRead();
              }
              scheduleDashboardRender();
            }
          },
          (err) => {
            console.error("[ChatLedger] Could not load follow requests:", err);
            state.followRequestsLoaded = true;
            state.followRequestsLoadError = err;
            if (state.activeView === "dashboard") scheduleDashboardRender();
          }
        );
      }
      if (!conversationsUnsubscribe && bridge.subscribeConversations) {
        conversationsUnsubscribe = bridge.subscribeConversations(
          state.currentUser.uid,
          (items) => {
            state.conversations = mergePreviewRecords(
              items,
              demoConversationsFor(state.currentUser.uid)
            );
            if (state.activeView === "dashboard") renderDashboard();
          },
          (err) => {
            console.error("[ChatLedger] Could not load messages:", err);
            showToast("Messages could not be loaded.");
          }
        );
      }
    } catch (err) {
      state.postsMode = "local";
      if (state.activeView === "dashboard") renderDashboard();
      return;
    }

  }

  /* Profiles, members, follow, edit */
  state.users = {};
  state.profileUid = null;
  state.editing = null;
  const userWatchers = {};
  function watchUserDoc(uid) {
    if (state.users[uid]?.demoPreview) return;
    if (userWatchers[uid] || !window.CHATLEDGER_FIRESTORE || !window.CHATLEDGER_FIRESTORE.watchUser) return;
    userWatchers[uid] = window.CHATLEDGER_FIRESTORE.watchUser(uid, (d) => {
      state.users[uid] = d;
      if (state.activeView === "dashboard" && !(document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName)) && document.activeElement.id !== "postComposerInput") renderDashboard();
    });
  }
  function startUserSync() {
    const u = state.currentUser;
    if (!u || startUserSync._uid === u.uid) return;
    startUserSync._uid = u.uid;
    window.CHATLEDGER_FIRESTORE.saveUser({ uid: u.uid, displayName: u.displayName || "", photoURL: u.photoURL || "" })
      .catch((err) => console.warn("[ChatLedger] Could not save your profile:", err.code, err.message));
    watchUserDoc(u.uid);
  }
  function openProfile(uid) {
    if (!uid) return;
    closeOverlay();
    if (state.community) openCommunity(null);
    state.profileUid = uid === state.currentUser.uid ? null : uid;
    state.followRequested = false;
    if (profileFollowRequestUnsubscribe) profileFollowRequestUnsubscribe();
    profileFollowRequestUnsubscribe = null;
    if (uid !== state.currentUser.uid && window.CHATLEDGER_FIRESTORE.watchFollowRequest) {
      profileFollowRequestUnsubscribe = window.CHATLEDGER_FIRESTORE.watchFollowRequest(
        uid,
        state.currentUser.uid,
        (requested) => {
          state.followRequested = requested;
          if (state.activeView === "dashboard") renderDashboard();
        },
        (err) => console.error("[ChatLedger] Could not check follow request:", err)
      );
    }
    state.dashTab = "profile";
    syncPostSubscriptions();
    state.editing = null;
    watchUserDoc(uid);
    renderDashboard();
  }

  function setProfileList(field, value, active) {
    const user = state.currentUser;
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!user || !bridge || !bridge.setProfileListMembership) {
      showToast("Profile controls are unavailable right now.");
      return Promise.resolve();
    }
    if (String(value).startsWith("demo-user-") ||
        String(value).startsWith("demo-community-")) {
      showToast("Demo preview controls are read-only.");
      return Promise.resolve();
    }
    return bridge.setProfileListMembership(user.uid, field, value, active)
      .then(() => {
        const current = state.users[user.uid] || {};
        const values = Array.isArray(current[field]) ? current[field] : [];
        state.users[user.uid] = {
          ...current,
          [field]: active
            ? [...new Set([...values, value])]
            : values.filter((item) => item !== value)
        };
        showToast(active ? "Preference saved." : "Preference removed.");
        renderDashboard();
      })
      .catch((error) => {
        console.error("[ChatLedger] Could not update profile controls:", error);
        showToast("Could not save this control: " + ((error && (error.code || error.message)) || "error"));
      });
  }

  function openAboutProfile(uid) {
    closeOverlay();
    const profile = state.users[uid] || state.people.find((person) => person.uid === uid) || {};
    const joined = Number(profile.createdAtMs || 0);
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `<section class="ovl-card" role="dialog" aria-modal="true" aria-label="About this profile">
      <div class="story-dialog-heading"><strong>About this profile</strong><button type="button" class="btn btn-ghost btn-sm" data-about-close>Close</button></div>
      <div class="about-profile-list">
        <div><strong>Name</strong><span>${escapeHtml(profile.displayName || "ChatLedger member")}</span></div>
        <div><strong>Username</strong><span>${profile.username ? `@${escapeHtml(profile.username)}` : "Not set"}</span></div>
        <div><strong>Bio</strong><span>${escapeHtml(profile.bio || "No bio added")}</span></div>
        <div><strong>Website</strong><span>${profile.website ? `<a href="${escapeHtml(profile.website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(profile.website)}</a>` : "Not set"}</span></div>
        <div><strong>Location</strong><span>${escapeHtml(profile.location || "Not set")}</span></div>
        <div><strong>Joined</strong><span>${joined ? escapeHtml(new Date(joined).toLocaleDateString()) : "Date unavailable"}</span></div>
      </div>
    </section>`;
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-about-close]")) closeOverlay();
    });
    document.body.appendChild(overlay);
  }

  function openProfileControls(uid) {
    const user = state.currentUser;
    if (!user || uid === user.uid) return;
    const own = state.users[user.uid] || {};
    const profile = state.users[uid] || {};
    if (profile.demoPreview) {
      showToast("Demo preview profiles are read-only.");
      return;
    }
    const entries = [
      ["mutedUids", "Mute user", (own.mutedUids || []).includes(uid)],
      ["restrictedUids", "Restrict", (own.restrictedUids || []).includes(uid)],
      ["blockedUids", "Block user", (own.blockedUids || []).includes(uid)]
    ];
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `<section class="ovl-card" role="dialog" aria-modal="true" aria-label="Profile controls">
      <div class="story-dialog-heading"><strong>Manage profile</strong><button type="button" class="btn btn-ghost btn-sm" data-profile-controls-close>Close</button></div>
      <p class="com-meta">These controls affect your feed and interactions; the other person is not notified.</p>
      <div class="profile-control-actions">
        ${entries.map(([field, label, active]) => `<button type="button" class="btn ${active ? "btn-secondary" : "btn-ghost"}" data-profile-control="${field}">${active ? "Remove " : ""}${label}</button>`).join("")}
        <button type="button" class="btn btn-ghost" data-about-profile="${escapeHtml(uid)}">About this profile</button>
      </div>
    </section>`;
    overlay.addEventListener("click", async (event) => {
      const control = event.target.closest("[data-profile-control]");
      if (event.target === overlay || event.target.closest("[data-profile-controls-close]")) {
        closeOverlay();
        return;
      }
      if (event.target.closest("[data-about-profile]")) {
        closeOverlay();
        openAboutProfile(uid);
        return;
      }
      if (!control) return;
      const field = control.dataset.profileControl;
      const active = !(own[field] || []).includes(uid);
      if (field === "blockedUids" && active &&
          !window.confirm(`Block ${profile.displayName || "this person"}? Their posts and messages will be hidden from your ChatLedger.`)) return;
      await setProfileList(field, uid, active);
      if (overlay.isConnected) closeOverlay();
      if (field === "blockedUids" && active) {
        window.CHATLEDGER_FIRESTORE.setFollow(user.uid, uid, false).catch((error) => {
          console.warn("[ChatLedger] Could not remove the follow while blocking:", error);
        });
      }
      openProfileControls(uid);
    });
    document.body.appendChild(overlay);
  }

  function openProfileListManager(field, title) {
    closeOverlay();
    const own = state.users[state.currentUser.uid] || {};
    const values = Array.isArray(own[field]) ? own[field] : [];
    const isCommunityList = field === "mutedCommunityIds";
    const rows = isCommunityList
      ? (state.communities || []).map((item) => ({
          id: item.id,
          name: item.name,
          subtitle: item.isPrivate ? "Private community" : "Public community"
        }))
      : (state.people || []).filter((person) => person.uid !== state.currentUser.uid).map((person) => ({
          id: person.uid,
          name: person.displayName || "ChatLedger member",
          subtitle: person.username ? `@${person.username}` : ""
        }));
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `<section class="ovl-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="story-dialog-heading"><strong>${escapeHtml(title)}</strong><button type="button" class="btn btn-ghost btn-sm" data-list-manager-close>Close</button></div>
      <div class="profile-list-manager">${rows.map((row) => `<div class="community-settings-member">
        <span class="community-member-copy"><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.subtitle)}</small></span>
        <button type="button" class="btn ${values.includes(row.id) ? "btn-secondary" : "btn-ghost"} btn-sm" data-list-member="${escapeHtml(row.id)}">${values.includes(row.id) ? "Remove" : "Add"}</button>
      </div>`).join("") || '<div class="dash-empty"><p>No entries available.</p></div>'}</div>
    </section>`;
    overlay.addEventListener("click", async (event) => {
      if (event.target === overlay || event.target.closest("[data-list-manager-close]")) {
        closeOverlay();
        return;
      }
      const button = event.target.closest("[data-list-member]");
      if (!button) return;
      const value = button.dataset.listMember;
      await setProfileList(field, value, !values.includes(value));
      openProfileListManager(field, title);
    });
    document.body.appendChild(overlay);
  }
  function getConversationPresentation(conversation, viewerUid) {
    const participants = Array.isArray(conversation?.participants)
      ? conversation.participants
      : [];
    const otherUids = participants.filter((uid) => uid !== viewerUid);
    const isGroup = participants.length > 2;
    const firstUid = otherUids[0] || "";
    const firstPerson = state.people.find((item) => item.uid === firstUid) ||
      state.users[firstUid] || {};
    const memberNames = otherUids.map((uid) => {
      const person = state.people.find((item) => item.uid === uid) ||
        state.users[uid] || {};
      return conversation.participantNames?.[uid] || person.displayName || "Member";
    });
    return {
      uid: isGroup ? "" : firstUid,
      isGroup,
      otherUids,
      displayName: isGroup
        ? conversation.groupName || memberNames.join(", ") || "Group chat"
        : conversation.participantNames?.[firstUid] ||
          firstPerson.displayName ||
          "Member",
      photoURL: isGroup
        ? ""
        : conversation.participantPhotos?.[firstUid] ||
          firstPerson.photoURL ||
          ""
    };
  }

  function selectConversation(conversationId) {
    if (!conversationId || !window.CHATLEDGER_FIRESTORE) return;
    if (conversationMessagesUnsubscribe) conversationMessagesUnsubscribe();
    conversationMessagesUnsubscribe = null;
    state.activeConversationId = conversationId;
    state.messageThreadScrollToBottom = true;
    const activeConversation = state.conversations.find((item) => item.id === conversationId);
    if (activeConversation) {
      state.activeConversationUser = getConversationPresentation(
        activeConversation,
        state.currentUser.uid
      );
    }
    state.conversationMessages = [];
    state.messageDraft = "";
    if (activeConversation?.demoPreview) {
      state.conversationMessages = demoMessagesFor(
        conversationId,
        state.currentUser.uid
      );
      state.dashTab = "messages";
      state.profileUid = null;
      renderDashboard();
      return;
    }
    conversationMessagesUnsubscribe = window.CHATLEDGER_FIRESTORE.subscribeMessages(
      conversationId,
      (messages) => {
        state.conversationMessages = messages;
        state.messageThreadScrollToBottom = true;
        window.CHATLEDGER_FIRESTORE.markConversationRead(conversationId, state.currentUser.uid)
          .catch((err) => console.error("[ChatLedger] Could not update read state:", err));
        if (state.activeView === "dashboard") renderDashboard();
      },
      (err) => {
        console.error("[ChatLedger] Could not load this conversation:", err);
        showToast("This conversation could not be loaded.");
      }
    );
    state.dashTab = "messages";
    state.profileUid = null;
    renderDashboard();
  }
  function showMessageInbox() {
    if (conversationMessagesUnsubscribe) conversationMessagesUnsubscribe();
    conversationMessagesUnsubscribe = null;
    state.activeConversationId = null;
    state.activeConversationUser = null;
    state.conversationMessages = [];
    state.messageThreadScrollToBottom = false;
    renderDashboard();
  }
  function markActivityNotificationsRead(tab) {
    const bridge = window.CHATLEDGER_FIRESTORE;
    const user = state.currentUser;
    if (!bridge || !bridge.markNotificationsRead || !user) return;
    const categoryTypes = {
      requests: ["followRequest"],
      mentions: ["mention"],
      following: ["follow"],
      reposts: ["repost"]
    };
    const types = categoryTypes[tab];
    const visible = state.notifications.filter((item) =>
      !item.read && (types
        ? types.includes(item.type)
        : tab === "notifications" &&
          !["followRequest", "mention", "follow", "repost"].includes(item.type))
    );
    const ids = visible
      .map((item) => item.id)
      .filter((id) => id && !pendingNotificationReadIds.has(id));
    if (!ids.length) return;
    const idSet = new Set(ids);
    for (const id of ids) pendingNotificationReadIds.add(id);
    state.notifications = state.notifications.map((item) =>
      idSet.has(item.id) ? { ...item, read: true } : item
    );
    bridge.markNotificationsRead(user.uid, ids)
      .catch((err) => {
        console.error("[ChatLedger] Could not mark notifications read:", err);
        state.notifications = state.notifications.map((item) =>
          idSet.has(item.id) ? { ...item, read: false } : item
        );
        if (state.activeView === "dashboard") renderDashboard();
        showToast("Could not mark notifications read: " + ((err && (err.code || err.message)) || "error"));
      })
      .finally(() => {
        for (const id of ids) pendingNotificationReadIds.delete(id);
      });
  }
  async function openDirectConversation(uid) {
    const user = state.currentUser;
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!user || !bridge || !bridge.createOrGetConversation) {
      showToast("Sign in to start a conversation.");
      return;
    }

    async function createGroupConversation() {
      const user = state.currentUser;
      const bridge = window.CHATLEDGER_FIRESTORE;
      const selectedUids = [...new Set(state.selectedNewMessageUids)]
        .filter((uid) => uid && uid !== user?.uid);
      const groupName = state.newGroupName.trim();
      if (!user || !bridge?.createGroupConversation) {
        showToast("Group chats are unavailable right now.");
        return;
      }
      if (state.creatingGroup) return;
      if (!groupName || groupName.length > 60 ||
          selectedUids.length < 2 || selectedUids.length > 19) {
        showToast("Add a group name and choose 2 to 19 people.");
        return;
      }
      const ownControls = state.users[user.uid] || {};
      const members = [];
      for (const uid of selectedUids) {
        const profile = state.people.find((person) => person.uid === uid) ||
          (state.users[uid] ? { uid, ...state.users[uid] } : null);
        if (!profile || profile.demoPreview) {
          showToast("One or more selected profiles are unavailable.");
          return;
        }
        const controls = state.users[uid] || profile;
        if ((ownControls.blockedUids || []).includes(uid) ||
            (controls.blockedUids || []).includes(user.uid)) {
          showToast("Remove blocked members before creating the group.");
          return;
        }
        members.push({
          uid,
          displayName: profile.displayName || "Member",
          photoURL: profile.photoURL || ""
        });
      }
      try {
        state.creatingGroup = true;
        renderDashboard();
        const currentProfile = state.users[user.uid] || {};
        const conversationId = await bridge.createGroupConversation(
          {
            uid: user.uid,
            displayName: currentProfile.displayName || user.displayName || "Member",
            photoURL: currentProfile.photoURL || user.photoURL || ""
          },
          members,
          groupName
        );
        state.activeConversationUser = {
          uid: "",
          isGroup: true,
          otherUids: [user.uid, ...selectedUids],
          displayName: groupName,
          photoURL: ""
        };
        state.showNewMessage = false;
        state.newMessageMode = "direct";
        state.newMessageQuery = "";
        state.selectedNewMessageUids = [];
        state.newGroupName = "";
        state.creatingGroup = false;
        selectConversation(conversationId);
      } catch (err) {
        state.creatingGroup = false;
        console.error("[ChatLedger] Could not create group conversation:", err);
        showToast("Could not create group chat: " + ((err && (err.code || err.message)) || "error"));
        if (state.activeView === "dashboard") renderDashboard();
      }
    }
    const ownControls = state.users[user.uid] || {};
    const targetControls = state.users[uid] || {};
    if ((ownControls.blockedUids || []).includes(uid) ||
        (targetControls.blockedUids || []).includes(user.uid)) {
      showToast("Messaging is unavailable because one account is blocked.");
      return;
    }
    const target = state.people.find((person) => person.uid === uid) ||
      state.users[uid] && { uid, ...state.users[uid] };
    if (!target || uid === user.uid) {
      showToast("This profile is no longer available.");
      return;
    }
    if (target.demoPreview) {
      showToast("Demo preview profiles are read-only.");
      return;
    }
    try {
      const currentProfile = state.users[user.uid] || {};
      const conversationId = await bridge.createOrGetConversation(
        {
          uid: user.uid,
          displayName: currentProfile.displayName || user.displayName || "Member",
          photoURL: currentProfile.photoURL || user.photoURL || ""
        },
        {
          uid,
          displayName: target.displayName || "Member",
          photoURL: target.photoURL || ""
        }
      );
      state.activeConversationUser = {
        uid,
        displayName: target.displayName || "Member",
        photoURL: target.photoURL || ""
      };
      state.showNewMessage = false;
      state.newMessageQuery = "";
      selectConversation(conversationId);
    } catch (err) {
      console.error("[ChatLedger] Could not start conversation:", err);
      showToast("Could not start this conversation: " + ((err && (err.code || err.message)) || "error"));
    }
  }
  async function toggleFollow(uid, isFollowing) {
    const me = state.currentUser.uid;
    const target = state.users[uid] || {};
    if (target.demoPreview) {
      showToast("Demo preview profiles are read-only.");
      return;
    }
    if ((state.users[me]?.blockedUids || []).includes(uid) ||
        (target.blockedUids || []).includes(me)) {
      showToast("Following is unavailable because one account is blocked.");
      return;
    }
    try {
      const result = await window.CHATLEDGER_FIRESTORE.setFollow(me, uid, !isFollowing);
      const ownProfile = state.users[me] || {};
      const currentFollowing = Array.isArray(ownProfile.following) ? ownProfile.following : [];
      if (isFollowing) {
        state.authorFollowRequests[uid] = false;
        state.users[me] = {
          ...ownProfile,
          following: currentFollowing.filter((followedUid) => followedUid !== uid)
        };
      } else if (result?.requested) {
        state.authorFollowRequests[uid] = true;
      } else {
        state.authorFollowRequests[uid] = false;
        state.users[me] = {
          ...ownProfile,
          following: [...new Set([...currentFollowing, uid])]
        };
      }
      if (state.profileUid === uid) state.followRequested = Boolean(result?.requested);
      if (result && result.notificationError) {
        showToast("Follow updated, but its notification failed: " + result.notificationError);
      }
      if (state.activeView === "dashboard") renderDashboard();
    }
    catch (err) { showToast("Could not update follow: " + (err.code || "error")); }
  }
  async function saveEdit(postId, communityId) {
    const text = (state.editing && state.editing.text || "").trim();
    if (!text) return showToast("A post can't be empty.");
    const post = state.posts.find(
      (p) => p.id === postId && (p.communityId || null) === communityId
    );
    if (!post) return;
    post.content = text.slice(0, 600);
    post.editedAtMs = Date.now();
    state.editing = null;
    saveLocalPosts(state.posts);
    renderDashboard();
    try { await window.CHATLEDGER_FIRESTORE.updatePostText(postId, post.content, post.communityId || null); showToast("Post updated."); }
    catch (err) { showToast("Could not save edit: " + (err.code || "error")); }
  }
  function postCommunityId(postId, source) {
    const article = source && source.closest
      ? source.closest("[data-post-id]")
      : null;
    if (article) return article.dataset.communityId || null;
    const post = state.posts.find((item) => item.id === postId);
    return post ? post.communityId || null : state.community ? state.community.id : null;
  }
  function closeOverlay() { const o = document.getElementById("overlayRoot"); if (o) o.remove(); }
  async function openMembers(id) {
    const c = (state.communities || []).find((x) => x.id === id) || state.community;
    if (!c) return;
    closeOverlay();
    const uid = state.currentUser.uid;
    const adminUids = new Set(
      Array.isArray(c.adminUids) && c.adminUids.length
        ? c.adminUids
        : [c.ownerUid]
    );
    const ownProfile = state.users[uid] || {};
    const mutedCommunityIds = Array.isArray(ownProfile.mutedCommunityIds)
      ? ownProfile.mutedCommunityIds
      : [];
    const owner = (state.people || []).find((person) => person.uid === c.ownerUid);
    const adminLabel = [...adminUids]
      .map((adminUid) => (state.people || []).find((person) => person.uid === adminUid)?.displayName || "Member")
      .join(", ");
    const created = c.createdAtMs
      ? new Date(c.createdAtMs).toLocaleDateString()
      : "Date unavailable";
    const o = document.createElement("div");
    o.className = "ovl";
    o.id = "overlayRoot";
    o.innerHTML = `
      <section class="ovl-card community-members-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(c.name)} members">
        <div class="community-members-heading">
          <div><strong>${escapeHtml(c.name)}</strong></div>
          <button type="button" class="btn btn-ghost btn-sm" data-close>Close</button>
        </div>
        <section class="community-members-about" aria-labelledby="communityAboutHeading">
          <h3 id="communityAboutHeading">About this community</h3>
          <p class="community-about-description">${escapeHtml(c.description || "No description provided.")}</p>
          <div class="community-about-meta">
            <span>${c.members.length} member${c.members.length === 1 ? "" : "s"}</span>
            <span>Created ${escapeHtml(created)}</span>
            <span>${c.isPrivate ? "Private community" : "Public community"}</span>
          </div>
          <div class="community-about-people">
            <div><strong>Created by:</strong><span data-community-owner>${escapeHtml(owner?.displayName || "ChatLedger member")}</span></div>
            <div><strong>Admins:</strong><span data-community-admins>${escapeHtml(adminLabel || "No admins listed")}</span></div>
          </div>
        </section>
        <div class="community-members-actions" aria-label="Community actions">
          ${c.demoPreview
            ? `<div class="community-members-action-note">Demo preview · read-only</div>`
            : `<button type="button" class="community-members-action" data-members-mute>
                 ${icon("mute")}<strong>${mutedCommunityIds.includes(c.id) ? "Unmute community" : "Mute community"}</strong>
               </button>
               ${c.members.includes(uid) && c.ownerUid !== uid ? `<button type="button" class="community-members-action community-members-action-leave" data-members-leave>
                 ${icon("logout")}<strong>Leave community</strong>
               </button>` : ""}`}
        </div>
        <div class="community-members-list-heading"><strong>Members</strong><span>${c.members.length} member${c.members.length === 1 ? "" : "s"}</span></div>
        <div class="community-members-list" id="memList">Loading members…</div>
      </section>`;
    o.addEventListener("click", (e) => {
      if (e.target === o || e.target.closest("[data-close]")) closeOverlay();
    });
    document.body.appendChild(o);
    const users = await window.CHATLEDGER_FIRESTORE.getUsers(c.members);
    const list = document.getElementById("memList");
    if (!list) return;
    const ownerName = users[c.ownerUid]?.displayName || owner?.displayName;
    const ownerNode = o.querySelector("[data-community-owner]");
    if (ownerNode && ownerName) ownerNode.textContent = ownerName;
    const adminNames = [...adminUids]
      .map((adminUid) =>
        users[adminUid]?.displayName ||
        (state.people || []).find((person) => person.uid === adminUid)?.displayName ||
        "Member"
      )
      .join(", ");
    const adminNode = o.querySelector("[data-community-admins]");
    if (adminNode) adminNode.textContent = adminNames || "No admins listed";
    const admins = new Set(
      Array.isArray(c.adminUids) && c.adminUids.length
        ? c.adminUids
        : [c.ownerUid]
    );
    list.innerHTML = c.members.map((uid) => {
      const u = users[uid] || {};
      const me = uid === state.currentUser.uid;
      const known = state.posts.find((p) => p.authorUid === uid);
      const name = u.displayName || (me ? state.currentUser.displayName : "") || (known && known.authorName) || "Member";
      const av = u.photoURL ? `<img src="${escapeHtml(u.photoURL)}" alt="" referrerpolicy="no-referrer" />` : escapeHtml(name.charAt(0).toUpperCase());
      const role = uid === c.ownerUid ? "Creator · admin" : admins.has(uid) ? "Admin" : "Member";
      const roleClass = uid === c.ownerUid ? " is-creator" : admins.has(uid) ? " is-admin" : "";
      return `<button type="button" class="mem-row" data-uid="${escapeHtml(uid)}"><span class="user-avatar" style="width:34px;height:34px;">${av}</span><span class="community-member-copy"><strong>${escapeHtml(name)}${me ? " (you)" : ""}</strong></span><span class="community-member-role${roleClass}">${escapeHtml(role)}</span></button>`;
    }).join("");
    list.querySelectorAll("[data-uid]").forEach((r) => r.addEventListener("click", () => openProfile(r.dataset.uid)));
    o.querySelector("[data-members-mute]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      await setProfileList(
        "mutedCommunityIds",
        c.id,
        !mutedCommunityIds.includes(c.id)
      );
      if (!o.isConnected) return;
      closeOverlay();
      openMembers(c.id);
    });
    o.querySelector("[data-members-leave]")?.addEventListener("click", async () => {
      await communityAction("leave", c.id);
      const updated = (state.communities || []).find((community) => community.id === c.id);
      if (!updated?.members.includes(uid)) closeOverlay();
    });
  }

  async function openCommunitySettings(id) {
    const community = (state.communities || []).find((item) => item.id === id);
    if (!community) return;
    const uid = state.currentUser.uid;
    const isOwner = community.ownerUid === uid;
    const adminUids = new Set(
      Array.isArray(community.adminUids) && community.adminUids.length
        ? community.adminUids
        : [community.ownerUid]
    );
    if (!community || !community.members.includes(uid) ||
        (!isOwner && !adminUids.has(uid))) return;
    closeOverlay();
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `
      <section class="ovl-card community-settings-card" role="dialog" aria-modal="true" aria-label="Community settings">
        <div class="community-settings-heading">
          <div><h3>Community settings</h3><p>${escapeHtml(community.name)} · created ${escapeHtml(new Date(community.createdAtMs || 0).toLocaleDateString())}</p></div>
          <button type="button" class="btn btn-ghost btn-sm" data-community-settings-close>Close</button>
        </div>
        <form data-community-details-form>
          <label class="field-label" for="communitySettingsName">Name</label>
          <input class="field-input" id="communitySettingsName" maxlength="50" minlength="2" required value="${escapeHtml(community.name)}">
          <label class="field-label" for="communitySettingsDescription" style="margin-top:8px;">Description</label>
          <textarea class="field-input" id="communitySettingsDescription" maxlength="300" rows="3">${escapeHtml(community.description || "")}</textarea>
          <label class="community-privacy-setting"><input id="communitySettingsPrivate" type="checkbox" ${community.isPrivate ? "checked" : ""}><span><strong>Private community</strong><small>Only members can view community posts. Anyone can join.</small></span></label>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-top:10px;">Save details</button>
        </form>
        <div class="community-settings-members">
          <strong>Members and admins · ${community.members.length}</strong>
          <div data-community-settings-list>Loading members…</div>
        </div>
      </section>`;
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-community-settings-close]")) closeOverlay();
    });
    document.body.appendChild(overlay);
    const bridge = window.CHATLEDGER_FIRESTORE;
    const users = await bridge.getUsers(community.members);
    if (!overlay.isConnected) return;
    const list = overlay.querySelector("[data-community-settings-list]");
    list.innerHTML = community.members.map((memberUid) => {
      const person = users[memberUid] || {};
      const isMemberOwner = memberUid === community.ownerUid;
      const isMemberAdmin = adminUids.has(memberUid);
      const name = person.displayName || "ChatLedger member";
      const avatar = person.photoURL
        ? `<img src="${escapeHtml(person.photoURL)}" alt="" referrerpolicy="no-referrer">`
        : escapeHtml(name.trim().charAt(0).toUpperCase());
      const mayManage = !isMemberOwner && (
        isOwner || (!isMemberAdmin && adminUids.has(uid))
      );
      const actions = mayManage ? `
        ${isOwner ? `<button type="button" class="btn btn-ghost btn-sm" data-community-admin="${escapeHtml(memberUid)}" data-admin-active="${isMemberAdmin ? "false" : "true"}">${isMemberAdmin ? "Remove admin" : "Make admin"}</button>` : ""}
        ${!isMemberAdmin || isOwner ? `<button type="button" class="btn btn-ghost btn-sm" data-community-remove="${escapeHtml(memberUid)}">Remove</button>` : ""}
      ` : "";
      const role = isMemberOwner ? "Creator · admin" : isMemberAdmin ? "Admin" : "Member";
      return `<div class="community-settings-member">
        <button type="button" class="mem-row" data-community-profile="${escapeHtml(memberUid)}"><span class="user-avatar">${avatar}</span><span class="community-member-copy"><strong>${escapeHtml(name)}${memberUid === uid ? " (you)" : ""}</strong><small>${role}</small></span></button>
        <div class="community-settings-member-actions">${actions}</div>
      </div>`;
    }).join("");
    overlay.querySelector("[data-community-details-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = overlay.querySelector("#communitySettingsName").value.trim();
      const description = overlay.querySelector("#communitySettingsDescription").value.trim();
      const isPrivate = overlay.querySelector("#communitySettingsPrivate").checked;
      if (name.length < 2 || name.length > 50 || description.length > 300) return;
      try {
        await bridge.updateCommunity(id, name, description, isPrivate);
        closeOverlay();
        showToast("Community details updated.");
      } catch (error) {
        showToast("Could not update community: " + ((error && (error.code || error.message)) || "error"));
      }
    });
    overlay.querySelectorAll("[data-community-admin]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await bridge.setCommunityAdmin(
            id,
            button.dataset.communityAdmin,
            button.dataset.adminActive === "true"
          );
          closeOverlay();
          showToast("Community admin role updated.");
        } catch (error) {
          showToast("Could not update admin role: " + ((error && (error.code || error.message)) || "error"));
        }
      });
    });
    overlay.querySelectorAll("[data-community-remove]").forEach((button) => {
      button.addEventListener("click", async () => {
        const memberUid = button.dataset.communityRemove;
        const memberName = users[memberUid]?.displayName || "this member";
        if (!window.confirm(`Remove ${memberName} from ${community.name}?`)) return;
        try {
          await bridge.removeCommunityMember(id, memberUid);
          closeOverlay();
          showToast("Member removed from the community.");
        } catch (error) {
          showToast("Could not remove member: " + ((error && (error.code || error.message)) || "error"));
        }
      });
    });
    overlay.querySelectorAll("[data-community-profile]").forEach((button) => {
      button.addEventListener("click", () => openProfile(button.dataset.communityProfile));
    });
  }

  async function openProfileUsers(field) {
    const uid = state.profileUid || state.currentUser.uid;
    const profile = state.users[uid] || {};
    const userIds = Array.isArray(profile[field]) ? profile[field] : [];
    closeOverlay();
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `<section class="ovl-card" role="dialog" aria-modal="true" aria-label="${field}"><div class="story-dialog-heading"><strong>${field === "followers" ? "Followers" : "Following"} · ${userIds.length}</strong><button type="button" class="btn btn-ghost btn-sm" data-story-close>Close</button></div><div>Loading…</div></section>`;
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-story-close]")) closeOverlay();
    });
    document.body.appendChild(overlay);
    if (!userIds.length) {
      overlay.querySelector("section > div:last-child").textContent = "No people to show yet.";
      return;
    }
    const users = await window.CHATLEDGER_FIRESTORE.getUsers(userIds);
    if (!overlay.isConnected) return;
    const list = overlay.querySelector("section > div:last-child");
    list.innerHTML = userIds.map((personId) => {
      const person = users[personId] || {};
      const name = person.displayName || "Member";
      const avatar = person.photoURL
        ? `<img src="${escapeHtml(person.photoURL)}" alt="" referrerpolicy="no-referrer">`
        : escapeHtml(name.trim().charAt(0).toUpperCase());
      return `<button type="button" class="mem-row profile-user-row" data-uid="${escapeHtml(personId)}"><span class="user-avatar">${avatar}</span><span>${escapeHtml(name)}</span>${person.username ? `<small>@${escapeHtml(person.username)}</small>` : ""}</button>`;
    }).join("");
    list.querySelectorAll("[data-uid]").forEach((row) => row.addEventListener("click", () => openProfile(row.dataset.uid)));
  }

  /* Communities */
  let communitiesUnsubscribe = null;
  function watchCommunities() {
    if (communitiesUnsubscribe) return;
    communitiesUnsubscribe = window.CHATLEDGER_FIRESTORE.subscribeCommunities(
      (list) => {
        state.communities = mergePreviewRecords(list, demoCommunities());
        if (state.community) {
          state.community = state.communities.find(
            (item) => item.id === state.community.id
          ) || null;
        }
        syncPostSubscriptions();
        if (state.activeView === "dashboard") renderDashboard();
      },
      (err) => { communitiesUnsubscribe = null; showToast("Communities unavailable: " + err.code); }
    );
  }

  function openCommunity(c) {
    stopPostSubscriptions();
    state.community = c;
    state.posts = [];
    state.dashSearch = "";
    window.CHATLEDGER_FIRESTORE?.setScope?.(c ? c.id : null);
    if (c?.demoPreview) {
      state.posts = demoPostsFor(c.id, state.currentUser?.uid || "");
      state.postsMode = "firestore";
      renderDashboard();
      return;
    }
    if (c && c.isPrivate && !c.members.includes(state.currentUser.uid)) {
      state.postsMode = "firestore";
      renderDashboard();
      return;
    }
    subscribeCommunityPosts();
    renderDashboard();
  }

  async function communityAction(kind, id) {
    const user = state.currentUser;
    const db = window.CHATLEDGER_FIRESTORE;
    if (!communitiesUnsubscribe) return showToast("Database not connected yet.");
    const c = (state.communities || []).find((x) => x.id === id);
    if (c?.demoPreview) return showToast("Demo preview communities are read-only.");
    try {
      if (kind === "create") {
        const name = (state.newName || "").trim();
        if (name.length < 2) return showToast("Use at least 2 characters for the community name.");
        await db.createCommunity({
          id: "com-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          name: name.slice(0, 50), description: (state.newDesc || "").trim().slice(0, 160),
          ownerUid: user.uid, members: [user.uid], adminUids: [user.uid],
          isPrivate: false,
          createdAtMs: Date.now()
        });
        state.newName = state.newDesc = "";
        renderDashboard();
      } else if (kind === "open") {
        state.dashTab = "feed";
        openCommunity(c);
      } else if (kind === "leave") {
        if (!c || c.ownerUid === user.uid) {
          return showToast("Community creators cannot leave their own community.");
        }
        if (!window.confirm(`Leave ${c.name}? You can rejoin later.`)) return;
        await db.setMember(id, user.uid, false);
        state.communities = (state.communities || []).map((community) => {
          if (community.id !== id) return community;
          return {
            ...community,
            members: community.members.filter((memberUid) => memberUid !== user.uid),
            adminUids: (community.adminUids || []).filter((adminUid) => adminUid !== user.uid)
          };
        });
        if (state.community?.id === id) {
          state.community = null;
          state.dashTab = "communities";
          state.posts = [];
          db.setScope(null);
          syncPostSubscriptions();
        }
        renderDashboard();
        showToast(`You left ${c.name}.`);
      } else {
        if (kind === "join") await db.saveUser({ uid: user.uid, displayName: user.displayName || "", photoURL: user.photoURL || "" }).catch(() => {});
        await db.setMember(id, user.uid, kind === "join");
      }
    } catch (err) { showToast("Community action failed: " + (err.code || "error")); }
  }

  function communitiesHtml() {
    const uid = state.currentUser.uid;
    const all = state.communities || [];
    const mutedCommunityIds = state.users[uid]?.mutedCommunityIds || [];
    const card = (c, joined) => {
      const created = c.createdAtMs
        ? new Date(c.createdAtMs).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric"
        })
        : "Date unavailable";
      return `
        <article class="com-card">
          <button type="button" class="com-card-main" data-com="open" data-id="${escapeHtml(c.id)}" aria-label="Open community ${escapeHtml(c.name)}">
            <span class="com-card-mark">${icon("users")}</span>
            <span class="com-card-copy">
              <strong>${escapeHtml(c.name)}</strong>
              <span class="com-meta">${escapeHtml(c.description || "A place for members to connect.")}</span>
              <span class="com-card-details">${c.members.length} members · ${escapeHtml(created)}</span>
            </span>
          </button>
          <div class="com-actions">
            ${joined && !c.demoPreview ? `<details class="community-row-menu">
              <summary class="community-row-menu-trigger" aria-label="Community options" title="Community options">${icon("more")}</summary>
              <div class="community-row-menu-actions" role="group" aria-label="Community options">
                <button type="button" data-mute-community="${escapeHtml(c.id)}">${mutedCommunityIds.includes(c.id) ? "Unmute community" : "Mute community"}</button>
                ${c.ownerUid !== uid ? `<button type="button" data-com="leave" data-id="${escapeHtml(c.id)}">Leave community</button>` : ""}
              </div>
            </details>` : c.demoPreview
              ? `<span class="com-discover-label">Demo</span>`
              : `<button type="button" class="com-join-button" data-com="join" data-id="${escapeHtml(c.id)}">Join</button>`}
          </div>
        </article>`;
    };
    const mine = all.filter((c) => c.members.includes(uid));
    const others = all.filter((c) => !c.members.includes(uid));
    return `<div class="com-wrap">
      <div class="com-find-heading">
        <div><h3>Find your people</h3><p>Join a community or start one around something you care about.</p></div>
        <button type="button" class="btn btn-primary btn-sm" data-com="create">${icon("plus")} Create</button>
      </div>
      <div class="com-create-fields">
        <input class="field-input" data-com-field="newName" minlength="2" maxlength="50" placeholder="Community name" aria-label="Community name" value="${escapeHtml(state.newName || "")}">
        <input class="field-input" data-com-field="newDesc" maxlength="160" placeholder="What is it about?" aria-label="Community description" value="${escapeHtml(state.newDesc || "")}">
      </div>
      <section class="com-section">
        <h4>Your communities <span class="com-section-count">${mine.length}</span></h4>
        <div class="com-list">${mine.map((c) => card(c, true)).join("") || '<div class="com-empty">You have not joined any yet.</div>'}</div>
      </section>
      <section class="com-section">
        <h4>Discover <span class="com-section-count">${others.length}</span></h4>
        <div class="com-list">${others.map((c) => card(c, false)).join("") || '<div class="com-empty">Nothing new to join.</div>'}</div>
      </section>
    </div>`;
  }

  /* Rich composer: the editor shows formatting, posts are still stored as markdown */
  function toMarkdown(root) {
    const marks = { B: "**", STRONG: "**", I: "*", EM: "*", S: "~~", STRIKE: "~~", DEL: "~~", CODE: "`" };
    const walk = (node) => {
      if (node.nodeType === 3) return node.nodeValue.replace(/\u00a0/g, " ");
      const tag = node.nodeName;
      if (tag === "BR") return "\n";
      const inner = Array.from(node.childNodes).map(walk).join("");
      if (node.hasAttribute && node.hasAttribute("data-code-boundary")) {
        return inner.replace(/^\u200b/, "");
      }
      if (marks[tag]) return inner.split("\n").map((l) => l.replace(/^(\s*)(.*?)(\s*)$/, (m, a, t, b) => t ? a + marks[tag] + t + marks[tag] + b : m)).join("\n");
      const lines = (prefix) => "\n" + inner.replace(/^\n+|\n+$/g, "").split("\n").map((l) => prefix + l).join("\n") + "\n";
      if (tag === "LI") return lines("- ");
      if (tag === "BLOCKQUOTE") return lines("> ");
      if (tag === "DIV" || tag === "P" || tag === "UL") {
        return inner.replace(/^\n+|\n+$/g, "") + "\n";
      }
      return inner;
    };
    return Array.from(root.childNodes).map(walk).join("").replace(/\n{2,}(?=- |> )/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function composerMentionContext(editor) {
    const selection = window.getSelection();
    const node = selection && selection.anchorNode;
    if (!selection || !selection.isCollapsed || !node ||
        node.nodeType !== Node.TEXT_NODE || !editor.contains(node)) return null;
    const cursorOffset = Math.min(selection.anchorOffset, node.textContent.length);
    const prefix = node.textContent.slice(0, cursorOffset);
    const match = prefix.match(/@([A-Za-z0-9._]{0,24})$/);
    if (!match) return null;
    return {
      node,
      cursorOffset,
      startOffset: cursorOffset - match[0].length,
      query: match[1].toLowerCase()
    };
  }

  function setMentionSelection(index) {
    activeMentionIndex = index;
    const panel = document.getElementById("composerMentionSuggestions");
    if (!panel) return;
    panel.querySelectorAll("[data-mention-suggestion]").forEach((button) => {
      const selected = Number(button.dataset.mentionSuggestion) === index;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
      if (selected) button.scrollIntoView({ block: "nearest" });
    });
  }

  function insertMentionSuggestion(editor, index) {
    const person = activeMentionProfiles[index];
    const context = composerMentionContext(editor);
    const username = (person?.username || "").toLowerCase();
    if (!context || !/^[a-z0-9._]{3,24}$/.test(username)) return;
    const range = document.createRange();
    range.setStart(context.node, context.startOffset);
    range.setEnd(context.node, context.cursorOffset);
    range.deleteContents();
    const mentionText = document.createTextNode(`@${username} `);
    range.insertNode(mentionText);
    range.setStartAfter(mentionText);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    editor.focus();
    state.composerText = toMarkdown(editor);
    updateComposerCount();
    const panel = document.getElementById("composerMentionSuggestions");
    if (panel) {
      panel.hidden = true;
      panel.innerHTML = "";
    }
    activeMentionProfiles = [];
    activeMentionIndex = -1;
  }

  function updateMentionSuggestions(editor) {
    const panel = document.getElementById("composerMentionSuggestions");
    if (!panel) return;
    const context = composerMentionContext(editor);
    if (!context) {
      panel.hidden = true;
      panel.innerHTML = "";
      activeMentionProfiles = [];
      activeMentionIndex = -1;
      return;
    }
    const communityMembers = state.community?.members;
    const query = context.query;
    activeMentionProfiles = (state.people || [])
      .filter((person) => !communityMembers || communityMembers.includes(person.uid))
      .filter((person) => {
        const name = (person.displayName || "").toLowerCase();
        const username = (person.username || "").toLowerCase();
        return !query || name.includes(query) || username.includes(query);
      })
      .sort((a, b) => (a.displayName || "").localeCompare(b.displayName || ""));
    activeMentionIndex = activeMentionProfiles.findIndex((person) =>
      /^[a-z0-9._]{3,24}$/.test((person.username || "").toLowerCase())
    );
    panel.innerHTML = activeMentionProfiles.length
      ? activeMentionProfiles.map((person, index) => {
          const username = (person.username || "").toLowerCase();
          const mentionable = /^[a-z0-9._]{3,24}$/.test(username);
          const name = person.displayName || "ChatLedger member";
          return `<button type="button" class="mention-suggestion ${index === activeMentionIndex ? "active" : ""}" data-mention-suggestion="${index}" role="option" aria-selected="${index === activeMentionIndex}" ${mentionable ? "" : "disabled"}>
            <span class="user-avatar">${renderAvatar(name, person.photoURL || "")}</span>
            <span class="mention-suggestion-copy"><strong>${escapeHtml(name)}</strong><small>${mentionable ? `@${escapeHtml(username)}` : "Set a username to be mentionable"}</small></span>
          </button>`;
        }).join("")
      : '<div class="mention-suggestions-empty">No matching members</div>';
    panel.hidden = false;
    panel.querySelectorAll("[data-mention-suggestion]").forEach((button) => {
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () =>
        insertMentionSuggestion(editor, Number(button.dataset.mentionSuggestion))
      );
    });
  }

  function formatRelativeTime(ms) {
    const diffSec = Math.max(1, Math.floor((Date.now() - (ms || Date.now())) / 1000));
    if (diffSec < 60) return "Just now";
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    const days = Math.floor(hrs / 24);
    return `${days}d`;
  }

  function formatPostHtml(raw) {
    const escaped = escapeHtml(raw || "");
    const lines = escaped.split(/\r?\n/);
    let htmlParts = [];
    let inList = false;

    const inlineFormat = (str) => {
      let s = str;
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
      s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
      s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
      return s.split(/(<[^>]+>)/g).map((part) => {
        if (part.startsWith("<")) return part;
        return part
          .replace(/(^|[\s(])#([A-Za-z0-9_]+)/g, '$1<a href="#dashboard" class="post-tag" data-post-tag="#$2">#$2</a>')
          .replace(/@([A-Za-z0-9._]{1,24})/g, '<a href="#dashboard" class="post-tag" data-post-mention="$1">@$1</a>');
      }).join("");
    };

    lines.forEach((line) => {
      if (/^[-*]\s+/.test(line)) {
        if (!inList) {
          htmlParts.push("<ul>");
          inList = true;
        }
        htmlParts.push(`<li>${inlineFormat(line.replace(/^[-*]\s+/, ""))}</li>`);
      } else {
        if (inList) {
          htmlParts.push("</ul>");
          inList = false;
        }
        if (/^&gt;\s+/.test(line)) {
          htmlParts.push(`<blockquote>${inlineFormat(line.replace(/^&gt;\s+/, ""))}</blockquote>`);
        } else if (line.trim() === "") {
          htmlParts.push('<div style="height:8px;"></div>');
        } else {
          htmlParts.push(`<div>${inlineFormat(line)}</div>`);
        }
      }
    });
    if (inList) htmlParts.push("</ul>");
    return htmlParts.join("");
  }

  function navigateToDashboard(tab) {
    if (tab) state.dashTab = tab;
    if (state.dashTab === "activity") {
      markActivityNotificationsRead(state.activityTab);
      if (state.activityTab === "requests") markFollowRequestsRead();
    }
    state.activeView = "dashboard";
    setFeedChromeHidden(false);
    previousDashboardScrollY = window.scrollY;
    syncPostSubscriptions();
    const mainEl = document.getElementById("top");
    const footerEl = document.querySelector(".site-footer");
    const dashEl = document.getElementById("dashboardView");
    if (mainEl) mainEl.style.display = "none";
    if (footerEl) footerEl.style.display = "none";
    if (dashEl) dashEl.classList.add("active");
    const drawer = document.getElementById("mobileNavDrawer");
    if (drawer) drawer.style.display = "none";
    if (window.location.hash !== "#dashboard") {
      try { history.replaceState(null, "", "#dashboard"); } catch (e) { window.location.hash = "dashboard"; }
    }
    if (!state.posts.length) state.posts = loadLocalPosts();
    renderDashboard();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function navigateToLanding() {
    // The app lives in app.html; the website is index.html.
    window.location.href = "./";
    return;
    state.activeView = "landing";
    const mainEl = document.getElementById("top");
    const footerEl = document.querySelector(".site-footer");
    const dashEl = document.getElementById("dashboardView");
    if (mainEl) mainEl.style.display = "";
    if (footerEl) footerEl.style.display = "";
    if (dashEl) dashEl.classList.remove("active");
    if (window.location.hash === "#dashboard") {
      try { history.replaceState(null, "", "#top"); } catch (e) { window.location.hash = "top"; }
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyComposerFormat(kind) {
    const ed = document.getElementById("postComposerInput");
    if (!ed) return;
    ed.focus();
    if (kind === "code") {
      applyComposerCodeFormat(ed);
    } else if (kind === "quote") {
      const selection = window.getSelection();
      const quote = composerQuoteAt(ed, selection);
      if (quote && ed.contains(quote)) {
        const parent = quote.parentNode;
        if (!quote.textContent && !quote.children.length) {
          const paragraph = document.createElement("div");
          paragraph.appendChild(document.createElement("br"));
          parent.replaceChild(paragraph, quote);
          const range = document.createRange();
          range.setStart(paragraph, 0);
          range.collapse(true);
          selection.removeAllRanges();
          selection.addRange(range);
        } else {
          const currentRange = selection.rangeCount
            ? selection.getRangeAt(0).cloneRange()
            : null;
          while (quote.firstChild) parent.insertBefore(quote.firstChild, quote);
          parent.removeChild(quote);
          if (currentRange) {
            selection.removeAllRanges();
            selection.addRange(currentRange);
          }
        }
      } else {
        document.execCommand("formatBlock", false, "blockquote");
      }
    } else {
      document.execCommand({ bold: "bold", italic: "italic", strike: "strikeThrough", list: "insertUnorderedList" }[kind]);
    }
    state.composerText = toMarkdown(ed);
    updateComposerCount();
  }

  function composerQuoteAt(ed, selection) {
    if (!selection) return null;
    const quoteAt = (node) => {
      const element = node && (node.nodeType === 1 ? node : node.parentElement);
      const quote = element && element.closest("blockquote");
      return quote && ed.contains(quote) ? quote : null;
    };
    const directQuote =
      quoteAt(selection.anchorNode) || quoteAt(selection.focusNode);
    if (directQuote) return directQuote;

    for (const node of [selection.anchorNode, selection.focusNode]) {
      if (node !== ed) continue;
      const offset = selection.anchorOffset;
      const candidates = [ed.childNodes[offset], ed.childNodes[offset - 1]];
      for (const candidate of candidates) {
        const quote = quoteAt(candidate);
        if (quote) return quote;
      }
    }

    if (selection.rangeCount) {
      const range = selection.getRangeAt(0);
      for (const quote of ed.querySelectorAll("blockquote")) {
        if (range.intersectsNode(quote)) return quote;
      }
    }
    return null;
  }

  function applyComposerCodeFormat(ed) {
    const selection = window.getSelection();
    if (!selection) return;
    let range = selection.rangeCount ? selection.getRangeAt(0) : null;
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(ed);
      range.collapse(false);
    }

    const codeAt = (node) => {
      const element = node && (node.nodeType === 1 ? node : node.parentElement);
      const code = element && element.closest("code");
      return code && ed.contains(code) ? code : null;
    };
    const selectedCode = codeAt(range.startContainer);
    const endCode = codeAt(range.endContainer);

    if (!range.collapsed && selectedCode && selectedCode === endCode) {
      const parent = selectedCode.parentNode;
      while (selectedCode.firstChild) {
        parent.insertBefore(selectedCode.firstChild, selectedCode);
      }
      parent.removeChild(selectedCode);
      state.composerCodeMode = false;
    } else if (!range.collapsed) {
      const code = document.createElement("code");
      code.textContent = range.toString();
      range.deleteContents();
      range.insertNode(code);
      const selectedRange = document.createRange();
      selectedRange.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(selectedRange);
      state.composerCodeMode = false;
    } else if (state.composerCodeMode || selectedCode) {
      state.composerCodeMode = false;
      if (selectedCode) {
        const boundary = document.createElement("span");
        boundary.setAttribute("data-code-boundary", "");
        const cursor = document.createTextNode("\u200b");
        boundary.appendChild(cursor);
        selectedCode.parentNode.insertBefore(boundary, selectedCode.nextSibling);
        range = document.createRange();
        range.setStart(cursor, 1);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    } else {
      state.composerCodeMode = true;
    }

    const button = ed.parentElement.querySelector('[data-fmt="code"]');
    if (button) button.classList.toggle("active", state.composerCodeMode);
    state.composerText = toMarkdown(ed);
    updateComposerCount();
  }

  function insertComposerCodeText(ed, text) {
    if (!text) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    const codeAt = (node) => {
      const element = node && (node.nodeType === 1 ? node : node.parentElement);
      const code = element && element.closest("code");
      return code && ed.contains(code) ? code : null;
    };
    const startCode = codeAt(range.startContainer);
    const endCode = codeAt(range.endContainer);
    const code = startCode && (range.collapsed || startCode === endCode)
      ? startCode
      : null;
    const textNode = document.createTextNode(text);
    range.deleteContents();
    if (code) {
      range.insertNode(textNode);
    } else {
      const newCode = document.createElement("code");
      newCode.appendChild(textNode);
      range.insertNode(newCode);
    }

    const caret = document.createRange();
    caret.setStartAfter(textNode);
    caret.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caret);
    state.composerText = toMarkdown(ed);
    updateComposerCount();
  }

  function insertComposerEmoji(emoji) {
    const ed = document.getElementById("postComposerInput");
    if (!ed) return;
    ed.focus();
    document.execCommand("insertText", false, emoji);
    state.composerText = toMarkdown(ed);
    updateComposerCount();
  }

  function updateComposerCount() {
    const el = document.getElementById("composerCharCount");
    if (el) el.textContent = `${state.composerText.length} / 600`;
  }

  async function publishCommunityPost() {
    const user = state.currentUser;
    if (!user) return;
    if (state.community?.demoPreview) {
      showToast("Demo preview communities are read-only.");
      return;
    }
    const text = state.composerText.trim();
    if (text.length > 600) return showToast("Posts are limited to 600 characters.");
    const pollQuestion = state.composerPollQuestion.trim();
    const pollOptions = state.composerPollOptions.map((option) => option.trim()).filter(Boolean);
    if (state.composerPoll && (!pollQuestion || pollOptions.length < 2)) {
      showToast("Add a poll question and at least two options.");
      return;
    }
    if (!text && !state.composerMedia.length && !state.composerPoll) {
      showToast("Add text, media, or a poll before posting.");
      return;
    }
    if (state.composerMedia.length > 10) {
      showToast("A thread can include up to 10 attachments.");
      return;
    }
    if (state.composerMedia.length && !(window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore")) {
      showToast("Media posts need a connected Firebase account. Check your connection and try again.");
      return;
    }
    const newPost = {
      id: "post-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      authorUid: user.uid,
      authorName: user.displayName || "Member",
      authorPhoto: user.photoURL || "",
      content: text.slice(0, 600),
      createdAtMs: Date.now(),
      likes: [],
      saves: [],
      comments: [],
      reposts: [],
      ...(state.community ? { communityId: state.community.id } : {}),
      ...(state.composerPoll ? {
        poll: {
          question: pollQuestion,
          options: pollOptions.map((option, index) => ({ id: `option-${index}`, text: option, voters: [] })),
          endsAtMs: Date.now() + 7 * 24 * 60 * 60 * 1000
        }
      } : {})
    };

    if (window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore") {
      try {
        const media = [];
        for (const attachment of state.composerMedia) {
          const type = attachment.file.type.startsWith("video/") ? "video" :
            attachment.file.type === "image/gif" ? "gif" : "image";
          media.push(await window.CHATLEDGER_FIRESTORE.uploadMedia(
            user.uid, newPost.id, attachment.file, type
          ));
        }
        if (media.length) newPost.media = media;
        await window.CHATLEDGER_FIRESTORE.setPost(newPost);
      } catch (err) {
        showToast("Could not upload or publish: " + ((err && (err.code || err.message)) || "error"));
        return;
      }
    }
    state.composerMedia.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    state.composerMedia = [];
    state.composerPoll = false;
    state.composerPollQuestion = "";
    state.composerPollOptions = ["", ""];
    state.composerText = "";
    state.composerPreview = false;
    state.composerCodeMode = false;
    state.emojiOpen = false;
    state.composerOpen = false;
    state.posts = [newPost, ...state.posts.filter((post) => post.id !== newPost.id)];
    recentlyPublishedPostKeys.add(`${newPost.communityId || "posts"}/${newPost.id}`);
    state.animatedPostId = newPost.id;
    saveLocalPosts(state.posts);
    renderDashboard();
    setTimeout(() => { state.animatedPostId = null; }, 450);
    showToast(window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore"
      ? "Post published!"
      : "Saved on this device only: database not connected.");
  }

  async function togglePostReaction(postId, field, communityId = postCommunityId(postId)) {
    const user = state.currentUser;
    if (!user) return;
    const post = state.posts.find(
      (p) => p.id === postId && (p.communityId || null) === communityId
    );
    if (!post) return;
    if (post.demoPreview) {
      showToast("Demo preview posts are read-only.");
      return;
    }
    const arr = Array.isArray(post[field]) ? [...post[field]] : [];
    const exists = arr.includes(user.uid);
    post[field] = exists ? arr.filter((id) => id !== user.uid) : [...arr, user.uid];
    saveLocalPosts(state.posts);
    renderDashboard();

    if (field === "saves") {
      if (exists) showToast("Removed from Saved posts", "Undo", () => togglePostReaction(postId, "saves"));
      else showToast("Saved! View anytime in the Saved tab.");
    }
    if (field === "reposts") showToast(exists ? "Repost removed." : "Reposted to your profile.");

    if (window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore") {
      try {
        await window.CHATLEDGER_FIRESTORE.toggleReaction(
          postId,
          field,
          user.uid,
          !exists,
          post.communityId || null
        );
      } catch (err) {
        showToast("Could not sync reaction: " + ((err && err.code) || "error"));
      }
    }
  }

  async function addPostComment(postId, text, communityId = postCommunityId(postId)) {
    const user = state.currentUser;
    if (!user) return;
    const clean = (text || "").trim();
    if (!clean) return;
    const post = state.posts.find(
      (p) => p.id === postId && (p.communityId || null) === communityId
    );
    if (!post) return;
    if (post.demoPreview) {
      showToast("Demo preview posts are read-only.");
      return;
    }
    const comment = {
      id: "c-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
      authorUid: user.uid,
      authorName: user.displayName || "Member",
      authorPhoto: user.photoURL || "",
      text: clean.slice(0, 320),
      createdAtMs: Date.now()
    };
    post.comments = [...(post.comments || []), comment];
    state.openComments[postId] = true;
    saveLocalPosts(state.posts);
    renderDashboard();

    if (window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore") {
      try {
        await window.CHATLEDGER_FIRESTORE.addComment(
          postId,
          comment,
          post.communityId || null
        );
        showToast("Reply posted!");
      } catch (err) {
        showToast("Could not sync reply: " + ((err && err.code) || "error"));
      }
    } else {
      showToast("Reply posted!");
    }
  }

  async function deleteOwnPost(postId, communityId = postCommunityId(postId)) {
    const user = state.currentUser;
    if (!user) return;
    const post = state.posts.find(
      (p) => p.id === postId && (p.communityId || null) === communityId
    );
    if (!post || post.authorUid !== user.uid) return;
    state.posts = state.posts.filter(
      (p) => p.id !== postId || (p.communityId || null) !== communityId
    );
    saveLocalPosts(state.posts);
    renderDashboard();
    showToast("Post deleted.");

    if (window.CHATLEDGER_FIRESTORE && state.postsMode === "firestore") {
      try {
        await window.CHATLEDGER_FIRESTORE.deletePost(
          postId,
          post.communityId || null
        );
      } catch (err) {
        showToast("Delete failed: " + ((err && err.code) || "error"));
      }
    }
  }

  function openStoryComposer() {
    const user = state.currentUser;
    const bridge = window.CHATLEDGER_FIRESTORE;
    if (!user || !bridge || state.postsMode !== "firestore") {
      showToast("Connect to Firebase before sharing a story.");
      return;
    }
    closeOverlay();
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `
      <form class="ovl-card story-compose-card" role="dialog" aria-modal="true" aria-label="Create a story">
        <div class="story-dialog-heading">
          <div><h3>Create a story</h3><p>Visible for 24 hours</p></div>
          <button type="button" class="btn btn-ghost btn-sm" data-story-close>Close</button>
        </div>
        <textarea class="edit-box" name="storyText" maxlength="280" rows="5" required placeholder="Share a quick update..."></textarea>
        <div class="story-compose-footer"><span data-story-count>0 / 280</span><button type="submit" class="btn btn-primary btn-sm">Share story</button></div>
      </form>`;
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-story-close]")) closeOverlay();
    });
    const form = overlay.querySelector("form");
    const textarea = form.querySelector("textarea");
    const count = form.querySelector("[data-story-count]");
    const submit = form.querySelector('[type="submit"]');
    textarea.addEventListener("input", () => { count.textContent = `${textarea.value.length} / 280`; });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const text = textarea.value.trim();
      if (!text || text.length > 280 || submit.disabled) return;
      submit.disabled = true;
      submit.textContent = "Sharing…";
      const createdAtMs = Date.now();
      try {
        await bridge.createStory({
          authorUid: user.uid,
          authorName: user.displayName || "Member",
          authorPhoto: user.photoURL || "",
          text,
          createdAtMs,
          expiresAtMs: createdAtMs + 24 * 60 * 60 * 1000,
          seenBy: [],
        });
        closeOverlay();
        refreshStoriesSubscription();
        showToast("Story shared for 24 hours.");
      } catch (err) {
        console.error("[ChatLedger] Could not publish story:", err);
        showToast("Could not publish story: " + ((err && (err.code || err.message)) || "error"));
        submit.disabled = false;
        submit.textContent = "Share story";
      }
    });
    document.body.appendChild(overlay);
    textarea.focus();
  }

  function openStory(uid) {
    const story = state.stories
      .filter((item) => item.authorUid === uid && item.expiresAtMs > Date.now())
      .sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
    if (!story) return;
    const viewerUid = state.currentUser.uid;
    if (!Array.isArray(story.seenBy)) story.seenBy = [];
    if (story.authorUid !== viewerUid && !story.seenBy.includes(viewerUid)) {
      const previousSeenBy = [...story.seenBy];
      story.seenBy = [...story.seenBy, viewerUid];
      renderDashboard();
      window.CHATLEDGER_FIRESTORE.markStorySeen(story.id, viewerUid)
        .catch((err) => {
          console.error("[ChatLedger] Could not mark story seen:", err);
          const currentStory = state.stories.find((item) => item.id === story.id);
          const currentSeenBy = currentStory?.seenBy || story.seenBy;
          if (!currentSeenBy.includes(viewerUid)) {
            if (currentStory) currentStory.seenBy = previousSeenBy;
            else story.seenBy = previousSeenBy;
            renderDashboard();
          }
          showToast("Story opened, but seen status could not be saved: " + ((err && (err.code || err.message)) || "error"));
        });
    }
    closeOverlay();
    const overlay = document.createElement("div");
    overlay.className = "ovl";
    overlay.id = "overlayRoot";
    overlay.innerHTML = `
      <section class="ovl-card story-viewer" role="dialog" aria-modal="true" aria-label="${escapeHtml(story.authorName)}’s story">
        <div class="story-dialog-heading">
          <div class="story-author">
            <span class="user-avatar">${story.authorPhoto
              ? `<img src="${escapeHtml(story.authorPhoto)}" alt="" referrerpolicy="no-referrer">`
              : escapeHtml((story.authorName || "M").trim().charAt(0).toUpperCase())}</span>
            <span><strong>${escapeHtml(story.authorName || "Member")}</strong><small>${formatRelativeTime(story.createdAtMs)}</small></span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-story-close>Close</button>
        </div>
        <div class="story-viewer-text">${escapeHtml(story.text)}</div>
        <div class="story-expiry-note">This story expires 24 hours after it was shared.</div>
      </section>`;
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-story-close]")) closeOverlay();
    });
    document.body.appendChild(overlay);
  }

  const ICONS = {
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    addBox: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
    archive: '<path d="M4 4h16v4H4z"/><path d="M5 8v12h14V8M10 12h4"/>',
    back: '<path d="M15 18l-6-6 6-6M9 12h12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    checks: '<path d="m2 12 4 4L16 6"/><path d="m9 12 4 4 9-10"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0111.5-2L20 12M4 12l2.9 5a7 7 0 0011.5-2"/>',
    sliders: '<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    settings: '<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 8M18 15c3 1 4 3 4 6"/>',
    mute: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6m0-6-5 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    heart: '<path d="M12 21C5 16 3 12 3 8.500a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3.500-2 7.500-9 12.500z"/>',
    chat: '<path d="M21 12a8 8 0 01-8 8H4l2-3a8 8 0 1115-5z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="M21 15l-5-5L5 20"/>',
    poll: '<path d="M4 19V5M4 19h16"/><path d="M8 15v-4M12 15V7M16 15V9"/>',
    camera: '<path d="M4 7h3l2-3h6l2 3h3a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2z"/><circle cx="12" cy="13" r="3"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-4.4M8.6 13.3l6.8 4.4"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14c2 3 6 3 8 0M9 9h.01M15 9h.01"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 012 2v14a2 2 0 01-2 2h-6"/>',
  };
  function icon(name, fill = "none") {
    return `<svg width="1.15em" height="1.15em" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-0.2em;flex:none">${ICONS[name]}</svg>`;
  }

  function renderDashboard() {
    const container = document.getElementById("dashboardView");
    if (!container) return;
    document.body.classList.toggle(
      "dashboard-immersive",
      Boolean(state.currentUser && ["messages", "activity"].includes(state.dashTab))
    );
    document.body.classList.toggle(
      "dashboard-workspace-active",
      Boolean(state.currentUser && state.activeView === "dashboard")
    );
    if (state.dashTab !== "feed") {
      state.composerOpen = false;
      setFeedChromeHidden(false);
    }
    container.classList.toggle("messages-dashboard-active", state.dashTab === "messages");
    const wasTyping = document.activeElement && document.activeElement.id === "postComposerInput";
    const wasMessageTyping = document.activeElement && document.activeElement.id === "messageComposerInput";
    const wasMessageSearch = document.activeElement && document.activeElement.id === "messageSearchInput";
    const wasNewMessageSearch = document.activeElement && document.activeElement.id === "newMessageSearch";
    const messageSearchCaret = wasMessageSearch ? document.activeElement.selectionStart : null;
    const messageCaret = wasMessageTyping ? document.activeElement.selectionStart : null;
    const newMessageCaret = wasNewMessageSearch ? document.activeElement.selectionStart : null;
    const previousMessageList = document.getElementById("messageThreadList");
    const previousMessageScrollTop = previousMessageList ? previousMessageList.scrollTop : 0;
    const previousMessageWasAtBottom = !previousMessageList ||
      previousMessageList.scrollHeight - previousMessageList.scrollTop - previousMessageList.clientHeight < 48;
    const forceMessageScrollToBottom = state.messageThreadScrollToBottom;
    state.messageThreadScrollToBottom = false;
    const user = state.currentUser;

    if (!user) {
      container.innerHTML = `
        <div class="container">
          <div class="dash-gate-card">
            <span class="section-kicker">Members Community &amp; Workspace</span>
            <h2 style="font-size:28px; margin-bottom:10px;">Sign in with Google to enter the Dashboard</h2>
            <p style="font-size:15px; color:var(--ink-secondary); margin-bottom:22px;">
              Publish formatted posts with emojis, like &amp; comment on teammates' threads, and save posts to your personal Saved collection.
            </p>
            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" data-open-auth="login">Sign in with Google →</button>
              <button type="button" class="btn btn-secondary" id="dashBackLandingGate">← Back to Website</button>
            </div>
          </div>
        </div>
      `;
      return;
    }
    const unreadMessageCount = state.conversations.reduce(
      (total, conversation) => total + Math.max(0, Number(conversation.unreadCounts?.[user.uid] || 0)),
      0
    );
    const unreadMessageLabel = unreadMessageCount > 99 ? "99+" : String(unreadMessageCount);
    const needsSortedPosts = !["activity", "settings", "messages"].includes(state.dashTab);
    const allPosts = needsSortedPosts
      ? [...state.posts].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      : state.posts;
    const needsSavedCounts = state.dashTab === "saved" || state.dashTab === "settings";
    const savedPosts = needsSavedCounts ? allPosts.filter((p) =>
      (p.saves || []).includes(user.uid) && !(p.archivedBy || []).includes(p.authorUid)
    ) : [];
    const likedPosts = needsSavedCounts ? allPosts.filter((p) =>
      (p.likes || []).includes(user.uid) && !(p.archivedBy || []).includes(p.authorUid)
    ) : [];
    const archivedPosts = needsSavedCounts ? allPosts.filter((p) =>
      (p.archivedBy || []).includes(user.uid) && p.authorUid === user.uid
    ) : [];
    const myPosts = state.dashTab === "profile"
      ? allPosts.filter((p) => p.authorUid === user.uid)
      : [];
    const totalLikesReceived = myPosts.reduce((sum, p) => sum + ((p.likes || []).length), 0);

    const profileUid = state.profileUid || user.uid;
    const isOwnProfile = profileUid === user.uid;
    const pu = state.users[profileUid] || {};
    const ownControls = state.users[user.uid] || {};
    const blockedUids = Array.isArray(ownControls.blockedUids) ? ownControls.blockedUids : [];
    const mutedUids = Array.isArray(ownControls.mutedUids) ? ownControls.mutedUids : [];
    const restrictedUids = Array.isArray(ownControls.restrictedUids) ? ownControls.restrictedUids : [];
    const mutedCommunityIds = Array.isArray(ownControls.mutedCommunityIds) ? ownControls.mutedCommunityIds : [];
    const samplePost = allPosts.find((p) => p.authorUid === profileUid) || {};
    const profName = pu.displayName || (isOwnProfile ? user.displayName : "") || samplePost.authorName || "Member";
    const profPhoto = pu.photoURL || (isOwnProfile ? user.photoURL : "") || samplePost.authorPhoto || "";
    const profUsername = pu.username || "";
    const profBio = pu.bio || "";
    const profWebsite = pu.website || "";
    const profLocation = pu.location || "";
    const profCover = pu.coverPhotoURL || "";
    const followers = pu.followers || [];
    const following = pu.following || [];
    const iFollow = followers.includes(user.uid);
    const activeCommunity = state.community
      ? (state.communities || []).find((item) => item.id === state.community.id) || state.community
      : null;
    const activeCommunityAdmins = activeCommunity
      ? (Array.isArray(activeCommunity.adminUids) && activeCommunity.adminUids.length
        ? activeCommunity.adminUids
        : [activeCommunity.ownerUid])
      : [];
    const profilePosts = state.dashTab === "profile" ? allPosts.filter((p) =>
      p.authorUid === profileUid && !(p.archivedBy || []).includes(profileUid)
    ) : [];
    const profileReplies = state.dashTab === "profile"
      ? allPosts.filter((p) => (p.comments || []).some((comment) => comment.authorUid === profileUid))
      : [];
    const profileReposts = state.dashTab === "profile"
      ? allPosts.filter((p) => (p.reposts || []).includes(profileUid))
      : [];
    const isProfileReplyView = state.dashTab === "profile" && state.profileTab === "replies";
    let visiblePosts = state.dashTab === "saved" ? savedPosts
      : state.dashTab === "liked" ? likedPosts
        : state.dashTab === "archive" ? archivedPosts
          : state.dashTab === "activity" && state.activityTab === "reposts"
            ? allPosts.filter((post) => (post.reposts || []).includes(user.uid))
      : state.dashTab === "profile" ? (
        state.profileTab === "media" ? profilePosts.filter((p) => (p.media || []).length)
          : state.profileTab === "reposts" ? profileReposts
            : state.profileTab === "replies" ? profileReplies : profilePosts
      )
        : state.dashTab === "feed" ? allPosts : [];
    if (state.dashTab !== "archive") {
      visiblePosts = visiblePosts.filter((post) => !(post.archivedBy || []).includes(post.authorUid));
    }
    visiblePosts = visiblePosts.filter((post) => {
      if (post.authorUid === user.uid) return true;
      const author = state.users[post.authorUid] || {};
      return !blockedUids.includes(post.authorUid) &&
        !mutedUids.includes(post.authorUid) &&
        !restrictedUids.includes(post.authorUid) &&
        !blockedUids.includes(user.uid) &&
        !(Array.isArray(author.blockedUids) && author.blockedUids.includes(user.uid)) &&
        (!Array.isArray(post.visibleTo) || !post.visibleTo.length ||
          post.visibleTo.includes(user.uid));
    });
    if (state.dashTab === "feed" && !state.community) {
      visiblePosts = visiblePosts.filter(
        (post) => post.authorUid !== user.uid ||
          recentlyPublishedPostKeys.has(`${post.communityId || "posts"}/${post.id}`)
      );
      visiblePosts = visiblePosts.filter((post) =>
        !post.communityId || !mutedCommunityIds.includes(post.communityId)
      );
    }
    if (
      state.dashTab === "feed" &&
      !state.community &&
      state.feedMode === "following"
    ) {
      visiblePosts = visiblePosts.filter(
        (post) => following.includes(post.authorUid)
      );
    }
    const q = state.dashSearch.trim().toLowerCase();
    if (q && state.searchMode === "posts") {
      visiblePosts = visiblePosts.filter((p) =>
        (p.content || "").toLowerCase().includes(q) ||
        (p.authorName || "").toLowerCase().includes(q)
      );
    }
    const matchingPeople = state.searchMode === "people"
      ? state.people.filter((person) =>
          person.uid !== user.uid &&
          (!q || `${person.displayName || ""} ${person.username || ""}`.toLowerCase().includes(q))
        )
      : [];

    const topSaved = state.dashTab === "feed" ? [...allPosts]
      .sort((a, b) => ((b.saves || []).length + (b.likes || []).length) - ((a.saves || []).length + (a.likes || []).length))
      .slice(0, 3) : [];
    const showSuggestions = state.dashTab === "feed" ||
      (state.dashTab === "activity" && state.activityTab === "suggestions");
    const suggestionsHtml = (showSuggestions ? state.people : [])
      .filter((person) => person.uid !== user.uid && !(pu.following || []).includes(person.uid))
      .slice(0, 5);

    const renderAvatar = (name, photo) => {
      if (photo) return `<img src="${escapeHtml(photo)}" alt="${escapeHtml(name || "User")}" referrerpolicy="no-referrer" />`;
      return escapeHtml((name || "U").trim().charAt(0).toUpperCase());
    };
    const sidebarBrand = document.querySelector(".site-header .brand-mark")?.cloneNode(true);
    if (sidebarBrand) {
      sidebarBrand.setAttribute("href", "#dashboard");
      sidebarBrand.setAttribute("aria-label", "ChatLedger Dashboard");
      sidebarBrand.setAttribute("data-dash-tab", "feed");
      sidebarBrand.classList.add("dashboard-sidebar-brand");
      const brandIds = new Map();
      sidebarBrand.querySelectorAll("[id]").forEach((element) => {
        const nextId = `dashboard-sidebar-${element.id}`;
        brandIds.set(element.id, nextId);
        element.id = nextId;
      });
      sidebarBrand.querySelectorAll("[fill], [stroke]").forEach((element) => {
        ["fill", "stroke"].forEach((attribute) => {
          let value = element.getAttribute(attribute);
          if (!value) return;
          brandIds.forEach((nextId, oldId) => {
            value = value.replaceAll(`url(#${oldId})`, `url(#${nextId})`);
          });
          element.setAttribute(attribute, value);
        });
      });
    }
    const sidebarBrandHtml = sidebarBrand?.outerHTML ||
      '<a href="#dashboard" class="brand-mark dashboard-sidebar-brand" data-dash-tab="feed">Chat<em>Ledger</em></a>';
    const sidebarProfile = state.users[user.uid] || {};
    const sidebarUsername = sidebarProfile.username || "";
    const renderPostMedia = (post) => {
      const media = Array.isArray(post.media) ? post.media : [];
      if (!media.length) return "";
      return `<div class="post-media-grid">${media.map((item) => {
        const url = escapeHtml(item.url || "");
        return item.type === "video"
          ? `<video src="${url}" controls playsinline preload="metadata" style="width:100%;max-height:300px;border-radius:12px;background:#111;"></video>`
          : `<a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="View attached media"><img src="${url}" alt="${escapeHtml(item.fileName || "Post attachment")}" loading="lazy" style="width:100%;max-height:340px;object-fit:cover;border-radius:12px;"></a>`;
      }).join("")}</div>`;
    };
    const renderPostPoll = (post) => {
      const poll = post.poll;
      if (!poll || !Array.isArray(poll.options)) return "";
      const total = poll.options.reduce((sum, option) => sum + (Array.isArray(option.voters) ? option.voters.length : 0), 0);
      const voted = poll.options.find((option) => (option.voters || []).includes(user.uid));
      const ended = Number(poll.endsAtMs || 0) > 0 && Number(poll.endsAtMs) <= Date.now();
      return `<div class="post-poll" style="border:1px solid var(--border-light);border-radius:12px;padding:12px;margin-top:10px;">
        <strong>${escapeHtml(poll.question || "Poll")}</strong>
        ${poll.options.map((option) => {
          const voters = Array.isArray(option.voters) ? option.voters : [];
          const percent = total ? Math.round(voters.length / total * 100) : 0;
          return `<button type="button" class="poll-option ${voted && voted.id === option.id ? "selected" : ""}" data-vote-poll="${escapeHtml(post.id)}" data-poll-option="${escapeHtml(option.id)}" ${ended ? "disabled" : ""} style="display:block;width:100%;text-align:left;border:1px solid var(--border-light);border-radius:8px;padding:9px 10px;margin-top:7px;background:var(--bg-elevated);color:var(--ink-primary);">
            <span style="display:flex;justify-content:space-between;gap:8px;"><span>${escapeHtml(option.text || "")}</span><span>${total ? `${percent}%` : ""}</span></span>
            ${total ? `<span style="display:block;height:3px;background:var(--bg-subtle);margin-top:7px;"><span style="display:block;height:3px;width:${percent}%;background:var(--emerald-600);"></span></span>` : ""}
          </button>`;
        }).join("")}
        <small style="display:block;color:var(--ink-muted);margin-top:7px;">${total} vote${total === 1 ? "" : "s"}${ended ? " · Poll ended" : ""}</small>
      </div>`;
    };

    const tabTitles = {
      feed: { title: "Home Feed", desc: "Share formatted threads, emojis, and playbooks with everyone." },
      saved: { title: "Saved", desc: "Posts from other members and yourself that you bookmarked." },
      liked: { title: "Liked", desc: "Threads you have liked." },
      archive: { title: "Archive", desc: "Threads hidden from your profile." },
      activity: { title: "Activity", desc: "Requests, mentions, people, and reposts." },
      settings: { title: "Settings", desc: "Manage your account and preferences." },
      messages: { title: "Messages", desc: "Private conversations with people in your community." },
      profile: { title: isOwnProfile ? "My Profile" : profName, desc: isOwnProfile ? "Your details and everything you have posted." : "Posts shared by this member." }
    };
    const meta = state.dashTab === "communities" ? { title: "Communities", desc: "Create or join a community." }
      : state.community ? { title: state.community.name, desc: state.community.description || "Only members see these posts." }
      : tabTitles[state.dashTab] || tabTitles.feed;
    const profileEditorHtml = state.showProfileEditor && isOwnProfile ? `
      <div class="ovl" id="profileEditOverlay" role="dialog" aria-modal="true" aria-label="Edit profile">
        <form class="ovl-card" id="profileEditForm" style="width:min(560px,100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3 style="margin:0;">Edit profile</h3>
            <button type="button" class="btn btn-ghost btn-sm" id="closeProfileEdit">Close</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <label class="btn btn-secondary btn-sm" aria-disabled="true">Profile photo (unavailable)<input id="profilePhotoInput" type="file" accept="image/*" hidden disabled></label>
            <label class="btn btn-secondary btn-sm" aria-disabled="true">Cover photo (unavailable)<input id="profileCoverInput" type="file" accept="image/*" hidden disabled></label>
          </div>
          <div id="profilePhotoName" style="font-size:12px;color:var(--ink-muted);margin-bottom:8px;">Photo uploads need Firebase Storage project setup. Other profile fields can still be changed.</div>
          <label class="field-label" for="profileNameInput">Display name</label>
          <input class="field-input" id="profileNameInput" maxlength="60" required value="${escapeHtml(pu.displayName || user.displayName || "")}">
          <label class="field-label" for="profileUsernameInput" style="display:block;margin-top:8px;">Username</label>
          <input class="field-input" id="profileUsernameInput" maxlength="24" placeholder="yourname" value="${escapeHtml(profUsername)}">
          <label class="field-label" for="profileBioInput" style="display:block;margin-top:8px;">Bio</label>
          <textarea class="edit-box" id="profileBioInput" maxlength="160" style="min-height:70px;">${escapeHtml(profBio)}</textarea>
          <label class="field-label" for="profileWebsiteInput" style="display:block;margin-top:8px;">Website</label>
          <input class="field-input" id="profileWebsiteInput" maxlength="120" type="url" placeholder="https://example.com" value="${escapeHtml(profWebsite)}">
          <label class="field-label" for="profileLocationInput" style="display:block;margin-top:8px;">Location</label>
          <input class="field-input" id="profileLocationInput" maxlength="80" value="${escapeHtml(profLocation)}">
          <button type="submit" class="btn btn-primary" id="saveProfileBtn" style="width:100%;margin-top:14px;">Save profile</button>
        </form>
      </div>` : "";
    const suggestedPeopleHtml = state.dashTab === "feed" && suggestionsHtml.length ? `
      <section class="feed-suggestions">
        <strong style="display:block;margin-bottom:8px;">People to follow</strong>
        <div style="display:flex;gap:8px;overflow-x:auto;">
          ${suggestionsHtml.map((person) => `<div class="feed-suggestion-card" style="flex:0 0 145px;padding:10px;text-align:center;">
            <div class="user-avatar" style="width:42px;height:42px;margin:0 auto 6px;">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</div>
            <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;">${escapeHtml(person.displayName || "Member")}</strong>
            ${person.username ? `<span style="display:block;font-size:11px;color:var(--ink-muted);">@${escapeHtml(person.username)}</span>` : ""}
            <button type="button" class="btn btn-secondary btn-sm" data-follow-suggest="${escapeHtml(person.uid)}" style="margin-top:7px;" ${person.demoPreview ? "disabled" : ""}>${person.demoPreview ? "Demo" : "Follow"}</button>
          </div>`).join("")}
        </div>
      </section>` : "";
    const activityTabs = ["requests", "suggestions", "notifications", "mentions", "following", "reposts"];
    const activityHasUnread = (tab) => {
      if (tab === "requests") {
        return state.followRequests.some((request) => request.read !== true) ||
          state.notifications.some((item) => !item.read && item.type === "followRequest");
      }
      if (tab === "suggestions") return false;
      if (tab === "mentions") return state.notifications.some((item) => !item.read && item.type === "mention");
      if (tab === "following") return state.notifications.some((item) => !item.read && item.type === "follow");
      if (tab === "reposts") return state.notifications.some((item) => !item.read && item.type === "repost");
      return state.notifications.some((item) =>
        !item.read && !["followRequest", "mention", "follow", "repost"].includes(item.type)
      );
    };
    const activityContent = state.activityTab === "requests"
      ? (!state.followRequestsLoaded
        ? `<div class="dash-empty"><span class="activity-loading-spinner" aria-hidden="true"></span><h3>Loading follow requests</h3><p>Checking for new requests…</p></div>`
        : state.followRequestsLoadError
          ? `<div class="dash-empty"><h3>Follow requests couldn’t load</h3><p>Please check your connection and try again in a moment.</p></div>`
          : state.followRequests.length
        ? state.followRequests.map((request) => `<div class="activity-row">
            <button type="button" class="activity-person" data-open-profile="${escapeHtml(request.uid)}">
              <span class="user-avatar">${renderAvatar(request.displayName || "Member", request.photoURL || "")}</span>
              <span><strong>${escapeHtml(request.displayName || "Member")}</strong><small>${request.demoPreview ? "Demo follow request · read-only" : "Requested to follow you"}</small></span>
            </button>
            <span class="activity-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-reject-request="${escapeHtml(request.uid)}" ${request.demoPreview || state.pendingFollowRequestActions[request.uid] ? "disabled" : ""}>${state.pendingFollowRequestActions[request.uid] === "reject" ? "Declining…" : "Decline"}</button>
              <button type="button" class="btn btn-primary btn-sm" data-approve-request="${escapeHtml(request.uid)}" ${request.demoPreview || state.pendingFollowRequestActions[request.uid] ? "disabled" : ""}>${state.pendingFollowRequestActions[request.uid] === "accept" ? "Accepting…" : "Accept"}</button>
            </span>
          </div>`).join("")
        : `<div class="dash-empty"><h3>No follow requests yet</h3><p>Requests to follow you will appear here.</p></div>`)
      : state.activityTab === "suggestions"
        ? (suggestionsHtml.length
          ? suggestionsHtml.map((person) => `<div class="activity-row">
              <button type="button" class="activity-person" data-open-profile="${escapeHtml(person.uid)}">
                <span class="user-avatar">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</span>
                <span><strong>${escapeHtml(person.displayName || "Member")}</strong><small>${person.username ? `@${escapeHtml(person.username)}` : "Suggested for you"}</small></span>
              </button>
              <button type="button" class="btn btn-secondary btn-sm" data-follow-suggest="${escapeHtml(person.uid)}" ${person.demoPreview ? "disabled" : ""}>${person.demoPreview ? "Demo" : "Follow"}</button>
            </div>`).join("")
          : `<div class="dash-empty"><h3>No suggestions yet</h3><p>New people to follow will appear here.</p></div>`)
        : state.activityTab === "notifications"
          ? (state.notifications.map((item) => `<button type="button" class="activity-row activity-person ${item.read ? "" : "unread"}" data-notification-actor="${escapeHtml(item.actorUid || "")}" data-notification-id="${escapeHtml(item.id || "")}">
              <span class="user-avatar">${renderAvatar(item.actorName || "Member", item.actorPhoto || "")}</span>
              <span><strong>${escapeHtml(item.actorName || "Member")}</strong><small>${escapeHtml(item.text || "interacted with you")}</small></span>
            </button>`).join("") || `<div class="dash-empty"><h3>No notifications yet</h3><p>Your activity will appear here.</p></div>`)
        : state.activityTab === "following"
          ? (state.people.filter((person) => following.includes(person.uid)).map((person) => `<button type="button" class="activity-row activity-person" data-open-profile="${escapeHtml(person.uid)}">
              <span class="user-avatar">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</span>
              <span><strong>${escapeHtml(person.displayName || "Member")}</strong><small>${person.username ? `@${escapeHtml(person.username)}` : "You follow this person"}</small></span>
            </button>`).join("") || `<div class="dash-empty"><h3>Not following anyone</h3><p>People you follow will appear here.</p></div>`)
          : state.activityTab === "reposts"
            ? (visiblePosts.map((post) => `<div class="activity-repost"><small>${escapeHtml(post.authorName || "Member")}’s thread · Reposted</small><p>${formatPostHtml(post.content || "")}</p></div>`).join("") || `<div class="dash-empty"><h3>No reposts yet</h3><p>Your reposts will appear here.</p></div>`)
            : (() => {
                const mentions = state.notifications.filter((item) => item.type === "mention");
                return mentions.map((item) => `<button type="button" class="activity-row activity-person ${item.read ? "" : "unread"}" data-notification-actor="${escapeHtml(item.actorUid || "")}" data-notification-id="${escapeHtml(item.id || "")}">
                  <span class="user-avatar">${renderAvatar(item.actorName || "Member", item.actorPhoto || "")}</span>
                  <span><strong>${escapeHtml(item.actorName || "Member")}</strong><small>${escapeHtml(item.text || "mentioned you")}</small></span>
                </button>`).join("") || `<div class="dash-empty"><h3>No mentions yet</h3><p>When someone mentions you, it will appear here.</p></div>`;
              })();
    const activityHtml = state.dashTab === "activity" ? `
      <section class="activity-panel">
        <div class="underline-tab-bar activity-tabs" role="tablist">
          ${activityTabs.map((tab) => `<button type="button" role="tab" aria-selected="${state.activityTab === tab}" class="${state.activityTab === tab ? "active" : ""}" data-activity-tab="${tab}">${tab === "requests" && state.followRequests.length ? `Requests · ${state.followRequests.length}` : tab.charAt(0).toUpperCase() + tab.slice(1)}${activityHasUnread(tab) ? '<span class="activity-unread-dot" aria-label="Unread"></span>' : ""}</button>`).join("")}
        </div>
        <div class="activity-list">${activityContent}</div>
      </section>` : "";
    const settingsHtml = state.dashTab === "settings" ? `
      <section class="profile-settings">
        <h3>Account</h3>
        <button type="button" data-settings-action="following">${icon("users")} Follow and invite <span>People you follow and suggestions</span></button>
        <button type="button" data-settings-action="saved">${icon("bookmark")} Saved <span>${savedPosts.length} threads</span></button>
        <button type="button" data-settings-action="liked">${icon("heart")} Likes <span>${likedPosts.length} threads</span></button>
        <button type="button" data-settings-action="archive">${icon("edit")} Archive <span>${archivedPosts.length} threads</span></button>
        <h3>Privacy</h3>
        <button type="button" data-manage-profile-list="mutedUids">Muted users <span>${mutedUids.length} people</span></button>
        <button type="button" data-manage-profile-list="restrictedUids">Restricted users <span>${restrictedUids.length} people</span></button>
        <button type="button" data-manage-profile-list="blockedUids">Blocked users <span>${blockedUids.length} people</span></button>
        <button type="button" data-manage-profile-list="mutedCommunityIds">Muted communities <span>${mutedCommunityIds.length} communities</span></button>
        ${state.demoData ? `<h3>Demo preview · read-only</h3><p class="com-meta">${state.demoData.users.length} sample users · ${state.demoData.posts.length} posts with likes and comments · ${state.demoData.followRequests.filter((request) => request.status === "pending").length} pending plus accepted/declined follow-request examples · ${state.demoData.savedPosts.length} saved-post examples · ${state.demoData.communities.length} communities · ${state.demoData.conversations.length} one-to-one chats · ${state.demoData.users.reduce((sum, profile) => sum + (profile.mutedUids || []).length, 0)} muted-user links · ${state.demoData.users.reduce((sum, profile) => sum + (profile.blockedUids || []).length, 0)} blocked-user links. Sample controls belong to demo profiles and do not change your account.</p>` : ""}
        <label><span><strong>Require follow approval</strong><small>New follows wait for your approval</small></span><input type="checkbox" data-private-toggle ${pu.isPrivate ? "checked" : ""}></label>
        <div class="profile-status-editor">
          <div class="profile-status-heading">
            <span class="profile-status-mark">${icon("user")}</span>
            <span><strong>Profile status</strong><small>A short line shown on your profile.</small></span>
          </div>
          <input class="field-input profile-status-input" type="text" maxlength="80" id="profileStatusInput" value="${escapeHtml(pu.profileStatus || "")}" placeholder="What’s happening?">
          <div class="profile-status-preview"><span>Preview</span><strong id="profileStatusPreview">${escapeHtml(pu.profileStatus || "Your status will appear here")}</strong></div>
          <button type="button" class="btn btn-primary btn-sm" id="saveProfileStatus">Save status</button>
        </div>
        <h3>Appearance</h3>
        <label><span><strong>Dark mode</strong><small>Use a darker appearance</small></span><input type="checkbox" data-theme-toggle ${document.documentElement.getAttribute("data-theme") === "dark" ? "checked" : ""}></label>
        <h3>Notifications</h3>
        <label class="push-master-setting"><span><strong>Push notifications</strong><small>Messages and activity alerts on this browser</small></span><input id="webPushToggle" type="checkbox" ${state.webPushEnabled ? "checked" : ""} ${state.webPushStatusLoaded ? "" : "disabled"}></label>
        ${[["message", "Messages"], ["post", "New posts"], ["follow", "New followers"], ["followRequest", "Follow requests"], ["like", "Likes"], ["reply", "Replies"], ["mention", "Mentions"], ["repost", "Reposts"]].map(([key, title]) => `<label><span><strong>${title}</strong></span><input type="checkbox" data-notification-pref="${key}" ${(pu.notificationPreferences || {})[key] === false ? "" : "checked"}></label>`).join("")}
        <h3>About</h3>
        <div class="settings-about">
          <strong>ChatLedger · one community on Android and web</strong>
          <p>Share formatted threads and polls, react and reply, and post stories that expire after 24 hours.</p>
          <div class="settings-about-grid">
            <div><b>Connect</b><span>Follow people, respond to private follow requests, and mention members.</span></div>
            <div><b>Explore</b><span>Discover communities, join private groups, and keep up with their posts.</span></div>
            <div><b>Stay in touch</b><span>Send direct messages and see requests, mentions, reposts, and other activity.</span></div>
            <div><b>Make it yours</b><span>Save or archive threads, manage profile controls, and choose privacy and appearance settings.</span></div>
          </div>
        </div>
      </section>` : "";
    const inboxSearchQuery = state.messageQuery.trim().toLowerCase();
    const messageConversations = state.conversations.filter((conversation) => {
      const presentation = getConversationPresentation(conversation, user.uid);
      const person = state.people.find((item) => item.uid === presentation.uid) ||
        state.users[presentation.uid] || {};
      const memberNames = presentation.otherUids.map((uid) =>
        conversation.participantNames?.[uid] ||
        state.people.find((item) => item.uid === uid)?.displayName ||
        state.users[uid]?.displayName ||
        "Member"
      ).join(" ");
      const searchableText = `${presentation.displayName} ${memberNames} ${person.username || ""} ${conversation.lastMessageText || ""}`.toLowerCase();
      if (inboxSearchQuery && !searchableText.includes(inboxSearchQuery)) return false;
      const unread = Number(conversation.unreadCounts?.[user.uid] || 0) > 0;
      if (!presentation.isGroup &&
          (blockedUids.includes(presentation.uid) ||
           (state.users[presentation.uid]?.blockedUids || []).includes(user.uid))) return false;
      const isRequest = !presentation.isGroup &&
        restrictedUids.includes(presentation.uid);
      if (state.messageFilter === "requests") return isRequest;
      if (isRequest) return false;
      if (state.messageFilter === "unread") return unread;
      if (state.messageFilter === "read") return !unread;
      if (state.messageFilter === "unanswered") {
       return Number(conversation.lastMessageAtMs || 0) > 0 &&
         conversation.lastSenderUid !== user.uid;
      }
      return true;
    });
    const activeConversation = state.conversations.find(
      (conversation) => conversation.id === state.activeConversationId
    );
    if (activeConversation) {
      state.activeConversationUser = getConversationPresentation(
        activeConversation,
        user.uid
      );
    }
    const activePerson = state.activeConversationUser;
    const messageSearchQuery = state.newMessageQuery.trim().toLowerCase();
    const newMessagePeople = state.people.filter((person) =>
      !person.demoPreview &&
      person.uid !== user.uid &&
      !(state.users[user.uid]?.blockedUids || []).includes(person.uid) &&
      !(state.users[person.uid]?.blockedUids || []).includes(user.uid) &&
      `${person.displayName || ""} ${person.username || ""}`.toLowerCase().includes(messageSearchQuery)
    );
    const selectedNewMessageUids = new Set(state.selectedNewMessageUids);
    const matchingGroupPeople = newMessagePeople;
    const messageHtml = state.dashTab === "messages" ? `
      <section class="messages-workspace ${activePerson ? "has-active-thread" : ""}" aria-label="Messages">
       <aside class="messages-inbox">
         <div class="messages-inbox-heading">
           <h3>Messages ${unreadMessageCount ? `<span class="message-inbox-total-badge" aria-label="${unreadMessageCount} unread messages">${unreadMessageLabel}</span>` : ""}</h3>
           <button type="button" class="message-compose-button" data-new-message aria-label="New message" title="New message">${icon("edit")}</button>
         </div>
         <label class="message-search-box">
           <span>${icon("search")}</span>
           <input id="messageSearchInput" type="search" value="${escapeHtml(state.messageQuery)}" placeholder="Search conversations" aria-label="Search conversations">
         </label>
         <div class="message-filter-pills" role="group" aria-label="Conversation filter">
           ${[
             ["all", "All"],
             ["unread", "Unread"],
             ["read", "Read"],
             ["unanswered", "Unanswered"],
             ["requests", "Requests"]
           ].map(([filter, label]) => `<button type="button" class="message-filter-pill ${state.messageFilter === filter ? "active" : ""}" aria-pressed="${state.messageFilter === filter}" data-message-filter="${filter}">${label}</button>`).join("")}
         </div>
         <div class="message-inbox-list">
           ${messageConversations.length ? messageConversations.map((conversation) => {
             const presentation = getConversationPresentation(conversation, user.uid);
             const { displayName: name, photoURL: photo, isGroup } = presentation;
             const unread = Number(conversation.unreadCounts?.[user.uid] || 0);
             const lastSenderName = conversation.participantNames?.[conversation.lastSenderUid] ||
               state.people.find((person) => person.uid === conversation.lastSenderUid)?.displayName ||
               "Member";
             const preview = conversation.lastMessageText
               ? `${conversation.lastSenderUid === user.uid ? "You: " : isGroup ? `${lastSenderName}: ` : ""}${conversation.lastMessageText}`
               : "Start a conversation";
             return `<button type="button" class="message-inbox-row ${state.activeConversationId === conversation.id ? "active" : ""} ${unread ? "unread" : ""}" data-open-conversation="${escapeHtml(conversation.id)}">
               ${isGroup
                 ? `<span class="user-avatar message-group-avatar">${icon("users")}</span>`
                 : `<span class="user-avatar">${renderAvatar(name, photo)}</span>`}
               <span class="message-inbox-copy">
                 <strong>${escapeHtml(name)}</strong>
                 <small><span class="message-inbox-preview">${conversation.demoPreview ? "Demo preview · " : ""}${escapeHtml(preview)}</span>${conversation.lastMessageAtMs ? `<time>${formatRelativeTime(conversation.lastMessageAtMs)}</time>` : ""}</small>
               </span>
               <span class="message-inbox-meta">
                 ${unread ? `<b class="message-unread-count">${unread}</b>` : ""}
               </span>
             </button>`;
           }).join("") : `<div class="message-inbox-empty">${state.messageFilter === "all" ? "No conversations yet. Start a private chat." : "No conversations match this filter."}</div>`}
         </div>
       </aside>
       <section class="message-thread-pane">
         ${activePerson ? `
           <header class="message-thread-header">
             <button type="button" class="message-back-inbox btn btn-ghost btn-sm" data-message-inbox-back aria-label="Back to inbox">${icon("back")} Inbox</button>
             ${activePerson.isGroup
               ? `<span class="user-avatar message-group-avatar">${icon("users")}</span>`
               : `<button type="button" class="user-avatar clickable" data-open-profile="${escapeHtml(activePerson.uid)}">${renderAvatar(activePerson.displayName, activePerson.photoURL)}</button>`}
             <div><strong>${escapeHtml(activePerson.displayName || "Member")}</strong><small>${activeConversation?.demoPreview ? "Demo preview · read-only" : activePerson.isGroup ? `${activeConversation?.participants?.length || activePerson.otherUids.length + 1} members` : "Private conversation"}</small></div>
           </header>
           <div class="message-thread-list" id="messageThreadList">
             ${state.conversationMessages.length ? state.conversationMessages.map((message) => {
               const mine = message.senderUid === user.uid;
               const recipientUids = (activeConversation?.participants || [])
                 .filter((participant) => participant !== user.uid);
               const isRead = mine &&
                 recipientUids.length > 0 &&
                 recipientUids.every((recipientUid) =>
                   Number(activeConversation?.unreadCounts?.[recipientUid] || 0) === 0 &&
                   Number(activeConversation?.lastReadAtMs?.[recipientUid] || 0) >=
                   Number(message.createdAtMs || 0)
                 );
               const editing = state.editingMessageId === message.id;
               return `<div class="message-bubble-row ${mine ? "mine" : ""}">
                 <div class="message-bubble">
                   ${editing
                     ? `<div class="message-edit-box"><textarea class="edit-box" data-message-edit-input maxlength="2000" rows="3">${escapeHtml(state.editingMessageText)}</textarea><div class="message-edit-actions"><button type="button" class="btn btn-ghost btn-sm" data-message-edit-cancel>Cancel</button><button type="button" class="btn btn-primary btn-sm" data-message-edit-save="${escapeHtml(message.id)}">Save</button></div></div>`
                     : `${activePerson.isGroup && !mine ? `<small class="message-group-sender">${escapeHtml(message.senderName || "Member")}</small>` : ""}<div class="message-bubble-content">
                         <div class="message-bubble-text">${formatPostHtml(message.text || "")}</div>
                         ${mine && !activeConversation?.demoPreview ? `<button type="button" class="message-edit-button" data-message-edit="${escapeHtml(message.id)}" data-message-text="${escapeHtml(message.text || "")}" aria-label="Edit message" title="Edit message">${icon("edit")}</button>` : ""}
                         <small class="message-bubble-meta">
                           <span>${formatRelativeTime(message.createdAtMs)}</span>
                           ${message.editedAtMs ? `<span>edited</span>` : ""}
                           ${mine ? `<span class="message-receipt" aria-label="${isRead ? "Read" : "Sent"}">${icon(isRead ? "checks" : "check")}</span>` : ""}
                         </small>
                       </div>`}
                 </div>
               </div>`;
             }).join("") : `<div class="message-thread-empty">Say hello to start the conversation.</div>`}
           </div>
           ${activeConversation?.demoPreview
             ? `<div class="message-composer message-demo-readonly">Demo preview · this conversation is read-only.</div>`
             : `<form class="message-composer" id="messageComposerForm">
             <textarea id="messageComposerInput" maxlength="2000" rows="1" placeholder="Write a message..." required>${escapeHtml(state.messageDraft)}</textarea>
             <button type="submit" class="btn btn-primary btn-sm" aria-label="Send message" ${state.sendingMessage ? "disabled" : ""}>${icon("share")} Send</button>
           </form>`}
         ` : `<div class="message-thread-placeholder"><span>${icon("chat")}</span><h3>Your conversations</h3><p>Select a chat or start a new one. Messages are private to the conversation participants.</p><button type="button" class="btn btn-primary btn-sm" data-new-message>New message</button></div>`}
       </section>
      </section>
      ${state.showNewMessage ? `
       <div class="ovl" id="newMessageOverlay" role="dialog" aria-modal="true" aria-label="New message">
         <section class="ovl-card new-message-card">
           <div class="new-message-heading"><h3>${state.newMessageMode === "group" ? "New group chat" : "New message"}</h3><button type="button" class="btn btn-ghost btn-sm" data-close-new-message>Close</button></div>
           <div class="new-message-mode" role="group" aria-label="Conversation type">
             <button type="button" class="${state.newMessageMode === "direct" ? "active" : ""}" data-new-message-mode="direct">Direct</button>
             <button type="button" class="${state.newMessageMode === "group" ? "active" : ""}" data-new-message-mode="group">Group</button>
           </div>
           ${state.newMessageMode === "group" ? `<input id="newGroupName" class="field-input" type="text" maxlength="60" value="${escapeHtml(state.newGroupName)}" placeholder="Group name">` : ""}
           <input id="newMessageSearch" class="field-input" type="search" value="${escapeHtml(state.newMessageQuery)}" placeholder="Search people by name or username">
           <div class="new-message-people">
             ${matchingGroupPeople.length ? matchingGroupPeople.map((person) => state.newMessageMode === "group"
               ? `<button type="button" class="people-result ${selectedNewMessageUids.has(person.uid) ? "selected" : ""}" data-toggle-group-member="${escapeHtml(person.uid)}" aria-pressed="${selectedNewMessageUids.has(person.uid)}">
                 <span class="user-avatar">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</span>
                 <span><strong>${escapeHtml(person.displayName || "Member")}</strong>${person.username ? `<small>@${escapeHtml(person.username)}</small>` : ""}</span>
                 <span class="group-member-check">${selectedNewMessageUids.has(person.uid) ? icon("check") : ""}</span>
               </button>`
               : `<button type="button" class="people-result" data-start-message="${escapeHtml(person.uid)}">
               <span class="user-avatar">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</span>
               <span><strong>${escapeHtml(person.displayName || "Member")}</strong>${person.username ? `<small>@${escapeHtml(person.username)}</small>` : ""}</span>
             </button>`).join("") : `<div class="message-inbox-empty">No people found.</div>`}
           </div>
           ${state.newMessageMode === "group" ? `<div class="new-group-footer"><small>${state.selectedNewMessageUids.length} selected · up to 19 people</small><button type="button" class="btn btn-primary btn-sm" data-create-group ${state.selectedNewMessageUids.length < 2 || state.selectedNewMessageUids.length > 19 || !state.newGroupName.trim() || state.creatingGroup ? "disabled" : ""}>${state.creatingGroup ? "Creating…" : "Create group"}</button></div>` : ""}
         </section>
       </div>` : ""}
    ` : "";

    const storiesByAuthor = new Map();
    for (const story of [...state.stories].sort((a, b) => a.createdAtMs - b.createdAtMs)) {
      if (story.expiresAtMs > Date.now()) storiesByAuthor.set(story.authorUid, story);
    }
    const ownStory = storiesByAuthor.get(user.uid);
    const newStories = [...storiesByAuthor.values()]
      .filter((story) => story.authorUid !== user.uid &&
        !(story.seenBy || []).includes(user.uid));
    const seenStories = [...storiesByAuthor.values()]
      .filter((story) => story.authorUid !== user.uid &&
        (story.seenBy || []).includes(user.uid));
    const storiesHtml = state.dashTab === "feed" && !state.community ? `
      <section class="story-strip" aria-label="Stories">
        <div class="story-group">
          <div class="story-list">
            <div class="story-card">
              ${ownStory ? `<button type="button" class="story-view" data-story-user="${escapeHtml(user.uid)}" aria-label="View your story">` : '<div class="story-view">'}
                <span class="story-avatar-ring"><span class="user-avatar">${renderAvatar(user.displayName || "Member", user.photoURL || "")}</span></span>
                <span class="story-name">Your story</span>
              ${ownStory ? "</button>" : "</div>"}
              <button type="button" class="story-add" data-story-compose aria-label="Create a story">+</button>
            </div>
            ${newStories.map((story) => `<button type="button" class="story-view story-card" data-story-user="${escapeHtml(story.authorUid)}" aria-label="View ${escapeHtml(story.authorName)}’s story">
              <span class="story-avatar-ring"><span class="user-avatar">${renderAvatar(story.authorName || "Member", story.authorPhoto || "")}</span></span>
              <span class="story-name">${escapeHtml(story.authorName || "Member")}</span>
            </button>`).join("")}
          </div>
        </div>
        ${seenStories.length ? `<div class="story-group">
          <div class="story-list">${seenStories.map((story) => `<button type="button" class="story-view story-card seen" data-story-user="${escapeHtml(story.authorUid)}" aria-label="View ${escapeHtml(story.authorName)}’s seen story">
            <span class="story-avatar-ring"><span class="user-avatar">${renderAvatar(story.authorName || "Member", story.authorPhoto || "")}</span></span>
            <span class="story-name">${escapeHtml(story.authorName || "Member")}</span>
          </button>`).join("")}</div>
        </div>` : ""}
      </section>` : "";

    const composerHtml = (state.composerOpen && state.dashTab === "feed" &&
      (!activeCommunity || activeCommunity.members.includes(user.uid))) ? `
      <div class="ovl feed-composer-overlay" data-composer-overlay>
        <section class="ovl-card feed-composer-dialog" role="dialog" aria-modal="true" aria-label="Create a post">
          <div class="feed-composer-heading">
            <h3>Create a post</h3>
            <button type="button" class="btn btn-ghost btn-sm" data-close-composer aria-label="Close post composer">Close</button>
          </div>
          <div class="feed-composer-content">
      <div class="dash-composer">
        <div class="thread-gutter">
          <div class="user-avatar" style="width:var(--feed-avatar-size); height:var(--feed-avatar-size);">${renderAvatar(user.displayName || "Member", user.photoURL)}</div>
          <div class="thread-line"></div>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <strong style="font-size:14px;">${escapeHtml(user.displayName || "Member")}</strong>
            <div class="segmented-control" style="padding:2px;">
              <button type="button" class="seg-btn ${!state.composerPreview ? "active" : ""}" id="composerModeWrite" style="padding:4px 10px; font-size:12px;">Write</button>
              <button type="button" class="seg-btn ${state.composerPreview ? "active" : ""}" id="composerModePreview" style="padding:4px 10px; font-size:12px;">Preview</button>
            </div>
          </div>

          ${state.composerPreview
            ? `<div class="composer-preview-box post-body">${state.composerText.trim() ? formatPostHtml(state.composerText) : '<span style="color:var(--ink-muted);">Nothing to preview yet...</span>'}${state.composerMedia.length ? `<div style="display:flex;gap:8px;overflow-x:auto;margin-top:12px;">${state.composerMedia.map((item) => item.file.type.startsWith("video/") ? `<video src="${escapeHtml(item.previewUrl)}" controls style="max-width:180px;max-height:150px;border-radius:10px;"></video>` : `<img src="${escapeHtml(item.previewUrl)}" alt="Attachment preview" style="max-width:180px;max-height:150px;object-fit:cover;border-radius:10px;">`).join("")}</div>` : ""}${state.composerPoll ? `<div style="border:1px solid var(--border-light);border-radius:12px;padding:12px;margin-top:12px;"><strong>${escapeHtml(state.composerPollQuestion || "Poll question")}</strong>${state.composerPollOptions.filter(Boolean).map((option) => `<div style="padding:8px;border:1px solid var(--border-light);border-radius:8px;margin-top:6px;">${escapeHtml(option || "Option")}</div>`).join("")}</div>` : ""}</div>`
            : `<div class="composer-edit-area">
              <div id="postComposerInput" class="composer-textarea post-body" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Start a thread...">${state.composerText ? formatPostHtml(state.composerText) : ""}</div>
              <div id="composerMentionSuggestions" class="mention-suggestions" role="listbox" aria-label="Mention suggestions" hidden></div>
            </div>`
          }
          <input type="file" id="composerMediaInput" accept="image/*,video/*" multiple hidden disabled>
          <input type="file" id="composerCameraInput" accept="image/*" capture="environment" hidden disabled>
          <input type="file" id="composerGifInput" accept=".gif,image/gif" hidden disabled>
          <input type="file" id="composerStickerInput" accept="image/*" hidden disabled>
          ${!state.composerPreview && state.composerMedia.length ? `<div style="display:flex;gap:8px;overflow-x:auto;margin-top:8px;">${state.composerMedia.map((item, index) => `<div style="position:relative;">${item.file.type.startsWith("video/") ? `<video src="${escapeHtml(item.previewUrl)}" muted style="width:82px;height:72px;object-fit:cover;border-radius:9px;"></video>` : `<img src="${escapeHtml(item.previewUrl)}" alt="Attachment" style="width:82px;height:72px;object-fit:cover;border-radius:9px;">`}<button type="button" class="btn btn-ghost btn-sm" data-remove-media="${index}" aria-label="Remove attachment" style="position:absolute;right:2px;top:2px;padding:2px 6px;background:var(--bg-elevated);">×</button></div>`).join("")}</div>` : ""}
          ${state.composerPoll ? `<div style="border:1px solid var(--border-light);border-radius:12px;padding:12px;margin-top:10px;">
            <input id="composerPollQuestion" class="field-input" maxlength="180" placeholder="Ask a poll question" value="${escapeHtml(state.composerPollQuestion)}">
            ${state.composerPollOptions.map((option, index) => `<input class="field-input composer-poll-option" data-poll-option="${index}" maxlength="80" placeholder="Option ${index + 1}" value="${escapeHtml(option)}" style="margin-top:7px;">`).join("")}
            <button type="button" class="btn btn-ghost btn-sm" id="addPollOptionBtn" style="margin-top:6px;">Add option</button>
          </div>` : ""}

          <div class="format-toolbar">
            <div class="composer-tool-groups">
              <div class="format-btn-group" aria-label="Text formatting">
                <button type="button" class="format-btn" data-fmt="bold" title="Bold (**text**)" aria-label="Bold">B</button>
                <button type="button" class="format-btn" data-fmt="italic" title="Italic (*text*)" aria-label="Italic" style="font-style:italic;">I</button>
                <button type="button" class="format-btn" data-fmt="strike" title="Strikethrough (~~text~~)" aria-label="Strikethrough" style="text-decoration:line-through;">S</button>
                <button type="button" class="format-btn mono ${state.composerCodeMode ? "active" : ""}" data-fmt="code" title="Inline Code (\`code\`)" aria-label="Inline code">&lt;/&gt;</button>
                <button type="button" class="format-btn" data-fmt="list" title="Bullet List (- item)" aria-label="Bullet list">•</button>
                <button type="button" class="format-btn" data-fmt="quote" title="Quote (> text)" aria-label="Quote">❝</button>
              </div>
              <div class="format-btn-group" aria-label="Add content">
                <button type="button" class="format-btn ${state.emojiOpen ? "active" : ""}" id="toggleEmojiBtn" title="Insert emoji" aria-label="Insert emoji">${icon("smile")}</button>
                <button type="button" class="format-btn" id="attachMediaBtn" title="Firebase Storage setup is required" aria-label="Add media" disabled>${icon("image")}</button>
                <button type="button" class="format-btn" id="takePhotoBtn" title="Firebase Storage setup is required" aria-label="Take photo" disabled>${icon("camera")}</button>
                <button type="button" class="format-btn" id="attachGifBtn" title="Firebase Storage setup is required" aria-label="Add GIF" disabled>GIF</button>
                <button type="button" class="format-btn" id="attachStickerBtn" title="Firebase Storage setup is required" aria-label="Add sticker" disabled>▧</button>
                <button type="button" class="format-btn ${state.composerPoll ? "active" : ""}" id="togglePollBtn" title="Add a poll" aria-label="Add a poll">${icon("poll")}</button>
              </div>
            </div>

            <div class="composer-toolbar-actions">
              <span id="composerCharCount" class="mono" style="font-size:11.5px; color:var(--ink-muted);">${state.composerText.length} / 600</span>
              <button type="button" class="btn btn-primary btn-sm" id="publishPostBtn">Post Thread</button>
            </div>
            <div class="emoji-popover ${state.emojiOpen ? "open" : ""}" id="emojiPopover">
              <div class="emoji-cat-tabs">
                ${Object.keys(EMOJI_CATEGORIES).map((cat) => `
                  <button type="button" class="emoji-cat-btn ${state.emojiCat === cat ? "active" : ""}" data-emoji-cat="${cat}">
                    ${cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </button>
                `).join("")}
              </div>
              <div class="emoji-grid">
                ${EMOJI_CATEGORIES[state.emojiCat].map((em) => `
                  <button type="button" class="emoji-btn" data-pick-emoji="${em}">${em}</button>
                `).join("")}
              </div>
            </div>
          </div>
        </div>
      </div>
          </div>
        </section>
      </div>
    ` : "";

    const peopleResultsHtml = matchingPeople.length
      ? `<div class="people-results">${matchingPeople.map((person) => `
          <button type="button" class="people-result" data-open-profile="${escapeHtml(person.uid)}">
            <span class="user-avatar">${renderAvatar(person.displayName || "Member", person.photoURL || "")}</span>
            <span><strong>${escapeHtml(person.displayName || "Member")}</strong>${person.username ? `<small>@${escapeHtml(person.username)}</small>` : ""}</span>
          </button>`).join("")}</div>`
      : `<div class="dash-empty"><h3>No people found</h3><p>Try a different name or username.</p></div>`;
    const peopleSearchHtml = matchingPeople.length
      ? peopleResultsHtml
      : `<div class="dash-empty"><h3>${q ? "No people found" : "No people to show"}</h3><p>${q ? "Try a different name or username." : "Members will appear here when available."}</p></div>`;
    const feedBodyHtml = state.dashTab === "communities" ? communitiesHtml() :
      ["activity", "settings", "messages"].includes(state.dashTab) ? "" :
      state.searchMode === "people" ? peopleSearchHtml :
      (visiblePosts.length === 0 ? `
      <div class="dash-empty">
        <div style="font-size:32px; margin-bottom:8px;">${state.dashTab === "saved" ? icon("bookmark") : icon("chat")}</div>
        <h3 style="font-size:19px; margin-bottom:6px;">
          ${state.dashTab === "saved" ? "No saved posts yet" : state.dashTab === "liked" ? "No liked posts yet" : state.dashTab === "archive" ? "Your archive is empty" : state.dashTab === "profile" ? `No ${escapeHtml(state.profileTab)} yet` : state.dashTab === "feed" && !state.community && allPosts.some((post) => post.authorUid === user.uid) ? "Your posts are on your profile" : (q ? "No matching posts found" : "No posts yet")}
        </h3>
        <p style="font-size:14px; color:var(--ink-muted); margin-bottom:16px;">
          ${state.dashTab === "saved"
            ? "Tap the Save button on any post in the Home Feed to collect it here."
            : state.dashTab === "feed" && !state.community && allPosts.some((post) => post.authorUid === user.uid)
              ? "Your Home feed shows other members’ posts. Your posts remain on your profile."
              : "Be the first to share a formatted update with emojis!"}
        </p>
        ${state.dashTab !== "feed" ? `<button type="button" class="btn btn-primary btn-sm" data-dash-tab="feed">Browse Home Feed →</button>` : ""}
      </div>
    ` : visiblePosts.map((post) => {
      if (isProfileReplyView) {
        const reply = (post.comments || []).find((comment) => comment.authorUid === profileUid);
        if (!reply) return "";
        return `<article class="thread-post">
          <div class="thread-gutter"><div class="user-avatar">${renderAvatar(profName, profPhoto)}</div></div>
          <div class="thread-post-content"><div class="post-head"><strong>${escapeHtml(profName)}</strong><span class="post-time"> replied to ${escapeHtml(post.authorName || "Member")}</span></div>
            <div class="post-body">${formatPostHtml(reply.text || "")}</div>
            <div style="font-size:12px;color:var(--ink-muted);margin-top:7px;">On: ${escapeHtml((post.content || "").slice(0, 130))}</div>
          </div>
        </article>`;
      }
      const likesArr = post.likes || [];
      const savesArr = post.saves || [];
      const postOwner = state.users[post.authorUid] || {};
      const commentsArr = (post.comments || []).filter((comment) =>
        !(Array.isArray(postOwner.restrictedUids) && postOwner.restrictedUids.includes(comment.authorUid)) &&
        !(Array.isArray(postOwner.blockedUids) && postOwner.blockedUids.includes(comment.authorUid))
      );
      const isLiked = likesArr.includes(user.uid);
      const isSaved = savesArr.includes(user.uid);
      const isMine = post.authorUid === user.uid;
      const isDemoPreview = post.demoPreview === true;
      const isFollowingAuthor = Array.isArray(ownControls.following) &&
        ownControls.following.includes(post.authorUid);
      const hasFollowRequest = Boolean(state.authorFollowRequests[post.authorUid]);
      const commentsOpen = Boolean(state.openComments[post.id]);
      const editing = state.editing && state.editing.id === post.id;

      return `
        <article class="thread-post ${state.animatedPostId === post.id ? "thread-post-enter" : ""} ${isDemoPreview ? "thread-post-demo" : ""}" data-post-id="${escapeHtml(post.id)}" data-community-id="${escapeHtml(post.communityId || "")}">
          <div class="thread-gutter">
            <div class="post-avatar-control">
              <button type="button" class="user-avatar clickable" data-open-profile="${escapeHtml(post.authorUid || "")}" style="width:var(--feed-avatar-size); height:var(--feed-avatar-size);" aria-label="Visit ${escapeHtml(post.authorName || "profile")}">${renderAvatar(post.authorName, post.authorPhoto)}</button>
              ${!isMine && post.authorUid && !isDemoPreview ? `<details class="post-avatar-menu">
                <summary class="post-avatar-follow-badge" aria-label="Follow or visit profile" title="Follow or visit profile">${isFollowingAuthor ? icon("check") : icon("plus")}</summary>
                <div class="post-avatar-popover" role="group" aria-label="Post author actions">
                  <button type="button" data-post-follow="${escapeHtml(post.authorUid)}" data-following="${isFollowingAuthor}" data-follow-requested="${hasFollowRequest}">${hasFollowRequest ? "Cancel request" : isFollowingAuthor ? "Unfollow" : "Follow"}</button>
                  <button type="button" data-open-profile="${escapeHtml(post.authorUid)}">Visit profile</button>
                </div>
              </details>` : ""}
            </div>
            ${commentsOpen ? `<div class="thread-line"></div>` : ""}
          </div>
          <div class="thread-post-content">
            <div class="post-head">
              <div class="post-author-meta">
                <span class="post-author-name clickable" data-open-profile="${escapeHtml(post.authorUid || "")}">${escapeHtml(post.authorName || "Member")}</span>
                <span class="post-time">· ${formatRelativeTime(post.createdAtMs)}${post.editedAtMs ? " · edited" : ""}</span>
                ${isDemoPreview ? `<span class="thread-pill" style="margin-top:0;">Demo preview</span>` : ""}
                ${state.dashTab === "saved" && !isMine ? `<span class="thread-pill" style="margin-top:0;">Saved from ${escapeHtml(post.authorName || "Member")}</span>` : ""}
              </div>
              ${isMine ? `<div class="post-owner-actions"><button type="button" class="btn btn-ghost btn-sm" data-edit-post="${escapeHtml(post.id)}">Edit</button><button type="button" class="btn btn-ghost btn-sm" data-archive-post="${escapeHtml(post.id)}">${(post.archivedBy || []).includes(user.uid) ? "Restore" : "Archive"}</button><button type="button" class="btn btn-ghost btn-sm" data-delete-post="${escapeHtml(post.id)}">Delete</button></div>` : ""}
            </div>

            ${editing ? `<textarea class="edit-box" id="editBox" maxlength="600">${escapeHtml(state.editing.text)}</textarea>
              <div style="display:flex; gap:8px; margin-top:8px;"><button type="button" class="btn btn-primary btn-sm" data-edit-save="${escapeHtml(post.id)}">Save</button><button type="button" class="btn btn-ghost btn-sm" data-edit-cancel>Cancel</button></div>` : `<div class="post-body">${formatPostHtml(post.content)}</div>`}
            ${renderPostMedia(post)}
            ${renderPostPoll(post)}

            <div class="post-actions">
              <button type="button" class="post-action-btn ${isLiked ? "liked" : ""}" data-like-post="${escapeHtml(post.id)}" title="${isDemoPreview ? "Demo preview is read-only" : "Like post"}" aria-label="${isLiked ? "Unlike post" : "Like post"} (${likesArr.length})" ${isDemoPreview ? "disabled" : ""}>
                <span>${isLiked ? icon("heart", "currentColor") : icon("heart")}</span>
                <span>${likesArr.length}</span>
              </button>
              <button type="button" class="post-action-btn" data-toggle-comments="${escapeHtml(post.id)}" title="Comment on post" aria-label="Open comments (${commentsArr.length})">
                <span>${icon("chat")}</span>
                <span>${commentsArr.length}</span>
              </button>
              <button type="button" class="post-action-btn ${isSaved ? "saved" : ""}" data-save-post="${escapeHtml(post.id)}" title="${isDemoPreview ? "Demo preview is read-only" : "Save post to Saved screen"}" aria-label="${isSaved ? "Remove saved post" : "Save post"} (${savesArr.length})" ${isDemoPreview ? "disabled" : ""}>
                <span>${isSaved ? icon("bookmark", "currentColor") : icon("bookmark")}</span>
                <span class="mono">${savesArr.length}</span>
              </button>
              <button type="button" class="post-action-btn ${(post.reposts || []).includes(user.uid) ? "saved" : ""}" data-repost-post="${escapeHtml(post.id)}" title="${isDemoPreview ? "Demo preview is read-only" : "Repost"}" aria-label="${(post.reposts || []).includes(user.uid) ? "Undo repost" : "Repost"} (${(post.reposts || []).length})" ${isDemoPreview ? "disabled" : ""}>
                <span>${icon("repeat")}</span><span>${(post.reposts || []).length}</span>
              </button>
              <button type="button" class="post-action-btn" data-share-post="${escapeHtml(post.id)}" title="Share post" aria-label="Share post">
                <span>${icon("share")}</span>
              </button>
            </div>

            ${commentsOpen ? `
              <div class="comments-drawer">
                ${commentsArr.map((c) => `
                  <div class="comment-item">
                    <div class="user-avatar" style="width:28px; height:28px; font-size:11px;">${renderAvatar(c.authorName, c.authorPhoto)}</div>
                    <div style="min-width:0; flex:1;">
                      <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;">
                        <strong style="font-size:12.5px;">${escapeHtml(c.authorName || "Member")}</strong>
                        <span style="font-size:11px; color:var(--ink-muted);">${formatRelativeTime(c.createdAtMs)}</span>
                      </div>
                      <div style="font-size:13px; color:var(--ink-primary);">${formatPostHtml(c.text)}</div>
                        <button type="button" class="comment-like ${(c.likes || []).includes(user.uid) ? "liked" : ""}" data-like-comment="${escapeHtml(c.id)}" data-post="${escapeHtml(post.id)}" ${isDemoPreview ? "disabled" : ""}>${(c.likes || []).includes(user.uid) ? icon("heart", "currentColor") : icon("heart")} ${(c.likes || []).length}</button>
                    </div>
                  </div>
                `).join("")}
                ${((postOwner.blockedUids || []).includes(user.uid) ||
                    (postOwner.restrictedUids || []).includes(user.uid))
                  ? `<p class="com-meta">This profile has limited who can reply.</p>`
                  : isDemoPreview
                    ? `<p class="com-meta">Demo preview · replies are read-only.</p>`
                    : `<form class="comment-form" data-comment-form="${escapeHtml(post.id)}">
                      <input type="text" class="field-input" style="padding:8px 11px; font-size:13px;" placeholder="Reply to ${escapeHtml(post.authorName)}..." required />
                      <button type="submit" class="btn btn-primary btn-sm">Reply</button>
                    </form>`}
              </div>
            ` : ""}
          </div>
        </article>
      `;
    }).join(""));

    container.innerHTML = `
      <div class="container ${state.dashTab === "messages" ? "dashboard-container-messages" : ""} ${state.dashTab === "feed" ? "dashboard-container-home-feed" : ""}">
        <div class="dash-layout ${state.dashTab === "feed" ? "dash-layout-home-feed" : "dash-layout-focused"} ${state.dashTab === "messages" ? "dash-layout-messages" : ""}">
          <aside class="dash-sidebar" aria-label="Dashboard Navigation">
            ${sidebarBrandHtml}
            <nav class="dash-sidebar-nav" aria-label="Workspace">
              <button type="button" class="dash-nav-btn ${state.dashTab === "feed" ? "active" : ""}" data-dash-tab="feed" title="Home" aria-label="Home">
                <span class="dash-nav-left">${icon("home")}</span><span class="dash-nav-label">Home</span>
              </button>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only" data-dash-tab="feed" data-dashboard-search title="Search" aria-label="Search">
                <span class="dash-nav-left">${icon("search")}</span><span class="dash-nav-label">Search</span>
              </button>
              <button type="button" class="dash-nav-btn ${state.dashTab === "messages" ? "active" : ""}" data-dash-tab="messages" title="Messages" aria-label="Messages">
                <span class="dash-nav-left">${icon("chat")}</span><span class="dash-nav-label">Messages</span>
                ${unreadMessageCount ? `<span class="dash-nav-count" aria-label="${unreadMessageCount} unread messages">${unreadMessageLabel}</span>` : ""}
              </button>
              <button type="button" class="dash-nav-btn dash-nav-post-shortcut" data-compose-nav title="Post" aria-label="Post">
                <span class="dash-nav-left">${icon("plus")}</span><span class="dash-nav-label">Post</span>
              </button>
              <button type="button" class="dash-nav-btn ${state.dashTab === "activity" ? "active" : ""}" data-dash-tab="activity" title="Activity" aria-label="Activity">
                <span class="dash-nav-left">${icon("heart")}</span><span class="dash-nav-label">Activity</span>
                ${state.notifications.some((item) => !item.read) || state.followRequests.some((request) => request.read !== true) ? '<span class="dash-nav-dot" aria-label="Unread activity"></span>' : ""}
              </button>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only ${state.dashTab === "communities" ? "active" : ""}" data-dash-tab="communities" title="Communities" aria-label="Communities">
                <span class="dash-nav-left">${icon("users")}</span><span class="dash-nav-label">Communities</span>
              </button>
              <button type="button" class="dash-nav-btn ${state.dashTab === "profile" ? "active" : ""}" data-dash-tab="profile" title="Profile" aria-label="Profile">
                <span class="dash-nav-left">${icon("user")}</span><span class="dash-nav-label">Profile</span>
              </button>
              <span class="dash-sidebar-divider" aria-hidden="true"></span>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only ${state.dashTab === "saved" ? "active" : ""}" data-dash-tab="saved" title="Saved posts" aria-label="Saved posts">
                <span class="dash-nav-left">${icon("bookmark")}</span><span class="dash-nav-label">Saved</span>
              </button>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only ${state.dashTab === "liked" ? "active" : ""}" data-dash-tab="liked" title="Liked posts" aria-label="Liked posts">
                <span class="dash-nav-left">${icon("heart")}</span><span class="dash-nav-label">Liked</span>
              </button>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only ${state.dashTab === "archive" ? "active" : ""}" data-dash-tab="archive" title="Archive" aria-label="Archive">
                <span class="dash-nav-left">${icon("archive")}</span><span class="dash-nav-label">Archive</span>
              </button>
              <button type="button" class="dash-nav-btn dash-nav-desktop-only ${state.dashTab === "settings" ? "active" : ""}" data-dash-tab="settings" title="Settings" aria-label="Settings">
                <span class="dash-nav-left">${icon("sliders")}</span><span class="dash-nav-label">Settings</span>
              </button>
            </nav>
            <div class="dash-sidebar-footer">
              <button type="button" class="dashboard-sidebar-new-post" data-compose-nav aria-label="New post" title="New post">
                <span>${icon("plus")}</span><span>New Post</span>
              </button>
              <button type="button" class="dash-nav-btn dash-sidebar-signout" id="dashSidebarSignOutBtn" title="Sign out" aria-label="Sign out">
                <span class="dash-nav-left">${icon("logout")}</span><span class="dash-nav-label">Sign out</span>
              </button>
            </div>
          </aside>

          <!-- Center Threads Feed Column -->
          <div class="dash-center-shell ${state.dashTab === "feed" ? "dash-center-shell-home-feed" : ""}">
            ${state.dashTab === "messages" || (state.dashTab === "feed" && !activeCommunity) ? "" : activeCommunity ? `
              <div class="dash-feed-header community-feed-header">
                <div class="community-header-topline">
                  <button type="button" class="community-back-button" data-community-back aria-label="Back to communities" title="Back to communities">${icon("back")}</button>
                  <div class="community-header-actions">
                    ${!activeCommunity.members.includes(user.uid) && !activeCommunity.demoPreview
                      ? `<button type="button" class="btn btn-primary btn-sm" data-com="join" data-id="${escapeHtml(activeCommunity.id)}">Join community</button>`
                      : ""}
                    <details class="community-overflow-menu">
                      <summary class="community-overflow-trigger" aria-label="Community options" title="Community options">${icon("more")}</summary>
                      <div class="community-overflow-actions" role="group" aria-label="Community options">
                        <button type="button" data-members="${escapeHtml(activeCommunity.id)}">About community</button>
                        ${activeCommunity.demoPreview
                          ? `<button type="button" disabled>Demo preview · read-only</button>`
                          : `${activeCommunity.members.includes(user.uid) && activeCommunity.ownerUid !== user.uid ? `<button type="button" data-com="leave" data-id="${escapeHtml(activeCommunity.id)}">Leave community</button>` : ""}
                            <button type="button" data-mute-community="${escapeHtml(activeCommunity.id)}">${mutedCommunityIds.includes(activeCommunity.id) ? "Unmute community" : "Mute community"}</button>
                            ${activeCommunity.members.includes(user.uid) && (activeCommunity.ownerUid === user.uid || activeCommunityAdmins.includes(user.uid)) ? `<button type="button" data-community-settings="${escapeHtml(activeCommunity.id)}">Community settings</button>` : ""}`}
                      </div>
                    </details>
                  </div>
                </div>
                <div class="community-feed-heading">
                  <h2>${escapeHtml(activeCommunity.name)}</h2>
                  ${activeCommunity.description ? `<p class="community-tagline">${escapeHtml(activeCommunity.description)}</p>` : ""}
                </div>
              </div>
            ` : `<div class="dash-feed-header">
              <div>
                <h2>${escapeHtml(meta.title)}</h2>
                <p>${escapeHtml(meta.desc)}</p>
              </div>
            </div>`}
            ${state.dashTab !== "profile" && state.dashTab !== "communities" && state.dashTab !== "activity" && state.dashTab !== "settings" && state.dashTab !== "messages" ? `
              <div class="dash-search-bar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="color:var(--ink-muted);"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
                <input id="dashSearchInput" class="dash-search-input" type="text" value="${escapeHtml(state.dashSearch)}" placeholder="${state.searchMode === "people" ? "Search people by name or username..." : "Search posts, tags, or authors..."}" />
                <div class="segmented-control dash-search-mode" aria-label="Search type">
                  <button type="button" class="seg-btn ${state.searchMode === "posts" ? "active" : ""}" data-search-mode="posts" aria-pressed="${state.searchMode === "posts"}">Threads</button>
                  <button type="button" class="seg-btn ${state.searchMode === "people" ? "active" : ""}" data-search-mode="people" aria-pressed="${state.searchMode === "people"}">People</button>
                </div>
              </div>
            ` : ""}

            ${storiesHtml}
            ${state.dashTab === "feed" && !state.community ? `
              <div class="feed-mode-switch" aria-label="Feed filter">
                <button type="button" class="seg-btn ${state.feedMode === "forYou" ? "active" : ""}" data-feed-mode="forYou">For you</button>
                <button type="button" class="seg-btn ${state.feedMode === "following" ? "active" : ""}" data-feed-mode="following">Following</button>
              </div>
            ` : ""}
            ${suggestedPeopleHtml}
            ${composerHtml}
            <div class="${state.dashTab === "messages" ? "dashboard-message-content" : state.dashTab === "feed" ? "home-feed-posts" : ""}">${state.dashTab === "profile" ? `<div class="prof-head">
              ${profCover ? `<img class="prof-cover" src="${escapeHtml(profCover)}" alt="Profile cover">` : ""}
              <div class="prof-hero">
                <div class="prof-identity">
                  <strong class="prof-name">${escapeHtml(profName)}</strong>
                  ${profUsername ? `<span class="prof-username">@${escapeHtml(profUsername)}</span>` : ""}
                  ${pu.demoPreview ? `<p class="com-meta">Demo profile · read-only${(pu.mutedUids || []).length || (pu.blockedUids || []).length || (pu.mutedCommunityIds || []).length ? ` · ${(pu.mutedUids || []).length} muted users · ${(pu.blockedUids || []).length} blocked · ${(pu.mutedCommunityIds || []).length} muted communities in sample` : ""}</p>` : ""}
                  ${profBio ? `<p class="prof-bio">${escapeHtml(profBio)}</p>` : ""}
                  ${pu.profileStatus ? `<p class="profile-status">${escapeHtml(pu.profileStatus)}</p>` : ""}
                  ${profWebsite || profLocation ? `<div class="prof-meta">${profLocation ? `<span>${escapeHtml(profLocation)}</span>` : ""}${profWebsite ? `<a href="${escapeHtml(profWebsite)}" target="_blank" rel="noopener noreferrer">${escapeHtml(profWebsite)}</a>` : ""}</div>` : ""}
                  ${!isOwnProfile ? `<div class="prof-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-about-profile="${escapeHtml(profileUid)}">About</button>
                    ${pu.demoPreview ? "" : `<button type="button" class="btn btn-secondary btn-sm" data-profile-controls="${escapeHtml(profileUid)}">More</button>`}
                    <button type="button" class="btn ${iFollow ? "btn-secondary" : "btn-primary"} btn-sm" data-follow="${escapeHtml(profileUid)}" ${pu.demoPreview || blockedUids.includes(profileUid) || (pu.blockedUids || []).includes(user.uid) ? "disabled" : ""}>${pu.demoPreview ? "Demo" : blockedUids.includes(profileUid) ? "Blocked" : iFollow ? "Unfollow" : state.followRequested ? "Requested" : "Follow"}</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-message-user="${escapeHtml(profileUid)}" ${pu.demoPreview || blockedUids.includes(profileUid) || (pu.blockedUids || []).includes(user.uid) ? "disabled" : ""}>${icon("chat")} Message</button>
                  </div>` : ""}
                </div>
                <div class="prof-stats ${isOwnProfile ? "prof-stats-own" : ""}">
                  <div><b>${profilePosts.length}</b><span>Posts</span></div>
                  <button type="button" class="profile-stat-button" data-profile-users="followers"><b>${followers.length}</b><span>Followers</span></button>
                  <button type="button" class="profile-stat-button" data-profile-users="following"><b>${following.length}</b><span>Following</span></button>
                  <div><b>${profileReplies.reduce((sum, post) => sum + post.comments.filter((comment) => comment.authorUid === profileUid).length, 0)}</b><span>Replies</span></div>
                  ${isOwnProfile ? `<div><b>${totalLikesReceived}</b><span>Likes received</span></div>` : ""}
                </div>
                <div class="prof-side">
                  <div class="account-hero-avatar profile-hero-avatar">${renderAvatar(profName, profPhoto)}</div>
                  ${isOwnProfile ? `<button type="button" class="btn btn-secondary btn-sm profile-edit-button" id="editProfileBtn">Edit profile</button>` : ""}
                </div>
              </div>
            </div><div class="underline-tab-bar profile-tabs" style="--profile-tab-offset:${["posts", "replies", "media", "reposts"].indexOf(state.profileTab) * 25}%" role="tablist">${["posts", "replies", "media", "reposts"].map((tab) => `<button type="button" class="profile-tab ${state.profileTab === tab ? "active" : ""}" role="tab" aria-selected="${state.profileTab === tab}" data-profile-tab="${tab}">${tab.charAt(0).toUpperCase() + tab.slice(1)}</button>`).join("")}</div>` : ""}${messageHtml || activityHtml || settingsHtml || (state.dashTab === "profile" ? `<div class="profile-tab-content">${feedBodyHtml}</div>` : feedBodyHtml)}            </div>
            ${state.dashTab === "feed" && state.feedHasMore
              ? `<div class="feed-load-more home-feed-load-more"><button type="button" class="btn btn-secondary btn-sm" data-load-more-posts ${state.feedLoadingMore ? "disabled" : ""}>${state.feedLoadingMore ? "Loading…" : "Load older posts"}</button></div>`
              : ""}
          </div>

          ${state.dashTab === "feed" ? `
            <aside class="dash-aside" aria-label="Feed highlights">
              <section class="dash-widget dash-saved-widget">
                <div class="dash-saved-heading">
                  <div><span class="section-kicker">Community highlights</span><h3>Most Saved &amp; Liked</h3></div>
                  <span class="dash-saved-count">${topSaved.length}</span>
                </div>
                <div class="dash-saved-list">
                  ${topSaved.length ? topSaved.map((tp) => `
                    <button type="button" class="dash-saved-post" data-jump-post="${escapeHtml(tp.id)}" aria-label="Jump to ${escapeHtml(tp.authorName)}’s post">
                      <strong>${escapeHtml(tp.authorName)}</strong>
                      <span>${escapeHtml((tp.content || "").replace(/[*_`>#~]/g, ""))}</span>
                      <small><span>${icon("heart")} ${(tp.likes || []).length}</span><span>${icon("chat")} ${(tp.comments || []).length}</span><span>${icon("bookmark")} ${(tp.saves || []).length}</span></small>
                    </button>
                  `).join("") : `<p class="dash-saved-empty">Posts will appear here as the community gets active.</p>`}
                </div>
              </section>
            </aside>` : ""}
        </div>
      </div>
      ${state.dashTab === "feed" && !activeCommunity ? `<button type="button" class="feed-compose-fab" data-compose-nav aria-label="Create a post" title="Create a post">${icon("plus")}</button>` : ""}
      ${state.dashTab === "feed" && activeCommunity?.members.includes(user.uid) && !activeCommunity.demoPreview ? `<button type="button" class="community-compose-fab" data-compose-community aria-label="Start a thread" title="Start a thread">${icon("addBox")}</button>` : ""}
      ${profileEditorHtml}
    `;

    if (communityComposeResizeHandler) {
      window.removeEventListener("resize", communityComposeResizeHandler);
      communityComposeResizeHandler = null;
    }
    const communityComposeFab = container.querySelector(".community-compose-fab");
    const communityFeedColumn = container.querySelector(
      ".dash-center-shell-home-feed"
    );
    if (communityComposeFab && communityFeedColumn) {
      communityComposeResizeHandler = () => {
        if (!communityComposeFab.isConnected || !communityFeedColumn.isConnected) return;
        const bounds = communityFeedColumn.getBoundingClientRect();
        const rtl = window.getComputedStyle(communityFeedColumn).direction === "rtl";
        const inlineEnd = rtl
          ? bounds.left + 16
          : window.innerWidth - bounds.right + 16;
        communityComposeFab.style.setProperty(
          "--community-compose-inline-end",
          `${Math.max(16, inlineEnd)}px`
        );
      };
      window.addEventListener("resize", communityComposeResizeHandler);
      communityComposeResizeHandler();
    }

    const renderedMessageList = document.getElementById("messageThreadList");
    if (renderedMessageList) {
      requestAnimationFrame(() => {
        if (!renderedMessageList.isConnected) return;
        renderedMessageList.scrollTop =
          forceMessageScrollToBottom || previousMessageWasAtBottom
            ? renderedMessageList.scrollHeight
            : previousMessageScrollTop;
      });
    }

    // Wire Dashboard events cleanly
    container.querySelectorAll("[data-com]").forEach((btn) => btn.addEventListener("click", () => communityAction(btn.dataset.com, btn.dataset.id)));
    container.querySelectorAll("[data-com-field]").forEach((el) => el.addEventListener("input", () => { state[el.dataset.comField] = el.value; }));
    container.querySelectorAll("[data-like-comment]").forEach((btn) => btn.addEventListener("click", async () => {
      try {
        await window.CHATLEDGER_FIRESTORE.toggleCommentLike(
          btn.dataset.post,
          btn.dataset.likeComment,
          user.uid,
          postCommunityId(btn.dataset.post, btn)
        );
      }
      catch (err) { showToast("Could not like reply: " + (err.code || "error")); }
    }));
    container.querySelectorAll("[data-fmt]").forEach((btn) => btn.addEventListener("mousedown", (e) => e.preventDefault()));

    container.querySelectorAll("[data-open-profile]").forEach((el) => el.addEventListener("click", () => openProfile(el.dataset.openProfile)));
    container.querySelectorAll("[data-post-follow]").forEach((el) => el.addEventListener("click", () => {
      const isFollowing = el.dataset.following === "true";
      const isRequested = el.dataset.followRequested === "true";
      toggleFollow(el.dataset.postFollow, isFollowing || isRequested);
    }));
    container.querySelectorAll("[data-about-profile]").forEach((el) => el.addEventListener("click", () => openAboutProfile(el.dataset.aboutProfile)));
    container.querySelectorAll("[data-profile-controls]").forEach((el) => el.addEventListener("click", () => openProfileControls(el.dataset.profileControls)));
    container.querySelectorAll("[data-manage-profile-list]").forEach((el) => el.addEventListener("click", () => {
      const field = el.dataset.manageProfileList;
      const titles = {
        mutedUids: "Muted users",
        restrictedUids: "Restricted users",
        blockedUids: "Blocked users",
        mutedCommunityIds: "Muted communities"
      };
      openProfileListManager(field, titles[field] || "Profile controls");
    }));
    container.querySelectorAll("[data-message-user]").forEach((el) => el.addEventListener("click", () => openDirectConversation(el.dataset.messageUser)));
    container.querySelectorAll("[data-open-conversation]").forEach((el) => el.addEventListener("click", () => selectConversation(el.dataset.openConversation)));
    container.querySelectorAll("[data-message-inbox-back]").forEach((el) => el.addEventListener("click", showMessageInbox));
    container.querySelectorAll("[data-message-filter]").forEach((el) => el.addEventListener("click", () => {
      state.messageFilter = el.dataset.messageFilter;
      renderDashboard();
    }));
    const inboxSearchInput = document.getElementById("messageSearchInput");
    if (inboxSearchInput) inboxSearchInput.addEventListener("input", (event) => {
      state.messageQuery = event.currentTarget.value;
      const caret = inboxSearchInput.selectionStart;
      renderDashboard();
      const next = document.getElementById("messageSearchInput");
      if (next) {
        next.focus();
        next.setSelectionRange(caret, caret);
      }
    });
    container.querySelectorAll("[data-new-message]").forEach((el) => el.addEventListener("click", () => {
      state.showNewMessage = true;
      state.newMessageQuery = "";
      state.newMessageMode = "direct";
      state.selectedNewMessageUids = [];
      state.newGroupName = "";
      renderDashboard();
      document.getElementById("newMessageSearch")?.focus();
    }));
    container.querySelectorAll("[data-new-message-mode]").forEach((el) =>
      el.addEventListener("click", () => {
        state.newMessageMode = el.dataset.newMessageMode;
        renderDashboard();
        document.getElementById("newMessageSearch")?.focus();
      })
    );
    container.querySelectorAll("[data-close-new-message]").forEach((el) => el.addEventListener("click", () => {
      state.showNewMessage = false;
      renderDashboard();
    }));
    const newMessageOverlay = document.getElementById("newMessageOverlay");
    if (newMessageOverlay) newMessageOverlay.addEventListener("click", (event) => {
      if (event.target === newMessageOverlay) {
        state.showNewMessage = false;
        renderDashboard();
      }
    });
    const newMessageSearch = document.getElementById("newMessageSearch");
    if (newMessageSearch) newMessageSearch.addEventListener("input", (event) => {
      state.newMessageQuery = event.target.value;
      const caret = event.target.selectionStart;
      renderDashboard();
      const next = document.getElementById("newMessageSearch");
      if (next) {
        next.focus();
        next.setSelectionRange(caret, caret);
      }
    });
    const newGroupName = document.getElementById("newGroupName");
    if (newGroupName) newGroupName.addEventListener("input", (event) => {
      state.newGroupName = event.target.value;
      const caret = newGroupName.selectionStart;
      renderDashboard();
      const next = document.getElementById("newGroupName");
      if (next) {
        next.focus();
        next.setSelectionRange(caret, caret);
      }
    });
    container.querySelectorAll("[data-toggle-group-member]").forEach((button) =>
      button.addEventListener("click", () => {
        const uid = button.dataset.toggleGroupMember;
        const selected = new Set(state.selectedNewMessageUids);
        if (selected.has(uid)) {
          selected.delete(uid);
        } else if (selected.size >= 19) {
          showToast("A group can include up to 19 other people.");
          return;
        } else {
          selected.add(uid);
        }
        state.selectedNewMessageUids = [...selected];
        renderDashboard();
        document.getElementById("newMessageSearch")?.focus();
      })
    );
    container.querySelectorAll("[data-create-group]").forEach((button) =>
      button.addEventListener("click", createGroupConversation)
    );
    container.querySelectorAll("[data-start-message]").forEach((el) => el.addEventListener("click", () => openDirectConversation(el.dataset.startMessage)));
    const messageInput = document.getElementById("messageComposerInput");
    if (messageInput) messageInput.addEventListener("input", () => {
      state.messageDraft = messageInput.value;
    });
    const messageForm = document.getElementById("messageComposerForm");
    if (messageForm) messageForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const text = state.messageDraft.trim();
      const conversationId = state.activeConversationId;
      if (!text || !conversationId || state.sendingMessage) return;
      state.sendingMessage = true;
      const sendButton = messageForm.querySelector('button[type="submit"]');
      if (sendButton) sendButton.disabled = true;
      try {
        await window.CHATLEDGER_FIRESTORE.sendDirectMessage(
          conversationId,
          {
            uid: user.uid,
            displayName: user.displayName || "Member",
            photoURL: user.photoURL || ""
          },
          text
        );
        if (state.activeConversationId === conversationId &&
            state.messageDraft.trim() === text) state.messageDraft = "";
        state.messageThreadScrollToBottom = true;
      } catch (err) {
        console.error("[ChatLedger] Could not send message:", err);
        showToast("Could not send message: " + ((err && (err.code || err.message)) || "error"));
      } finally {
        state.sendingMessage = false;
        if (state.activeView === "dashboard") renderDashboard();
      }
    });
    container.querySelectorAll("[data-message-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        state.editingMessageId = button.dataset.messageEdit;
        state.editingMessageText = button.dataset.messageText || "";
        renderDashboard();
      });
    });
    container.querySelectorAll("[data-message-edit-cancel]").forEach((button) => {
      button.addEventListener("click", () => {
        state.editingMessageId = null;
        state.editingMessageText = "";
        renderDashboard();
      });
    });
    container.querySelectorAll("[data-message-edit-input]").forEach((input) => {
      input.addEventListener("input", () => {
        state.editingMessageText = input.value;
      });
    });
    container.querySelectorAll("[data-message-edit-save]").forEach((button) => {
      button.addEventListener("click", async () => {
        const text = state.editingMessageText.trim();
        if (!text || state.editingMessageId !== button.dataset.messageEditSave) return;
        try {
          await window.CHATLEDGER_FIRESTORE.updateDirectMessage(
            state.activeConversationId,
            button.dataset.messageEditSave,
            user.uid,
            text
          );
          state.editingMessageId = null;
          state.editingMessageText = "";
          state.messageThreadScrollToBottom = true;
          renderDashboard();
          showToast("Message updated.");
        } catch (err) {
          showToast("Could not edit message: " + ((err && (err.code || err.message)) || "error"));
        }
      });
    });
    container.querySelectorAll("[data-members]").forEach((el) => el.addEventListener("click", () => openMembers(el.dataset.members)));
    container.querySelectorAll("[data-community-settings]").forEach((el) => el.addEventListener("click", () => openCommunitySettings(el.dataset.communitySettings)));
    container.querySelectorAll("[data-mute-community]").forEach((el) => el.addEventListener("click", () => {
      const id = el.dataset.muteCommunity;
      setProfileList("mutedCommunityIds", id, !mutedCommunityIds.includes(id));
    }));
    container.querySelectorAll(".community-overflow-menu").forEach((menu) =>
      menu.addEventListener("click", (event) => {
        if (event.target.closest("button")) menu.open = false;
      })
    );
    container.querySelectorAll("[data-follow]").forEach((el) => el.addEventListener("click", () => toggleFollow(el.dataset.follow, iFollow || state.followRequested)));
    container.querySelectorAll("[data-profile-users]").forEach((el) => el.addEventListener("click", () => openProfileUsers(el.dataset.profileUsers)));
    container.querySelectorAll("[data-follow-suggest]").forEach((el) =>
      el.addEventListener("click", () => toggleFollow(el.dataset.followSuggest, false))
    );
    container.querySelectorAll("[data-activity-tab]").forEach((el) => el.addEventListener("click", () => {
      if (state.activityTab === el.dataset.activityTab) return;
      state.activityTab = el.dataset.activityTab;
      if (["requests", "notifications", "mentions", "following", "reposts"].includes(state.activityTab)) {
        markActivityNotificationsRead(state.activityTab);
      }
      if (state.activityTab === "requests") markFollowRequestsRead();
      renderDashboard();
    }));
    container.querySelectorAll("[data-approve-request]").forEach((el) =>
      el.addEventListener("click", () =>
        respondToFollowRequest(el.dataset.approveRequest, "accept", el)
      )
    );
    container.querySelectorAll("[data-reject-request]").forEach((el) =>
      el.addEventListener("click", () =>
        respondToFollowRequest(el.dataset.rejectRequest, "reject", el)
      )
    );
    container.querySelectorAll("[data-notification-actor]").forEach((el) => el.addEventListener("click", () => {
      const id = el.dataset.notificationId;
      if (id) window.CHATLEDGER_FIRESTORE.markNotificationRead(user.uid, id).catch((err) => console.error("[ChatLedger] Could not mark notification read:", err));
      openProfile(el.dataset.notificationActor);
    }));
    container.querySelectorAll("[data-settings-action]").forEach((el) => el.addEventListener("click", () => {
      const action = el.dataset.settingsAction;
      if (action === "following") {
        state.dashTab = "activity";
        state.activityTab = "following";
      } else {
        state.dashTab = action;
      }
      syncPostSubscriptions();
      renderDashboard();
    }));
    const privateToggle = container.querySelector("[data-private-toggle]");
    if (privateToggle) privateToggle.addEventListener("change", async () => {
      try {
        await window.CHATLEDGER_FIRESTORE.setPrivateAccount(user.uid, privateToggle.checked);
      } catch (err) {
        showToast("Could not update privacy settings: " + ((err && err.code) || "error"));
      }
    });
    const themeToggle = container.querySelector("[data-theme-toggle]");
    if (themeToggle) themeToggle.addEventListener("change", () => {
      const next = themeToggle.checked ? "dark" : "light";
      applyTheme(next);
      try { localStorage.setItem("chatledger-theme", next); } catch (err) { console.warn("[ChatLedger] Could not save theme preference:", err); }
      renderDashboard();
    });
    const webPushToggle = document.getElementById("webPushToggle");
    if (webPushToggle) webPushToggle.addEventListener("change", async () => {
      webPushToggle.disabled = true;
      try {
        if (webPushToggle.checked) {
          await window.CHATLEDGER_FIRESTORE.enablePush(user.uid);
        } else {
          await window.CHATLEDGER_FIRESTORE.disablePush(user.uid);
        }
        state.webPushEnabled = webPushToggle.checked;
        state.webPushStatusLoaded = true;
        showToast(state.webPushEnabled
          ? "Push notifications enabled for this browser."
          : "Push notifications turned off for this browser.");
        renderDashboard();
      } catch (err) {
        webPushToggle.checked = state.webPushEnabled;
        showToast("Could not update push notifications: " + ((err && (err.code || err.message)) || "error"));
      } finally {
        if (webPushToggle.isConnected) webPushToggle.disabled = false;
      }
    });
    container.querySelectorAll("[data-notification-pref]").forEach((el) => el.addEventListener("change", async () => {
      try {
        await window.CHATLEDGER_FIRESTORE.setNotificationPreference(user.uid, el.dataset.notificationPref, el.checked);
      } catch (err) {
        showToast("Could not update notification preferences: " + ((err && err.code) || "error"));
      }
    }));
    const statusInput = document.getElementById("profileStatusInput");
    const statusPreview = document.getElementById("profileStatusPreview");
    if (statusInput && statusPreview) {
      statusInput.addEventListener("input", () => {
        statusPreview.textContent = statusInput.value.trim() || "Your status will appear here";
      });
    }
    const statusButton = document.getElementById("saveProfileStatus");
    if (statusButton && statusInput) statusButton.addEventListener("click", async () => {
      statusButton.disabled = true;
      statusButton.textContent = "Saving…";
      try {
        await window.CHATLEDGER_FIRESTORE.setProfileStatus(
          user.uid,
          statusInput.value.trim()
        );
        showToast("Profile status updated.");
      } catch (err) {
        showToast("Could not save your status: " + ((err && err.code) || "error"));
      } finally {
        statusButton.disabled = false;
        statusButton.textContent = "Save status";
      }
    });
    const profileTabBar = container.querySelector(".profile-tabs");
    const profileTabContent = container.querySelector(".profile-tab-content");
    const profileTabNames = ["posts", "replies", "media", "reposts"];
    container.querySelectorAll("[data-profile-tab]").forEach((el) => el.addEventListener("click", () => {
      state.profileTab = el.dataset.profileTab;
      renderDashboard();
      requestAnimationFrame(() => container.querySelector(".profile-tab-content")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }));
    if (profileTabBar && profileTabContent) {
      let startX = 0;
      let startY = 0;
      let startTime = 0;
      let startIndex = 0;
      let activePointerId = null;
      let horizontalSwipe = false;
      const clearProfileSwipe = () => {
        horizontalSwipe = false;
        activePointerId = null;
        profileTabContent.classList.remove("is-swiping");
        profileTabBar.classList.remove("is-swiping");
        profileTabBar.style.removeProperty("--profile-swipe-offset");
      };
      profileTabContent.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0) ||
            (event.target instanceof Element && event.target.closest("button,a,input,textarea,select,[contenteditable='true']"))) return;
        activePointerId = event.pointerId;
        startX = event.clientX;
        startY = event.clientY;
        startTime = Date.now();
        startIndex = Math.max(0, profileTabNames.indexOf(state.profileTab));
        horizontalSwipe = false;
        profileTabContent.setPointerCapture(event.pointerId);
      });
      profileTabContent.addEventListener("pointermove", (event) => {
        if (event.pointerId !== activePointerId) return;
        const deltaX = event.clientX - startX;
        const deltaY = event.clientY - startY;
        if (Math.abs(deltaX) < 8 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
        horizontalSwipe = true;
        profileTabContent.classList.add("is-swiping");
        profileTabBar.classList.add("is-swiping");
        const direction = getComputedStyle(profileTabBar).direction === "rtl" ? 1 : -1;
        const progress = Math.max(
          -startIndex,
          Math.min(profileTabNames.length - 1 - startIndex, direction * deltaX / profileTabContent.clientWidth)
        );
        profileTabBar.style.setProperty("--profile-swipe-offset", `${progress * 25}%`);
      });
      profileTabContent.addEventListener("pointerup", (event) => {
        if (event.pointerId !== activePointerId) return;
        const deltaX = event.clientX - startX;
        const direction = getComputedStyle(profileTabBar).direction === "rtl" ? 1 : -1;
        const elapsed = Math.max(1, Date.now() - startTime);
        const progress = direction * deltaX / profileTabContent.clientWidth;
        const fastSwipe = Math.abs(deltaX) / elapsed > 0.45;
        if (horizontalSwipe && (Math.abs(progress) >= 0.2 || fastSwipe)) {
          const delta = Math.sign(progress);
          const targetIndex = Math.max(0, Math.min(profileTabNames.length - 1, startIndex + delta));
          if (targetIndex !== startIndex) {
            state.profileTab = profileTabNames[targetIndex];
            renderDashboard();
            requestAnimationFrame(() => container.querySelector(".profile-tab-content")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
            return;
          }
        }
        clearProfileSwipe();
      });
      profileTabContent.addEventListener("pointercancel", clearProfileSwipe);
    }
    container.querySelectorAll("[data-search-mode]").forEach((el) => el.addEventListener("click", () => {
      state.searchMode = el.dataset.searchMode;
      renderDashboard();
      const input = document.getElementById("dashSearchInput");
      if (input) input.focus();
    }));
    container.querySelectorAll("[data-feed-mode]").forEach((el) => el.addEventListener("click", () => {
      state.feedMode = el.dataset.feedMode;
      renderDashboard();
    }));
    container.querySelectorAll("[data-story-compose]").forEach((el) => el.addEventListener("click", openStoryComposer));
    container.querySelectorAll("[data-story-user]").forEach((el) => el.addEventListener("click", () => openStory(el.dataset.storyUser)));
    container.querySelectorAll("[data-post-tag]").forEach((el) => el.addEventListener("click", (event) => {
      event.preventDefault();
      if (state.community) openCommunity(null);
      state.dashTab = "feed";
      state.dashSearch = el.dataset.postTag.toLowerCase();
      state.searchMode = "posts";
      renderDashboard();
    }));
    container.querySelectorAll("[data-post-mention]").forEach((el) => el.addEventListener("click", (event) => {
      event.preventDefault();
      const handle = el.dataset.postMention.toLowerCase();
      const person = state.people.find((item) => (item.username || "").toLowerCase() === handle);
      if (person) openProfile(person.uid);
      else showToast(`No profile found for @${handle}.`);
    }));
    const editProfileBtn = document.getElementById("editProfileBtn");
    if (editProfileBtn) editProfileBtn.addEventListener("click", () => {
      state.showProfileEditor = true;
      renderDashboard();
    });
    const closeProfileEdit = document.getElementById("closeProfileEdit");
    if (closeProfileEdit) closeProfileEdit.addEventListener("click", () => {
      state.showProfileEditor = false;
      renderDashboard();
    });
    const profileOverlay = document.getElementById("profileEditOverlay");
    if (profileOverlay) profileOverlay.addEventListener("click", (event) => {
      if (event.target === profileOverlay) {
        state.showProfileEditor = false;
        renderDashboard();
      }
    });
    let profilePhotoFile = null;
    let profileCoverFile = null;
    const profilePhotoInput = document.getElementById("profilePhotoInput");
    const profileCoverInput = document.getElementById("profileCoverInput");
    const profilePhotoName = document.getElementById("profilePhotoName");
    if (profilePhotoInput) profilePhotoInput.addEventListener("change", () => {
      profilePhotoFile = profilePhotoInput.files && profilePhotoInput.files[0] || null;
      if (profilePhotoName) profilePhotoName.textContent = profilePhotoFile ? `Photo selected: ${profilePhotoFile.name}` : "";
    });
    if (profileCoverInput) profileCoverInput.addEventListener("change", () => {
      profileCoverFile = profileCoverInput.files && profileCoverInput.files[0] || null;
      if (profilePhotoName && profileCoverFile) profilePhotoName.textContent = `${profilePhotoName.textContent}${profilePhotoName.textContent ? " · " : ""}Cover selected: ${profileCoverFile.name}`;
    });
    const profileEditForm = document.getElementById("profileEditForm");
    if (profileEditForm) profileEditForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const username = document.getElementById("profileUsernameInput").value.trim().replace(/^@/, "").toLowerCase();
      const displayName = document.getElementById("profileNameInput").value.trim();
      const websiteInput = document.getElementById("profileWebsiteInput").value.trim();
      const website = websiteInput && !/^https?:\/\//i.test(websiteInput) ? `https://${websiteInput}` : websiteInput;
      if (!displayName) return showToast("Enter a display name.");
      if (username && !/^[a-z0-9._]{3,24}$/.test(username)) return showToast("Username must be 3–24 letters, numbers, dots, or underscores.");
      for (const file of [profilePhotoFile, profileCoverFile]) {
        if (file && file.size > 15 * 1024 * 1024) return showToast("Profile photos must be 15 MB or smaller.");
      }
      const saveButton = document.getElementById("saveProfileBtn");
      saveButton.disabled = true;
      saveButton.textContent = "Saving…";
      try {
        const bridge = window.CHATLEDGER_FIRESTORE;
        if (!bridge || state.postsMode !== "firestore") throw new Error("Connect to Firebase before saving profile changes.");
        if (username && username !== (state.users[user.uid] || {}).username &&
            !await bridge.isUsernameAvailable(username, user.uid)) {
          throw new Error("That username is already taken.");
        }
        let photoURL = (state.users[user.uid] || {}).photoURL || user.photoURL || "";
        let coverPhotoURL = (state.users[user.uid] || {}).coverPhotoURL || "";
        if (profilePhotoFile) photoURL = (await bridge.uploadMedia(user.uid, "profile-avatar", profilePhotoFile, "image")).url;
        if (profileCoverFile) coverPhotoURL = (await bridge.uploadMedia(user.uid, "profile-cover", profileCoverFile, "image")).url;
        const profile = {
          displayName,
          photoURL,
          username,
          bio: document.getElementById("profileBioInput").value.trim(),
          website,
          location: document.getElementById("profileLocationInput").value.trim(),
          coverPhotoURL
        };
        await bridge.saveProfile(user.uid, profile);
        if (firebase.auth().currentUser) await firebase.auth().currentUser.updateProfile({ displayName, photoURL });
        state.users[user.uid] = { ...(state.users[user.uid] || {}), ...profile };
        state.showProfileEditor = false;
        renderDashboard();
        showToast("Profile updated.");
      } catch (err) {
        showToast("Could not save your profile: " + ((err && (err.code || err.message)) || "error"));
        saveButton.disabled = false;
        saveButton.textContent = "Save profile";
      }
    });
    container.querySelectorAll("[data-edit-post]").forEach((el) => el.addEventListener("click", () => {
      const communityId = postCommunityId(el.dataset.editPost, el);
      const p = state.posts.find((x) => x.id === el.dataset.editPost && (x.communityId || null) === communityId);
      if (p) { state.editing = { id: p.id, text: p.content, communityId }; renderDashboard(); }
    }));
    const editBox = document.getElementById("editBox");
    if (editBox) { editBox.addEventListener("input", () => { state.editing.text = editBox.value; }); }
    container.querySelectorAll("[data-edit-cancel]").forEach((el) => el.addEventListener("click", () => { state.editing = null; renderDashboard(); }));
    container.querySelectorAll("[data-edit-save]").forEach((el) => el.addEventListener("click", () => {
      saveEdit(el.dataset.editSave, postCommunityId(el.dataset.editSave, el));
    }));
    container.querySelectorAll("[data-dash-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.community) openCommunity(null);
        state.composerOpen = false;
        state.profileUid = null;
        state.editing = null;
        state.dashTab = btn.dataset.dashTab;
        if (btn.hasAttribute("data-dashboard-search")) state.searchMode = "posts";
        if (state.dashTab === "feed") {
          setFeedChromeHidden(false);
          previousDashboardScrollY = window.scrollY;
        }
        if (state.dashTab === "activity") {
          markActivityNotificationsRead(state.activityTab);
          if (state.activityTab === "requests") markFollowRequestsRead();
        }
        if (state.dashTab !== "messages") {
          state.activeConversationId = null;
          if (conversationMessagesUnsubscribe) conversationMessagesUnsubscribe();
          conversationMessagesUnsubscribe = null;
        }
        syncPostSubscriptions();
        renderDashboard();
        if (btn.hasAttribute("data-dashboard-search")) {
          window.setTimeout(() => document.getElementById("dashSearchInput")?.focus(), 0);
        }
      });
    });
    container.querySelectorAll("[data-community-back]").forEach((button) => {
      button.addEventListener("click", () => {
        openCommunity(null);
        state.dashTab = "communities";
        renderDashboard();
      });
    });
    container.querySelectorAll("[data-compose-community]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!state.community?.members.includes(user.uid)) return;
        state.dashTab = "feed";
        state.composerOpen = true;
        setFeedChromeHidden(false);
        renderDashboard();
        window.setTimeout(() => document.getElementById("postComposerInput")?.focus(), 0);
      });
    });
    container.querySelectorAll("[data-load-more-posts]").forEach((btn) => btn.addEventListener("click", () => {
      loadOlderPosts();
    }));
    container.querySelectorAll("[data-compose-nav]").forEach((btn) => btn.addEventListener("click", () => {
      state.dashTab = "feed";
      state.composerOpen = true;
      setFeedChromeHidden(false);
      syncPostSubscriptions();
      renderDashboard();
      window.setTimeout(() => document.getElementById("postComposerInput")?.focus(), 0);
    }));
    const composerOverlay = container.querySelector("[data-composer-overlay]");
    if (composerOverlay) {
      composerOverlay.addEventListener("click", (event) => {
        if (event.target === composerOverlay || event.target.closest("[data-close-composer]")) {
          state.composerOpen = false;
          renderDashboard();
        }
      });
    }

    const sideOutBtn = document.getElementById("dashSidebarSignOutBtn");
    if (sideOutBtn) sideOutBtn.addEventListener("click", handleSignOut);

    const searchIn = document.getElementById("dashSearchInput");
    if (searchIn) {
      searchIn.addEventListener("input", (e) => {
        state.dashSearch = e.target.value;
        const caret = e.target.selectionStart;
        renderDashboard();
        const nextSearch = document.getElementById("dashSearchInput");
        if (nextSearch) {
          nextSearch.focus();
          nextSearch.setSelectionRange(caret, caret);
        }
      });
    }

    const messageSearchInput = document.getElementById("messageSearchInput");
    if (messageSearchInput && wasMessageSearch) {
      messageSearchInput.focus();
      const caret = Math.min(messageSearchCaret || 0, messageSearchInput.value.length);
      messageSearchInput.setSelectionRange(caret, caret);
    }
    const messageComposerInput = document.getElementById("messageComposerInput");
    if (messageComposerInput && wasMessageTyping) {
      messageComposerInput.focus();
      const caret = Math.min(messageCaret || 0, messageComposerInput.value.length);
      messageComposerInput.setSelectionRange(caret, caret);
    }
    if (newMessageSearch && wasNewMessageSearch) {
      newMessageSearch.focus();
      const caret = Math.min(newMessageCaret || 0, newMessageSearch.value.length);
      newMessageSearch.setSelectionRange(caret, caret);
    }
    const composerIn = document.getElementById("postComposerInput");
    if (composerIn && wasTyping) { composerIn.focus(); const sel = window.getSelection(); sel.selectAllChildren(composerIn); sel.collapseToEnd(); }
    if (composerIn) {
      composerIn.addEventListener("beforeinput", (e) => {
        if (!state.composerCodeMode) return;
        if (e.inputType !== "insertText") return;
        const text = e.data;
        if (text == null) return;
        e.preventDefault();
        insertComposerCodeText(composerIn, text);
      });
      composerIn.addEventListener("paste", (e) => {
        if (!state.composerCodeMode) return;
        const text = e.clipboardData && e.clipboardData.getData("text/plain");
        if (text == null) return;
        e.preventDefault();
        insertComposerCodeText(composerIn, text);
      });
      composerIn.addEventListener("input", (e) => {
        state.composerText = toMarkdown(e.currentTarget);
        updateComposerCount();
        updateMentionSuggestions(composerIn);
      });
      composerIn.addEventListener("click", () => updateMentionSuggestions(composerIn));
      composerIn.addEventListener("keyup", (event) => {
        if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) {
          updateMentionSuggestions(composerIn);
        }
      });
      composerIn.addEventListener("blur", () => {
        window.setTimeout(() => {
          if (document.activeElement !== composerIn) {
            const panel = document.getElementById("composerMentionSuggestions");
            if (panel) panel.hidden = true;
          }
        }, 0);
      });
      composerIn.addEventListener("keydown", (e) => {
        const mentionPanel = document.getElementById("composerMentionSuggestions");
        if (mentionPanel && !mentionPanel.hidden) {
          const mentionable = activeMentionProfiles
            .map((person, index) => ({ person, index }))
            .filter(({ person }) => /^[a-z0-9._]{3,24}$/.test((person.username || "").toLowerCase()));
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && mentionable.length) {
            e.preventDefault();
            const currentPosition = mentionable.findIndex(({ index }) => index === activeMentionIndex);
            const nextPosition = e.key === "ArrowDown"
              ? (currentPosition + 1 + mentionable.length) % mentionable.length
              : (currentPosition - 1 + mentionable.length) % mentionable.length;
            setMentionSelection(mentionable[nextPosition].index);
            return;
          }
          if (e.key === "Enter" && !e.shiftKey && activeMentionIndex >= 0) {
            e.preventDefault();
            insertMentionSuggestion(composerIn, activeMentionIndex);
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            mentionPanel.hidden = true;
            return;
          }
        }
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          publishCommunityPost();
        }
      });
    }

    const writeTab = document.getElementById("composerModeWrite");
    const prevTab = document.getElementById("composerModePreview");
    if (writeTab) writeTab.addEventListener("click", () => { state.composerPreview = false; state.composerCodeMode = false; renderDashboard(); });
    if (prevTab) prevTab.addEventListener("click", () => { state.composerPreview = true; state.composerCodeMode = false; state.emojiOpen = false; renderDashboard(); });

    container.querySelectorAll("[data-fmt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.composerPreview) {
          state.composerPreview = false;
          renderDashboard();
        }
        applyComposerFormat(btn.dataset.fmt);
      });
    });

    const emojiBtn = document.getElementById("toggleEmojiBtn");
    if (emojiBtn) {
      emojiBtn.addEventListener("click", () => {
        state.emojiOpen = !state.emojiOpen;
        const pop = document.getElementById("emojiPopover");
        if (pop) pop.classList.toggle("open", state.emojiOpen);
        emojiBtn.classList.toggle("active", state.emojiOpen);
      });
    }

    container.querySelectorAll("[data-emoji-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.emojiCat = btn.dataset.emojiCat;
        renderDashboard();
      });
    });

    container.querySelectorAll("[data-pick-emoji]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.composerPreview) {
          state.composerPreview = false;
          renderDashboard();
        }
        insertComposerEmoji(btn.dataset.pickEmoji);
      });
    });

    const pubBtn = document.getElementById("publishPostBtn");
    if (pubBtn) pubBtn.addEventListener("click", publishCommunityPost);
    const mediaInput = document.getElementById("composerMediaInput");
    const cameraInput = document.getElementById("composerCameraInput");
    const gifInput = document.getElementById("composerGifInput");
    const stickerInput = document.getElementById("composerStickerInput");
    const collectMedia = (input, forcedType) => {
      if (!input) return;
      input.addEventListener("change", () => {
        const files = Array.from(input.files || []);
        input.value = "";
        const accepted = [];
        for (const file of files) {
          const video = file.type.startsWith("video/");
          const limit = video ? 50 * 1024 * 1024 : 15 * 1024 * 1024;
          if (file.size > limit) {
            showToast(video ? "Videos must be 50 MB or smaller." : "Images must be 15 MB or smaller.");
            continue;
          }
          if (!video && !file.type.startsWith("image/")) {
            showToast("Choose an image or video file.");
            continue;
          }
          if (forcedType === "gif" && file.type !== "image/gif" && !file.name.toLowerCase().endsWith(".gif")) {
            showToast("Choose a GIF file to attach.");
            continue;
          }
          accepted.push({
            file,
            type: forcedType || (video ? "video" : file.type === "image/gif" ? "gif" : "image"),
            previewUrl: URL.createObjectURL(file)
          });
        }
        if (state.composerMedia.length + accepted.length > 10) {
          accepted.forEach((item) => URL.revokeObjectURL(item.previewUrl));
          showToast("A thread can include up to 10 attachments.");
          return;
        }
        state.composerMedia.push(...accepted);
        renderDashboard();
      });
    };
    collectMedia(mediaInput);
    collectMedia(cameraInput);
    collectMedia(gifInput, "gif");
    collectMedia(stickerInput, "sticker");
    const attachMediaBtn = document.getElementById("attachMediaBtn");
    if (attachMediaBtn) attachMediaBtn.addEventListener("click", () => mediaInput && mediaInput.click());
    const takePhotoBtn = document.getElementById("takePhotoBtn");
    if (takePhotoBtn) takePhotoBtn.addEventListener("click", () => cameraInput && cameraInput.click());
    const attachGifBtn = document.getElementById("attachGifBtn");
    if (attachGifBtn) attachGifBtn.addEventListener("click", () => gifInput && gifInput.click());
    const attachStickerBtn = document.getElementById("attachStickerBtn");
    if (attachStickerBtn) attachStickerBtn.addEventListener("click", () => stickerInput && stickerInput.click());
    container.querySelectorAll("[data-remove-media]").forEach((button) => {
      button.addEventListener("click", () => {
        const [item] = state.composerMedia.splice(Number(button.dataset.removeMedia), 1);
        if (item) URL.revokeObjectURL(item.previewUrl);
        renderDashboard();
      });
    });
    const pollBtn = document.getElementById("togglePollBtn");
    if (pollBtn) pollBtn.addEventListener("click", () => {
      state.composerPoll = !state.composerPoll;
      renderDashboard();
    });
    const pollQuestionInput = document.getElementById("composerPollQuestion");
    if (pollQuestionInput) pollQuestionInput.addEventListener("input", () => {
      state.composerPollQuestion = pollQuestionInput.value;
    });
    container.querySelectorAll("[data-poll-option]").forEach((input) => {
      input.addEventListener("input", () => {
        state.composerPollOptions[Number(input.dataset.pollOption)] = input.value;
      });
    });
    const addPollOptionBtn = document.getElementById("addPollOptionBtn");
    if (addPollOptionBtn) addPollOptionBtn.addEventListener("click", () => {
      if (state.composerPollOptions.length >= 4) return showToast("A poll can have up to four options.");
      state.composerPollOptions.push("");
      renderDashboard();
    });

    container.querySelectorAll("[data-like-post]").forEach((btn) => {
      btn.addEventListener("click", () => togglePostReaction(
        btn.dataset.likePost,
        "likes",
        postCommunityId(btn.dataset.likePost, btn)
      ));
    });
    container.querySelectorAll("[data-save-post]").forEach((btn) => {
      btn.addEventListener("click", () => togglePostReaction(
        btn.dataset.savePost,
        "saves",
        postCommunityId(btn.dataset.savePost, btn)
      ));
    });
    container.querySelectorAll("[data-repost-post]").forEach((btn) => {
      btn.addEventListener("click", () => togglePostReaction(
        btn.dataset.repostPost,
        "reposts",
        postCommunityId(btn.dataset.repostPost, btn)
      ));
    });
    container.querySelectorAll("[data-share-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const post = state.posts.find((item) => item.id === btn.dataset.sharePost);
        if (!post) return;
        const url = `${window.location.origin}${window.location.pathname}#dashboard`;
        try {
          if (navigator.share) await navigator.share({ title: "ChatLedger post", text: post.content || "Check out this post", url });
          else {
            await navigator.clipboard.writeText(`${post.content || "Check out this post"}\n${url}`);
            showToast("Post link copied.");
          }
        } catch (err) {
          if (err.name !== "AbortError") showToast("Could not share this post.");
        }
      });
    });
    container.querySelectorAll("[data-vote-poll]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await window.CHATLEDGER_FIRESTORE.votePoll(
            button.dataset.votePoll,
            button.dataset.pollOption,
            user.uid,
            postCommunityId(button.dataset.votePoll, button)
          );
        } catch (err) {
          showToast("Could not submit your vote: " + ((err && (err.code || err.message)) || "error"));
        }
      });
    });
    container.querySelectorAll("[data-toggle-comments]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.dataset.toggleComments;
        state.openComments[pid] = !state.openComments[pid];
        renderDashboard();
      });
    });
    container.querySelectorAll("[data-delete-post]").forEach((btn) => {
      btn.addEventListener("click", () => deleteOwnPost(
        btn.dataset.deletePost,
        postCommunityId(btn.dataset.deletePost, btn)
      ));
    });
    container.querySelectorAll("[data-archive-post]").forEach((btn) => btn.addEventListener("click", async () => {
      const post = state.posts.find((item) =>
        item.id === btn.dataset.archivePost &&
        (item.communityId || null) === postCommunityId(btn.dataset.archivePost, btn)
      );
      if (!post) return;
      const archived = (post.archivedBy || []).includes(user.uid);
      try {
        await window.CHATLEDGER_FIRESTORE.toggleArchive(
          post.id,
          user.uid,
          !archived,
          post.communityId || null
        );
        post.archivedBy = archived
          ? (post.archivedBy || []).filter((uid) => uid !== user.uid)
          : [...(post.archivedBy || []), user.uid];
        renderDashboard();
        showToast(archived ? "Thread restored from archive." : "Thread archived.");
      } catch (err) {
        showToast("Could not update archive: " + ((err && err.code) || "error"));
      }
    }));
    container.querySelectorAll("[data-comment-form]").forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = form.querySelector("input");
        addPostComment(
          form.dataset.commentForm,
          input.value,
          postCommunityId(form.dataset.commentForm, form)
        );
      });
    });
    container.querySelectorAll("[data-jump-post]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dashTab = "feed";
        state.openComments[btn.dataset.jumpPost] = true;
        renderDashboard();
      });
    });

  }

  function openAccountDetailsModal() {
    const user = state.currentUser;
    if (!user) {
      renderAuthForm();
      openModal("authModal");
      return;
    }
    const providerId = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || "firebase";
    const lastLogin = user.metadata && user.metadata.lastSignInTime
      ? new Date(user.metadata.lastSignInTime).toLocaleString()
      : "Just now";
    const createdAt = user.metadata && user.metadata.creationTime
      ? new Date(user.metadata.creationTime).toLocaleDateString()
      : "Today";

    document.getElementById("accountModalBody").innerHTML = `
      <div class="account-hero-card">
        <div class="account-hero-avatar" id="modalProfileAvatar"></div>
        <div style="min-width:0;">
          <strong style="font-size:18px; display:block;">${escapeHtml(user.displayName || "ChatLedger User")}</strong>
          <span class="thread-pill" style="margin-top:6px;">
            ${user.emailVerified ? "✓ Verified Google Account" : "Authenticated Session"}
          </span>
        </div>
      </div>

      <div class="account-details-grid">
        <div class="account-detail-box">
          <span>Auth Provider</span>
          <strong>${escapeHtml(providerId === "google.com" ? "Google Sign-In" : providerId)}</strong>
        </div>
        <div class="account-detail-box">
          <span>Last Sign-In</span>
          <strong>${escapeHtml(lastLogin)}</strong>
        </div>
        <div class="account-detail-box">
          <span>Account Created</span>
          <strong>${escapeHtml(createdAt)}</strong>
        </div>
        <div class="account-detail-box">
          <span>Email Status</span>
          <strong>${user.emailVerified ? "Verified" : "Unverified"}</strong>
        </div>
      </div>

      <div class="account-menu-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="modalMyProfileBtn">${icon("user")} My profile</button>
        <button type="button" class="btn btn-secondary btn-sm" id="modalActivityBtn">${icon("heart")} Activity</button>
        <button type="button" class="btn btn-secondary btn-sm" id="modalSettingsBtn">${icon("settings")} Settings</button>
        <button type="button" class="btn btn-signout btn-sm" id="modalSignOutBtn">Sign out</button>
      </div>
    `;
    renderAvatarContent(document.getElementById("modalProfileAvatar"), user);
    document.getElementById("modalMyProfileBtn").addEventListener("click", () => {
      closeAllModals();
      state.profileUid = null;
      navigateToDashboard("profile");
    });
    document.getElementById("modalActivityBtn").addEventListener("click", () => {
      closeAllModals();
      navigateToDashboard("activity");
    });
    document.getElementById("modalSettingsBtn").addEventListener("click", () => {
      closeAllModals();
      navigateToDashboard("settings");
    });
    document.getElementById("modalSignOutBtn").addEventListener("click", handleSignOut);
    openModal("accountModal");
  }

  async function handleSignOut() {
    try {
      if (state.currentUser && state.firebaseReady && window.CHATLEDGER_FIRESTORE?.disablePush) {
        try {
          await window.CHATLEDGER_FIRESTORE.disablePush(state.currentUser.uid);
        } catch (pushError) {
          console.error("[ChatLedger] Could not unregister browser push token:", pushError);
        }
      }
      if (state.firebaseReady && typeof window.firebase !== "undefined") {
        await firebase.auth().signOut();
      }
      state.currentUser = null;
      syncAuthUI();
      closeAllModals();
      navigateToLanding();
      showToast("Signed out successfully.");
    } catch (err) {
      showToast("Sign out error: " + (err && err.message ? err.message : "Unknown error"));
    }
  }

  function formatFirebaseError(err) {
    const code = (err && err.code) || "";
    if (code === "auth/popup-closed-by-user") return "Google sign-in popup was closed before finishing.";
    if (code === "auth/unauthorized-domain") {
      return `Add "${window.location.hostname || "localhost"}" to Firebase Console -> Authentication -> Settings -> Authorized domains for project chat-ledger-21b02.`;
    }
    if (code === "auth/operation-not-allowed") {
      return "This sign-in method is disabled in Firebase Authentication for project chat-ledger-21b02. Enable the corresponding provider (Email/Password or Google) under Authentication -> Sign-in method.";
    }
    if (code === "auth/invalid-api-key") {
      return "The Firebase Web API Key is invalid for project chat-ledger-21b02. Check your Web App config.";
    }
    return (err && err.message) || "Authentication failed. Please check your Firebase configuration.";
  }

  function parseFirebaseConfigInput(rawText) {
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    if (/^AIza[0-9A-Za-z_-]{20,}$/.test(trimmed)) {
      return {
        apiKey: trimmed,
        authDomain: "chat-ledger-21b02.firebaseapp.com",
        projectId: "chat-ledger-21b02",
        storageBucket: "chat-ledger-21b02.firebasestorage.app"
      };
    }
    const grab = (key) => {
      const m = trimmed.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
      return m ? m[1] : "";
    };
    const apiKey = grab("apiKey");
    if (!apiKey) return null;
    return {
      apiKey,
      authDomain: grab("authDomain") || "chat-ledger-21b02.firebaseapp.com",
      projectId: grab("projectId") || "chat-ledger-21b02",
      storageBucket: grab("storageBucket") || "chat-ledger-21b02.firebasestorage.app",
      messagingSenderId: grab("messagingSenderId"),
      appId: grab("appId")
    };
  }

  async function handleGoogleSignIn() {
    const errBox = document.getElementById("authErrorBox");
    if (errBox) errBox.style.display = "none";

    if (!initFirebaseAuth()) {
      state.showConfigBox = true;
      renderAuthForm();
      const box = document.getElementById("authErrorBox");
      if (box) {
        box.textContent = "Paste your Firebase Web API Key (or firebaseConfig snippet) for project chat-ledger-21b02 below to enable Google Sign-In.";
        box.style.display = "block";
      }
      return;
    }

    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const cred = await firebase.auth().signInWithPopup(provider);
      state.currentUser = cred.user;
      syncAuthUI();
      subscribeCommunityPosts();
      closeAllModals();
      navigateToDashboard("feed");
      showToast(`Welcome, ${cred.user.displayName || cred.user.email}!`);
    } catch (err) {
      if (errBox) {
        errBox.textContent = formatFirebaseError(err);
        errBox.style.display = "block";
      }
    }
  }

  function closeAllModals() {
    document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.remove("open"));
  }

  function openModal(id) {
    closeAllModals();
    document.getElementById(id).classList.add("open");
  }

  function openInfoModal(html) {
    document.getElementById("infoModalBody").innerHTML = html;
    openModal("infoModal");
  }

  function renderAuthForm() {
    const isHi = state.authLang === "hi";
    document.getElementById("authTabSignup").classList.toggle("active", state.authMode === "signup");
    document.getElementById("authTabLogin").classList.toggle("active", state.authMode === "login");

    const cfg = getActiveFirebaseConfig();
    const googleBtnHtml = `
      <button type="button" class="btn btn-google" id="googleSignInBtn">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/>
          <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/>
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/>
        </svg>
        <span>${isHi ? "Google से जारी रखें" : "Continue with Google"}</span>
      </button>
      <div id="authErrorBox" style="display:none; margin-top:10px; padding:10px 12px; border-radius:9px; background:var(--rose-50); color:var(--rose-600); font-size:12.5px; font-weight:600;"></div>
      ${(!cfg.apiKey || state.showConfigBox) ? `
        <div class="firebase-setup-box">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong style="font-size:12.5px;">Firebase Setup · <span class="mono">chat-ledger-21b02</span></strong>
            <span class="cc-live-badge">${cfg.apiKey ? "KEY SAVED" : "API KEY NEEDED"}</span>
          </div>
          <p style="font-size:12px; color:var(--ink-secondary); margin-bottom:8px;">
            Paste your Web <span class="mono">apiKey</span> or full <span class="mono">firebaseConfig</span> from Firebase Console (or set it in <span class="mono">firebase-config.js</span>).
          </p>
          <textarea id="firebasePasteInput" rows="2" class="field-input mono" style="font-size:11.5px; margin-bottom:8px;" placeholder="AIzaSy... or const firebaseConfig = { apiKey: &quot;...&quot;, ... }"></textarea>
          <button type="button" class="btn btn-secondary btn-sm" id="saveFirebaseCfgBtn" style="width:100%;">Save &amp; Connect Google Sign-In</button>
        </div>
      ` : ""}
      <div class="auth-divider"><span>${isHi ? "या ईमेल से" : "or continue with email"}</span></div>
    `;

    const box = document.getElementById("authFormContainer");
    if (state.authMode === "signup") {
      box.innerHTML = `
        <h3 style="font-size:22px; margin-bottom:6px;">${isHi ? "अपना WhatsApp CRM वर्कस्पेस बनाएँ" : "Create your ChatLedger workspace"}</h3>
        <p style="font-size:13.5px; color:var(--ink-secondary); margin-bottom:14px;">${isHi ? "14-दिन का फ्री ट्रायल · बिना क्रेडिट कार्ड" : "14-day free trial · Zero credit card required"}</p>
        ${googleBtnHtml}
        <form id="authSubmitForm">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div class="field-group">
              <label class="field-label">${isHi ? "आपका नाम" : "Your Name"}</label>
              <input id="authNameInput" required class="field-input" placeholder="Aarav Mehta" />
            </div>
            <div class="field-group">
              <label class="field-label">${isHi ? "बिज़नेस WhatsApp नंबर" : "Business WhatsApp"}</label>
              <input required class="field-input" value="+91 " />
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">${isHi ? "वर्क ईमेल" : "Work Email"}</label>
            <input id="authEmailInput" type="email" required class="field-input" placeholder="aarav@company.com" />
          </div>
          <div class="field-group">
            <label class="field-label">${isHi ? "पासवर्ड" : "Password"}</label>
            <input id="authPassInput" type="password" required minlength="6" class="field-input" placeholder="Min 6 characters" />
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">${isHi ? "अकाउंट बनाएँ →" : "Create Workspace Account →"}</button>
        </form>
      `;
    } else {
      box.innerHTML = `
        <h3 style="font-size:22px; margin-bottom:6px;">${isHi ? "अपने वर्कस्पेस में साइन इन करें" : "Sign in to your workspace"}</h3>
        <p style="font-size:13.5px; color:var(--ink-secondary); margin-bottom:14px;">${isHi ? "Shared Inbox, Pipelines और ERP एक्सेस करें" : "Access your Shared Inbox, Pipelines & Sales ERP"}</p>
        ${googleBtnHtml}
        <form id="authSubmitForm">
          <div class="field-group">
            <label class="field-label">${isHi ? "ईमेल पता" : "Work Email"}</label>
            <input id="authEmailInput" type="email" required class="field-input" placeholder="you@company.com" />
          </div>
          <div class="field-group">
            <label class="field-label">${isHi ? "पासवर्ड" : "Password"}</label>
            <input id="authPassInput" type="password" required class="field-input" placeholder="••••••••" />
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="authForgotPassword" style="width:100%;margin-bottom:8px;">${isHi ? "पासवर्ड भूल गए?" : "Forgot password?"}</button>
          <button type="submit" class="btn btn-primary" style="width:100%;">${isHi ? "साइन इन करें →" : "Sign In →"}</button>
        </form>
      `;
    }

    document.getElementById("googleSignInBtn").addEventListener("click", handleGoogleSignIn);

    const saveCfgBtn = document.getElementById("saveFirebaseCfgBtn");
    if (saveCfgBtn) {
      saveCfgBtn.addEventListener("click", () => {
        const parsed = parseFirebaseConfigInput(document.getElementById("firebasePasteInput").value);
        const errBox = document.getElementById("authErrorBox");
        if (!parsed) {
          errBox.textContent = "Could not find a valid Firebase Web apiKey (starts with AIza...).";
          errBox.style.display = "block";
          return;
        }
        try { localStorage.setItem(FIREBASE_RUNTIME_KEY, JSON.stringify(parsed)); } catch (e) {}
        state.showConfigBox = false;
        if (initFirebaseAuth()) {
          showToast("Firebase connected to chat-ledger-21b02! Launching Google Sign-In...");
          handleGoogleSignIn();
        }
      });
    }

    document.getElementById("authSubmitForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("authEmailInput").value.trim();
      const password = document.getElementById("authPassInput").value;
      const errBox = document.getElementById("authErrorBox");

      if (!initFirebaseAuth()) {
        state.showConfigBox = true;
        renderAuthForm();
        const boxEl = document.getElementById("authErrorBox");
        boxEl.textContent = "Add your Firebase Web API Key for chat-ledger-21b02 above to enable live authentication.";
        boxEl.style.display = "block";
        return;
      }

      try {
        if (state.authMode === "signup") {
          const name = (document.getElementById("authNameInput") && document.getElementById("authNameInput").value.trim()) || "";
          const cred = await firebase.auth().createUserWithEmailAndPassword(email, password);
          if (name) await cred.user.updateProfile({ displayName: name });
          state.currentUser = firebase.auth().currentUser;
        } else {
          const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
          state.currentUser = cred.user;
        }
        syncAuthUI();
        subscribeCommunityPosts();
        closeAllModals();
        navigateToDashboard("feed");
        showToast(`Signed in as ${state.currentUser.displayName || "Member"}`);
      } catch (err) {
        errBox.textContent = formatFirebaseError(err);
        errBox.style.display = "block";
      }
    });
    const forgotPasswordBtn = document.getElementById("authForgotPassword");
    if (forgotPasswordBtn) {
      forgotPasswordBtn.addEventListener("click", async () => {
        const email = document.getElementById("authEmailInput").value.trim();
        const errBox = document.getElementById("authErrorBox");
        if (!email || !email.includes("@")) {
          errBox.textContent = "Enter your email address first.";
          errBox.style.display = "block";
          return;
        }
        try {
          if (!initFirebaseAuth()) throw new Error("Firebase is not configured.");
          await firebase.auth().sendPasswordResetEmail(email);
          errBox.textContent = "Password reset email sent.";
          errBox.style.display = "block";
        } catch (err) {
          errBox.textContent = formatFirebaseError(err);
          errBox.style.display = "block";
        }
      });
    }
  }

  document.addEventListener("click", (e) => {
    const authTrigger = e.target.closest("[data-open-auth]");
    if (authTrigger) {
      state.authMode = authTrigger.dataset.openAuth;
      renderAuthForm();
      openModal("authModal");
      return;
    }

    const modalTrigger = e.target.closest("[data-open-modal]");
    if (modalTrigger) {
      const target = modalTrigger.dataset.openModal;
      if (target === "demo") openModal("demoModal");
      if (target === "partner") {
        openInfoModal(`
          <span class="section-kicker">Agency &amp; Reseller Program</span>
          <h3 style="font-size:24px; margin-bottom:10px;">Partner &amp; White-Label Platform</h3>
          <p style="font-size:14.5px; color:var(--ink-secondary); margin-bottom:16px;">
            Launch your own branded WhatsApp CRM + ERP for clients with isolated workspaces, recurring affiliate commissions, and custom domain routing.
          </p>
          <ul class="pillar-list" style="margin-bottom:20px;">
            <li><span style="color:var(--emerald-600);">✓</span><span>Separate client workspaces under one agency dashboard</span></li>
            <li><span style="color:var(--emerald-600);">✓</span><span>Custom white-label branding &amp; dedicated onboarding</span></li>
            <li><span style="color:var(--emerald-600);">✓</span><span>Recurring revenue share on Starter &amp; Business plans</span></li>
          </ul>
          <button type="button" class="btn btn-primary" data-open-modal="demo">Apply via Partner Walkthrough →</button>
        `);
      }
      return;
    }

    const legalTrigger = e.target.closest("[data-open-legal]");
    if (legalTrigger) {
      const kind = legalTrigger.dataset.openLegal;
      openInfoModal(`
        <span class="section-kicker">Trust &amp; Compliance</span>
        <h3 style="font-size:22px; margin-bottom:10px;">${kind === "privacy" ? "Privacy Policy & Data Processing Agreement" : "Terms of Service & 99.9% SLA"}</h3>
        <p style="font-size:14.5px; color:var(--ink-secondary); line-height:1.65;">
          ChatLedger operates exclusively over the Official Meta WhatsApp Cloud API with end-to-end TLS encryption, role-based access control, full data deletion support, and GDPR/DPDP-aligned data processing.
        </p>
      `);
      return;
    }

    if (e.target.closest("[data-close-modal]") || e.target.classList.contains("modal-backdrop")) {
      closeAllModals();
    }
  });

  document.getElementById("authTabSignup").addEventListener("click", () => { state.authMode = "signup"; renderAuthForm(); });
  document.getElementById("authTabLogin").addEventListener("click", () => { state.authMode = "login"; renderAuthForm(); });
  document.getElementById("authLangToggle").addEventListener("click", () => {
    state.authLang = state.authLang === "en" ? "hi" : "en";
    renderAuthForm();
  });

  document.querySelectorAll("[data-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.demoSlot = btn.dataset.slot;
      document.querySelectorAll("[data-slot]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  document.getElementById("demoForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("demoName").value;
    closeAllModals();
    showToast(`Demo confirmed for ${name} tomorrow at ${state.demoSlot}!`);
  });

  // Command Search (Ctrl+K)
  const cmdItems = [
    { label: "Community Dashboard (Posts, Emoji & Saved)", href: "#dashboard", action: () => navigateToDashboard("feed") },
    { label: "Saved Posts Screen (Dashboard)", href: "#dashboard", action: () => navigateToDashboard("saved") },
    { label: "Shared Team Inbox (Hero Preview)", href: "#top", action: () => { navigateToLanding(); state.ccTab = "inbox"; renderCommandCenter(); } },
    { label: "8-Module Platform Explorer", href: "#platform" },
    { label: "Quote → Order → Tax Invoice ERP", href: "#erp-flow" },
    { label: "Integrations (Shopify, IndiaMART, MCP)", href: "#integrations" },
    { label: "Pricing & Interactive Plan Finder", href: "#pricing" },
    { label: "WhatsApp OTP API (₹199/mo)", href: "#otp-api" },
    { label: "Free WhatsApp Link & QR Generator", href: "#tools", action: () => { state.activeTool = "link"; renderTools(); } },
    { label: "WhatsApp ROI Calculator", href: "#tools", action: () => { state.activeTool = "roi"; renderTools(); } }
  ];

  function renderCmdResults(q = "") {
    const query = q.toLowerCase().trim();
    const hits = cmdItems.filter((i) => i.label.toLowerCase().includes(query));
    document.getElementById("cmdResultsList").innerHTML = hits.map((h, idx) => `
      <a href="${h.href}" data-cmd-idx="${idx}" class="cmd-result-item">
        <span>${escapeHtml(h.label)}</span>
        <span style="color:var(--ink-muted);">Jump →</span>
      </a>
    `).join("") || `<div style="padding:12px; color:var(--ink-muted); font-size:13.5px;">No matching sections found.</div>`;

    document.querySelectorAll("[data-cmd-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        const hit = hits[Number(el.dataset.cmdIdx)];
        if (hit && hit.action) hit.action();
        closeAllModals();
      });
    });
  }

  document.getElementById("openCmdSearch").addEventListener("click", () => {
    renderCmdResults("");
    openModal("cmdModal");
    setTimeout(() => document.getElementById("cmdSearchInput").focus(), 40);
  });

  document.getElementById("cmdSearchInput").addEventListener("input", (e) => renderCmdResults(e.target.value));

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      renderCmdResults("");
      openModal("cmdModal");
      setTimeout(() => document.getElementById("cmdSearchInput").focus(), 40);
    } else if (e.key === "Escape") {
      if (state.composerOpen) {
        state.composerOpen = false;
        renderDashboard();
      }
      closeAllModals();
    }
  });

  // Mobile nav toggle
  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    const drawer = document.getElementById("mobileNavDrawer");
    drawer.style.display = drawer.style.display === "none" ? "block" : "none";
  });

  // Initial renders & Firebase session listener
  state.posts = loadLocalPosts();
  loadDemoData();
  initFirebaseAuth();
  syncAuthUI();

  const requestedAuthMode = new URLSearchParams(window.location.search).get("auth");
  if (requestedAuthMode === "login" || requestedAuthMode === "signup") {
    state.authMode = requestedAuthMode;
    renderAuthForm();
    openModal("authModal");
  }

  window.addEventListener("chatledger-firestore-ready", () => {
    if (state.currentUser) {
      subscribeCommunityPosts();
    }
  });

  if (window.location.hash === "#dashboard") {
    navigateToDashboard("feed");
  }

  ["headerDashboardBtn", "mobileDashboardBtn", "heroDashboardBtn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", () => navigateToDashboard("feed"));
  });
  const communitiesButton = document.getElementById("headerCommunitiesBtn");
  if (communitiesButton) {
    communitiesButton.addEventListener("click", () => navigateToDashboard("communities"));
  }

  ["headerUserChip", "mobileUserChip", "heroViewAccountBtn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", openAccountDetailsModal);
  });

  ["headerSignOutBtn", "mobileSignOutBtn", "heroSignOutBtn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", handleSignOut);
  });

  renderCommandCenter();
  renderIndustriesAndCompare();
  renderPlatformExplorer();
  renderErpSimulator();
  renderIntegrations();
  renderPricing();
  renderOtpSection();
  renderTools();
  renderSocialAndFaq();
})();
