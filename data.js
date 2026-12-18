/* ==========================================================================
   ChatLedger — Structured Product Data & Configuration
   Brand Config is centralized here for one-line customization.
   ========================================================================== */

window.CHATLEDGER_DATA = {
  brand: {
    name: "ChatLedger",
    tagline: "WhatsApp CRM & Sales ERP",
    domain: "chatledger.io",
    supportEmail: "sales@chatledger.io",
    whatsappNumber: "+91 97730 77274"
  },

  inboxThreads: [
    {
      id: "aarav",
      name: "Aarav Mehta",
      company: "Apex Industrial Co.",
      time: "2m ago",
      stage: "Quote Requested",
      sla: "22h 14m window",
      assigned: "Riya (Sales)",
      messages: [
        { from: "in", text: "Hi team, need 25 units of the Brass Pressure Valve (SKU-PV40) with GST invoice to Pune.", time: "11:08 AM" },
        { from: "out", text: "Hi Aarav! Stock confirmed (140 units ready). Preparing Quote #QT-2048 with 18% GST and courier estimate.", time: "11:09 AM ✓✓" }
      ]
    },
    {
      id: "priya",
      name: "Priya Nair",
      company: "Verde Botanics D2C",
      time: "9m ago",
      stage: "Shopify Cart",
      sla: "23h 48m window",
      assigned: "Karan (Support)",
      messages: [
        { from: "in", text: "I got a cart reminder on WhatsApp—does the prepaid UPI discount apply automatically?", time: "11:01 AM" },
        { from: "out", text: "Yes Priya! Use code WA10 at checkout or tap Pay via UPI below for instant 10% off.", time: "11:02 AM ✓✓" }
      ]
    },
    {
      id: "vikram",
      name: "Vikram Rao",
      company: "Metro Wholesale Hub",
      time: "24m ago",
      stage: "IndiaMART Lead",
      sla: "19h 05m window",
      assigned: "Auto-Routed",
      messages: [
        { from: "in", text: "Received your catalog from IndiaMART. Can you share dealer tier pricing for 500+ cartons?", time: "10:45 AM" }
      ]
    }
  ],

  pipelineDeals: [
    { id: "d1", title: "Apex Industrial · 25× Valves", value: "₹48,500", stage: "New Lead", owner: "Riya" },
    { id: "d2", title: "Metro Wholesale · 500 Cartons", value: "₹1,84,000", stage: "Quote Sent", owner: "Karan" },
    { id: "d3", title: "Greenvia Organics · Annual Pack", value: "₹76,200", stage: "Quote Sent", owner: "Riya" },
    { id: "d4", title: "Swift Retail · Store Restock", value: "₹1,12,000", stage: "Won", owner: "Amit" }
  ],

  industries: [
    { id: "all", label: "All Industries", highlight: "Shared inbox, CRM pipelines, broadcasts, and quote-to-invoice ERP on one official Meta Cloud number." },
    { id: "ecom", label: "E-Commerce & D2C", highlight: "Recover abandoned Shopify/WooCommerce carts, automate COD-to-UPI conversion, and push live order tracking." },
    { id: "wholesale", label: "Wholesale & Distribution", highlight: "Share dealer price lists, accept bulk WhatsApp orders, generate GST tax invoices, and sync Tally AR/AP." },
    { id: "realestate", label: "Real Estate", highlight: "Capture property portal leads, auto-qualify budgets via WhatsApp Forms, and schedule site visits." },
    { id: "edtech", label: "Education & EdTech", highlight: "Automate batch reminders, fee due alerts, counselor routing, and instant brochure delivery." },
    { id: "healthcare", label: "Healthcare & Clinics", highlight: "Confirm appointments, send lab reports securely, and handle 24/7 patient triage with zero phone hold times." },
    { id: "saas", label: "B2B SaaS & IT", highlight: "Sync leads from IndiaMART/web forms, run multi-stage sales pipelines, and verify users via WhatsApp OTP." },
    { id: "agencies", label: "Agencies & Resellers", highlight: "Manage isolated client workspaces from one console with full white-label branding and partner commissions." }
  ],

  chaosVsCommand: {
    before: [
      {
        badge: "WhatsApp Commerce",
        title: "Missed leads after business hours",
        points: [
          "Customers wait until morning for basic price & stock answers",
          "Manual copy-pasting of product photos and payment links",
          "Broadcasting from personal phones risks instant number bans"
        ]
      },
      {
        badge: "Sales CRM",
        title: "Chats trapped on rep phones",
        points: [
          "No visibility when a sales rep is on leave or leaves the company",
          "Zero round-robin routing or 24-hour Meta window SLA alerts",
          "Follow-ups forgotten inside hundreds of unread personal threads"
        ]
      },
      {
        badge: "Orders & Inventory",
        title: "Spreadsheets out of sync",
        points: [
          "Quoting out-of-stock SKUs because catalog isn't tied to warehouse",
          "Switching to separate billing tools just to build PDF quotes",
          "No link between WhatsApp conversations and revenue closed"
        ]
      }
    ],
    after: [
      {
        badge: "WhatsApp Commerce",
        title: "24/7 automated catalog & cart recovery",
        points: [
          "Instant AI & flow replies share live SKUs, pricing, and checkout links",
          "Scheduled Meta-approved template broadcasts with click & ROI tracking",
          "Official Cloud API with zero WapNotify-style markup on Meta rates"
        ]
      },
      {
        badge: "Multi-Agent CRM",
        title: "One shared number, full team accountability",
        points: [
          "Unlimited agents collaborate with internal whisper notes & transfers",
          "Auto-assign IndiaMART, TradeIndia & ad leads across pipelines",
          "Live 24-hour customer window countdown prevents missed replies"
        ]
      },
      {
        badge: "Quote → Invoice ERP",
        title: "Quote, order & GST invoice inside chat",
        points: [
          "Generate branded PDF quotations and tax invoices in two clicks",
          "Real-time stock deduction across warehouses & price lists",
          "Automated payment reminders and upcoming Tally Connector sync"
        ]
      }
    ]
  },

  platformModules: [
    {
      id: "inbox",
      name: "Shared Team Inbox",
      tag: "Multi-Agent Collaboration",
      title: "One official WhatsApp number for your entire sales & support floor",
      desc: "Route incoming chats automatically using round-robin or territory rules. Leave internal notes, whisper to managers, transfer threads with full history, and track every 24-hour service window.",
      kpis: [
        { value: "3.2×", label: "Faster first response" },
        { value: "0", label: "Lost chats on rep handover" }
      ],
      previewTitle: "Active Queue · 14 Open Threads",
      previewItems: [
        "Round-robin routing: IndiaMART leads → Pune Desk",
        "SLA Warning: 24h Meta window expires in 42 mins",
        "Manager Whisper: 'Offer 5% bulk tier on 50+ units'"
      ]
    },
    {
      id: "erp",
      name: "Quotations & Sales Orders",
      tag: "Built-In Sales ERP",
      title: "Turn chat inquiries into GST-ready PDF quotes and sales orders",
      desc: "Stop bouncing between WhatsApp and clunky accounting tabs. Pull products directly from your inventory, apply customer-specific price lists, send PDF quotes on WhatsApp, and convert to invoices in one click.",
      kpis: [
        { value: "45 sec", label: "Quote to WhatsApp delivery" },
        { value: "100%", label: "Tax & HSN accuracy" }
      ],
      previewTitle: "ERP Document Flow",
      previewItems: [
        "Quote #QT-2048 → Approved by customer on WhatsApp",
        "Sales Order #SO-992 → Stock reserved automatically",
        "Tax Invoice #INV-441 → PDF + UPI link dispatched"
      ]
    },
    {
      id: "broadcasts",
      name: "Broadcast Campaigns",
      tag: "Meta-Safe Outreach",
      title: "High-deliverability broadcasts with click attribution & CSV scheduling",
      desc: "Segment contacts by tags, city, order history, or pipeline stage. Schedule recurring template campaigns via CSV, track exact button clicks, and monitor cost vs. revenue generated.",
      kpis: [
        { value: "98.4%", label: "Official API delivery rate" },
        { value: "4.1×", label: "Campaign ROAS vs email" }
      ],
      previewTitle: "Festive Restock Campaign",
      previewItems: [
        "Audience: 4,280 repeat buyers (Tag: Wholesale-West)",
        "Delivered: 4,211 · Read: 3,190 · Link Clicks: 814",
        "Attributed Orders: 64 · Revenue: ₹3,42,000"
      ]
    },
    {
      id: "crm",
      name: "CRM & Sales Pipelines",
      tag: "Visual Deal Tracking",
      title: "Up to unlimited custom pipelines synced to every customer chat",
      desc: "Capture leads from website forms, QR codes, IndiaMART, and TradeIndia. Track custom fields, deal values, follow-up reminders, and conversion velocity across stages.",
      kpis: [
        { value: "5+", label: "Parallel sales pipelines" },
        { value: "38%", label: "Higher follow-up completion" }
      ],
      previewTitle: "B2B Distribution Pipeline",
      previewItems: [
        "New Inquiry (18 deals · ₹4.2L)",
        "Quote Sent (11 deals · ₹6.8L)",
        "Won This Week (9 deals · ₹5.1L)"
      ]
    },
    {
      id: "roles",
      name: "Team & Access Roles",
      tag: "Enterprise Governance",
      title: "Granular permissions for owners, managers, and field reps",
      desc: "Control who can export contacts, issue discounts, approve purchase orders, or launch broadcasts. Monitor individual agent response times and resolution scores in real time.",
      kpis: [
        { value: "RBAC", label: "Role-based data masking" },
        { value: "100%", label: "Full audit log trail" }
      ],
      previewTitle: "Workspace Roles Active",
      previewItems: [
        "Owner: Billing, Meta API, Price Lists, Exports",
        "Sales Manager: Team SLA, Pipeline Approvals, Monitoring",
        "Agent: Assigned Chats, Quick Replies, Quote Drafts"
      ]
    },
    {
      id: "ai",
      name: "AI Chatbot & Flows",
      tag: "LLM + Visual Builder",
      title: "Qualify leads, book appointments, and answer FAQs on autopilot",
      desc: "Combine deterministic drag-and-drop flows with LLM-powered catalog Q&A. Collect structured lead info using native WhatsApp Forms and hand off hot buyers straight to reps.",
      kpis: [
        { value: "24/7", label: "Instant multilingual replies" },
        { value: "62%", label: "Queries resolved pre-agent" }
      ],
      previewTitle: "Active Automation Triggers",
      previewItems: [
        "QR Scan Entry → Collect Name, City & GSTIN via Form",
        "LLM Catalog Bot → Answers spec & MOQ questions",
        "High-Intent Score → Books 15-min slot & alerts rep"
      ]
    },
    {
      id: "analytics",
      name: "Business Dashboard",
      tag: "Executive Telemetry",
      title: "Unified view of conversations, pipeline revenue, and Meta spend",
      desc: "Track team productivity, campaign ROI, accounts receivable aging, and top-selling SKUs in one clean dashboard with one-click CSV and PDF exports.",
      kpis: [
        { value: "Real-time", label: "Revenue & SLA sync" },
        { value: "Zero", label: "Manual Excel merging" }
      ],
      previewTitle: "Monthly Snapshot",
      previewItems: [
        "Gross Chat-Attributed Sales: ₹18,45,000 (+27% MoM)",
        "Median First Response: 1m 42s across 6 agents",
        "Overdue Invoices Auto-Nudged: 14 of 14 settled"
      ]
    },
    {
      id: "inventory",
      name: "Inventory & Suppliers",
      tag: "Catalog & Store Control",
      title: "Unlimited products, live stock counts, purchase orders & delivery notes",
      desc: "Maintain multi-tier price lists, track supplier purchase orders, generate delivery challans, and keep Shopify, WooCommerce, and WhatsApp catalogs synchronized.",
      kpis: [
        { value: "∞", label: "Unlimited SKUs & variants" },
        { value: "Live", label: "Auto stock reservation" }
      ],
      previewTitle: "Warehouse Stock Alert",
      previewItems: [
        "SKU-PV40 Brass Valve: 140 in stock (25 reserved)",
        "Low-Stock Trigger: PO #PO-118 drafted for Supplier",
        "Shopify & WooCommerce inventory synced 30s ago"
      ]
    }
  ],

  integrations: [
    { name: "Shopify", cat: "ecom", tier: "Free Plan", abbr: "SH", desc: "Sync products, trigger abandoned cart recovery & send live fulfillment alerts." },
    { name: "WooCommerce", cat: "ecom", tier: "Free Plan", abbr: "WC", desc: "Order confirmations, COD verification & WordPress store catalog sync." },
    { name: "IndiaMART", cat: "market", tier: "Business", abbr: "IM", desc: "Pull B2B buy-leads instantaneously into your WhatsApp CRM pipeline." },
    { name: "TradeIndia", cat: "market", tier: "Business", abbr: "TI", desc: "Auto-greet TradeIndia inquiries within 5 seconds on official WhatsApp." },
    { name: "REST API", cat: "dev", tier: "Business", abbr: "{ }", desc: "Send transactional alerts, templates & sync orders from any backend." },
    { name: "Webhooks", cat: "dev", tier: "Business", abbr: "WH", desc: "Real-time event streams for message delivery, reads, replies & invoices." },
    { name: "MCP Server", cat: "dev", tier: "Business", abbr: "MC", desc: "Connect AI agents and IDEs via Model Context Protocol to query CRM & send updates." },
    { name: "Chrome Extension", cat: "dev", tier: "Business", abbr: "CE", desc: "View CRM deal stages and fire quick templates right from your browser." },
    { name: "Tally Connector", cat: "acc", tier: "Enterprise · Soon", abbr: "TC", desc: "Two-way sync of invoices, ledgers, and receivables with Tally Prime." },
    { name: "Email SMTP", cat: "acc", tier: "Business", abbr: "EM", desc: "Send PDF quotations and tax invoices simultaneously via WhatsApp & Email." },
    { name: "WhatsApp Forms", cat: "ecom", tier: "Starter", abbr: "WF", desc: "Native in-chat lead capture, feedback & appointment booking forms." },
    { name: "QR & Web Widget", cat: "ecom", tier: "Starter", abbr: "QR", desc: "Omnichannel site chat widgets and trackable offline QR posters." }
  ],

  plans: [
    {
      id: "free",
      name: "Free Forever",
      tagline: "Solo founders & early stores testing official API",
      inrAnnual: 0,
      inrMonthly: 0,
      usdAnnual: 0,
      usdMonthly: 0,
      popular: false,
      cta: "Start Free Forever",
      features: [
        "Official Meta WhatsApp Business API",
        "Unlimited customer service replies",
        "Up to 500 CRM contacts",
        "10 tags + template message sending",
        "Universal Chat Dashboard",
        "Shopify & WooCommerce integration"
      ]
    },
    {
      id: "starter",
      name: "Starter",
      tagline: "Growing teams moving off personal phones",
      inrAnnual: 1039,
      inrMonthly: 1299,
      usdAnnual: 15,
      usdMonthly: 19,
      popular: false,
      cta: "Start 14-Day Free Trial",
      features: [
        "1 Owner + 5 Team Members included",
        "Unlimited contacts, tags & custom fields",
        "WhatsApp Broadcasting & click analytics",
        "Visual Automation Flow & Smart Chat",
        "Shared Team Inbox, Transfers & Monitoring",
        "Omnichannel QR, Widgets & WhatsApp Forms"
      ]
    },
    {
      id: "business",
      name: "Business",
      tagline: "Full WhatsApp CRM, AI flows & Quote-to-Invoice ERP",
      inrAnnual: 2399,
      inrMonthly: 2999,
      usdAnnual: 39,
      usdMonthly: 49,
      popular: true,
      cta: "Start 14-Day Free Trial",
      features: [
        "Everything in Starter + CSV Scheduler",
        "LLM-based WhatsApp AI Chat Automation",
        "5 Sales Pipelines & Lead Capture Forms",
        "Quotations, Sales/Purchase Orders & Price Lists",
        "Inventory, Suppliers & Delivery Note Mgmt",
        "IndiaMART, TradeIndia, REST API, Webhooks & MCP"
      ]
    },
    {
      id: "enterprise",
      name: "Enterprise",
      tagline: "Multi-brand enterprises & white-label agencies",
      inrAnnual: null,
      inrMonthly: null,
      usdAnnual: null,
      usdMonthly: null,
      popular: false,
      cta: "Book Enterprise Demo",
      features: [
        "Unlimited Sales Pipelines & Workspaces",
        "White-Label Solution for Agencies",
        "Dedicated Account Manager & SLA Support",
        "Automated Invoice Reminders & AR/AP Tracking",
        "Custom AI, API Integrations & Migration",
        "Tally Connector (Early Access)"
      ]
    }
  ],

  comparisonRows: [
    ["Official Meta Cloud API (0% Markup)", "Included", "Included", "Included", "Custom Rates"],
    ["Contacts Limit", "Up to 500", "Unlimited", "Unlimited", "Unlimited"],
    ["Team Members", "1 User", "1 Owner + 5 Members", "1 Owner + 5 Members*", "Custom Seats"],
    ["Broadcasts & Click Tracking", "—", "Included", "+ CSV Scheduler", "+ High Volume"],
    ["CRM Sales Pipelines", "—", "Basic CRM", "5 Pipelines", "Unlimited"],
    ["Quotations, Orders & Tax Invoices", "—", "—", "Included", "+ AR/AP Reminders"],
    ["Inventory, Suppliers & Price Lists", "—", "—", "Included", "+ Tally Connector"],
    ["LLM AI Chat & Appointment Booking", "—", "Flow Builder", "LLM AI + Booking", "Custom AI Agents"],
    ["IndiaMART, TradeIndia, API & MCP", "Shopify / Woo", "Webhooks Lite", "Full Suite + Chrome Ext", "Custom + SLA"],
    ["White-Label Agency Mode", "—", "—", "—", "Included"]
  ],

  otpSnippets: {
    curl: `curl -X POST https://api.chatledger.io/v1/otp/send \\
  -H "Authorization: Bearer cl_live_98f2a1d4" \\
  -H "Content-Type: application/json" \\
  -d '{
    "phone": "+919876543210",
    "app_name": "YourStore",
    "expiry_seconds": 300,
    "webhook_url": "https://yourapp.com/webhooks/otp"
  }'`,
    node: `import { ChatLedger } from "@chatledger/sdk";

const cl = new ChatLedger(process.env.CHATLEDGER_API_KEY);

const res = await cl.otp.send({
  phone: "+919876543210",
  appName: "YourStore",
  expirySeconds: 300,
});

console.log("OTP Dispatched:", res.messageId, res.status);`,
    python: `import requests

resp = requests.post(
    "https://api.chatledger.io/v1/otp/send",
    headers={"Authorization": "Bearer cl_live_98f2a1d4"},
    json={
        "phone": "+919876543210",
        "app_name": "YourStore",
        "expiry_seconds": 300,
    },
)
print(resp.json())`
  },

  testimonials: [
    {
      quote: "Moving from personal WhatsApp phones to one shared inbox cut our first response time from 45 minutes to under 2 minutes. Our wholesale quotes now go out right inside chat.",
      author: "Rahul Sharma",
      role: "Sales Director · J.K.D. Enterprises",
      metric: "3× faster quote turnaround"
    },
    {
      quote: "IndiaMART leads used to get cold before someone checked email. Now they receive our catalog and price list on WhatsApp in 5 seconds and land straight in our CRM pipeline.",
      author: "Priya Patel",
      role: "Head of Sales · Fittingo Hardware",
      metric: "+42% lead-to-order rate"
    },
    {
      quote: "Combining Shopify abandoned-cart nudges with UPI checkout links paid for our annual Business plan in the very first week—with zero markup on Meta conversation charges.",
      author: "Amit Verma",
      role: "Growth Manager · Greenvia Organics",
      metric: "4.4× broadcast ROAS"
    }
  ],

  articles: [
    {
      id: "edtech",
      tag: "EdTech Playbook",
      readTime: "4 min read",
      title: "How EdTech teams boost batch attendance 2.4× with automated WhatsApp reminders",
      summary: "Replace ignored emails with interactive utility templates, counselor routing, and instant fee payment links.",
      body: "Education teams lose up to 35% of demo registrants between form submission and live session start. By connecting lead forms to Official WhatsApp Cloud API utility templates (24h before, 1h before, and 10m before), teams lift show-up rates dramatically while routing syllabus questions directly to counselors in the Shared Inbox."
    },
    {
      id: "upi-d2c",
      tag: "Indian D2C",
      readTime: "5 min read",
      title: "Cutting RTO losses by converting COD orders to prepaid UPI on WhatsApp",
      summary: "Automate order verification flows and offer an instant 5% UPI incentive right after Shopify checkout.",
      body: "Cash-on-Delivery return-to-origin (RTO) eats into D2C margins. Triggering an automated WhatsApp confirmation message 60 seconds after COD order placement lets shoppers confirm their address with one tap or switch to instant UPI payment for a small prepaid perk—cutting fake orders and boosting cash flow."
    },
    {
      id: "wholesale-crm",
      tag: "Case Study",
      readTime: "6 min read",
      title: "Inside J.K.D. Enterprises: Managing 10,000+ wholesale inquiries & GST quotes on WhatsApp",
      summary: "How a B2B distributor unified field reps, warehouse inventory, and PDF invoicing without adding headcount.",
      body: "Before adopting a unified WhatsApp CRM + ERP, distributors tracked dealer orders across six personal phones and manual Excel sheets. Centralizing on a single official number with role-based permissions, price lists, and one-click PDF quotes cut invoice errors to zero and gave management real-time pipeline visibility."
    }
  ],

  faqs: [
    {
      q: "Can we use our existing WhatsApp Business number with ChatLedger?",
      a: "Yes. You can connect an existing phone number via Meta's embedded signup in ~5 minutes (after removing it from the mobile WhatsApp Business app), or register a fresh virtual/business number. All chats then run through the Official Meta Cloud API."
    },
    {
      q: "How long does Meta API verification and approval take?",
      a: "Embedded signup takes about 5 minutes to connect your workspace. Meta business display name and account verification typically completes within 24–48 hours, and you can start testing templates immediately."
    },
    {
      q: "Is there any markup on Meta's per-message WhatsApp charges?",
      a: "Zero markup. You pay Meta's exact standard per-message rates directly (approx. ₹0.78–₹0.88 for Marketing and ₹0.115–₹0.13 for Utility in India, with the first 1,000 customer service conversations free every month)."
    },
    {
      q: "Do I need a credit card for the 14-day free trial or Free Forever plan?",
      a: "No credit card is required to start either the Free Forever plan (up to 500 contacts + Shopify/WooCommerce) or the 14-day trial of Starter and Business."
    },
    {
      q: "What is the 24-hour WhatsApp customer service window?",
      a: "Whenever a customer messages you, Meta opens a 24-hour window during which your team can send unlimited free-form replies, PDF quotes, and invoices. Outside that window, you initiate conversations using Meta-approved templates. ChatLedger displays live countdown timers inside every chat."
    },
    {
      q: "How does the Quote → Order → Invoice ERP work?",
      a: "On the Business and Enterprise plans, your team can pick SKUs directly from your inventory, apply customer price lists and GST/taxes, and send branded PDF quotes right inside the WhatsApp inbox—then convert approved quotes into sales orders, delivery notes, and tax invoices."
    },
    {
      q: "Can agencies white-label the platform for multiple clients?",
      a: "Yes. Our Partner & Enterprise white-label mode provides isolated client workspaces, custom domain/branding, centralized billing, and recurring partner commissions."
    }
  ]
};
