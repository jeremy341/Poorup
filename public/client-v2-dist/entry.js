var yu = { exports: {} }, Cn = {};
var Mf;
function Qp() {
  if (Mf) return Cn;
  Mf = 1;
  var i = /* @__PURE__ */ Symbol.for("react.transitional.element"), u = /* @__PURE__ */ Symbol.for("react.fragment");
  function o(d, m, g) {
    var S = null;
    if (g !== void 0 && (S = "" + g), m.key !== void 0 && (S = "" + m.key), "key" in m) {
      g = {};
      for (var T in m)
        T !== "key" && (g[T] = m[T]);
    } else g = m;
    return m = g.ref, {
      $$typeof: i,
      type: d,
      key: S,
      ref: m !== void 0 ? m : null,
      props: g
    };
  }
  return Cn.Fragment = u, Cn.jsx = o, Cn.jsxs = o, Cn;
}
var Uf;
function Zp() {
  return Uf || (Uf = 1, yu.exports = Qp()), yu.exports;
}
var t = Zp();
function Kp(i, u) {
  const o = "view-" + (u === "analytics" ? "admin-analytics" : u);
  i.querySelectorAll('.view[id^="view-"]').forEach((d) => d.classList.toggle("is-hidden", d.id !== o));
}
const Jp = ["play", "rooms", "profile", "rankings", "social", "rules"];
function Fp({ page: i }) {
  const u = /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("img", { className: "hdr-logo", src: "/favicon.svg", alt: "", width: 32, height: 32, "aria-hidden": "true" }),
    /* @__PURE__ */ t.jsxs("div", { className: "hdr-brand-text", children: [
      /* @__PURE__ */ t.jsx("div", { className: "hdr-wordmark", children: "Poorup" }),
      /* @__PURE__ */ t.jsx("div", { className: "t-micro ink-3 hdr-sub", children: "after-hours parlor" })
    ] })
  ] });
  if (i === "home") return /* @__PURE__ */ t.jsx("div", { className: "hdr-brand", children: u });
  const o = i === "about" ? "Back to the previous view" : "Back to home";
  return /* @__PURE__ */ t.jsxs(
    "button",
    {
      className: "hdr-brand profile-back page-header-back",
      type: "button",
      "data-page-back": "",
      ...i === "profile" ? { id: "profile-back-btn" } : i === "about" ? { "data-about-back": "" } : { "data-top-back": "home" },
      "aria-label": o,
      title: o,
      children: [
        /* @__PURE__ */ t.jsx("span", { className: "profile-back-arrow", "aria-hidden": "true", children: "‹" }),
        u
      ]
    }
  );
}
function $p({ page: i, activeHomeTab: u, activeSurface: o }) {
  const d = i === "home";
  return /* @__PURE__ */ t.jsx("nav", { className: "home-nav", id: i + "-nav", "data-global-nav": "", "aria-label": "Parlor navigation", children: Jp.map((m, g) => {
    const S = g < 3, T = m === (S ? u : o);
    return /* @__PURE__ */ t.jsx(
      "button",
      {
        className: "home-nav-tab" + (T ? " is-active" : ""),
        id: d ? "home-" + m + "-tab" : void 0,
        type: "button",
        ...S ? { "data-home-tab": m } : { "data-top-surface": m },
        "aria-current": T ? "page" : void 0,
        children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: m.toUpperCase() })
      },
      m
    );
  }) });
}
function _f({ page: i, kind: u }) {
  const o = i === "home", d = u === "sound" ? "Sound effects" : "Parlor music";
  return /* @__PURE__ */ t.jsx(
    "button",
    {
      className: "btn-dark audio-toggle",
      type: "button",
      id: (o ? "" : i + "-") + u + "-toggle-btn",
      title: d,
      "aria-label": d,
      "aria-pressed": "false",
      children: /* @__PURE__ */ t.jsx("img", { id: o ? u + "-toggle-icon" : void 0, loading: "lazy", decoding: "async", src: "/assets/" + u + "-off.svg", alt: "", width: "24", height: "24" })
    }
  );
}
function Wp(i) {
  const { page: u } = i, o = u === "home";
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "page-header-brand", children: /* @__PURE__ */ t.jsx(Fp, { page: u }) }),
    /* @__PURE__ */ t.jsx($p, { ...i }),
    /* @__PURE__ */ t.jsxs("div", { className: "hdr-right", children: [
      !o && /* @__PURE__ */ t.jsxs("span", { className: "hdr-connection", role: "status", "aria-live": "polite", children: [
        /* @__PURE__ */ t.jsx("span", { "data-global-online": "", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx("span", { className: "dot dot-green blink" }) }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11", "data-global-connection-label": "", children: "CONNECTING…" })
      ] }),
      /* @__PURE__ */ t.jsxs("button", { className: "you-chip you-chip-btn", type: "button", id: o ? "open-profile-btn" : void 0, "data-global-profile-trigger": "", title: "Edit profile", children: [
        /* @__PURE__ */ t.jsx("span", { className: "you-chip-av", id: o ? "home-you-avatar" : void 0, "data-global-you-avatar": "" }),
        /* @__PURE__ */ t.jsxs("span", { className: "you-chip-text", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "you are" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g300", id: o ? "home-you-name" : void 0, "data-global-you-name": "", children: "guest" })
        ] })
      ] }),
      /* @__PURE__ */ t.jsx(_f, { page: u, kind: "sound" }),
      /* @__PURE__ */ t.jsx(_f, { page: u, kind: "music" }),
      o && /* @__PURE__ */ t.jsx("span", { className: "sr-live", id: "music-status", role: "status", "aria-live": "polite" }),
      /* @__PURE__ */ t.jsx(
        "button",
        {
          className: "btn-dark nav-toggle",
          type: "button",
          id: u + "-nav-toggle",
          "data-nav-toggle": "",
          "aria-expanded": "false",
          "aria-controls": u + "-nav",
          "aria-label": "Navigation menu",
          title: "Navigation menu",
          children: /* @__PURE__ */ t.jsx("span", { className: "nav-toggle-icon", "aria-hidden": "true" })
        }
      )
    ] })
  ] });
}
function Ip({ publicRoom: i, room: u, copyLabel: o, lobby: d, online: m }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs(
      "button",
      {
        className: "room-badge" + (i ? " is-public" : ""),
        id: "topnav-room-copy",
        type: "button",
        disabled: i,
        "aria-label": o,
        title: o,
        children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g400", children: "ROOM" }),
          " ",
          /* @__PURE__ */ t.jsx("span", { className: "t-label f13 ink", id: "topnav-room", children: u })
        ]
      }
    ),
    /* @__PURE__ */ t.jsx("span", { className: "sr-live", id: "topnav-online", role: "status", "aria-live": "polite", children: m }),
    /* @__PURE__ */ t.jsxs("div", { className: "topnav-lobby", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 ink-3", children: "LOBBY" }),
      " ",
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", id: "topnav-lobby", children: d })
    ] })
  ] });
}
function Pp({ turn: i }) {
  return /* @__PURE__ */ t.jsx("span", { className: "t-label f13 g300", id: "topnav-turn-label", "aria-label": "Current turn: " + i, children: i });
}
function Hf({ kind: i, tone: u, accent: o, iconHTML: d, deck: m, sequence: g, text: S, outcome: T, dismiss: O }) {
  return /* @__PURE__ */ t.jsxs(
    "article",
    {
      className: "card-reveal-card",
      "data-deck": i,
      "data-tone": u,
      style: { "--cr-accent": o },
      onClick: O,
      children: [
        /* @__PURE__ */ t.jsx("div", { className: "card-reveal-rail" }),
        /* @__PURE__ */ t.jsxs("div", { className: "card-reveal-body", children: [
          /* @__PURE__ */ t.jsxs("div", { className: "card-reveal-top", children: [
            /* @__PURE__ */ t.jsx("div", { className: "card-reveal-icon", "aria-hidden": "true", dangerouslySetInnerHTML: { __html: d } }),
            /* @__PURE__ */ t.jsx("span", { className: "card-reveal-kind t-micro", children: m }),
            g && /* @__PURE__ */ t.jsx("span", { className: "card-reveal-sequence t-micro ink-3", children: g })
          ] }),
          /* @__PURE__ */ t.jsx("h3", { className: "t-section card-reveal-name", id: O ? "card-reveal-title" : void 0, children: S }),
          /* @__PURE__ */ t.jsxs("div", { className: "card-reveal-foot", children: [
            T && /* @__PURE__ */ t.jsxs("div", { className: "card-reveal-outcome", children: [
              /* @__PURE__ */ t.jsx("span", { className: "card-reveal-outcome-label t-micro ink-3", children: T.label }),
              /* @__PURE__ */ t.jsx("strong", { className: "card-reveal-amount " + u, children: T.amount })
            ] }),
            O && /* @__PURE__ */ t.jsx("button", { className: "card-reveal-btn", id: "card-reveal-ok", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro", children: "TAP TO CONTINUE" }) })
          ] })
        ] })
      ]
    }
  );
}
function eb({ copy: i, armed: u, onCancel: o, onConfirm: d }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "bank-body", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "bank-head", children: [
      /* @__PURE__ */ t.jsx("span", { className: "bank-icon", children: "!" }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("div", { className: "t-micro red", children: "VOLUNTARY EXIT" }),
        /* @__PURE__ */ t.jsx("h3", { className: "t-section bank-title", id: "bankruptcy-card-title", children: "Leave the table?" })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 bank-copy", children: i }),
    /* @__PURE__ */ t.jsxs("div", { className: "bank-actions", "data-armed": u ? "1" : void 0, children: [
      /* @__PURE__ */ t.jsx("button", { className: "cta-red bank-btn", id: "bank-retire-confirm", onClick: (m) => d(m.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: u ? "Confirm Retire" : "Retire / Hand Over Assets" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "bank-retire-cancel", onClick: o, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Keep Playing" }) })
    ] })
  ] });
}
function mm({ type: i }) {
  const u = i === "note", o = u ? ["1111111111", "1..2222..1", "1.2.22.2.1", "1..2222..1", "1111111111"] : [".11111.", "1222221", "1233321", "1222221", "1222221", "1111111"], d = u ? { 1: "var(--green-status,#35a653)", 2: "var(--theme-icon-secondary,#f0d9ac)" } : { 1: "var(--theme-chest-frame,#5c5033)", 2: "var(--theme-icon-primary,#cfa75f)", 3: "var(--theme-icon-secondary,#f0d9ac)" }, m = o[0].length;
  return /* @__PURE__ */ t.jsx("svg", { width: m * 5, height: o.length * 5, viewBox: "0 0 " + m + " " + o.length, shapeRendering: "crispEdges", "aria-hidden": "true", children: o.flatMap((g, S) => Array.from(g, (T, O) => d[T] ? /* @__PURE__ */ t.jsx("rect", { x: O, y: S, width: "1", height: "1", fill: d[T] }, O + ":" + S) : null)) });
}
function hm({ id: i, label: u, extra: o = "", onClick: d }) {
  return /* @__PURE__ */ t.jsx("button", { className: ["btn-dark surface-close", o].filter(Boolean).join(" "), id: i, type: "button", "aria-label": u, title: u, onClick: d, children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) });
}
function Lf({ id: i, label: u, value: o, options: d }) {
  const m = d.find((g) => String(g.value) === String(o)) || d[0];
  return /* @__PURE__ */ t.jsxs("div", { className: "parlor-dropdown ", "data-dropdown": i, children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: u }),
    /* @__PURE__ */ t.jsxs("button", { className: "parlor-dropdown-trigger field", id: i + "-trigger", type: "button", "aria-label": u, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": i + "-menu", children: [
      /* @__PURE__ */ t.jsx("span", { "data-dropdown-value": "", children: m?.label || "SELECT" }),
      /* @__PURE__ */ t.jsx("span", { className: "parlor-dropdown-caret", "aria-hidden": "true", children: "▾" })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "parlor-dropdown-menu", id: i + "-menu", role: "listbox", tabIndex: -1, hidden: !0, children: d.map((g) => /* @__PURE__ */ t.jsx("button", { className: "parlor-dropdown-option", type: "button", role: "option", "aria-selected": String(g.value) === String(m?.value), "data-dropdown-value-option": g.value, children: g.label }, g.value)) })
  ] });
}
function pm({ id: i, deeds: u, selected: o }) {
  const d = u.filter((g) => o.includes(g.i)), m = d.length ? d.length + " SELECTED · " + d.map((g) => g.name).join(", ") : "SELECT DEEDS…";
  return /* @__PURE__ */ t.jsxs("div", { className: "financing-collateral-picker", "data-collateral-root": "", children: [
    /* @__PURE__ */ t.jsx("label", { className: "t-label f11 g-muted", htmlFor: i + "-trigger", children: "COLLATERAL · OPTIONAL" }),
    /* @__PURE__ */ t.jsx("input", { className: "field financing-collateral-trigger", type: "text", id: i + "-trigger", "data-collateral-trigger": "", readOnly: !0, "aria-readonly": "true", "aria-label": "Choose collateral deeds. " + m, "aria-expanded": "false", "aria-controls": i + "-panel", placeholder: m }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-collateral-panel", id: i + "-panel", "data-collateral-panel": "", hidden: !0, children: /* @__PURE__ */ t.jsxs("fieldset", { className: "financing-collateral-options", id: i + "-options", children: [
      /* @__PURE__ */ t.jsx("legend", { className: "t-micro g400", children: "ELIGIBLE DEEDS · SELECT ANY" }),
      u.length ? u.map((g) => /* @__PURE__ */ t.jsxs("label", { className: "financing-collateral-option", "data-collateral-option": "", children: [
        /* @__PURE__ */ t.jsx("input", { type: "checkbox", "data-finance-collateral": i === "finance-collateral" ? "" : void 0, "data-negotiation-field": i === "negotiation-collateral" ? i : void 0, value: g.i, defaultChecked: o.includes(g.i) }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g100", "data-collateral-name": "", children: g.name }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "$" + g.price.toLocaleString() })
      ] }, g.i)) : /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "NO ELIGIBLE DEEDS" })
    ] }) })
  ] });
}
function bm({ kicker: i, title: u, focal: o, metrics: d, copy: m, note: g }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    u && /* @__PURE__ */ t.jsxs("div", { className: "financing-preview-head", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: i }),
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: u })
    ] }),
    o && /* @__PURE__ */ t.jsxs("div", { className: "financing-focal", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: o[0] }),
      /* @__PURE__ */ t.jsx("strong", { className: "slip-amount g050", children: o[1] })
    ] }),
    d && /* @__PURE__ */ t.jsx("div", { className: "financing-metrics", children: d.map(([S, T]) => /* @__PURE__ */ t.jsxs("div", { children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: S }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: T })
    ] }, S)) }),
    m && /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 financing-preview-copy", children: m }),
    g && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 financing-preview-note", children: g })
  ] });
}
function ab({ view: i, title: u, children: o }) {
  const d = i === "deal", m = i === "negotiate";
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "slip-rail slip-rail-gold" }),
    /* @__PURE__ */ t.jsxs("div", { className: "financing-body" + (d ? " financing-body-contract" : ""), tabIndex: d ? 0 : void 0, role: d ? "region" : void 0, "aria-label": d ? "Active contract terms and repayment" : void 0, children: [
      /* @__PURE__ */ t.jsxs("div", { className: "financing-head" + (d ? " financing-head-contract" : ""), children: [
        d ? /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "financing-card-title", children: u }) : /* @__PURE__ */ t.jsxs("div", { className: "slip-head", children: [
          /* @__PURE__ */ t.jsx("span", { className: "slip-icon", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx(mm, { type: "note" }) }),
          /* @__PURE__ */ t.jsxs("div", { children: [
            /* @__PURE__ */ t.jsx("div", { className: "t-micro g400", children: m ? "DEAL NEGOTIATION · COUNTER TERMS" : "PARLOR DEAL BUILDER · LIVE TERMS" }),
            /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "financing-card-title", children: u })
          ] })
        ] }),
        m && /* @__PURE__ */ t.jsx("span", { className: "t-micro financing-badge", children: "COUNTEROFFER" }),
        /* @__PURE__ */ t.jsx(hm, { id: "financing-close", label: "Close financing dialog", extra: "financing-close" })
      ] }),
      m && /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 financing-description", id: "financing-card-description", children: "No cash moves until the original proposer accepts your revised terms." }),
      o
    ] })
  ] });
}
function Bf({ id: i, label: u, value: o, error: d, min: m, max: g, unit: S }) {
  const T = /* @__PURE__ */ t.jsx("input", { className: "field", id: i, type: "number", min: m, max: g, step: "1", defaultValue: o, "aria-invalid": !!d, "aria-describedby": i + "-error" });
  return /* @__PURE__ */ t.jsxs("div", { className: "financing-field", children: [
    /* @__PURE__ */ t.jsx("label", { className: "t-label f11 g-muted", htmlFor: i, children: u }),
    S ? /* @__PURE__ */ t.jsxs("div", { className: "financing-number", children: [
      T,
      /* @__PURE__ */ t.jsx("span", { "aria-hidden": "true", children: S })
    ] }) : T,
    /* @__PURE__ */ t.jsx("p", { className: "t-micro red", id: i + "-error", children: d })
  ] });
}
function lb(i) {
  return /* @__PURE__ */ t.jsxs("section", { className: "financing-surface-body financing-builder", "aria-labelledby": "financing-offer-heading", children: [
    /* @__PURE__ */ t.jsx("div", { className: "financing-mode-tabs", id: "financing-mode-tabs", role: "tablist", "aria-label": "Financing mode", children: ["loan", "equity"].map((u) => /* @__PURE__ */ t.jsxs("button", { className: "financing-mode-tab" + (u === i.mode ? " is-active" : ""), type: "button", role: "tab", id: "financing-tab-" + u, "aria-controls": "financing-mode-panel", tabIndex: u === i.mode ? 0 : -1, "aria-selected": u === i.mode, "data-financing-mode": u, children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: u === "loan" ? "LOAN" : "RENT SHARE" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro", children: u === "loan" ? "FIXED RETURN" : "TEMPORARY · PASSIVE" })
    ] }, u)) }),
    /* @__PURE__ */ t.jsx("h3", { className: "sr-only", id: "financing-offer-heading", children: "Financing offer builder" }),
    /* @__PURE__ */ t.jsxs("div", { className: "financing-form", id: "financing-mode-panel", tabIndex: 0, role: "tabpanel", "aria-labelledby": "financing-tab-" + i.mode, children: [
      /* @__PURE__ */ t.jsx(Lf, { ...i.recipient }),
      i.property && /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        !i.hasProperty && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "NO ELIGIBLE DEEDS · PICK ANOTHER PLAYER" }),
        /* @__PURE__ */ t.jsx(Lf, { ...i.property })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "financing-field", children: [
        /* @__PURE__ */ t.jsx("label", { className: "t-label f11 g-muted", htmlFor: "finance-amount", children: "Cash advanced / contributed" }),
        /* @__PURE__ */ t.jsx("input", { className: "field", id: "finance-amount", type: "number", min: "1", step: "1", defaultValue: i.amount, "aria-invalid": !!i.amountError, "aria-describedby": i.amountError ? "finance-amount-error" : void 0 }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro red financing-amount-error", id: "finance-amount-error", role: "status", children: i.amountError })
      ] }),
      /* @__PURE__ */ t.jsx("div", { id: "financing-mode-fields", children: i.mode === "loan" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsxs("div", { className: "financing-field-grid", children: [
          /* @__PURE__ */ t.jsx(Bf, { id: "finance-loan-rate", label: "Total interest %", value: i.rate, error: i.rateError, min: 0, max: 100 }),
          /* @__PURE__ */ t.jsx(Bf, { id: "finance-loan-duration", label: "Duration in rounds", value: i.duration, error: i.durationError, min: 1, max: 20, unit: "ROUNDS" })
        ] }),
        /* @__PURE__ */ t.jsx(pm, { id: "finance-collateral", deeds: i.deeds, selected: i.selected })
      ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsxs("div", { className: "financing-field", children: [
          /* @__PURE__ */ t.jsxs("label", { className: "t-label f11 g-muted", htmlFor: "finance-equity-share", children: [
            "Share of collected rent ",
            /* @__PURE__ */ t.jsx("output", { id: "finance-equity-share-output", children: i.share + "%" })
          ] }),
          /* @__PURE__ */ t.jsx("div", { className: "financing-range", children: /* @__PURE__ */ t.jsx("input", { id: "finance-equity-share", type: "range", min: "5", max: "100", step: "5", defaultValue: i.share }) })
        ] }),
        /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "Duration in rounds" }),
          /* @__PURE__ */ t.jsxs("div", { className: "financing-number", children: [
            /* @__PURE__ */ t.jsx("input", { className: "field", id: "finance-equity-duration", type: "number", min: "1", max: "20", step: "1", defaultValue: i.equityDuration }),
            /* @__PURE__ */ t.jsx("span", { "aria-hidden": "true", children: "ROUNDS" })
          ] })
        ] })
      ] }) })
    ] }),
    /* @__PURE__ */ t.jsx("section", { className: "financing-preview", id: "financing-preview", tabIndex: 0, "aria-label": "Contract preview", "aria-live": "polite", children: /* @__PURE__ */ t.jsx(bm, { ...i.slip }) }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-actions is-solo", children: /* @__PURE__ */ t.jsx("button", { className: "cta-red" + (i.blocked ? " financing-disabled-action" : ""), id: "financing-send", type: "button", disabled: i.blocked, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "SEND CONTRACT" }) }) })
  ] });
}
function kt({ id: i, label: u, value: o, min: d, max: m, step: g = 1 }) {
  return /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: u }),
    /* @__PURE__ */ t.jsx("input", { className: "field", id: i, "data-negotiation-field": i, type: "number", min: d, max: m, step: g, defaultValue: o })
  ] });
}
function tb(i) {
  return /* @__PURE__ */ t.jsxs("section", { className: "financing-surface-body financing-builder", "aria-labelledby": "financing-negotiate-heading", children: [
    /* @__PURE__ */ t.jsx("h3", { className: "sr-only", id: "financing-negotiate-heading", children: (i.adjusting ? "Adjust" : "Counter") + " the " + i.label + " deal" }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-form", tabIndex: 0, role: "region", "aria-label": "Financing terms", children: i.kind === "equity-transfer" ? /* @__PURE__ */ t.jsxs("div", { className: "financing-field-grid", children: [
      /* @__PURE__ */ t.jsx(kt, { id: "negotiation-transfer-share", label: "SHARE TO TRANSFER (%)", min: 5, max: i.transferMaxShare, value: i.transferShare, step: 1 }),
      /* @__PURE__ */ t.jsx(kt, { id: "negotiation-transfer-price", label: "PRICE ($)", min: 1, value: i.transferPrice })
    ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsxs("div", { className: "financing-field-grid", children: [
        /* @__PURE__ */ t.jsx(kt, { id: "negotiation-amount", label: "Cash advanced / contributed", min: 1, value: i.amount }),
        /* @__PURE__ */ t.jsx(kt, { id: "negotiation-duration", label: "Duration in rounds", min: 1, max: 20, value: i.duration })
      ] }),
      i.kind === "equity" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsx(kt, { id: "negotiation-equity-share", label: "Share of collected rent %", value: i.share, min: 5, max: 100, step: 5 }),
        i.deeds.length ? /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "Recipient deed" }),
          /* @__PURE__ */ t.jsx("select", { className: "field", id: "negotiation-property", "data-negotiation-field": "negotiation-property", defaultValue: i.property ?? i.deeds[0]?.i, children: i.deeds.map((u) => /* @__PURE__ */ t.jsx("option", { value: u.i, children: u.name + " · $" + u.price }, u.i)) })
        ] }) : /* @__PURE__ */ t.jsxs("div", { className: "financing-field", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "Recipient deed" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro red", children: "NO ELIGIBLE DEEDS" })
        ] }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: i.disclosure })
      ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsx(kt, { id: "negotiation-premium", label: "Total interest %", value: i.rate, min: 0, max: 100 }),
        /* @__PURE__ */ t.jsx(pm, { id: "negotiation-collateral", deeds: i.collateral, selected: i.selected })
      ] })
    ] }) }),
    /* @__PURE__ */ t.jsx("section", { className: "financing-preview", id: "negotiation-preview", tabIndex: 0, "aria-label": "Counteroffer preview", "aria-live": "polite", children: /* @__PURE__ */ t.jsx(bm, { ...i.slip }) }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-actions is-solo", children: /* @__PURE__ */ t.jsx("button", { className: "cta-red", id: "financing-negotiate-send", type: "button", disabled: i.blocked, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: i.adjusting ? "SEND ADJUSTMENT" : "SEND COUNTER" }) }) })
  ] });
}
function gm({ enabled: i }) {
  return i ? /* @__PURE__ */ t.jsx("div", { className: "financing-surface-actions", children: /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-financing-view": "builder", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "SHAPE NEW DEAL" }) }) }) : null;
}
function nb({ enabled: i, contracts: u }) {
  return /* @__PURE__ */ t.jsxs("section", { className: "financing-surface-body", "aria-labelledby": "financing-missing-heading", children: [
    /* @__PURE__ */ t.jsx("div", { className: "financing-surface-kicker", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "NOT AVAILABLE" }) }),
    /* @__PURE__ */ t.jsx("h3", { className: "t-section g100", id: "financing-missing-heading", children: "No live contract selected" }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 financing-surface-copy", children: "Pick a live deal below, or shape a new one on the offer surface." }),
    u.length ? /* @__PURE__ */ t.jsx("div", { className: "financing-surface-actions", children: u.map((o) => /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-financing-pick": o.value, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: o.label }) }, o.value)) }) : /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "NO LIVE CONTRACTS." }),
    /* @__PURE__ */ t.jsx(gm, { enabled: i })
  ] });
}
function qf(i) {
  const u = "financing-repay-" + i.id;
  return /* @__PURE__ */ t.jsxs("div", { className: "contract-repay-panel", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "contract-repay-heading", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "MAKE A PAYMENT" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "UP TO $" + i.max.toLocaleString() })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "contract-repay-controls", children: [
      /* @__PURE__ */ t.jsx("label", { className: "t-label f11 g-muted", htmlFor: u, children: "Payment amount" }),
      /* @__PURE__ */ t.jsx("input", { className: "field contract-repay-input", id: u, "data-contract-repay-amount": "", type: "number", min: "1", max: i.max, step: "1", defaultValue: i.max, inputMode: "numeric" }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red", type: "button", "data-financing-repay": i.id, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "REPAY CONTRACT" }) }),
      i.paymentStatus && /* @__PURE__ */ t.jsx("p", { className: "t-micro green", role: "status", "aria-live": "polite", children: i.paymentStatus })
    ] })
  ] });
}
function Yf({ progress: i }) {
  return i ? /* @__PURE__ */ t.jsxs("div", { className: "financing-repayment-progress", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "financing-repayment-labels", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "REPAID" }),
      /* @__PURE__ */ t.jsxs("strong", { className: "t-label f12 g100", children: [
        "$" + i.paid.toLocaleString() + " ",
        /* @__PURE__ */ t.jsx("span", { className: "ink-3", children: "of $" + i.total.toLocaleString() })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-ownership-bar financing-repayment-track", role: "progressbar", "aria-label": "Contract repayment progress", "aria-valuemin": 0, "aria-valuemax": i.total, "aria-valuenow": i.paid, children: /* @__PURE__ */ t.jsx("span", { className: "financing-ownership-primary", style: { width: i.pct + "%" } }) }),
    /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: i.pct + "% paid" })
  ] }) : null;
}
function Gf({ rows: i, css: u }) {
  return /* @__PURE__ */ t.jsx("dl", { className: u, children: i.map(([o, d]) => /* @__PURE__ */ t.jsxs("div", { children: [
    /* @__PURE__ */ t.jsx("dt", { className: "t-micro ink-3", children: o }),
    /* @__PURE__ */ t.jsx("dd", { className: "t-label f12 g100", children: d })
  ] }, o)) });
}
function ib({ items: i }) {
  return /* @__PURE__ */ t.jsx(t.Fragment, { children: i.map((u) => /* @__PURE__ */ t.jsxs("details", { className: "equity-transfer-composer", children: [
    /* @__PURE__ */ t.jsx("summary", { children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "TRANSFER YOUR " + u.name + " SHARE · " + u.available + "% AVAILABLE" }) }),
    /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "The buyer receives passive rights for the share's remaining duration. Nothing moves until the offer is accepted." }),
    /* @__PURE__ */ t.jsxs("form", { "data-equity-transfer-form": "", "data-contract-id": u.id, "data-tile-index": u.tile, children: [
      /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "BUYER" }),
        /* @__PURE__ */ t.jsxs("select", { className: "field", name: "toPlayerId", required: !0, defaultValue: "", children: [
          /* @__PURE__ */ t.jsx("option", { value: "", children: "SELECT A PLAYER" }),
          u.buyers.map((o) => /* @__PURE__ */ t.jsx("option", { value: o.value, children: o.label }, o.value))
        ] })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "SHARE TO TRANSFER (%)" }),
        /* @__PURE__ */ t.jsx("input", { className: "field", type: "number", name: "sharePct", min: "5", max: u.available, step: "1", defaultValue: Math.min(10, u.available), required: !0 })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: "financing-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "PRICE ($)" }),
        /* @__PURE__ */ t.jsx("input", { className: "field", type: "number", name: "price", min: "1", step: "1", defaultValue: "1", required: !0 })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "submit", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "SEND TRANSFER OFFER" }) })
    ] })
  ] }, u.id)) });
}
function Vf({ m: i, details: u }) {
  const o = [i.owner, ...i.holders];
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "financing-ownership-bar", children: o.map((d, m) => /* @__PURE__ */ t.jsx("span", { style: { width: d.pct + "%", background: d.color } }, d.id + ":" + m)) }),
    /* @__PURE__ */ t.jsx("div", { className: "financing-owner-list", children: o.map((d, m) => /* @__PURE__ */ t.jsxs("div", { children: [
      /* @__PURE__ */ t.jsx("span", { className: "ownership-avatar", style: { background: d.color } }),
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: d.name + " · " + d.pct + "%" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: d.right })
    ] }, d.id + ":" + m)) }),
    u && /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsx("div", { className: "financing-rights-grid", children: [["BASE RENT $" + i.rent, "$" + i.rent], ["BUILDING RIGHTS", i.control], ["SALE PROCEEDS", i.split], ["DURATION", i.duration]].map(([d, m], g) => /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: d }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 " + (g === 1 ? "green" : "g100"), children: m })
      ] }, d)) }),
      i.deeds.length > 1 && /* @__PURE__ */ t.jsx("div", { className: "financing-surface-actions", children: i.deeds.map((d) => /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-financing-deed": d.value, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: d.label }) }, d.value)) })
    ] }),
    /* @__PURE__ */ t.jsx(ib, { items: i.transfers })
  ] });
}
function sb(i) {
  const u = i.kind === "equity", o = i.status === "active", d = i.status === "due";
  return /* @__PURE__ */ t.jsxs("section", { className: "financing-surface-body financing-contract-detail " + (o ? "financing-active-ledger " : "") + "financing-contract-" + i.kind, "aria-labelledby": "financing-deal-heading", children: [
    o ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsxs("div", { className: "financing-ledger-parties", id: "financing-deal-heading", children: [
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u ? "INVESTOR" : "LENDER" }),
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: i.parties[0] })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u ? "PROPERTY OWNER" : "BORROWER" }),
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: i.parties[1] })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro green", children: "ACTIVE" })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "financing-ledger-main", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "financing-ledger-account", children: [
          /* @__PURE__ */ t.jsxs("div", { className: "financing-ledger-balance", children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: i.figLabel }),
            /* @__PURE__ */ t.jsx("strong", { className: "t-money g100", children: i.figure })
          ] }),
          /* @__PURE__ */ t.jsx(Gf, { rows: i.terms, css: "financing-ledger-rows" }),
          !u && /* @__PURE__ */ t.jsx(Yf, { progress: i.progress })
        ] }),
        /* @__PURE__ */ t.jsxs("aside", { className: "financing-ledger-action", children: [
          /* @__PURE__ */ t.jsx("h4", { className: "t-label f12 g100", children: i.rights[0] }),
          /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: i.rights[1] }),
          i.canPay ? /* @__PURE__ */ t.jsx(qf, { ...i }) : !u && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: i.parties[1] + " makes payments on this contract." })
        ] })
      ] }),
      i.ownership && /* @__PURE__ */ t.jsxs("div", { className: "financing-ledger-ownership", children: [
        /* @__PURE__ */ t.jsx("h4", { className: "t-label f12 g100", children: "Current ownership" }),
        /* @__PURE__ */ t.jsx(Vf, { m: i.ownership, details: !1 })
      ] })
    ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsxs("div", { id: "financing-deal-heading", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "financing-surface-kicker", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "DEAL · LIVE" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-label f11 " + (d ? "red" : "green"), children: i.status.toUpperCase() + " · " + i.cure })
        ] }),
        /* @__PURE__ */ t.jsx("h3", { className: "t-section g100", children: i.title })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "financing-default-amount", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.figLabel }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-money " + (u ? "green" : "red"), children: i.figure })
      ] }),
      /* @__PURE__ */ t.jsx(Gf, { rows: i.terms, css: "financing-contract-terms" }),
      /* @__PURE__ */ t.jsx(Yf, { progress: i.progress }),
      d && /* @__PURE__ */ t.jsx("p", { className: "t-micro red", children: i.cure }),
      i.ownership && /* @__PURE__ */ t.jsx(Vf, { m: i.ownership, details: !0 }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 financing-surface-copy", id: "financing-card-description", children: i.rights[1] }),
      i.canPay ? /* @__PURE__ */ t.jsx("div", { className: "financing-surface-actions", children: /* @__PURE__ */ t.jsx(qf, { ...i }) }) : /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "NO PAYMENT DUE ON THIS DEAL." })
    ] }),
    /* @__PURE__ */ t.jsx(gm, { enabled: i.enabled })
  ] });
}
function cb(i) {
  return /* @__PURE__ */ t.jsx(ab, { title: i.title, view: i.shell, children: i.kind === "builder" ? /* @__PURE__ */ t.jsx(lb, { ...i.data }) : i.kind === "negotiate" ? /* @__PURE__ */ t.jsx(tb, { ...i.data }) : i.kind === "ledger" ? /* @__PURE__ */ t.jsx(sb, { ...i.data }) : /* @__PURE__ */ t.jsx(nb, { ...i.data }) });
}
function ub(i) {
  return /* @__PURE__ */ t.jsxs("div", { className: "deal-detail-body", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "deal-detail-head", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "deal-detail-title-wrap", children: [
        /* @__PURE__ */ t.jsx("img", { className: "deal-detail-mark", src: "/assets/negotiation.svg", alt: "", "aria-hidden": "true" }),
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: i.status }),
          /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "deal-detail-title", children: i.title })
        ] })
      ] }),
      /* @__PURE__ */ t.jsx(hm, { id: "deal-detail-close", label: "Close deal details", onClick: i.onClose })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "deal-detail-terms", children: i.terms.map((u, o) => /* @__PURE__ */ t.jsx("span", { className: "deal-term t-label f11 g100", children: u }, o)) }),
    /* @__PURE__ */ t.jsxs("p", { className: "t-body ink-2 deal-detail-copy", children: [
      /* @__PURE__ */ t.jsx("span", { id: "deal-unavailable-reason", children: i.notice }),
      " " + i.disclosure + " No cash moves until acceptance."
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "deal-detail-actions", children: i.actions.map((u) => /* @__PURE__ */ t.jsx("button", { className: u.primary ? "cta-red" : "btn-dark", type: "button", "data-deal-action": u.action, disabled: !!u.reason, "aria-describedby": u.reason ? "deal-unavailable-reason" : void 0, title: u.reason || void 0, onClick: (o) => i.onAction(u.action, o.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: u.primary ? "cta-text cta-text-sm" : "t-label f11", children: u.label }) }, u.action)) })
  ] });
}
var Nu = { exports: {} }, w = {};
var wf;
function rb() {
  if (wf) return w;
  wf = 1;
  var i = /* @__PURE__ */ Symbol.for("react.transitional.element"), u = /* @__PURE__ */ Symbol.for("react.portal"), o = /* @__PURE__ */ Symbol.for("react.fragment"), d = /* @__PURE__ */ Symbol.for("react.strict_mode"), m = /* @__PURE__ */ Symbol.for("react.profiler"), g = /* @__PURE__ */ Symbol.for("react.consumer"), S = /* @__PURE__ */ Symbol.for("react.context"), T = /* @__PURE__ */ Symbol.for("react.forward_ref"), O = /* @__PURE__ */ Symbol.for("react.suspense"), v = /* @__PURE__ */ Symbol.for("react.memo"), z = /* @__PURE__ */ Symbol.for("react.lazy"), _ = /* @__PURE__ */ Symbol.for("react.activity"), $ = Symbol.iterator;
  function Le(b) {
    return b === null || typeof b != "object" ? null : (b = $ && b[$] || b["@@iterator"], typeof b == "function" ? b : null);
  }
  var Ve = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, Be = Object.assign, za = {};
  function Pe(b, D, U) {
    this.props = b, this.context = D, this.refs = za, this.updater = U || Ve;
  }
  Pe.prototype.isReactComponent = {}, Pe.prototype.setState = function(b, D) {
    if (typeof b != "object" && typeof b != "function" && b != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, b, D, "setState");
  }, Pe.prototype.forceUpdate = function(b) {
    this.updater.enqueueForceUpdate(this, b, "forceUpdate");
  };
  function Ia() {
  }
  Ia.prototype = Pe.prototype;
  function Ue(b, D, U) {
    this.props = b, this.context = D, this.refs = za, this.updater = U || Ve;
  }
  var da = Ue.prototype = new Ia();
  da.constructor = Ue, Be(da, Pe.prototype), da.isPureReactComponent = !0;
  var Ta = Array.isArray;
  function we() {
  }
  var P = { H: null, A: null, T: null, S: null }, Xe = Object.prototype.hasOwnProperty;
  function Aa(b, D, U) {
    var L = U.ref;
    return {
      $$typeof: i,
      type: b,
      key: D,
      ref: L !== void 0 ? L : null,
      props: U
    };
  }
  function Ql(b, D) {
    return Aa(b.type, D, b.props);
  }
  function Oa(b) {
    return typeof b == "object" && b !== null && b.$$typeof === i;
  }
  function Qe(b) {
    var D = { "=": "=0", ":": "=2" };
    return "$" + b.replace(/[=:]/g, function(U) {
      return D[U];
    });
  }
  var Tl = /\/+/g;
  function Ma(b, D) {
    return typeof b == "object" && b !== null && b.key != null ? Qe("" + b.key) : D.toString(36);
  }
  function ya(b) {
    switch (b.status) {
      case "fulfilled":
        return b.value;
      case "rejected":
        throw b.reason;
      default:
        switch (typeof b.status == "string" ? b.then(we, we) : (b.status = "pending", b.then(
          function(D) {
            b.status === "pending" && (b.status = "fulfilled", b.value = D);
          },
          function(D) {
            b.status === "pending" && (b.status = "rejected", b.reason = D);
          }
        )), b.status) {
          case "fulfilled":
            return b.value;
          case "rejected":
            throw b.reason;
        }
    }
    throw b;
  }
  function R(b, D, U, L, X) {
    var K = typeof b;
    (K === "undefined" || K === "boolean") && (b = null);
    var ne = !1;
    if (b === null) ne = !0;
    else
      switch (K) {
        case "bigint":
        case "string":
        case "number":
          ne = !0;
          break;
        case "object":
          switch (b.$$typeof) {
            case i:
            case u:
              ne = !0;
              break;
            case z:
              return ne = b._init, R(
                ne(b._payload),
                D,
                U,
                L,
                X
              );
          }
      }
    if (ne)
      return X = X(b), ne = L === "" ? "." + Ma(b, 0) : L, Ta(X) ? (U = "", ne != null && (U = ne.replace(Tl, "$&/") + "/"), R(X, D, U, "", function(_t) {
        return _t;
      })) : X != null && (Oa(X) && (X = Ql(
        X,
        U + (X.key == null || b && b.key === X.key ? "" : ("" + X.key).replace(
          Tl,
          "$&/"
        ) + "/") + ne
      )), D.push(X)), 1;
    ne = 0;
    var qe = L === "" ? "." : L + ":";
    if (Ta(b))
      for (var xe = 0; xe < b.length; xe++)
        L = b[xe], K = qe + Ma(L, xe), ne += R(
          L,
          D,
          U,
          K,
          X
        );
    else if (xe = Le(b), typeof xe == "function")
      for (b = xe.call(b), xe = 0; !(L = b.next()).done; )
        L = L.value, K = qe + Ma(L, xe++), ne += R(
          L,
          D,
          U,
          K,
          X
        );
    else if (K === "object") {
      if (typeof b.then == "function")
        return R(
          ya(b),
          D,
          U,
          L,
          X
        );
      throw D = String(b), Error(
        "Objects are not valid as a React child (found: " + (D === "[object Object]" ? "object with keys {" + Object.keys(b).join(", ") + "}" : D) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return ne;
  }
  function M(b, D, U) {
    if (b == null) return b;
    var L = [], X = 0;
    return R(b, L, "", "", function(K) {
      return D.call(U, K, X++);
    }), L;
  }
  function V(b) {
    if (b._status === -1) {
      var D = b._result;
      D = D(), D.then(
        function(U) {
          (b._status === 0 || b._status === -1) && (b._status = 1, b._result = U);
        },
        function(U) {
          (b._status === 0 || b._status === -1) && (b._status = 2, b._result = U);
        }
      ), b._status === -1 && (b._status = 0, b._result = D);
    }
    if (b._status === 1) return b._result.default;
    throw b._result;
  }
  var ce = typeof reportError == "function" ? reportError : function(b) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var D = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof b == "object" && b !== null && typeof b.message == "string" ? String(b.message) : String(b),
        error: b
      });
      if (!window.dispatchEvent(D)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", b);
      return;
    }
    console.error(b);
  }, oe = {
    map: M,
    forEach: function(b, D, U) {
      M(
        b,
        function() {
          D.apply(this, arguments);
        },
        U
      );
    },
    count: function(b) {
      var D = 0;
      return M(b, function() {
        D++;
      }), D;
    },
    toArray: function(b) {
      return M(b, function(D) {
        return D;
      }) || [];
    },
    only: function(b) {
      if (!Oa(b))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return b;
    }
  };
  return w.Activity = _, w.Children = oe, w.Component = Pe, w.Fragment = o, w.Profiler = m, w.PureComponent = Ue, w.StrictMode = d, w.Suspense = O, w.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = P, w.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(b) {
      return P.H.useMemoCache(b);
    }
  }, w.cache = function(b) {
    return function() {
      return b.apply(null, arguments);
    };
  }, w.cacheSignal = function() {
    return null;
  }, w.cloneElement = function(b, D, U) {
    if (b == null)
      throw Error(
        "The argument must be a React element, but you passed " + b + "."
      );
    var L = Be({}, b.props), X = b.key;
    if (D != null)
      for (K in D.key !== void 0 && (X = "" + D.key), D)
        !Xe.call(D, K) || K === "key" || K === "__self" || K === "__source" || K === "ref" && D.ref === void 0 || (L[K] = D[K]);
    var K = arguments.length - 2;
    if (K === 1) L.children = U;
    else if (1 < K) {
      for (var ne = Array(K), qe = 0; qe < K; qe++)
        ne[qe] = arguments[qe + 2];
      L.children = ne;
    }
    return Aa(b.type, X, L);
  }, w.createContext = function(b) {
    return b = {
      $$typeof: S,
      _currentValue: b,
      _currentValue2: b,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, b.Provider = b, b.Consumer = {
      $$typeof: g,
      _context: b
    }, b;
  }, w.createElement = function(b, D, U) {
    var L, X = {}, K = null;
    if (D != null)
      for (L in D.key !== void 0 && (K = "" + D.key), D)
        Xe.call(D, L) && L !== "key" && L !== "__self" && L !== "__source" && (X[L] = D[L]);
    var ne = arguments.length - 2;
    if (ne === 1) X.children = U;
    else if (1 < ne) {
      for (var qe = Array(ne), xe = 0; xe < ne; xe++)
        qe[xe] = arguments[xe + 2];
      X.children = qe;
    }
    if (b && b.defaultProps)
      for (L in ne = b.defaultProps, ne)
        X[L] === void 0 && (X[L] = ne[L]);
    return Aa(b, K, X);
  }, w.createRef = function() {
    return { current: null };
  }, w.forwardRef = function(b) {
    return { $$typeof: T, render: b };
  }, w.isValidElement = Oa, w.lazy = function(b) {
    return {
      $$typeof: z,
      _payload: { _status: -1, _result: b },
      _init: V
    };
  }, w.memo = function(b, D) {
    return {
      $$typeof: v,
      type: b,
      compare: D === void 0 ? null : D
    };
  }, w.startTransition = function(b) {
    var D = P.T, U = {};
    P.T = U;
    try {
      var L = b(), X = P.S;
      X !== null && X(U, L), typeof L == "object" && L !== null && typeof L.then == "function" && L.then(we, ce);
    } catch (K) {
      ce(K);
    } finally {
      D !== null && U.types !== null && (D.types = U.types), P.T = D;
    }
  }, w.unstable_useCacheRefresh = function() {
    return P.H.useCacheRefresh();
  }, w.use = function(b) {
    return P.H.use(b);
  }, w.useActionState = function(b, D, U) {
    return P.H.useActionState(b, D, U);
  }, w.useCallback = function(b, D) {
    return P.H.useCallback(b, D);
  }, w.useContext = function(b) {
    return P.H.useContext(b);
  }, w.useDebugValue = function() {
  }, w.useDeferredValue = function(b, D) {
    return P.H.useDeferredValue(b, D);
  }, w.useEffect = function(b, D) {
    return P.H.useEffect(b, D);
  }, w.useEffectEvent = function(b) {
    return P.H.useEffectEvent(b);
  }, w.useId = function() {
    return P.H.useId();
  }, w.useImperativeHandle = function(b, D, U) {
    return P.H.useImperativeHandle(b, D, U);
  }, w.useInsertionEffect = function(b, D) {
    return P.H.useInsertionEffect(b, D);
  }, w.useLayoutEffect = function(b, D) {
    return P.H.useLayoutEffect(b, D);
  }, w.useMemo = function(b, D) {
    return P.H.useMemo(b, D);
  }, w.useOptimistic = function(b, D) {
    return P.H.useOptimistic(b, D);
  }, w.useReducer = function(b, D, U) {
    return P.H.useReducer(b, D, U);
  }, w.useRef = function(b) {
    return P.H.useRef(b);
  }, w.useState = function(b) {
    return P.H.useState(b);
  }, w.useSyncExternalStore = function(b, D, U) {
    return P.H.useSyncExternalStore(
      b,
      D,
      U
    );
  }, w.useTransition = function() {
    return P.H.useTransition();
  }, w.version = "19.2.0", w;
}
var Xf;
function Cu() {
  return Xf || (Xf = 1, Nu.exports = rb()), Nu.exports;
}
var Te = Cu();
const Dt = (i) => "$" + i.toLocaleString();
function xm({ title: i, kicker: u, onClose: o }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-head", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "slip-head", children: [
      /* @__PURE__ */ t.jsx("span", { className: "slip-icon", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx(mm, { type: "chest" }) }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: u }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "sponsorship-card-title", children: i })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", id: "sponsorship-close", onClick: o, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "CLOSE" }) })
  ] });
}
function db(i) {
  const [u, o] = Te.useState("gift"), [d, m] = Te.useState(10), [g, S] = Te.useState("3"), T = u === "equity";
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx(xm, { title: i.title, kicker: "PURCHASE FUNDING", onClose: i.onClose }),
    /* @__PURE__ */ t.jsxs("p", { className: "t-body ink-2", children: [
      "Price ",
      /* @__PURE__ */ t.jsx("strong", { children: Dt(i.price) }),
      ". Ask the table to chip in."
    ] }),
    /* @__PURE__ */ t.jsxs("form", { className: "sponsorship-request-form", "data-sponsorship-request-form": "", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-mode-preview", "aria-live": "polite", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "FUNDING SUMMARY" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", "data-sponsorship-mode-summary": "", children: i.summary(u, d, Number(g)) })
      ] }),
      /* @__PURE__ */ t.jsxs("fieldset", { className: "sponsorship-mode-options", children: [
        /* @__PURE__ */ t.jsx("legend", { className: "t-label f11 g-muted", children: "FUNDING MODE" }),
        ["gift", "equity"].map((O) => /* @__PURE__ */ t.jsxs("label", { children: [
          /* @__PURE__ */ t.jsx("input", { type: "radio", name: "mode", value: O, checked: u === O, onChange: () => o(O) }),
          /* @__PURE__ */ t.jsxs("span", { children: [
            /* @__PURE__ */ t.jsx("strong", { className: "t-label f11 g100", children: O === "gift" ? "GIFT" : "RENT SHARE" }),
            /* @__PURE__ */ t.jsx("small", { className: "t-micro ink-3", children: O === "gift" ? "No ownership or rent share." : "One investor reserves cash for a passive rent share." })
          ] })
        ] }, O))
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: "financing-field sponsorship-share-field", "data-equity-share-field": "", hidden: !T, children: [
        /* @__PURE__ */ t.jsxs("span", { className: "t-label f11 g-muted", children: [
          "Investor share of collected rent ",
          /* @__PURE__ */ t.jsx("output", { id: "sponsorship-share-output", children: d + "%" })
        ] }),
        /* @__PURE__ */ t.jsx("input", { className: "field", type: "range", name: "sharePct", min: "5", max: "100", step: "5", value: d, onChange: (O) => m(Number(O.currentTarget.value)), disabled: !T })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: "financing-field sponsorship-share-field", "data-equity-duration-field": "", hidden: !T, children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g-muted", children: "Duration in rounds" }),
        /* @__PURE__ */ t.jsx("input", { className: "field", name: "durationRounds", type: "number", min: "1", max: "20", step: "1", value: g, onChange: (O) => S(O.currentTarget.value), disabled: !T })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", "data-sponsorship-rent-terms": "", hidden: !T, children: i.disclosure }),
      /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "Cash stays in escrow until you accept. You pay any remainder." }),
      /* @__PURE__ */ t.jsx("div", { className: "sponsorship-actions", children: /* @__PURE__ */ t.jsx("button", { className: "cta-red", type: "submit", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "REQUEST FUNDING" }) }) })
    ] })
  ] });
}
function ob(i) {
  if (i.buyer) return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-sponsorship-action": "decline", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "CANCEL REQUEST" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red", type: "button", "data-sponsorship-action": "accept", disabled: !!i.acceptReason, "aria-describedby": i.acceptReason ? "sponsorship-accept-reason" : void 0, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "ACCEPT & BUY" }) })
    ] }),
    i.acceptReason && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 sponsorship-accept-reason", id: "sponsorship-accept-reason", children: i.acceptReason })
  ] });
  if (i.mine) return /* @__PURE__ */ t.jsx("div", { className: "sponsorship-actions", children: /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-sponsorship-action": "withdraw", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "WITHDRAW " + i.mine }) }) });
  if (!i.financeEnabled) return null;
  if (i.locked) return /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 sponsorship-investor-locked", children: "ONE INVESTOR HAS RESERVED THIS RENT SHARE OFFER." });
  const u = Math.max(1, i.needed);
  return /* @__PURE__ */ t.jsxs("form", { className: "sponsorship-contribute", "data-sponsorship-form": "", children: [
    /* @__PURE__ */ t.jsx("label", { className: "t-label f11 g-muted", htmlFor: "sponsorship-amount", children: i.equity ? "INVESTMENT AMOUNT" : "CONTRIBUTE" }),
    /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-contribute-row", children: [
      /* @__PURE__ */ t.jsx("input", { className: "field", id: "sponsorship-amount", name: "amount", type: "number", min: "1", max: u, step: "1", defaultValue: u, inputMode: "numeric" }, u),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red", type: "submit", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: i.equity ? "RESERVE INVESTMENT" : "RESERVE" }) })
    ] })
  ] });
}
function fb(i) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx(xm, { title: i.title, kicker: i.equity ? "RENT SHARE PURCHASE · ESCROWED" : "COMMUNITY FINANCE · ESCROWED", onClose: i.onClose }),
    /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-funding-type " + (i.equity ? "is-equity" : "is-gift"), children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "FUNDING TYPE" }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: i.summary }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.equity ? "ONE INVESTOR · BUYER COVERS ANY REMAINDER" : "CONTRIBUTIONS STAY IN ESCROW UNTIL SETTLEMENT" })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "sponsorship-bar", role: "img", "aria-label": i.percent + "% of the price reserved", style: { "--fill": i.percent + "%" }, children: /* @__PURE__ */ t.jsx("span", {}) }),
    /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-meter", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "PURCHASE PRICE" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-money g100", children: Dt(i.price) })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "RESERVED" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-money green", children: Dt(i.reserved) })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "STILL NEEDED" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-money " + (i.needed ? "red" : "green"), children: Dt(i.needed) })
      ] })
    ] }),
    i.equity && /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-equity-terms", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "INVESTOR RENT SHARE" }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: i.share + "%" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "BUYER CONTRIBUTION AT ACCEPTANCE" }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: Dt(Math.max(0, i.price - i.reserved)) })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 sponsorship-copy", children: i.copy }),
    i.equity && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: i.disclosure }),
    /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-list", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: i.equity ? "INVESTOR RESERVATION" : "RESERVATIONS" }),
      i.contributors.length ? i.contributors.map((u, o) => /* @__PURE__ */ t.jsxs("div", { className: "sponsorship-row", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g100", children: u.name }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 green", children: Dt(u.amount) })
      ] }, o)) : /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "NO CONTRIBUTIONS YET." })
    ] }),
    !i.financeEnabled && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "Enable Player Finance in the lobby to request new funding." }),
    /* @__PURE__ */ t.jsx(ob, { ...i })
  ] });
}
function mb(i) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "slip-rail slip-rail-gold" }),
    /* @__PURE__ */ t.jsx("div", { className: "sponsorship-body", children: i.kind === "request" ? /* @__PURE__ */ t.jsx(db, { ...i }) : /* @__PURE__ */ t.jsx(fb, { ...i }) })
  ] });
}
var Su = { exports: {} }, _e = {};
var Qf;
function hb() {
  if (Qf) return _e;
  Qf = 1;
  var i = Cu();
  function u(O) {
    var v = "https://react.dev/errors/" + O;
    if (1 < arguments.length) {
      v += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var z = 2; z < arguments.length; z++)
        v += "&args[]=" + encodeURIComponent(arguments[z]);
    }
    return "Minified React error #" + O + "; visit " + v + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function o() {
  }
  var d = {
    d: {
      f: o,
      r: function() {
        throw Error(u(522));
      },
      D: o,
      C: o,
      L: o,
      m: o,
      X: o,
      S: o,
      M: o
    },
    p: 0,
    findDOMNode: null
  }, m = /* @__PURE__ */ Symbol.for("react.portal");
  function g(O, v, z) {
    var _ = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return {
      $$typeof: m,
      key: _ == null ? null : "" + _,
      children: O,
      containerInfo: v,
      implementation: z
    };
  }
  var S = i.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function T(O, v) {
    if (O === "font") return "";
    if (typeof v == "string")
      return v === "use-credentials" ? v : "";
  }
  return _e.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = d, _e.createPortal = function(O, v) {
    var z = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!v || v.nodeType !== 1 && v.nodeType !== 9 && v.nodeType !== 11)
      throw Error(u(299));
    return g(O, v, null, z);
  }, _e.flushSync = function(O) {
    var v = S.T, z = d.p;
    try {
      if (S.T = null, d.p = 2, O) return O();
    } finally {
      S.T = v, d.p = z, d.d.f();
    }
  }, _e.preconnect = function(O, v) {
    typeof O == "string" && (v ? (v = v.crossOrigin, v = typeof v == "string" ? v === "use-credentials" ? v : "" : void 0) : v = null, d.d.C(O, v));
  }, _e.prefetchDNS = function(O) {
    typeof O == "string" && d.d.D(O);
  }, _e.preinit = function(O, v) {
    if (typeof O == "string" && v && typeof v.as == "string") {
      var z = v.as, _ = T(z, v.crossOrigin), $ = typeof v.integrity == "string" ? v.integrity : void 0, Le = typeof v.fetchPriority == "string" ? v.fetchPriority : void 0;
      z === "style" ? d.d.S(
        O,
        typeof v.precedence == "string" ? v.precedence : void 0,
        {
          crossOrigin: _,
          integrity: $,
          fetchPriority: Le
        }
      ) : z === "script" && d.d.X(O, {
        crossOrigin: _,
        integrity: $,
        fetchPriority: Le,
        nonce: typeof v.nonce == "string" ? v.nonce : void 0
      });
    }
  }, _e.preinitModule = function(O, v) {
    if (typeof O == "string")
      if (typeof v == "object" && v !== null) {
        if (v.as == null || v.as === "script") {
          var z = T(
            v.as,
            v.crossOrigin
          );
          d.d.M(O, {
            crossOrigin: z,
            integrity: typeof v.integrity == "string" ? v.integrity : void 0,
            nonce: typeof v.nonce == "string" ? v.nonce : void 0
          });
        }
      } else v == null && d.d.M(O);
  }, _e.preload = function(O, v) {
    if (typeof O == "string" && typeof v == "object" && v !== null && typeof v.as == "string") {
      var z = v.as, _ = T(z, v.crossOrigin);
      d.d.L(O, z, {
        crossOrigin: _,
        integrity: typeof v.integrity == "string" ? v.integrity : void 0,
        nonce: typeof v.nonce == "string" ? v.nonce : void 0,
        type: typeof v.type == "string" ? v.type : void 0,
        fetchPriority: typeof v.fetchPriority == "string" ? v.fetchPriority : void 0,
        referrerPolicy: typeof v.referrerPolicy == "string" ? v.referrerPolicy : void 0,
        imageSrcSet: typeof v.imageSrcSet == "string" ? v.imageSrcSet : void 0,
        imageSizes: typeof v.imageSizes == "string" ? v.imageSizes : void 0,
        media: typeof v.media == "string" ? v.media : void 0
      });
    }
  }, _e.preloadModule = function(O, v) {
    if (typeof O == "string")
      if (v) {
        var z = T(v.as, v.crossOrigin);
        d.d.m(O, {
          as: typeof v.as == "string" && v.as !== "script" ? v.as : void 0,
          crossOrigin: z,
          integrity: typeof v.integrity == "string" ? v.integrity : void 0
        });
      } else d.d.m(O);
  }, _e.requestFormReset = function(O) {
    d.d.r(O);
  }, _e.unstable_batchedUpdates = function(O, v) {
    return O(v);
  }, _e.useFormState = function(O, v, z) {
    return S.H.useFormState(O, v, z);
  }, _e.useFormStatus = function() {
    return S.H.useHostTransitionStatus();
  }, _e.version = "19.2.0", _e;
}
var Zf;
function vm() {
  if (Zf) return Su.exports;
  Zf = 1;
  function i() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(i);
      } catch (u) {
        console.error(u);
      }
  }
  return i(), Su.exports = hb(), Su.exports;
}
var pb = vm();
const bb = /* @__PURE__ */ new Set(["mortgage", "unmortgage", "build-house", "sell-house"]);
function gb(i) {
  return bb.has(i);
}
function xb(i, u) {
  switch (i) {
    case "purchase-property":
    case "decline-property":
      return typeof u.tileIndex == "number" ? { event: i, payload: { ...u, tileIndex: u.tileIndex } } : null;
    case "auction-bid":
      return typeof u.amount == "number" ? { event: i, payload: { ...u, amount: u.amount } } : null;
    case "manage-property": {
      const { action: o, tileIndex: d } = u;
      return typeof d != "number" || !gb(o) ? null : { event: i, payload: { ...u, tileIndex: d, action: o } };
    }
    default:
      return null;
  }
}
function vb(i, u) {
  switch (i) {
    case "start-game":
    case "pay-jail-fine":
    case "use-jail-free":
    case "declare-bankruptcy":
      return { event: i, payload: u };
    case "roll-dice":
    case "end-turn":
      return typeof u.requestId == "string" ? { event: i, payload: { ...u, requestId: u.requestId } } : null;
    default:
      return xb(i, u);
  }
}
function Ox(i, u, o, d) {
  const m = vb(i, u);
  return m ? (d(m.event, m.payload, o), !0) : !1;
}
function jb(i) {
  return typeof i == "object" && i !== null && !Array.isArray(i);
}
function yb(i, u, o) {
  const d = i.turnOrder.length ? i.turnOrder : i.players.map((g) => g.id), m = [...i.players].sort((g, S) => g.id === S.id ? 0 : g.id === u ? -1 : S.id === u ? 1 : d.indexOf(g.id) - d.indexOf(S.id));
  return Object.freeze(m.map((g) => Object.freeze({
    serverId: g.id,
    clientViewId: o(g),
    cash: g.cash,
    position: g.position
  })));
}
function Nb(i, u) {
  const o = {}, d = {}, m = {};
  for (const g of i) {
    const S = g.ownerId ? u.get(g.ownerId) : void 0;
    S !== void 0 && (o[g.index] = S), d[g.index] = Number(g.houseCount) || 0, g.mortgaged && (m[g.index] = !0);
  }
  return { owners: o, houses: d, mortgaged: m };
}
function Sb(i, u) {
  return !u || !jb(i) || i.playerId !== u || typeof i.tileIndex != "number" ? null : Number.isSafeInteger(i.tileIndex) && i.tileIndex >= 0 ? i.tileIndex : null;
}
function Eb(i) {
  return i.awaitingEndTurn || i.hasRolled && !i.extraRollPending ? "end" : "roll";
}
function Tb({ game: i }, u) {
  const o = u ? i.players.find((z) => z.clientId === u)?.id : void 0, d = (z) => z.id === o ? "p1" : z.id, m = yb(i, o, d), g = new Map(m.map((z) => [z.serverId, z.clientViewId])), { owners: S, houses: T, mortgaged: O } = Nb(i.tiles, g), v = Sb(i.pendingPurchaseOffer, o);
  return Object.freeze({
    seats: m,
    owners: Object.freeze(S),
    houses: Object.freeze(T),
    mortgaged: Object.freeze(O),
    jail: Object.freeze(Object.fromEntries(i.players.filter((z) => z.inJail).map((z) => [d(z), Number(z.jailTurns) || 1]))),
    turnIndex: Math.max(0, m.findIndex((z) => z.serverId === i.currentPlayerId)),
    turnStage: Eb(i),
    pendingBuyTile: v
  });
}
const zn = (i) => ({ ok: !1, reason: i }), Ut = (i) => typeof i == "object" && i !== null && !Array.isArray(i), El = (i) => typeof i == "string" && i.length > 0, as = (i) => i === null || El(i), Mt = (i) => typeof i == "number" && Number.isFinite(i), ls = (i) => Mt(i) && Number.isSafeInteger(i) && i >= 0, Mn = (i) => typeof i == "boolean", jm = (i) => Array.isArray(i) && i.length === 2 && i.every((u) => ls(u) && u <= 6) && i[0] === 0 == (i[1] === 0);
function Ab(i, u) {
  return i === "public" ? u === null : i === "private" && El(u);
}
function Ob(i) {
  return Ut(i) && El(i.id) && typeof i.nickname == "string" && ls(i.position) && Mt(i.cash) && Mn(i.disconnected) && Mn(i.accountLinked) && (i.accountId === void 0 || as(i.accountId)) && (i.clientId === void 0 || El(i.clientId));
}
function Kf(i) {
  return Array.isArray(i) && i.every(Ob) && new Set(i.map((u) => u.id)).size === i.length;
}
function Jf(i, u) {
  const o = i.filter((d) => d.clientId !== void 0);
  return o.length > 1 || u !== void 0 && o.some((d) => d.clientId !== u) ? !1 : i.every((d) => d.clientId !== void 0 || d.accountId == null && !["marketPositions", "items", "bankAccount", "bankAccountTier"].some((m) => Object.hasOwn(d, m)));
}
function Rb(i) {
  return Array.isArray(i) && i.length > 0 && i.every((u, o) => Ut(u) && u.index === o && typeof u.name == "string" && El(u.type) && as(u.ownerId));
}
function Cb(i) {
  return i === null || Ut(i) && ls(i.id) && El(i.actorId) && jm(i.dice) && Mt(i.startedAt) && Mt(i.readyAt) && i.readyAt >= i.startedAt;
}
function kb(i) {
  return Ut(i) && Mt(i.serverTime);
}
function Db(i) {
  return !Ut(i) || !Ab(i.visibility, i.roomCode) || typeof i.roomName != "string" ? !1 : as(i.hostId) && Mn(i.started);
}
function zb(i, u) {
  return !Ut(i) || !Mn(i.started) || u !== i.started ? !1 : (i.startedAt === null || Mt(i.startedAt)) && El(i.boardVariant);
}
function Mb(i, u) {
  return i.length === u.size && i.every((o) => u.has(o.id));
}
function Ub(i, u, o, d) {
  return !Jf(i, d) || !Jf(u, d) ? !1 : i.every((m) => m.clientId === o.get(m.id)?.clientId);
}
function _b(i) {
  return !as(i.currentPlayerId) || !Array.isArray(i.turnOrder) || !i.turnOrder.every(El) || !Mn(i.hasRolled) ? !1 : ls(i.diceRollSequence) && jm(i.lastDice);
}
function Hb(i) {
  if (!kb(i)) return zn("envelope");
  const { room: u, game: o } = i;
  return Db(u) ? zb(o, u.started) ? { ok: !0, value: { room: u, game: o } } : zn("game") : zn("room");
}
function Lb(i, u) {
  const o = i.room.players, d = i.game.players;
  if (!Kf(o) || !Kf(d)) return "seats";
  const m = new Map(d.map((g) => [g.id, g]));
  return Mb(o, m) ? Ub(o, d, m, u) ? null : "viewer" : "seats";
}
function Bb(i) {
  return Rb(i.tiles) ? _b(i) ? Cb(i.presentation) ? null : "presentation" : "turn" : "board";
}
function qb(i, u) {
  const o = Hb(i);
  if (!o.ok) return o;
  const d = Lb(o.value, u);
  if (d) return zn(d);
  const m = Bb(o.value.game);
  return m ? zn(m) : { ok: !0, value: i };
}
function Rx(i) {
  let u = !1;
  return (o) => {
    const d = i.viewerClientId(), m = qb(o, d);
    if (!m.ok) {
      u || (u = !0, i.warn(m.reason));
      return;
    }
    u = !1, i.apply(m.value, Tb(m.value, d)), i.reconcile(m.value);
  };
}
var Eu = { exports: {} }, kn = {}, Tu = { exports: {} }, Au = {};
var Ff;
function Yb() {
  return Ff || (Ff = 1, (function(i) {
    function u(R, M) {
      var V = R.length;
      R.push(M);
      e: for (; 0 < V; ) {
        var ce = V - 1 >>> 1, oe = R[ce];
        if (0 < m(oe, M))
          R[ce] = M, R[V] = oe, V = ce;
        else break e;
      }
    }
    function o(R) {
      return R.length === 0 ? null : R[0];
    }
    function d(R) {
      if (R.length === 0) return null;
      var M = R[0], V = R.pop();
      if (V !== M) {
        R[0] = V;
        e: for (var ce = 0, oe = R.length, b = oe >>> 1; ce < b; ) {
          var D = 2 * (ce + 1) - 1, U = R[D], L = D + 1, X = R[L];
          if (0 > m(U, V))
            L < oe && 0 > m(X, U) ? (R[ce] = X, R[L] = V, ce = L) : (R[ce] = U, R[D] = V, ce = D);
          else if (L < oe && 0 > m(X, V))
            R[ce] = X, R[L] = V, ce = L;
          else break e;
        }
      }
      return M;
    }
    function m(R, M) {
      var V = R.sortIndex - M.sortIndex;
      return V !== 0 ? V : R.id - M.id;
    }
    if (i.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var g = performance;
      i.unstable_now = function() {
        return g.now();
      };
    } else {
      var S = Date, T = S.now();
      i.unstable_now = function() {
        return S.now() - T;
      };
    }
    var O = [], v = [], z = 1, _ = null, $ = 3, Le = !1, Ve = !1, Be = !1, za = !1, Pe = typeof setTimeout == "function" ? setTimeout : null, Ia = typeof clearTimeout == "function" ? clearTimeout : null, Ue = typeof setImmediate < "u" ? setImmediate : null;
    function da(R) {
      for (var M = o(v); M !== null; ) {
        if (M.callback === null) d(v);
        else if (M.startTime <= R)
          d(v), M.sortIndex = M.expirationTime, u(O, M);
        else break;
        M = o(v);
      }
    }
    function Ta(R) {
      if (Be = !1, da(R), !Ve)
        if (o(O) !== null)
          Ve = !0, we || (we = !0, Qe());
        else {
          var M = o(v);
          M !== null && ya(Ta, M.startTime - R);
        }
    }
    var we = !1, P = -1, Xe = 5, Aa = -1;
    function Ql() {
      return za ? !0 : !(i.unstable_now() - Aa < Xe);
    }
    function Oa() {
      if (za = !1, we) {
        var R = i.unstable_now();
        Aa = R;
        var M = !0;
        try {
          e: {
            Ve = !1, Be && (Be = !1, Ia(P), P = -1), Le = !0;
            var V = $;
            try {
              a: {
                for (da(R), _ = o(O); _ !== null && !(_.expirationTime > R && Ql()); ) {
                  var ce = _.callback;
                  if (typeof ce == "function") {
                    _.callback = null, $ = _.priorityLevel;
                    var oe = ce(
                      _.expirationTime <= R
                    );
                    if (R = i.unstable_now(), typeof oe == "function") {
                      _.callback = oe, da(R), M = !0;
                      break a;
                    }
                    _ === o(O) && d(O), da(R);
                  } else d(O);
                  _ = o(O);
                }
                if (_ !== null) M = !0;
                else {
                  var b = o(v);
                  b !== null && ya(
                    Ta,
                    b.startTime - R
                  ), M = !1;
                }
              }
              break e;
            } finally {
              _ = null, $ = V, Le = !1;
            }
            M = void 0;
          }
        } finally {
          M ? Qe() : we = !1;
        }
      }
    }
    var Qe;
    if (typeof Ue == "function")
      Qe = function() {
        Ue(Oa);
      };
    else if (typeof MessageChannel < "u") {
      var Tl = new MessageChannel(), Ma = Tl.port2;
      Tl.port1.onmessage = Oa, Qe = function() {
        Ma.postMessage(null);
      };
    } else
      Qe = function() {
        Pe(Oa, 0);
      };
    function ya(R, M) {
      P = Pe(function() {
        R(i.unstable_now());
      }, M);
    }
    i.unstable_IdlePriority = 5, i.unstable_ImmediatePriority = 1, i.unstable_LowPriority = 4, i.unstable_NormalPriority = 3, i.unstable_Profiling = null, i.unstable_UserBlockingPriority = 2, i.unstable_cancelCallback = function(R) {
      R.callback = null;
    }, i.unstable_forceFrameRate = function(R) {
      0 > R || 125 < R ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : Xe = 0 < R ? Math.floor(1e3 / R) : 5;
    }, i.unstable_getCurrentPriorityLevel = function() {
      return $;
    }, i.unstable_next = function(R) {
      switch ($) {
        case 1:
        case 2:
        case 3:
          var M = 3;
          break;
        default:
          M = $;
      }
      var V = $;
      $ = M;
      try {
        return R();
      } finally {
        $ = V;
      }
    }, i.unstable_requestPaint = function() {
      za = !0;
    }, i.unstable_runWithPriority = function(R, M) {
      switch (R) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          R = 3;
      }
      var V = $;
      $ = R;
      try {
        return M();
      } finally {
        $ = V;
      }
    }, i.unstable_scheduleCallback = function(R, M, V) {
      var ce = i.unstable_now();
      switch (typeof V == "object" && V !== null ? (V = V.delay, V = typeof V == "number" && 0 < V ? ce + V : ce) : V = ce, R) {
        case 1:
          var oe = -1;
          break;
        case 2:
          oe = 250;
          break;
        case 5:
          oe = 1073741823;
          break;
        case 4:
          oe = 1e4;
          break;
        default:
          oe = 5e3;
      }
      return oe = V + oe, R = {
        id: z++,
        callback: M,
        priorityLevel: R,
        startTime: V,
        expirationTime: oe,
        sortIndex: -1
      }, V > ce ? (R.sortIndex = V, u(v, R), o(O) === null && R === o(v) && (Be ? (Ia(P), P = -1) : Be = !0, ya(Ta, V - ce))) : (R.sortIndex = oe, u(O, R), Ve || Le || (Ve = !0, we || (we = !0, Qe()))), R;
    }, i.unstable_shouldYield = Ql, i.unstable_wrapCallback = function(R) {
      var M = $;
      return function() {
        var V = $;
        $ = M;
        try {
          return R.apply(this, arguments);
        } finally {
          $ = V;
        }
      };
    };
  })(Au)), Au;
}
var $f;
function Gb() {
  return $f || ($f = 1, Tu.exports = Yb()), Tu.exports;
}
var Wf;
function Vb() {
  if (Wf) return kn;
  Wf = 1;
  var i = Gb(), u = Cu(), o = vm();
  function d(e) {
    var a = "https://react.dev/errors/" + e;
    if (1 < arguments.length) {
      a += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var l = 2; l < arguments.length; l++)
        a += "&args[]=" + encodeURIComponent(arguments[l]);
    }
    return "Minified React error #" + e + "; visit " + a + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function m(e) {
    return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11);
  }
  function g(e) {
    var a = e, l = e;
    if (e.alternate) for (; a.return; ) a = a.return;
    else {
      e = a;
      do
        a = e, (a.flags & 4098) !== 0 && (l = a.return), e = a.return;
      while (e);
    }
    return a.tag === 3 ? l : null;
  }
  function S(e) {
    if (e.tag === 13) {
      var a = e.memoizedState;
      if (a === null && (e = e.alternate, e !== null && (a = e.memoizedState)), a !== null) return a.dehydrated;
    }
    return null;
  }
  function T(e) {
    if (e.tag === 31) {
      var a = e.memoizedState;
      if (a === null && (e = e.alternate, e !== null && (a = e.memoizedState)), a !== null) return a.dehydrated;
    }
    return null;
  }
  function O(e) {
    if (g(e) !== e)
      throw Error(d(188));
  }
  function v(e) {
    var a = e.alternate;
    if (!a) {
      if (a = g(e), a === null) throw Error(d(188));
      return a !== e ? null : e;
    }
    for (var l = e, n = a; ; ) {
      var s = l.return;
      if (s === null) break;
      var c = s.alternate;
      if (c === null) {
        if (n = s.return, n !== null) {
          l = n;
          continue;
        }
        break;
      }
      if (s.child === c.child) {
        for (c = s.child; c; ) {
          if (c === l) return O(s), e;
          if (c === n) return O(s), a;
          c = c.sibling;
        }
        throw Error(d(188));
      }
      if (l.return !== n.return) l = s, n = c;
      else {
        for (var r = !1, f = s.child; f; ) {
          if (f === l) {
            r = !0, l = s, n = c;
            break;
          }
          if (f === n) {
            r = !0, n = s, l = c;
            break;
          }
          f = f.sibling;
        }
        if (!r) {
          for (f = c.child; f; ) {
            if (f === l) {
              r = !0, l = c, n = s;
              break;
            }
            if (f === n) {
              r = !0, n = c, l = s;
              break;
            }
            f = f.sibling;
          }
          if (!r) throw Error(d(189));
        }
      }
      if (l.alternate !== n) throw Error(d(190));
    }
    if (l.tag !== 3) throw Error(d(188));
    return l.stateNode.current === l ? e : a;
  }
  function z(e) {
    var a = e.tag;
    if (a === 5 || a === 26 || a === 27 || a === 6) return e;
    for (e = e.child; e !== null; ) {
      if (a = z(e), a !== null) return a;
      e = e.sibling;
    }
    return null;
  }
  var _ = Object.assign, $ = /* @__PURE__ */ Symbol.for("react.element"), Le = /* @__PURE__ */ Symbol.for("react.transitional.element"), Ve = /* @__PURE__ */ Symbol.for("react.portal"), Be = /* @__PURE__ */ Symbol.for("react.fragment"), za = /* @__PURE__ */ Symbol.for("react.strict_mode"), Pe = /* @__PURE__ */ Symbol.for("react.profiler"), Ia = /* @__PURE__ */ Symbol.for("react.consumer"), Ue = /* @__PURE__ */ Symbol.for("react.context"), da = /* @__PURE__ */ Symbol.for("react.forward_ref"), Ta = /* @__PURE__ */ Symbol.for("react.suspense"), we = /* @__PURE__ */ Symbol.for("react.suspense_list"), P = /* @__PURE__ */ Symbol.for("react.memo"), Xe = /* @__PURE__ */ Symbol.for("react.lazy"), Aa = /* @__PURE__ */ Symbol.for("react.activity"), Ql = /* @__PURE__ */ Symbol.for("react.memo_cache_sentinel"), Oa = Symbol.iterator;
  function Qe(e) {
    return e === null || typeof e != "object" ? null : (e = Oa && e[Oa] || e["@@iterator"], typeof e == "function" ? e : null);
  }
  var Tl = /* @__PURE__ */ Symbol.for("react.client.reference");
  function Ma(e) {
    if (e == null) return null;
    if (typeof e == "function")
      return e.$$typeof === Tl ? null : e.displayName || e.name || null;
    if (typeof e == "string") return e;
    switch (e) {
      case Be:
        return "Fragment";
      case Pe:
        return "Profiler";
      case za:
        return "StrictMode";
      case Ta:
        return "Suspense";
      case we:
        return "SuspenseList";
      case Aa:
        return "Activity";
    }
    if (typeof e == "object")
      switch (e.$$typeof) {
        case Ve:
          return "Portal";
        case Ue:
          return e.displayName || "Context";
        case Ia:
          return (e._context.displayName || "Context") + ".Consumer";
        case da:
          var a = e.render;
          return e = e.displayName, e || (e = a.displayName || a.name || "", e = e !== "" ? "ForwardRef(" + e + ")" : "ForwardRef"), e;
        case P:
          return a = e.displayName || null, a !== null ? a : Ma(e.type) || "Memo";
        case Xe:
          a = e._payload, e = e._init;
          try {
            return Ma(e(a));
          } catch {
          }
      }
    return null;
  }
  var ya = Array.isArray, R = u.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, M = o.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, V = {
    pending: !1,
    data: null,
    method: null,
    action: null
  }, ce = [], oe = -1;
  function b(e) {
    return { current: e };
  }
  function D(e) {
    0 > oe || (e.current = ce[oe], ce[oe] = null, oe--);
  }
  function U(e, a) {
    oe++, ce[oe] = e.current, e.current = a;
  }
  var L = b(null), X = b(null), K = b(null), ne = b(null);
  function qe(e, a) {
    switch (U(K, a), U(X, e), U(L, null), a.nodeType) {
      case 9:
      case 11:
        e = (e = a.documentElement) && (e = e.namespaceURI) ? af(e) : 0;
        break;
      default:
        if (e = a.tagName, a = a.namespaceURI)
          a = af(a), e = lf(a, e);
        else
          switch (e) {
            case "svg":
              e = 1;
              break;
            case "math":
              e = 2;
              break;
            default:
              e = 0;
          }
    }
    D(L), U(L, e);
  }
  function xe() {
    D(L), D(X), D(K);
  }
  function _t(e) {
    e.memoizedState !== null && U(ne, e);
    var a = L.current, l = lf(a, e.type);
    a !== l && (U(X, e), U(L, l));
  }
  function Un(e) {
    X.current === e && (D(L), D(X)), ne.current === e && (D(ne), Tn._currentValue = V);
  }
  var ts, ku;
  function Al(e) {
    if (ts === void 0)
      try {
        throw Error();
      } catch (l) {
        var a = l.stack.trim().match(/\n( *(at )?)/);
        ts = a && a[1] || "", ku = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
      }
    return `
` + ts + e + ku;
  }
  var ns = !1;
  function is(e, a) {
    if (!e || ns) return "";
    ns = !0;
    var l = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    try {
      var n = {
        DetermineComponentFrameRoot: function() {
          try {
            if (a) {
              var k = function() {
                throw Error();
              };
              if (Object.defineProperty(k.prototype, "props", {
                set: function() {
                  throw Error();
                }
              }), typeof Reflect == "object" && Reflect.construct) {
                try {
                  Reflect.construct(k, []);
                } catch (E) {
                  var N = E;
                }
                Reflect.construct(e, [], k);
              } else {
                try {
                  k.call();
                } catch (E) {
                  N = E;
                }
                e.call(k.prototype);
              }
            } else {
              try {
                throw Error();
              } catch (E) {
                N = E;
              }
              (k = e()) && typeof k.catch == "function" && k.catch(function() {
              });
            }
          } catch (E) {
            if (E && N && typeof E.stack == "string")
              return [E.stack, N.stack];
          }
          return [null, null];
        }
      };
      n.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
      var s = Object.getOwnPropertyDescriptor(
        n.DetermineComponentFrameRoot,
        "name"
      );
      s && s.configurable && Object.defineProperty(
        n.DetermineComponentFrameRoot,
        "name",
        { value: "DetermineComponentFrameRoot" }
      );
      var c = n.DetermineComponentFrameRoot(), r = c[0], f = c[1];
      if (r && f) {
        var h = r.split(`
`), y = f.split(`
`);
        for (s = n = 0; n < h.length && !h[n].includes("DetermineComponentFrameRoot"); )
          n++;
        for (; s < y.length && !y[s].includes(
          "DetermineComponentFrameRoot"
        ); )
          s++;
        if (n === h.length || s === y.length)
          for (n = h.length - 1, s = y.length - 1; 1 <= n && 0 <= s && h[n] !== y[s]; )
            s--;
        for (; 1 <= n && 0 <= s; n--, s--)
          if (h[n] !== y[s]) {
            if (n !== 1 || s !== 1)
              do
                if (n--, s--, 0 > s || h[n] !== y[s]) {
                  var A = `
` + h[n].replace(" at new ", " at ");
                  return e.displayName && A.includes("<anonymous>") && (A = A.replace("<anonymous>", e.displayName)), A;
                }
              while (1 <= n && 0 <= s);
            break;
          }
      }
    } finally {
      ns = !1, Error.prepareStackTrace = l;
    }
    return (l = e ? e.displayName || e.name : "") ? Al(l) : "";
  }
  function Nm(e, a) {
    switch (e.tag) {
      case 26:
      case 27:
      case 5:
        return Al(e.type);
      case 16:
        return Al("Lazy");
      case 13:
        return e.child !== a && a !== null ? Al("Suspense Fallback") : Al("Suspense");
      case 19:
        return Al("SuspenseList");
      case 0:
      case 15:
        return is(e.type, !1);
      case 11:
        return is(e.type.render, !1);
      case 1:
        return is(e.type, !0);
      case 31:
        return Al("Activity");
      default:
        return "";
    }
  }
  function Du(e) {
    try {
      var a = "", l = null;
      do
        a += Nm(e, l), l = e, e = e.return;
      while (e);
      return a;
    } catch (n) {
      return `
Error generating stack: ` + n.message + `
` + n.stack;
    }
  }
  var ss = Object.prototype.hasOwnProperty, cs = i.unstable_scheduleCallback, us = i.unstable_cancelCallback, Sm = i.unstable_shouldYield, Em = i.unstable_requestPaint, ea = i.unstable_now, Tm = i.unstable_getCurrentPriorityLevel, zu = i.unstable_ImmediatePriority, Mu = i.unstable_UserBlockingPriority, _n = i.unstable_NormalPriority, Am = i.unstable_LowPriority, Uu = i.unstable_IdlePriority, Om = i.log, Rm = i.unstable_setDisableYieldValue, Ht = null, aa = null;
  function Pa(e) {
    if (typeof Om == "function" && Rm(e), aa && typeof aa.setStrictMode == "function")
      try {
        aa.setStrictMode(Ht, e);
      } catch {
      }
  }
  var la = Math.clz32 ? Math.clz32 : Dm, Cm = Math.log, km = Math.LN2;
  function Dm(e) {
    return e >>>= 0, e === 0 ? 32 : 31 - (Cm(e) / km | 0) | 0;
  }
  var Hn = 256, Ln = 262144, Bn = 4194304;
  function Ol(e) {
    var a = e & 42;
    if (a !== 0) return a;
    switch (e & -e) {
      case 1:
        return 1;
      case 2:
        return 2;
      case 4:
        return 4;
      case 8:
        return 8;
      case 16:
        return 16;
      case 32:
        return 32;
      case 64:
        return 64;
      case 128:
        return 128;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
        return e & 261888;
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return e & 3932160;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return e & 62914560;
      case 67108864:
        return 67108864;
      case 134217728:
        return 134217728;
      case 268435456:
        return 268435456;
      case 536870912:
        return 536870912;
      case 1073741824:
        return 0;
      default:
        return e;
    }
  }
  function qn(e, a, l) {
    var n = e.pendingLanes;
    if (n === 0) return 0;
    var s = 0, c = e.suspendedLanes, r = e.pingedLanes;
    e = e.warmLanes;
    var f = n & 134217727;
    return f !== 0 ? (n = f & ~c, n !== 0 ? s = Ol(n) : (r &= f, r !== 0 ? s = Ol(r) : l || (l = f & ~e, l !== 0 && (s = Ol(l))))) : (f = n & ~c, f !== 0 ? s = Ol(f) : r !== 0 ? s = Ol(r) : l || (l = n & ~e, l !== 0 && (s = Ol(l)))), s === 0 ? 0 : a !== 0 && a !== s && (a & c) === 0 && (c = s & -s, l = a & -a, c >= l || c === 32 && (l & 4194048) !== 0) ? a : s;
  }
  function Lt(e, a) {
    return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & a) === 0;
  }
  function zm(e, a) {
    switch (e) {
      case 1:
      case 2:
      case 4:
      case 8:
      case 64:
        return a + 250;
      case 16:
      case 32:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return a + 5e3;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return -1;
      case 67108864:
      case 134217728:
      case 268435456:
      case 536870912:
      case 1073741824:
        return -1;
      default:
        return -1;
    }
  }
  function _u() {
    var e = Bn;
    return Bn <<= 1, (Bn & 62914560) === 0 && (Bn = 4194304), e;
  }
  function rs(e) {
    for (var a = [], l = 0; 31 > l; l++) a.push(e);
    return a;
  }
  function Bt(e, a) {
    e.pendingLanes |= a, a !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
  }
  function Mm(e, a, l, n, s, c) {
    var r = e.pendingLanes;
    e.pendingLanes = l, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= l, e.entangledLanes &= l, e.errorRecoveryDisabledLanes &= l, e.shellSuspendCounter = 0;
    var f = e.entanglements, h = e.expirationTimes, y = e.hiddenUpdates;
    for (l = r & ~l; 0 < l; ) {
      var A = 31 - la(l), k = 1 << A;
      f[A] = 0, h[A] = -1;
      var N = y[A];
      if (N !== null)
        for (y[A] = null, A = 0; A < N.length; A++) {
          var E = N[A];
          E !== null && (E.lane &= -536870913);
        }
      l &= ~k;
    }
    n !== 0 && Hu(e, n, 0), c !== 0 && s === 0 && e.tag !== 0 && (e.suspendedLanes |= c & ~(r & ~a));
  }
  function Hu(e, a, l) {
    e.pendingLanes |= a, e.suspendedLanes &= ~a;
    var n = 31 - la(a);
    e.entangledLanes |= a, e.entanglements[n] = e.entanglements[n] | 1073741824 | l & 261930;
  }
  function Lu(e, a) {
    var l = e.entangledLanes |= a;
    for (e = e.entanglements; l; ) {
      var n = 31 - la(l), s = 1 << n;
      s & a | e[n] & a && (e[n] |= a), l &= ~s;
    }
  }
  function Bu(e, a) {
    var l = a & -a;
    return l = (l & 42) !== 0 ? 1 : ds(l), (l & (e.suspendedLanes | a)) !== 0 ? 0 : l;
  }
  function ds(e) {
    switch (e) {
      case 2:
        e = 1;
        break;
      case 8:
        e = 4;
        break;
      case 32:
        e = 16;
        break;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        e = 128;
        break;
      case 268435456:
        e = 134217728;
        break;
      default:
        e = 0;
    }
    return e;
  }
  function os(e) {
    return e &= -e, 2 < e ? 8 < e ? (e & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
  }
  function qu() {
    var e = M.p;
    return e !== 0 ? e : (e = window.event, e === void 0 ? 32 : Af(e.type));
  }
  function Yu(e, a) {
    var l = M.p;
    try {
      return M.p = e, a();
    } finally {
      M.p = l;
    }
  }
  var el = Math.random().toString(36).slice(2), Ce = "__reactFiber$" + el, Ze = "__reactProps$" + el, Zl = "__reactContainer$" + el, fs = "__reactEvents$" + el, Um = "__reactListeners$" + el, _m = "__reactHandles$" + el, Gu = "__reactResources$" + el, qt = "__reactMarker$" + el;
  function ms(e) {
    delete e[Ce], delete e[Ze], delete e[fs], delete e[Um], delete e[_m];
  }
  function Kl(e) {
    var a = e[Ce];
    if (a) return a;
    for (var l = e.parentNode; l; ) {
      if (a = l[Zl] || l[Ce]) {
        if (l = a.alternate, a.child !== null || l !== null && l.child !== null)
          for (e = df(e); e !== null; ) {
            if (l = e[Ce]) return l;
            e = df(e);
          }
        return a;
      }
      e = l, l = e.parentNode;
    }
    return null;
  }
  function Jl(e) {
    if (e = e[Ce] || e[Zl]) {
      var a = e.tag;
      if (a === 5 || a === 6 || a === 13 || a === 31 || a === 26 || a === 27 || a === 3)
        return e;
    }
    return null;
  }
  function Yt(e) {
    var a = e.tag;
    if (a === 5 || a === 26 || a === 27 || a === 6) return e.stateNode;
    throw Error(d(33));
  }
  function Fl(e) {
    var a = e[Gu];
    return a || (a = e[Gu] = { hoistableStyles: /* @__PURE__ */ new Map(), hoistableScripts: /* @__PURE__ */ new Map() }), a;
  }
  function Oe(e) {
    e[qt] = !0;
  }
  var Vu = /* @__PURE__ */ new Set(), wu = {};
  function Rl(e, a) {
    $l(e, a), $l(e + "Capture", a);
  }
  function $l(e, a) {
    for (wu[e] = a, e = 0; e < a.length; e++)
      Vu.add(a[e]);
  }
  var Hm = RegExp(
    "^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"
  ), Xu = {}, Qu = {};
  function Lm(e) {
    return ss.call(Qu, e) ? !0 : ss.call(Xu, e) ? !1 : Hm.test(e) ? Qu[e] = !0 : (Xu[e] = !0, !1);
  }
  function Yn(e, a, l) {
    if (Lm(a))
      if (l === null) e.removeAttribute(a);
      else {
        switch (typeof l) {
          case "undefined":
          case "function":
          case "symbol":
            e.removeAttribute(a);
            return;
          case "boolean":
            var n = a.toLowerCase().slice(0, 5);
            if (n !== "data-" && n !== "aria-") {
              e.removeAttribute(a);
              return;
            }
        }
        e.setAttribute(a, "" + l);
      }
  }
  function Gn(e, a, l) {
    if (l === null) e.removeAttribute(a);
    else {
      switch (typeof l) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(a);
          return;
      }
      e.setAttribute(a, "" + l);
    }
  }
  function Ua(e, a, l, n) {
    if (n === null) e.removeAttribute(l);
    else {
      switch (typeof n) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(l);
          return;
      }
      e.setAttributeNS(a, l, "" + n);
    }
  }
  function oa(e) {
    switch (typeof e) {
      case "bigint":
      case "boolean":
      case "number":
      case "string":
      case "undefined":
        return e;
      case "object":
        return e;
      default:
        return "";
    }
  }
  function Zu(e) {
    var a = e.type;
    return (e = e.nodeName) && e.toLowerCase() === "input" && (a === "checkbox" || a === "radio");
  }
  function Bm(e, a, l) {
    var n = Object.getOwnPropertyDescriptor(
      e.constructor.prototype,
      a
    );
    if (!e.hasOwnProperty(a) && typeof n < "u" && typeof n.get == "function" && typeof n.set == "function") {
      var s = n.get, c = n.set;
      return Object.defineProperty(e, a, {
        configurable: !0,
        get: function() {
          return s.call(this);
        },
        set: function(r) {
          l = "" + r, c.call(this, r);
        }
      }), Object.defineProperty(e, a, {
        enumerable: n.enumerable
      }), {
        getValue: function() {
          return l;
        },
        setValue: function(r) {
          l = "" + r;
        },
        stopTracking: function() {
          e._valueTracker = null, delete e[a];
        }
      };
    }
  }
  function hs(e) {
    if (!e._valueTracker) {
      var a = Zu(e) ? "checked" : "value";
      e._valueTracker = Bm(
        e,
        a,
        "" + e[a]
      );
    }
  }
  function Ku(e) {
    if (!e) return !1;
    var a = e._valueTracker;
    if (!a) return !0;
    var l = a.getValue(), n = "";
    return e && (n = Zu(e) ? e.checked ? "true" : "false" : e.value), e = n, e !== l ? (a.setValue(e), !0) : !1;
  }
  function Vn(e) {
    if (e = e || (typeof document < "u" ? document : void 0), typeof e > "u") return null;
    try {
      return e.activeElement || e.body;
    } catch {
      return e.body;
    }
  }
  var qm = /[\n"\\]/g;
  function fa(e) {
    return e.replace(
      qm,
      function(a) {
        return "\\" + a.charCodeAt(0).toString(16) + " ";
      }
    );
  }
  function ps(e, a, l, n, s, c, r, f) {
    e.name = "", r != null && typeof r != "function" && typeof r != "symbol" && typeof r != "boolean" ? e.type = r : e.removeAttribute("type"), a != null ? r === "number" ? (a === 0 && e.value === "" || e.value != a) && (e.value = "" + oa(a)) : e.value !== "" + oa(a) && (e.value = "" + oa(a)) : r !== "submit" && r !== "reset" || e.removeAttribute("value"), a != null ? bs(e, r, oa(a)) : l != null ? bs(e, r, oa(l)) : n != null && e.removeAttribute("value"), s == null && c != null && (e.defaultChecked = !!c), s != null && (e.checked = s && typeof s != "function" && typeof s != "symbol"), f != null && typeof f != "function" && typeof f != "symbol" && typeof f != "boolean" ? e.name = "" + oa(f) : e.removeAttribute("name");
  }
  function Ju(e, a, l, n, s, c, r, f) {
    if (c != null && typeof c != "function" && typeof c != "symbol" && typeof c != "boolean" && (e.type = c), a != null || l != null) {
      if (!(c !== "submit" && c !== "reset" || a != null)) {
        hs(e);
        return;
      }
      l = l != null ? "" + oa(l) : "", a = a != null ? "" + oa(a) : l, f || a === e.value || (e.value = a), e.defaultValue = a;
    }
    n = n ?? s, n = typeof n != "function" && typeof n != "symbol" && !!n, e.checked = f ? e.checked : !!n, e.defaultChecked = !!n, r != null && typeof r != "function" && typeof r != "symbol" && typeof r != "boolean" && (e.name = r), hs(e);
  }
  function bs(e, a, l) {
    a === "number" && Vn(e.ownerDocument) === e || e.defaultValue === "" + l || (e.defaultValue = "" + l);
  }
  function Wl(e, a, l, n) {
    if (e = e.options, a) {
      a = {};
      for (var s = 0; s < l.length; s++)
        a["$" + l[s]] = !0;
      for (l = 0; l < e.length; l++)
        s = a.hasOwnProperty("$" + e[l].value), e[l].selected !== s && (e[l].selected = s), s && n && (e[l].defaultSelected = !0);
    } else {
      for (l = "" + oa(l), a = null, s = 0; s < e.length; s++) {
        if (e[s].value === l) {
          e[s].selected = !0, n && (e[s].defaultSelected = !0);
          return;
        }
        a !== null || e[s].disabled || (a = e[s]);
      }
      a !== null && (a.selected = !0);
    }
  }
  function Fu(e, a, l) {
    if (a != null && (a = "" + oa(a), a !== e.value && (e.value = a), l == null)) {
      e.defaultValue !== a && (e.defaultValue = a);
      return;
    }
    e.defaultValue = l != null ? "" + oa(l) : "";
  }
  function $u(e, a, l, n) {
    if (a == null) {
      if (n != null) {
        if (l != null) throw Error(d(92));
        if (ya(n)) {
          if (1 < n.length) throw Error(d(93));
          n = n[0];
        }
        l = n;
      }
      l == null && (l = ""), a = l;
    }
    l = oa(a), e.defaultValue = l, n = e.textContent, n === l && n !== "" && n !== null && (e.value = n), hs(e);
  }
  function Il(e, a) {
    if (a) {
      var l = e.firstChild;
      if (l && l === e.lastChild && l.nodeType === 3) {
        l.nodeValue = a;
        return;
      }
    }
    e.textContent = a;
  }
  var Ym = new Set(
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(
      " "
    )
  );
  function Wu(e, a, l) {
    var n = a.indexOf("--") === 0;
    l == null || typeof l == "boolean" || l === "" ? n ? e.setProperty(a, "") : a === "float" ? e.cssFloat = "" : e[a] = "" : n ? e.setProperty(a, l) : typeof l != "number" || l === 0 || Ym.has(a) ? a === "float" ? e.cssFloat = l : e[a] = ("" + l).trim() : e[a] = l + "px";
  }
  function Iu(e, a, l) {
    if (a != null && typeof a != "object")
      throw Error(d(62));
    if (e = e.style, l != null) {
      for (var n in l)
        !l.hasOwnProperty(n) || a != null && a.hasOwnProperty(n) || (n.indexOf("--") === 0 ? e.setProperty(n, "") : n === "float" ? e.cssFloat = "" : e[n] = "");
      for (var s in a)
        n = a[s], a.hasOwnProperty(s) && l[s] !== n && Wu(e, s, n);
    } else
      for (var c in a)
        a.hasOwnProperty(c) && Wu(e, c, a[c]);
  }
  function gs(e) {
    if (e.indexOf("-") === -1) return !1;
    switch (e) {
      case "annotation-xml":
      case "color-profile":
      case "font-face":
      case "font-face-src":
      case "font-face-uri":
      case "font-face-format":
      case "font-face-name":
      case "missing-glyph":
        return !1;
      default:
        return !0;
    }
  }
  var Gm = /* @__PURE__ */ new Map([
    ["acceptCharset", "accept-charset"],
    ["htmlFor", "for"],
    ["httpEquiv", "http-equiv"],
    ["crossOrigin", "crossorigin"],
    ["accentHeight", "accent-height"],
    ["alignmentBaseline", "alignment-baseline"],
    ["arabicForm", "arabic-form"],
    ["baselineShift", "baseline-shift"],
    ["capHeight", "cap-height"],
    ["clipPath", "clip-path"],
    ["clipRule", "clip-rule"],
    ["colorInterpolation", "color-interpolation"],
    ["colorInterpolationFilters", "color-interpolation-filters"],
    ["colorProfile", "color-profile"],
    ["colorRendering", "color-rendering"],
    ["dominantBaseline", "dominant-baseline"],
    ["enableBackground", "enable-background"],
    ["fillOpacity", "fill-opacity"],
    ["fillRule", "fill-rule"],
    ["floodColor", "flood-color"],
    ["floodOpacity", "flood-opacity"],
    ["fontFamily", "font-family"],
    ["fontSize", "font-size"],
    ["fontSizeAdjust", "font-size-adjust"],
    ["fontStretch", "font-stretch"],
    ["fontStyle", "font-style"],
    ["fontVariant", "font-variant"],
    ["fontWeight", "font-weight"],
    ["glyphName", "glyph-name"],
    ["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
    ["glyphOrientationVertical", "glyph-orientation-vertical"],
    ["horizAdvX", "horiz-adv-x"],
    ["horizOriginX", "horiz-origin-x"],
    ["imageRendering", "image-rendering"],
    ["letterSpacing", "letter-spacing"],
    ["lightingColor", "lighting-color"],
    ["markerEnd", "marker-end"],
    ["markerMid", "marker-mid"],
    ["markerStart", "marker-start"],
    ["overlinePosition", "overline-position"],
    ["overlineThickness", "overline-thickness"],
    ["paintOrder", "paint-order"],
    ["panose-1", "panose-1"],
    ["pointerEvents", "pointer-events"],
    ["renderingIntent", "rendering-intent"],
    ["shapeRendering", "shape-rendering"],
    ["stopColor", "stop-color"],
    ["stopOpacity", "stop-opacity"],
    ["strikethroughPosition", "strikethrough-position"],
    ["strikethroughThickness", "strikethrough-thickness"],
    ["strokeDasharray", "stroke-dasharray"],
    ["strokeDashoffset", "stroke-dashoffset"],
    ["strokeLinecap", "stroke-linecap"],
    ["strokeLinejoin", "stroke-linejoin"],
    ["strokeMiterlimit", "stroke-miterlimit"],
    ["strokeOpacity", "stroke-opacity"],
    ["strokeWidth", "stroke-width"],
    ["textAnchor", "text-anchor"],
    ["textDecoration", "text-decoration"],
    ["textRendering", "text-rendering"],
    ["transformOrigin", "transform-origin"],
    ["underlinePosition", "underline-position"],
    ["underlineThickness", "underline-thickness"],
    ["unicodeBidi", "unicode-bidi"],
    ["unicodeRange", "unicode-range"],
    ["unitsPerEm", "units-per-em"],
    ["vAlphabetic", "v-alphabetic"],
    ["vHanging", "v-hanging"],
    ["vIdeographic", "v-ideographic"],
    ["vMathematical", "v-mathematical"],
    ["vectorEffect", "vector-effect"],
    ["vertAdvY", "vert-adv-y"],
    ["vertOriginX", "vert-origin-x"],
    ["vertOriginY", "vert-origin-y"],
    ["wordSpacing", "word-spacing"],
    ["writingMode", "writing-mode"],
    ["xmlnsXlink", "xmlns:xlink"],
    ["xHeight", "x-height"]
  ]), Vm = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
  function wn(e) {
    return Vm.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
  }
  function _a() {
  }
  var xs = null;
  function vs(e) {
    return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
  }
  var Pl = null, et = null;
  function Pu(e) {
    var a = Jl(e);
    if (a && (e = a.stateNode)) {
      var l = e[Ze] || null;
      e: switch (e = a.stateNode, a.type) {
        case "input":
          if (ps(
            e,
            l.value,
            l.defaultValue,
            l.defaultValue,
            l.checked,
            l.defaultChecked,
            l.type,
            l.name
          ), a = l.name, l.type === "radio" && a != null) {
            for (l = e; l.parentNode; ) l = l.parentNode;
            for (l = l.querySelectorAll(
              'input[name="' + fa(
                "" + a
              ) + '"][type="radio"]'
            ), a = 0; a < l.length; a++) {
              var n = l[a];
              if (n !== e && n.form === e.form) {
                var s = n[Ze] || null;
                if (!s) throw Error(d(90));
                ps(
                  n,
                  s.value,
                  s.defaultValue,
                  s.defaultValue,
                  s.checked,
                  s.defaultChecked,
                  s.type,
                  s.name
                );
              }
            }
            for (a = 0; a < l.length; a++)
              n = l[a], n.form === e.form && Ku(n);
          }
          break e;
        case "textarea":
          Fu(e, l.value, l.defaultValue);
          break e;
        case "select":
          a = l.value, a != null && Wl(e, !!l.multiple, a, !1);
      }
    }
  }
  var js = !1;
  function er(e, a, l) {
    if (js) return e(a, l);
    js = !0;
    try {
      var n = e(a);
      return n;
    } finally {
      if (js = !1, (Pl !== null || et !== null) && (ki(), Pl && (a = Pl, e = et, et = Pl = null, Pu(a), e)))
        for (a = 0; a < e.length; a++) Pu(e[a]);
    }
  }
  function Gt(e, a) {
    var l = e.stateNode;
    if (l === null) return null;
    var n = l[Ze] || null;
    if (n === null) return null;
    l = n[a];
    e: switch (a) {
      case "onClick":
      case "onClickCapture":
      case "onDoubleClick":
      case "onDoubleClickCapture":
      case "onMouseDown":
      case "onMouseDownCapture":
      case "onMouseMove":
      case "onMouseMoveCapture":
      case "onMouseUp":
      case "onMouseUpCapture":
      case "onMouseEnter":
        (n = !n.disabled) || (e = e.type, n = !(e === "button" || e === "input" || e === "select" || e === "textarea")), e = !n;
        break e;
      default:
        e = !1;
    }
    if (e) return null;
    if (l && typeof l != "function")
      throw Error(
        d(231, a, typeof l)
      );
    return l;
  }
  var Ha = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), ys = !1;
  if (Ha)
    try {
      var Vt = {};
      Object.defineProperty(Vt, "passive", {
        get: function() {
          ys = !0;
        }
      }), window.addEventListener("test", Vt, Vt), window.removeEventListener("test", Vt, Vt);
    } catch {
      ys = !1;
    }
  var al = null, Ns = null, Xn = null;
  function ar() {
    if (Xn) return Xn;
    var e, a = Ns, l = a.length, n, s = "value" in al ? al.value : al.textContent, c = s.length;
    for (e = 0; e < l && a[e] === s[e]; e++) ;
    var r = l - e;
    for (n = 1; n <= r && a[l - n] === s[c - n]; n++) ;
    return Xn = s.slice(e, 1 < n ? 1 - n : void 0);
  }
  function Qn(e) {
    var a = e.keyCode;
    return "charCode" in e ? (e = e.charCode, e === 0 && a === 13 && (e = 13)) : e = a, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
  }
  function Zn() {
    return !0;
  }
  function lr() {
    return !1;
  }
  function Ke(e) {
    function a(l, n, s, c, r) {
      this._reactName = l, this._targetInst = s, this.type = n, this.nativeEvent = c, this.target = r, this.currentTarget = null;
      for (var f in e)
        e.hasOwnProperty(f) && (l = e[f], this[f] = l ? l(c) : c[f]);
      return this.isDefaultPrevented = (c.defaultPrevented != null ? c.defaultPrevented : c.returnValue === !1) ? Zn : lr, this.isPropagationStopped = lr, this;
    }
    return _(a.prototype, {
      preventDefault: function() {
        this.defaultPrevented = !0;
        var l = this.nativeEvent;
        l && (l.preventDefault ? l.preventDefault() : typeof l.returnValue != "unknown" && (l.returnValue = !1), this.isDefaultPrevented = Zn);
      },
      stopPropagation: function() {
        var l = this.nativeEvent;
        l && (l.stopPropagation ? l.stopPropagation() : typeof l.cancelBubble != "unknown" && (l.cancelBubble = !0), this.isPropagationStopped = Zn);
      },
      persist: function() {
      },
      isPersistent: Zn
    }), a;
  }
  var Cl = {
    eventPhase: 0,
    bubbles: 0,
    cancelable: 0,
    timeStamp: function(e) {
      return e.timeStamp || Date.now();
    },
    defaultPrevented: 0,
    isTrusted: 0
  }, Kn = Ke(Cl), wt = _({}, Cl, { view: 0, detail: 0 }), wm = Ke(wt), Ss, Es, Xt, Jn = _({}, wt, {
    screenX: 0,
    screenY: 0,
    clientX: 0,
    clientY: 0,
    pageX: 0,
    pageY: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    getModifierState: As,
    button: 0,
    buttons: 0,
    relatedTarget: function(e) {
      return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
    },
    movementX: function(e) {
      return "movementX" in e ? e.movementX : (e !== Xt && (Xt && e.type === "mousemove" ? (Ss = e.screenX - Xt.screenX, Es = e.screenY - Xt.screenY) : Es = Ss = 0, Xt = e), Ss);
    },
    movementY: function(e) {
      return "movementY" in e ? e.movementY : Es;
    }
  }), tr = Ke(Jn), Xm = _({}, Jn, { dataTransfer: 0 }), Qm = Ke(Xm), Zm = _({}, wt, { relatedTarget: 0 }), Ts = Ke(Zm), Km = _({}, Cl, {
    animationName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), Jm = Ke(Km), Fm = _({}, Cl, {
    clipboardData: function(e) {
      return "clipboardData" in e ? e.clipboardData : window.clipboardData;
    }
  }), $m = Ke(Fm), Wm = _({}, Cl, { data: 0 }), nr = Ke(Wm), Im = {
    Esc: "Escape",
    Spacebar: " ",
    Left: "ArrowLeft",
    Up: "ArrowUp",
    Right: "ArrowRight",
    Down: "ArrowDown",
    Del: "Delete",
    Win: "OS",
    Menu: "ContextMenu",
    Apps: "ContextMenu",
    Scroll: "ScrollLock",
    MozPrintableKey: "Unidentified"
  }, Pm = {
    8: "Backspace",
    9: "Tab",
    12: "Clear",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    19: "Pause",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    45: "Insert",
    46: "Delete",
    112: "F1",
    113: "F2",
    114: "F3",
    115: "F4",
    116: "F5",
    117: "F6",
    118: "F7",
    119: "F8",
    120: "F9",
    121: "F10",
    122: "F11",
    123: "F12",
    144: "NumLock",
    145: "ScrollLock",
    224: "Meta"
  }, eh = {
    Alt: "altKey",
    Control: "ctrlKey",
    Meta: "metaKey",
    Shift: "shiftKey"
  };
  function ah(e) {
    var a = this.nativeEvent;
    return a.getModifierState ? a.getModifierState(e) : (e = eh[e]) ? !!a[e] : !1;
  }
  function As() {
    return ah;
  }
  var lh = _({}, wt, {
    key: function(e) {
      if (e.key) {
        var a = Im[e.key] || e.key;
        if (a !== "Unidentified") return a;
      }
      return e.type === "keypress" ? (e = Qn(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? Pm[e.keyCode] || "Unidentified" : "";
    },
    code: 0,
    location: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    repeat: 0,
    locale: 0,
    getModifierState: As,
    charCode: function(e) {
      return e.type === "keypress" ? Qn(e) : 0;
    },
    keyCode: function(e) {
      return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    },
    which: function(e) {
      return e.type === "keypress" ? Qn(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    }
  }), th = Ke(lh), nh = _({}, Jn, {
    pointerId: 0,
    width: 0,
    height: 0,
    pressure: 0,
    tangentialPressure: 0,
    tiltX: 0,
    tiltY: 0,
    twist: 0,
    pointerType: 0,
    isPrimary: 0
  }), ir = Ke(nh), ih = _({}, wt, {
    touches: 0,
    targetTouches: 0,
    changedTouches: 0,
    altKey: 0,
    metaKey: 0,
    ctrlKey: 0,
    shiftKey: 0,
    getModifierState: As
  }), sh = Ke(ih), ch = _({}, Cl, {
    propertyName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), uh = Ke(ch), rh = _({}, Jn, {
    deltaX: function(e) {
      return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
    },
    deltaY: function(e) {
      return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), dh = Ke(rh), oh = _({}, Cl, {
    newState: 0,
    oldState: 0
  }), fh = Ke(oh), mh = [9, 13, 27, 32], Os = Ha && "CompositionEvent" in window, Qt = null;
  Ha && "documentMode" in document && (Qt = document.documentMode);
  var hh = Ha && "TextEvent" in window && !Qt, sr = Ha && (!Os || Qt && 8 < Qt && 11 >= Qt), cr = " ", ur = !1;
  function rr(e, a) {
    switch (e) {
      case "keyup":
        return mh.indexOf(a.keyCode) !== -1;
      case "keydown":
        return a.keyCode !== 229;
      case "keypress":
      case "mousedown":
      case "focusout":
        return !0;
      default:
        return !1;
    }
  }
  function dr(e) {
    return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
  }
  var at = !1;
  function ph(e, a) {
    switch (e) {
      case "compositionend":
        return dr(a);
      case "keypress":
        return a.which !== 32 ? null : (ur = !0, cr);
      case "textInput":
        return e = a.data, e === cr && ur ? null : e;
      default:
        return null;
    }
  }
  function bh(e, a) {
    if (at)
      return e === "compositionend" || !Os && rr(e, a) ? (e = ar(), Xn = Ns = al = null, at = !1, e) : null;
    switch (e) {
      case "paste":
        return null;
      case "keypress":
        if (!(a.ctrlKey || a.altKey || a.metaKey) || a.ctrlKey && a.altKey) {
          if (a.char && 1 < a.char.length)
            return a.char;
          if (a.which) return String.fromCharCode(a.which);
        }
        return null;
      case "compositionend":
        return sr && a.locale !== "ko" ? null : a.data;
      default:
        return null;
    }
  }
  var gh = {
    color: !0,
    date: !0,
    datetime: !0,
    "datetime-local": !0,
    email: !0,
    month: !0,
    number: !0,
    password: !0,
    range: !0,
    search: !0,
    tel: !0,
    text: !0,
    time: !0,
    url: !0,
    week: !0
  };
  function or(e) {
    var a = e && e.nodeName && e.nodeName.toLowerCase();
    return a === "input" ? !!gh[e.type] : a === "textarea";
  }
  function fr(e, a, l, n) {
    Pl ? et ? et.push(n) : et = [n] : Pl = n, a = Li(a, "onChange"), 0 < a.length && (l = new Kn(
      "onChange",
      "change",
      null,
      l,
      n
    ), e.push({ event: l, listeners: a }));
  }
  var Zt = null, Kt = null;
  function xh(e) {
    Fo(e, 0);
  }
  function Fn(e) {
    var a = Yt(e);
    if (Ku(a)) return e;
  }
  function mr(e, a) {
    if (e === "change") return a;
  }
  var hr = !1;
  if (Ha) {
    var Rs;
    if (Ha) {
      var Cs = "oninput" in document;
      if (!Cs) {
        var pr = document.createElement("div");
        pr.setAttribute("oninput", "return;"), Cs = typeof pr.oninput == "function";
      }
      Rs = Cs;
    } else Rs = !1;
    hr = Rs && (!document.documentMode || 9 < document.documentMode);
  }
  function br() {
    Zt && (Zt.detachEvent("onpropertychange", gr), Kt = Zt = null);
  }
  function gr(e) {
    if (e.propertyName === "value" && Fn(Kt)) {
      var a = [];
      fr(
        a,
        Kt,
        e,
        vs(e)
      ), er(xh, a);
    }
  }
  function vh(e, a, l) {
    e === "focusin" ? (br(), Zt = a, Kt = l, Zt.attachEvent("onpropertychange", gr)) : e === "focusout" && br();
  }
  function jh(e) {
    if (e === "selectionchange" || e === "keyup" || e === "keydown")
      return Fn(Kt);
  }
  function yh(e, a) {
    if (e === "click") return Fn(a);
  }
  function Nh(e, a) {
    if (e === "input" || e === "change")
      return Fn(a);
  }
  function Sh(e, a) {
    return e === a && (e !== 0 || 1 / e === 1 / a) || e !== e && a !== a;
  }
  var ta = typeof Object.is == "function" ? Object.is : Sh;
  function Jt(e, a) {
    if (ta(e, a)) return !0;
    if (typeof e != "object" || e === null || typeof a != "object" || a === null)
      return !1;
    var l = Object.keys(e), n = Object.keys(a);
    if (l.length !== n.length) return !1;
    for (n = 0; n < l.length; n++) {
      var s = l[n];
      if (!ss.call(a, s) || !ta(e[s], a[s]))
        return !1;
    }
    return !0;
  }
  function xr(e) {
    for (; e && e.firstChild; ) e = e.firstChild;
    return e;
  }
  function vr(e, a) {
    var l = xr(e);
    e = 0;
    for (var n; l; ) {
      if (l.nodeType === 3) {
        if (n = e + l.textContent.length, e <= a && n >= a)
          return { node: l, offset: a - e };
        e = n;
      }
      e: {
        for (; l; ) {
          if (l.nextSibling) {
            l = l.nextSibling;
            break e;
          }
          l = l.parentNode;
        }
        l = void 0;
      }
      l = xr(l);
    }
  }
  function jr(e, a) {
    return e && a ? e === a ? !0 : e && e.nodeType === 3 ? !1 : a && a.nodeType === 3 ? jr(e, a.parentNode) : "contains" in e ? e.contains(a) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(a) & 16) : !1 : !1;
  }
  function yr(e) {
    e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
    for (var a = Vn(e.document); a instanceof e.HTMLIFrameElement; ) {
      try {
        var l = typeof a.contentWindow.location.href == "string";
      } catch {
        l = !1;
      }
      if (l) e = a.contentWindow;
      else break;
      a = Vn(e.document);
    }
    return a;
  }
  function ks(e) {
    var a = e && e.nodeName && e.nodeName.toLowerCase();
    return a && (a === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || a === "textarea" || e.contentEditable === "true");
  }
  var Eh = Ha && "documentMode" in document && 11 >= document.documentMode, lt = null, Ds = null, Ft = null, zs = !1;
  function Nr(e, a, l) {
    var n = l.window === l ? l.document : l.nodeType === 9 ? l : l.ownerDocument;
    zs || lt == null || lt !== Vn(n) || (n = lt, "selectionStart" in n && ks(n) ? n = { start: n.selectionStart, end: n.selectionEnd } : (n = (n.ownerDocument && n.ownerDocument.defaultView || window).getSelection(), n = {
      anchorNode: n.anchorNode,
      anchorOffset: n.anchorOffset,
      focusNode: n.focusNode,
      focusOffset: n.focusOffset
    }), Ft && Jt(Ft, n) || (Ft = n, n = Li(Ds, "onSelect"), 0 < n.length && (a = new Kn(
      "onSelect",
      "select",
      null,
      a,
      l
    ), e.push({ event: a, listeners: n }), a.target = lt)));
  }
  function kl(e, a) {
    var l = {};
    return l[e.toLowerCase()] = a.toLowerCase(), l["Webkit" + e] = "webkit" + a, l["Moz" + e] = "moz" + a, l;
  }
  var tt = {
    animationend: kl("Animation", "AnimationEnd"),
    animationiteration: kl("Animation", "AnimationIteration"),
    animationstart: kl("Animation", "AnimationStart"),
    transitionrun: kl("Transition", "TransitionRun"),
    transitionstart: kl("Transition", "TransitionStart"),
    transitioncancel: kl("Transition", "TransitionCancel"),
    transitionend: kl("Transition", "TransitionEnd")
  }, Ms = {}, Sr = {};
  Ha && (Sr = document.createElement("div").style, "AnimationEvent" in window || (delete tt.animationend.animation, delete tt.animationiteration.animation, delete tt.animationstart.animation), "TransitionEvent" in window || delete tt.transitionend.transition);
  function Dl(e) {
    if (Ms[e]) return Ms[e];
    if (!tt[e]) return e;
    var a = tt[e], l;
    for (l in a)
      if (a.hasOwnProperty(l) && l in Sr)
        return Ms[e] = a[l];
    return e;
  }
  var Er = Dl("animationend"), Tr = Dl("animationiteration"), Ar = Dl("animationstart"), Th = Dl("transitionrun"), Ah = Dl("transitionstart"), Oh = Dl("transitioncancel"), Or = Dl("transitionend"), Rr = /* @__PURE__ */ new Map(), Us = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(
    " "
  );
  Us.push("scrollEnd");
  function Na(e, a) {
    Rr.set(e, a), Rl(a, [e]);
  }
  var $n = typeof reportError == "function" ? reportError : function(e) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var a = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof e == "object" && e !== null && typeof e.message == "string" ? String(e.message) : String(e),
        error: e
      });
      if (!window.dispatchEvent(a)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", e);
      return;
    }
    console.error(e);
  }, ma = [], nt = 0, _s = 0;
  function Wn() {
    for (var e = nt, a = _s = nt = 0; a < e; ) {
      var l = ma[a];
      ma[a++] = null;
      var n = ma[a];
      ma[a++] = null;
      var s = ma[a];
      ma[a++] = null;
      var c = ma[a];
      if (ma[a++] = null, n !== null && s !== null) {
        var r = n.pending;
        r === null ? s.next = s : (s.next = r.next, r.next = s), n.pending = s;
      }
      c !== 0 && Cr(l, s, c);
    }
  }
  function In(e, a, l, n) {
    ma[nt++] = e, ma[nt++] = a, ma[nt++] = l, ma[nt++] = n, _s |= n, e.lanes |= n, e = e.alternate, e !== null && (e.lanes |= n);
  }
  function Hs(e, a, l, n) {
    return In(e, a, l, n), Pn(e);
  }
  function zl(e, a) {
    return In(e, null, null, a), Pn(e);
  }
  function Cr(e, a, l) {
    e.lanes |= l;
    var n = e.alternate;
    n !== null && (n.lanes |= l);
    for (var s = !1, c = e.return; c !== null; )
      c.childLanes |= l, n = c.alternate, n !== null && (n.childLanes |= l), c.tag === 22 && (e = c.stateNode, e === null || e._visibility & 1 || (s = !0)), e = c, c = c.return;
    return e.tag === 3 ? (c = e.stateNode, s && a !== null && (s = 31 - la(l), e = c.hiddenUpdates, n = e[s], n === null ? e[s] = [a] : n.push(a), a.lane = l | 536870912), c) : null;
  }
  function Pn(e) {
    if (50 < xn)
      throw xn = 0, Qc = null, Error(d(185));
    for (var a = e.return; a !== null; )
      e = a, a = e.return;
    return e.tag === 3 ? e.stateNode : null;
  }
  var it = {};
  function Rh(e, a, l, n) {
    this.tag = e, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = a, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = n, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function na(e, a, l, n) {
    return new Rh(e, a, l, n);
  }
  function Ls(e) {
    return e = e.prototype, !(!e || !e.isReactComponent);
  }
  function La(e, a) {
    var l = e.alternate;
    return l === null ? (l = na(
      e.tag,
      a,
      e.key,
      e.mode
    ), l.elementType = e.elementType, l.type = e.type, l.stateNode = e.stateNode, l.alternate = e, e.alternate = l) : (l.pendingProps = a, l.type = e.type, l.flags = 0, l.subtreeFlags = 0, l.deletions = null), l.flags = e.flags & 65011712, l.childLanes = e.childLanes, l.lanes = e.lanes, l.child = e.child, l.memoizedProps = e.memoizedProps, l.memoizedState = e.memoizedState, l.updateQueue = e.updateQueue, a = e.dependencies, l.dependencies = a === null ? null : { lanes: a.lanes, firstContext: a.firstContext }, l.sibling = e.sibling, l.index = e.index, l.ref = e.ref, l.refCleanup = e.refCleanup, l;
  }
  function kr(e, a) {
    e.flags &= 65011714;
    var l = e.alternate;
    return l === null ? (e.childLanes = 0, e.lanes = a, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = l.childLanes, e.lanes = l.lanes, e.child = l.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = l.memoizedProps, e.memoizedState = l.memoizedState, e.updateQueue = l.updateQueue, e.type = l.type, a = l.dependencies, e.dependencies = a === null ? null : {
      lanes: a.lanes,
      firstContext: a.firstContext
    }), e;
  }
  function ei(e, a, l, n, s, c) {
    var r = 0;
    if (n = e, typeof e == "function") Ls(e) && (r = 1);
    else if (typeof e == "string")
      r = Mp(
        e,
        l,
        L.current
      ) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
    else
      e: switch (e) {
        case Aa:
          return e = na(31, l, a, s), e.elementType = Aa, e.lanes = c, e;
        case Be:
          return Ml(l.children, s, c, a);
        case za:
          r = 8, s |= 24;
          break;
        case Pe:
          return e = na(12, l, a, s | 2), e.elementType = Pe, e.lanes = c, e;
        case Ta:
          return e = na(13, l, a, s), e.elementType = Ta, e.lanes = c, e;
        case we:
          return e = na(19, l, a, s), e.elementType = we, e.lanes = c, e;
        default:
          if (typeof e == "object" && e !== null)
            switch (e.$$typeof) {
              case Ue:
                r = 10;
                break e;
              case Ia:
                r = 9;
                break e;
              case da:
                r = 11;
                break e;
              case P:
                r = 14;
                break e;
              case Xe:
                r = 16, n = null;
                break e;
            }
          r = 29, l = Error(
            d(130, e === null ? "null" : typeof e, "")
          ), n = null;
      }
    return a = na(r, l, a, s), a.elementType = e, a.type = n, a.lanes = c, a;
  }
  function Ml(e, a, l, n) {
    return e = na(7, e, n, a), e.lanes = l, e;
  }
  function Bs(e, a, l) {
    return e = na(6, e, null, a), e.lanes = l, e;
  }
  function Dr(e) {
    var a = na(18, null, null, 0);
    return a.stateNode = e, a;
  }
  function qs(e, a, l) {
    return a = na(
      4,
      e.children !== null ? e.children : [],
      e.key,
      a
    ), a.lanes = l, a.stateNode = {
      containerInfo: e.containerInfo,
      pendingChildren: null,
      implementation: e.implementation
    }, a;
  }
  var zr = /* @__PURE__ */ new WeakMap();
  function ha(e, a) {
    if (typeof e == "object" && e !== null) {
      var l = zr.get(e);
      return l !== void 0 ? l : (a = {
        value: e,
        source: a,
        stack: Du(a)
      }, zr.set(e, a), a);
    }
    return {
      value: e,
      source: a,
      stack: Du(a)
    };
  }
  var st = [], ct = 0, ai = null, $t = 0, pa = [], ba = 0, ll = null, Ra = 1, Ca = "";
  function Ba(e, a) {
    st[ct++] = $t, st[ct++] = ai, ai = e, $t = a;
  }
  function Mr(e, a, l) {
    pa[ba++] = Ra, pa[ba++] = Ca, pa[ba++] = ll, ll = e;
    var n = Ra;
    e = Ca;
    var s = 32 - la(n) - 1;
    n &= ~(1 << s), l += 1;
    var c = 32 - la(a) + s;
    if (30 < c) {
      var r = s - s % 5;
      c = (n & (1 << r) - 1).toString(32), n >>= r, s -= r, Ra = 1 << 32 - la(a) + s | l << s | n, Ca = c + e;
    } else
      Ra = 1 << c | l << s | n, Ca = e;
  }
  function Ys(e) {
    e.return !== null && (Ba(e, 1), Mr(e, 1, 0));
  }
  function Gs(e) {
    for (; e === ai; )
      ai = st[--ct], st[ct] = null, $t = st[--ct], st[ct] = null;
    for (; e === ll; )
      ll = pa[--ba], pa[ba] = null, Ca = pa[--ba], pa[ba] = null, Ra = pa[--ba], pa[ba] = null;
  }
  function Ur(e, a) {
    pa[ba++] = Ra, pa[ba++] = Ca, pa[ba++] = ll, Ra = a.id, Ca = a.overflow, ll = e;
  }
  var ke = null, me = null, ee = !1, tl = null, ga = !1, Vs = Error(d(519));
  function nl(e) {
    var a = Error(
      d(
        418,
        1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
        ""
      )
    );
    throw Wt(ha(a, e)), Vs;
  }
  function _r(e) {
    var a = e.stateNode, l = e.type, n = e.memoizedProps;
    switch (a[Ce] = e, a[Ze] = n, l) {
      case "dialog":
        F("cancel", a), F("close", a);
        break;
      case "iframe":
      case "object":
      case "embed":
        F("load", a);
        break;
      case "video":
      case "audio":
        for (l = 0; l < jn.length; l++)
          F(jn[l], a);
        break;
      case "source":
        F("error", a);
        break;
      case "img":
      case "image":
      case "link":
        F("error", a), F("load", a);
        break;
      case "details":
        F("toggle", a);
        break;
      case "input":
        F("invalid", a), Ju(
          a,
          n.value,
          n.defaultValue,
          n.checked,
          n.defaultChecked,
          n.type,
          n.name,
          !0
        );
        break;
      case "select":
        F("invalid", a);
        break;
      case "textarea":
        F("invalid", a), $u(a, n.value, n.defaultValue, n.children);
    }
    l = n.children, typeof l != "string" && typeof l != "number" && typeof l != "bigint" || a.textContent === "" + l || n.suppressHydrationWarning === !0 || Po(a.textContent, l) ? (n.popover != null && (F("beforetoggle", a), F("toggle", a)), n.onScroll != null && F("scroll", a), n.onScrollEnd != null && F("scrollend", a), n.onClick != null && (a.onclick = _a), a = !0) : a = !1, a || nl(e, !0);
  }
  function Hr(e) {
    for (ke = e.return; ke; )
      switch (ke.tag) {
        case 5:
        case 31:
        case 13:
          ga = !1;
          return;
        case 27:
        case 3:
          ga = !0;
          return;
        default:
          ke = ke.return;
      }
  }
  function ut(e) {
    if (e !== ke) return !1;
    if (!ee) return Hr(e), ee = !0, !1;
    var a = e.tag, l;
    if ((l = a !== 3 && a !== 27) && ((l = a === 5) && (l = e.type, l = !(l !== "form" && l !== "button") || su(e.type, e.memoizedProps)), l = !l), l && me && nl(e), Hr(e), a === 13) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(d(317));
      me = rf(e);
    } else if (a === 31) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(d(317));
      me = rf(e);
    } else
      a === 27 ? (a = me, xl(e.type) ? (e = ou, ou = null, me = e) : me = a) : me = ke ? va(e.stateNode.nextSibling) : null;
    return !0;
  }
  function Ul() {
    me = ke = null, ee = !1;
  }
  function ws() {
    var e = tl;
    return e !== null && (We === null ? We = e : We.push.apply(
      We,
      e
    ), tl = null), e;
  }
  function Wt(e) {
    tl === null ? tl = [e] : tl.push(e);
  }
  var Xs = b(null), _l = null, qa = null;
  function il(e, a, l) {
    U(Xs, a._currentValue), a._currentValue = l;
  }
  function Ya(e) {
    e._currentValue = Xs.current, D(Xs);
  }
  function Qs(e, a, l) {
    for (; e !== null; ) {
      var n = e.alternate;
      if ((e.childLanes & a) !== a ? (e.childLanes |= a, n !== null && (n.childLanes |= a)) : n !== null && (n.childLanes & a) !== a && (n.childLanes |= a), e === l) break;
      e = e.return;
    }
  }
  function Zs(e, a, l, n) {
    var s = e.child;
    for (s !== null && (s.return = e); s !== null; ) {
      var c = s.dependencies;
      if (c !== null) {
        var r = s.child;
        c = c.firstContext;
        e: for (; c !== null; ) {
          var f = c;
          c = s;
          for (var h = 0; h < a.length; h++)
            if (f.context === a[h]) {
              c.lanes |= l, f = c.alternate, f !== null && (f.lanes |= l), Qs(
                c.return,
                l,
                e
              ), n || (r = null);
              break e;
            }
          c = f.next;
        }
      } else if (s.tag === 18) {
        if (r = s.return, r === null) throw Error(d(341));
        r.lanes |= l, c = r.alternate, c !== null && (c.lanes |= l), Qs(r, l, e), r = null;
      } else r = s.child;
      if (r !== null) r.return = s;
      else
        for (r = s; r !== null; ) {
          if (r === e) {
            r = null;
            break;
          }
          if (s = r.sibling, s !== null) {
            s.return = r.return, r = s;
            break;
          }
          r = r.return;
        }
      s = r;
    }
  }
  function rt(e, a, l, n) {
    e = null;
    for (var s = a, c = !1; s !== null; ) {
      if (!c) {
        if ((s.flags & 524288) !== 0) c = !0;
        else if ((s.flags & 262144) !== 0) break;
      }
      if (s.tag === 10) {
        var r = s.alternate;
        if (r === null) throw Error(d(387));
        if (r = r.memoizedProps, r !== null) {
          var f = s.type;
          ta(s.pendingProps.value, r.value) || (e !== null ? e.push(f) : e = [f]);
        }
      } else if (s === ne.current) {
        if (r = s.alternate, r === null) throw Error(d(387));
        r.memoizedState.memoizedState !== s.memoizedState.memoizedState && (e !== null ? e.push(Tn) : e = [Tn]);
      }
      s = s.return;
    }
    e !== null && Zs(
      a,
      e,
      l,
      n
    ), a.flags |= 262144;
  }
  function li(e) {
    for (e = e.firstContext; e !== null; ) {
      if (!ta(
        e.context._currentValue,
        e.memoizedValue
      ))
        return !0;
      e = e.next;
    }
    return !1;
  }
  function Hl(e) {
    _l = e, qa = null, e = e.dependencies, e !== null && (e.firstContext = null);
  }
  function De(e) {
    return Lr(_l, e);
  }
  function ti(e, a) {
    return _l === null && Hl(e), Lr(e, a);
  }
  function Lr(e, a) {
    var l = a._currentValue;
    if (a = { context: a, memoizedValue: l, next: null }, qa === null) {
      if (e === null) throw Error(d(308));
      qa = a, e.dependencies = { lanes: 0, firstContext: a }, e.flags |= 524288;
    } else qa = qa.next = a;
    return l;
  }
  var Ch = typeof AbortController < "u" ? AbortController : function() {
    var e = [], a = this.signal = {
      aborted: !1,
      addEventListener: function(l, n) {
        e.push(n);
      }
    };
    this.abort = function() {
      a.aborted = !0, e.forEach(function(l) {
        return l();
      });
    };
  }, kh = i.unstable_scheduleCallback, Dh = i.unstable_NormalPriority, ye = {
    $$typeof: Ue,
    Consumer: null,
    Provider: null,
    _currentValue: null,
    _currentValue2: null,
    _threadCount: 0
  };
  function Ks() {
    return {
      controller: new Ch(),
      data: /* @__PURE__ */ new Map(),
      refCount: 0
    };
  }
  function It(e) {
    e.refCount--, e.refCount === 0 && kh(Dh, function() {
      e.controller.abort();
    });
  }
  var Pt = null, Js = 0, dt = 0, ot = null;
  function zh(e, a) {
    if (Pt === null) {
      var l = Pt = [];
      Js = 0, dt = Wc(), ot = {
        status: "pending",
        value: void 0,
        then: function(n) {
          l.push(n);
        }
      };
    }
    return Js++, a.then(Br, Br), a;
  }
  function Br() {
    if (--Js === 0 && Pt !== null) {
      ot !== null && (ot.status = "fulfilled");
      var e = Pt;
      Pt = null, dt = 0, ot = null;
      for (var a = 0; a < e.length; a++) (0, e[a])();
    }
  }
  function Mh(e, a) {
    var l = [], n = {
      status: "pending",
      value: null,
      reason: null,
      then: function(s) {
        l.push(s);
      }
    };
    return e.then(
      function() {
        n.status = "fulfilled", n.value = a;
        for (var s = 0; s < l.length; s++) (0, l[s])(a);
      },
      function(s) {
        for (n.status = "rejected", n.reason = s, s = 0; s < l.length; s++)
          (0, l[s])(void 0);
      }
    ), n;
  }
  var qr = R.S;
  R.S = function(e, a) {
    So = ea(), typeof a == "object" && a !== null && typeof a.then == "function" && zh(e, a), qr !== null && qr(e, a);
  };
  var Ll = b(null);
  function Fs() {
    var e = Ll.current;
    return e !== null ? e : fe.pooledCache;
  }
  function ni(e, a) {
    a === null ? U(Ll, Ll.current) : U(Ll, a.pool);
  }
  function Yr() {
    var e = Fs();
    return e === null ? null : { parent: ye._currentValue, pool: e };
  }
  var ft = Error(d(460)), $s = Error(d(474)), ii = Error(d(542)), si = { then: function() {
  } };
  function Gr(e) {
    return e = e.status, e === "fulfilled" || e === "rejected";
  }
  function Vr(e, a, l) {
    switch (l = e[l], l === void 0 ? e.push(a) : l !== a && (a.then(_a, _a), a = l), a.status) {
      case "fulfilled":
        return a.value;
      case "rejected":
        throw e = a.reason, Xr(e), e;
      default:
        if (typeof a.status == "string") a.then(_a, _a);
        else {
          if (e = fe, e !== null && 100 < e.shellSuspendCounter)
            throw Error(d(482));
          e = a, e.status = "pending", e.then(
            function(n) {
              if (a.status === "pending") {
                var s = a;
                s.status = "fulfilled", s.value = n;
              }
            },
            function(n) {
              if (a.status === "pending") {
                var s = a;
                s.status = "rejected", s.reason = n;
              }
            }
          );
        }
        switch (a.status) {
          case "fulfilled":
            return a.value;
          case "rejected":
            throw e = a.reason, Xr(e), e;
        }
        throw ql = a, ft;
    }
  }
  function Bl(e) {
    try {
      var a = e._init;
      return a(e._payload);
    } catch (l) {
      throw l !== null && typeof l == "object" && typeof l.then == "function" ? (ql = l, ft) : l;
    }
  }
  var ql = null;
  function wr() {
    if (ql === null) throw Error(d(459));
    var e = ql;
    return ql = null, e;
  }
  function Xr(e) {
    if (e === ft || e === ii)
      throw Error(d(483));
  }
  var mt = null, en = 0;
  function ci(e) {
    var a = en;
    return en += 1, mt === null && (mt = []), Vr(mt, e, a);
  }
  function an(e, a) {
    a = a.props.ref, e.ref = a !== void 0 ? a : null;
  }
  function ui(e, a) {
    throw a.$$typeof === $ ? Error(d(525)) : (e = Object.prototype.toString.call(a), Error(
      d(
        31,
        e === "[object Object]" ? "object with keys {" + Object.keys(a).join(", ") + "}" : e
      )
    ));
  }
  function Qr(e) {
    function a(x, p) {
      if (e) {
        var j = x.deletions;
        j === null ? (x.deletions = [p], x.flags |= 16) : j.push(p);
      }
    }
    function l(x, p) {
      if (!e) return null;
      for (; p !== null; )
        a(x, p), p = p.sibling;
      return null;
    }
    function n(x) {
      for (var p = /* @__PURE__ */ new Map(); x !== null; )
        x.key !== null ? p.set(x.key, x) : p.set(x.index, x), x = x.sibling;
      return p;
    }
    function s(x, p) {
      return x = La(x, p), x.index = 0, x.sibling = null, x;
    }
    function c(x, p, j) {
      return x.index = j, e ? (j = x.alternate, j !== null ? (j = j.index, j < p ? (x.flags |= 67108866, p) : j) : (x.flags |= 67108866, p)) : (x.flags |= 1048576, p);
    }
    function r(x) {
      return e && x.alternate === null && (x.flags |= 67108866), x;
    }
    function f(x, p, j, C) {
      return p === null || p.tag !== 6 ? (p = Bs(j, x.mode, C), p.return = x, p) : (p = s(p, j), p.return = x, p);
    }
    function h(x, p, j, C) {
      var q = j.type;
      return q === Be ? A(
        x,
        p,
        j.props.children,
        C,
        j.key
      ) : p !== null && (p.elementType === q || typeof q == "object" && q !== null && q.$$typeof === Xe && Bl(q) === p.type) ? (p = s(p, j.props), an(p, j), p.return = x, p) : (p = ei(
        j.type,
        j.key,
        j.props,
        null,
        x.mode,
        C
      ), an(p, j), p.return = x, p);
    }
    function y(x, p, j, C) {
      return p === null || p.tag !== 4 || p.stateNode.containerInfo !== j.containerInfo || p.stateNode.implementation !== j.implementation ? (p = qs(j, x.mode, C), p.return = x, p) : (p = s(p, j.children || []), p.return = x, p);
    }
    function A(x, p, j, C, q) {
      return p === null || p.tag !== 7 ? (p = Ml(
        j,
        x.mode,
        C,
        q
      ), p.return = x, p) : (p = s(p, j), p.return = x, p);
    }
    function k(x, p, j) {
      if (typeof p == "string" && p !== "" || typeof p == "number" || typeof p == "bigint")
        return p = Bs(
          "" + p,
          x.mode,
          j
        ), p.return = x, p;
      if (typeof p == "object" && p !== null) {
        switch (p.$$typeof) {
          case Le:
            return j = ei(
              p.type,
              p.key,
              p.props,
              null,
              x.mode,
              j
            ), an(j, p), j.return = x, j;
          case Ve:
            return p = qs(
              p,
              x.mode,
              j
            ), p.return = x, p;
          case Xe:
            return p = Bl(p), k(x, p, j);
        }
        if (ya(p) || Qe(p))
          return p = Ml(
            p,
            x.mode,
            j,
            null
          ), p.return = x, p;
        if (typeof p.then == "function")
          return k(x, ci(p), j);
        if (p.$$typeof === Ue)
          return k(
            x,
            ti(x, p),
            j
          );
        ui(x, p);
      }
      return null;
    }
    function N(x, p, j, C) {
      var q = p !== null ? p.key : null;
      if (typeof j == "string" && j !== "" || typeof j == "number" || typeof j == "bigint")
        return q !== null ? null : f(x, p, "" + j, C);
      if (typeof j == "object" && j !== null) {
        switch (j.$$typeof) {
          case Le:
            return j.key === q ? h(x, p, j, C) : null;
          case Ve:
            return j.key === q ? y(x, p, j, C) : null;
          case Xe:
            return j = Bl(j), N(x, p, j, C);
        }
        if (ya(j) || Qe(j))
          return q !== null ? null : A(x, p, j, C, null);
        if (typeof j.then == "function")
          return N(
            x,
            p,
            ci(j),
            C
          );
        if (j.$$typeof === Ue)
          return N(
            x,
            p,
            ti(x, j),
            C
          );
        ui(x, j);
      }
      return null;
    }
    function E(x, p, j, C, q) {
      if (typeof C == "string" && C !== "" || typeof C == "number" || typeof C == "bigint")
        return x = x.get(j) || null, f(p, x, "" + C, q);
      if (typeof C == "object" && C !== null) {
        switch (C.$$typeof) {
          case Le:
            return x = x.get(
              C.key === null ? j : C.key
            ) || null, h(p, x, C, q);
          case Ve:
            return x = x.get(
              C.key === null ? j : C.key
            ) || null, y(p, x, C, q);
          case Xe:
            return C = Bl(C), E(
              x,
              p,
              j,
              C,
              q
            );
        }
        if (ya(C) || Qe(C))
          return x = x.get(j) || null, A(p, x, C, q, null);
        if (typeof C.then == "function")
          return E(
            x,
            p,
            j,
            ci(C),
            q
          );
        if (C.$$typeof === Ue)
          return E(
            x,
            p,
            j,
            ti(p, C),
            q
          );
        ui(p, C);
      }
      return null;
    }
    function H(x, p, j, C) {
      for (var q = null, ae = null, B = p, Z = p = 0, I = null; B !== null && Z < j.length; Z++) {
        B.index > Z ? (I = B, B = null) : I = B.sibling;
        var le = N(
          x,
          B,
          j[Z],
          C
        );
        if (le === null) {
          B === null && (B = I);
          break;
        }
        e && B && le.alternate === null && a(x, B), p = c(le, p, Z), ae === null ? q = le : ae.sibling = le, ae = le, B = I;
      }
      if (Z === j.length)
        return l(x, B), ee && Ba(x, Z), q;
      if (B === null) {
        for (; Z < j.length; Z++)
          B = k(x, j[Z], C), B !== null && (p = c(
            B,
            p,
            Z
          ), ae === null ? q = B : ae.sibling = B, ae = B);
        return ee && Ba(x, Z), q;
      }
      for (B = n(B); Z < j.length; Z++)
        I = E(
          B,
          x,
          Z,
          j[Z],
          C
        ), I !== null && (e && I.alternate !== null && B.delete(
          I.key === null ? Z : I.key
        ), p = c(
          I,
          p,
          Z
        ), ae === null ? q = I : ae.sibling = I, ae = I);
      return e && B.forEach(function(Sl) {
        return a(x, Sl);
      }), ee && Ba(x, Z), q;
    }
    function G(x, p, j, C) {
      if (j == null) throw Error(d(151));
      for (var q = null, ae = null, B = p, Z = p = 0, I = null, le = j.next(); B !== null && !le.done; Z++, le = j.next()) {
        B.index > Z ? (I = B, B = null) : I = B.sibling;
        var Sl = N(x, B, le.value, C);
        if (Sl === null) {
          B === null && (B = I);
          break;
        }
        e && B && Sl.alternate === null && a(x, B), p = c(Sl, p, Z), ae === null ? q = Sl : ae.sibling = Sl, ae = Sl, B = I;
      }
      if (le.done)
        return l(x, B), ee && Ba(x, Z), q;
      if (B === null) {
        for (; !le.done; Z++, le = j.next())
          le = k(x, le.value, C), le !== null && (p = c(le, p, Z), ae === null ? q = le : ae.sibling = le, ae = le);
        return ee && Ba(x, Z), q;
      }
      for (B = n(B); !le.done; Z++, le = j.next())
        le = E(B, x, Z, le.value, C), le !== null && (e && le.alternate !== null && B.delete(le.key === null ? Z : le.key), p = c(le, p, Z), ae === null ? q = le : ae.sibling = le, ae = le);
      return e && B.forEach(function(Xp) {
        return a(x, Xp);
      }), ee && Ba(x, Z), q;
    }
    function de(x, p, j, C) {
      if (typeof j == "object" && j !== null && j.type === Be && j.key === null && (j = j.props.children), typeof j == "object" && j !== null) {
        switch (j.$$typeof) {
          case Le:
            e: {
              for (var q = j.key; p !== null; ) {
                if (p.key === q) {
                  if (q = j.type, q === Be) {
                    if (p.tag === 7) {
                      l(
                        x,
                        p.sibling
                      ), C = s(
                        p,
                        j.props.children
                      ), C.return = x, x = C;
                      break e;
                    }
                  } else if (p.elementType === q || typeof q == "object" && q !== null && q.$$typeof === Xe && Bl(q) === p.type) {
                    l(
                      x,
                      p.sibling
                    ), C = s(p, j.props), an(C, j), C.return = x, x = C;
                    break e;
                  }
                  l(x, p);
                  break;
                } else a(x, p);
                p = p.sibling;
              }
              j.type === Be ? (C = Ml(
                j.props.children,
                x.mode,
                C,
                j.key
              ), C.return = x, x = C) : (C = ei(
                j.type,
                j.key,
                j.props,
                null,
                x.mode,
                C
              ), an(C, j), C.return = x, x = C);
            }
            return r(x);
          case Ve:
            e: {
              for (q = j.key; p !== null; ) {
                if (p.key === q)
                  if (p.tag === 4 && p.stateNode.containerInfo === j.containerInfo && p.stateNode.implementation === j.implementation) {
                    l(
                      x,
                      p.sibling
                    ), C = s(p, j.children || []), C.return = x, x = C;
                    break e;
                  } else {
                    l(x, p);
                    break;
                  }
                else a(x, p);
                p = p.sibling;
              }
              C = qs(j, x.mode, C), C.return = x, x = C;
            }
            return r(x);
          case Xe:
            return j = Bl(j), de(
              x,
              p,
              j,
              C
            );
        }
        if (ya(j))
          return H(
            x,
            p,
            j,
            C
          );
        if (Qe(j)) {
          if (q = Qe(j), typeof q != "function") throw Error(d(150));
          return j = q.call(j), G(
            x,
            p,
            j,
            C
          );
        }
        if (typeof j.then == "function")
          return de(
            x,
            p,
            ci(j),
            C
          );
        if (j.$$typeof === Ue)
          return de(
            x,
            p,
            ti(x, j),
            C
          );
        ui(x, j);
      }
      return typeof j == "string" && j !== "" || typeof j == "number" || typeof j == "bigint" ? (j = "" + j, p !== null && p.tag === 6 ? (l(x, p.sibling), C = s(p, j), C.return = x, x = C) : (l(x, p), C = Bs(j, x.mode, C), C.return = x, x = C), r(x)) : l(x, p);
    }
    return function(x, p, j, C) {
      try {
        en = 0;
        var q = de(
          x,
          p,
          j,
          C
        );
        return mt = null, q;
      } catch (B) {
        if (B === ft || B === ii) throw B;
        var ae = na(29, B, null, x.mode);
        return ae.lanes = C, ae.return = x, ae;
      }
    };
  }
  var Yl = Qr(!0), Zr = Qr(!1), sl = !1;
  function Ws(e) {
    e.updateQueue = {
      baseState: e.memoizedState,
      firstBaseUpdate: null,
      lastBaseUpdate: null,
      shared: { pending: null, lanes: 0, hiddenCallbacks: null },
      callbacks: null
    };
  }
  function Is(e, a) {
    e = e.updateQueue, a.updateQueue === e && (a.updateQueue = {
      baseState: e.baseState,
      firstBaseUpdate: e.firstBaseUpdate,
      lastBaseUpdate: e.lastBaseUpdate,
      shared: e.shared,
      callbacks: null
    });
  }
  function cl(e) {
    return { lane: e, tag: 0, payload: null, callback: null, next: null };
  }
  function ul(e, a, l) {
    var n = e.updateQueue;
    if (n === null) return null;
    if (n = n.shared, (te & 2) !== 0) {
      var s = n.pending;
      return s === null ? a.next = a : (a.next = s.next, s.next = a), n.pending = a, a = Pn(e), Cr(e, null, l), a;
    }
    return In(e, n, a, l), Pn(e);
  }
  function ln(e, a, l) {
    if (a = a.updateQueue, a !== null && (a = a.shared, (l & 4194048) !== 0)) {
      var n = a.lanes;
      n &= e.pendingLanes, l |= n, a.lanes = l, Lu(e, l);
    }
  }
  function Ps(e, a) {
    var l = e.updateQueue, n = e.alternate;
    if (n !== null && (n = n.updateQueue, l === n)) {
      var s = null, c = null;
      if (l = l.firstBaseUpdate, l !== null) {
        do {
          var r = {
            lane: l.lane,
            tag: l.tag,
            payload: l.payload,
            callback: null,
            next: null
          };
          c === null ? s = c = r : c = c.next = r, l = l.next;
        } while (l !== null);
        c === null ? s = c = a : c = c.next = a;
      } else s = c = a;
      l = {
        baseState: n.baseState,
        firstBaseUpdate: s,
        lastBaseUpdate: c,
        shared: n.shared,
        callbacks: n.callbacks
      }, e.updateQueue = l;
      return;
    }
    e = l.lastBaseUpdate, e === null ? l.firstBaseUpdate = a : e.next = a, l.lastBaseUpdate = a;
  }
  var ec = !1;
  function tn() {
    if (ec) {
      var e = ot;
      if (e !== null) throw e;
    }
  }
  function nn(e, a, l, n) {
    ec = !1;
    var s = e.updateQueue;
    sl = !1;
    var c = s.firstBaseUpdate, r = s.lastBaseUpdate, f = s.shared.pending;
    if (f !== null) {
      s.shared.pending = null;
      var h = f, y = h.next;
      h.next = null, r === null ? c = y : r.next = y, r = h;
      var A = e.alternate;
      A !== null && (A = A.updateQueue, f = A.lastBaseUpdate, f !== r && (f === null ? A.firstBaseUpdate = y : f.next = y, A.lastBaseUpdate = h));
    }
    if (c !== null) {
      var k = s.baseState;
      r = 0, A = y = h = null, f = c;
      do {
        var N = f.lane & -536870913, E = N !== f.lane;
        if (E ? (W & N) === N : (n & N) === N) {
          N !== 0 && N === dt && (ec = !0), A !== null && (A = A.next = {
            lane: 0,
            tag: f.tag,
            payload: f.payload,
            callback: null,
            next: null
          });
          e: {
            var H = e, G = f;
            N = a;
            var de = l;
            switch (G.tag) {
              case 1:
                if (H = G.payload, typeof H == "function") {
                  k = H.call(de, k, N);
                  break e;
                }
                k = H;
                break e;
              case 3:
                H.flags = H.flags & -65537 | 128;
              case 0:
                if (H = G.payload, N = typeof H == "function" ? H.call(de, k, N) : H, N == null) break e;
                k = _({}, k, N);
                break e;
              case 2:
                sl = !0;
            }
          }
          N = f.callback, N !== null && (e.flags |= 64, E && (e.flags |= 8192), E = s.callbacks, E === null ? s.callbacks = [N] : E.push(N));
        } else
          E = {
            lane: N,
            tag: f.tag,
            payload: f.payload,
            callback: f.callback,
            next: null
          }, A === null ? (y = A = E, h = k) : A = A.next = E, r |= N;
        if (f = f.next, f === null) {
          if (f = s.shared.pending, f === null)
            break;
          E = f, f = E.next, E.next = null, s.lastBaseUpdate = E, s.shared.pending = null;
        }
      } while (!0);
      A === null && (h = k), s.baseState = h, s.firstBaseUpdate = y, s.lastBaseUpdate = A, c === null && (s.shared.lanes = 0), ml |= r, e.lanes = r, e.memoizedState = k;
    }
  }
  function Kr(e, a) {
    if (typeof e != "function")
      throw Error(d(191, e));
    e.call(a);
  }
  function Jr(e, a) {
    var l = e.callbacks;
    if (l !== null)
      for (e.callbacks = null, e = 0; e < l.length; e++)
        Kr(l[e], a);
  }
  var ht = b(null), ri = b(0);
  function Fr(e, a) {
    e = Fa, U(ri, e), U(ht, a), Fa = e | a.baseLanes;
  }
  function ac() {
    U(ri, Fa), U(ht, ht.current);
  }
  function lc() {
    Fa = ri.current, D(ht), D(ri);
  }
  var ia = b(null), xa = null;
  function rl(e) {
    var a = e.alternate;
    U(ve, ve.current & 1), U(ia, e), xa === null && (a === null || ht.current !== null || a.memoizedState !== null) && (xa = e);
  }
  function tc(e) {
    U(ve, ve.current), U(ia, e), xa === null && (xa = e);
  }
  function $r(e) {
    e.tag === 22 ? (U(ve, ve.current), U(ia, e), xa === null && (xa = e)) : dl();
  }
  function dl() {
    U(ve, ve.current), U(ia, ia.current);
  }
  function sa(e) {
    D(ia), xa === e && (xa = null), D(ve);
  }
  var ve = b(0);
  function di(e) {
    for (var a = e; a !== null; ) {
      if (a.tag === 13) {
        var l = a.memoizedState;
        if (l !== null && (l = l.dehydrated, l === null || ru(l) || du(l)))
          return a;
      } else if (a.tag === 19 && (a.memoizedProps.revealOrder === "forwards" || a.memoizedProps.revealOrder === "backwards" || a.memoizedProps.revealOrder === "unstable_legacy-backwards" || a.memoizedProps.revealOrder === "together")) {
        if ((a.flags & 128) !== 0) return a;
      } else if (a.child !== null) {
        a.child.return = a, a = a.child;
        continue;
      }
      if (a === e) break;
      for (; a.sibling === null; ) {
        if (a.return === null || a.return === e) return null;
        a = a.return;
      }
      a.sibling.return = a.return, a = a.sibling;
    }
    return null;
  }
  var Ga = 0, Q = null, ue = null, Ne = null, oi = !1, pt = !1, Gl = !1, fi = 0, sn = 0, bt = null, Uh = 0;
  function be() {
    throw Error(d(321));
  }
  function nc(e, a) {
    if (a === null) return !1;
    for (var l = 0; l < a.length && l < e.length; l++)
      if (!ta(e[l], a[l])) return !1;
    return !0;
  }
  function ic(e, a, l, n, s, c) {
    return Ga = c, Q = a, a.memoizedState = null, a.updateQueue = null, a.lanes = 0, R.H = e === null || e.memoizedState === null ? Md : jc, Gl = !1, c = l(n, s), Gl = !1, pt && (c = Ir(
      a,
      l,
      n,
      s
    )), Wr(e), c;
  }
  function Wr(e) {
    R.H = rn;
    var a = ue !== null && ue.next !== null;
    if (Ga = 0, Ne = ue = Q = null, oi = !1, sn = 0, bt = null, a) throw Error(d(300));
    e === null || Se || (e = e.dependencies, e !== null && li(e) && (Se = !0));
  }
  function Ir(e, a, l, n) {
    Q = e;
    var s = 0;
    do {
      if (pt && (bt = null), sn = 0, pt = !1, 25 <= s) throw Error(d(301));
      if (s += 1, Ne = ue = null, e.updateQueue != null) {
        var c = e.updateQueue;
        c.lastEffect = null, c.events = null, c.stores = null, c.memoCache != null && (c.memoCache.index = 0);
      }
      R.H = Ud, c = a(l, n);
    } while (pt);
    return c;
  }
  function _h() {
    var e = R.H, a = e.useState()[0];
    return a = typeof a.then == "function" ? cn(a) : a, e = e.useState()[0], (ue !== null ? ue.memoizedState : null) !== e && (Q.flags |= 1024), a;
  }
  function sc() {
    var e = fi !== 0;
    return fi = 0, e;
  }
  function cc(e, a, l) {
    a.updateQueue = e.updateQueue, a.flags &= -2053, e.lanes &= ~l;
  }
  function uc(e) {
    if (oi) {
      for (e = e.memoizedState; e !== null; ) {
        var a = e.queue;
        a !== null && (a.pending = null), e = e.next;
      }
      oi = !1;
    }
    Ga = 0, Ne = ue = Q = null, pt = !1, sn = fi = 0, bt = null;
  }
  function Ye() {
    var e = {
      memoizedState: null,
      baseState: null,
      baseQueue: null,
      queue: null,
      next: null
    };
    return Ne === null ? Q.memoizedState = Ne = e : Ne = Ne.next = e, Ne;
  }
  function je() {
    if (ue === null) {
      var e = Q.alternate;
      e = e !== null ? e.memoizedState : null;
    } else e = ue.next;
    var a = Ne === null ? Q.memoizedState : Ne.next;
    if (a !== null)
      Ne = a, ue = e;
    else {
      if (e === null)
        throw Q.alternate === null ? Error(d(467)) : Error(d(310));
      ue = e, e = {
        memoizedState: ue.memoizedState,
        baseState: ue.baseState,
        baseQueue: ue.baseQueue,
        queue: ue.queue,
        next: null
      }, Ne === null ? Q.memoizedState = Ne = e : Ne = Ne.next = e;
    }
    return Ne;
  }
  function mi() {
    return { lastEffect: null, events: null, stores: null, memoCache: null };
  }
  function cn(e) {
    var a = sn;
    return sn += 1, bt === null && (bt = []), e = Vr(bt, e, a), a = Q, (Ne === null ? a.memoizedState : Ne.next) === null && (a = a.alternate, R.H = a === null || a.memoizedState === null ? Md : jc), e;
  }
  function hi(e) {
    if (e !== null && typeof e == "object") {
      if (typeof e.then == "function") return cn(e);
      if (e.$$typeof === Ue) return De(e);
    }
    throw Error(d(438, String(e)));
  }
  function rc(e) {
    var a = null, l = Q.updateQueue;
    if (l !== null && (a = l.memoCache), a == null) {
      var n = Q.alternate;
      n !== null && (n = n.updateQueue, n !== null && (n = n.memoCache, n != null && (a = {
        data: n.data.map(function(s) {
          return s.slice();
        }),
        index: 0
      })));
    }
    if (a == null && (a = { data: [], index: 0 }), l === null && (l = mi(), Q.updateQueue = l), l.memoCache = a, l = a.data[a.index], l === void 0)
      for (l = a.data[a.index] = Array(e), n = 0; n < e; n++)
        l[n] = Ql;
    return a.index++, l;
  }
  function Va(e, a) {
    return typeof a == "function" ? a(e) : a;
  }
  function pi(e) {
    var a = je();
    return dc(a, ue, e);
  }
  function dc(e, a, l) {
    var n = e.queue;
    if (n === null) throw Error(d(311));
    n.lastRenderedReducer = l;
    var s = e.baseQueue, c = n.pending;
    if (c !== null) {
      if (s !== null) {
        var r = s.next;
        s.next = c.next, c.next = r;
      }
      a.baseQueue = s = c, n.pending = null;
    }
    if (c = e.baseState, s === null) e.memoizedState = c;
    else {
      a = s.next;
      var f = r = null, h = null, y = a, A = !1;
      do {
        var k = y.lane & -536870913;
        if (k !== y.lane ? (W & k) === k : (Ga & k) === k) {
          var N = y.revertLane;
          if (N === 0)
            h !== null && (h = h.next = {
              lane: 0,
              revertLane: 0,
              gesture: null,
              action: y.action,
              hasEagerState: y.hasEagerState,
              eagerState: y.eagerState,
              next: null
            }), k === dt && (A = !0);
          else if ((Ga & N) === N) {
            y = y.next, N === dt && (A = !0);
            continue;
          } else
            k = {
              lane: 0,
              revertLane: y.revertLane,
              gesture: null,
              action: y.action,
              hasEagerState: y.hasEagerState,
              eagerState: y.eagerState,
              next: null
            }, h === null ? (f = h = k, r = c) : h = h.next = k, Q.lanes |= N, ml |= N;
          k = y.action, Gl && l(c, k), c = y.hasEagerState ? y.eagerState : l(c, k);
        } else
          N = {
            lane: k,
            revertLane: y.revertLane,
            gesture: y.gesture,
            action: y.action,
            hasEagerState: y.hasEagerState,
            eagerState: y.eagerState,
            next: null
          }, h === null ? (f = h = N, r = c) : h = h.next = N, Q.lanes |= k, ml |= k;
        y = y.next;
      } while (y !== null && y !== a);
      if (h === null ? r = c : h.next = f, !ta(c, e.memoizedState) && (Se = !0, A && (l = ot, l !== null)))
        throw l;
      e.memoizedState = c, e.baseState = r, e.baseQueue = h, n.lastRenderedState = c;
    }
    return s === null && (n.lanes = 0), [e.memoizedState, n.dispatch];
  }
  function oc(e) {
    var a = je(), l = a.queue;
    if (l === null) throw Error(d(311));
    l.lastRenderedReducer = e;
    var n = l.dispatch, s = l.pending, c = a.memoizedState;
    if (s !== null) {
      l.pending = null;
      var r = s = s.next;
      do
        c = e(c, r.action), r = r.next;
      while (r !== s);
      ta(c, a.memoizedState) || (Se = !0), a.memoizedState = c, a.baseQueue === null && (a.baseState = c), l.lastRenderedState = c;
    }
    return [c, n];
  }
  function Pr(e, a, l) {
    var n = Q, s = je(), c = ee;
    if (c) {
      if (l === void 0) throw Error(d(407));
      l = l();
    } else l = a();
    var r = !ta(
      (ue || s).memoizedState,
      l
    );
    if (r && (s.memoizedState = l, Se = !0), s = s.queue, hc(ld.bind(null, n, s, e), [
      e
    ]), s.getSnapshot !== a || r || Ne !== null && Ne.memoizedState.tag & 1) {
      if (n.flags |= 2048, gt(
        9,
        { destroy: void 0 },
        ad.bind(
          null,
          n,
          s,
          l,
          a
        ),
        null
      ), fe === null) throw Error(d(349));
      c || (Ga & 127) !== 0 || ed(n, a, l);
    }
    return l;
  }
  function ed(e, a, l) {
    e.flags |= 16384, e = { getSnapshot: a, value: l }, a = Q.updateQueue, a === null ? (a = mi(), Q.updateQueue = a, a.stores = [e]) : (l = a.stores, l === null ? a.stores = [e] : l.push(e));
  }
  function ad(e, a, l, n) {
    a.value = l, a.getSnapshot = n, td(a) && nd(e);
  }
  function ld(e, a, l) {
    return l(function() {
      td(a) && nd(e);
    });
  }
  function td(e) {
    var a = e.getSnapshot;
    e = e.value;
    try {
      var l = a();
      return !ta(e, l);
    } catch {
      return !0;
    }
  }
  function nd(e) {
    var a = zl(e, 2);
    a !== null && Ie(a, e, 2);
  }
  function fc(e) {
    var a = Ye();
    if (typeof e == "function") {
      var l = e;
      if (e = l(), Gl) {
        Pa(!0);
        try {
          l();
        } finally {
          Pa(!1);
        }
      }
    }
    return a.memoizedState = a.baseState = e, a.queue = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: Va,
      lastRenderedState: e
    }, a;
  }
  function id(e, a, l, n) {
    return e.baseState = l, dc(
      e,
      ue,
      typeof n == "function" ? n : Va
    );
  }
  function Hh(e, a, l, n, s) {
    if (xi(e)) throw Error(d(485));
    if (e = a.action, e !== null) {
      var c = {
        payload: s,
        action: e,
        next: null,
        isTransition: !0,
        status: "pending",
        value: null,
        reason: null,
        listeners: [],
        then: function(r) {
          c.listeners.push(r);
        }
      };
      R.T !== null ? l(!0) : c.isTransition = !1, n(c), l = a.pending, l === null ? (c.next = a.pending = c, sd(a, c)) : (c.next = l.next, a.pending = l.next = c);
    }
  }
  function sd(e, a) {
    var l = a.action, n = a.payload, s = e.state;
    if (a.isTransition) {
      var c = R.T, r = {};
      R.T = r;
      try {
        var f = l(s, n), h = R.S;
        h !== null && h(r, f), cd(e, a, f);
      } catch (y) {
        mc(e, a, y);
      } finally {
        c !== null && r.types !== null && (c.types = r.types), R.T = c;
      }
    } else
      try {
        c = l(s, n), cd(e, a, c);
      } catch (y) {
        mc(e, a, y);
      }
  }
  function cd(e, a, l) {
    l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
      function(n) {
        ud(e, a, n);
      },
      function(n) {
        return mc(e, a, n);
      }
    ) : ud(e, a, l);
  }
  function ud(e, a, l) {
    a.status = "fulfilled", a.value = l, rd(a), e.state = l, a = e.pending, a !== null && (l = a.next, l === a ? e.pending = null : (l = l.next, a.next = l, sd(e, l)));
  }
  function mc(e, a, l) {
    var n = e.pending;
    if (e.pending = null, n !== null) {
      n = n.next;
      do
        a.status = "rejected", a.reason = l, rd(a), a = a.next;
      while (a !== n);
    }
    e.action = null;
  }
  function rd(e) {
    e = e.listeners;
    for (var a = 0; a < e.length; a++) (0, e[a])();
  }
  function dd(e, a) {
    return a;
  }
  function od(e, a) {
    if (ee) {
      var l = fe.formState;
      if (l !== null) {
        e: {
          var n = Q;
          if (ee) {
            if (me) {
              a: {
                for (var s = me, c = ga; s.nodeType !== 8; ) {
                  if (!c) {
                    s = null;
                    break a;
                  }
                  if (s = va(
                    s.nextSibling
                  ), s === null) {
                    s = null;
                    break a;
                  }
                }
                c = s.data, s = c === "F!" || c === "F" ? s : null;
              }
              if (s) {
                me = va(
                  s.nextSibling
                ), n = s.data === "F!";
                break e;
              }
            }
            nl(n);
          }
          n = !1;
        }
        n && (a = l[0]);
      }
    }
    return l = Ye(), l.memoizedState = l.baseState = a, n = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: dd,
      lastRenderedState: a
    }, l.queue = n, l = kd.bind(
      null,
      Q,
      n
    ), n.dispatch = l, n = fc(!1), c = vc.bind(
      null,
      Q,
      !1,
      n.queue
    ), n = Ye(), s = {
      state: a,
      dispatch: null,
      action: e,
      pending: null
    }, n.queue = s, l = Hh.bind(
      null,
      Q,
      s,
      c,
      l
    ), s.dispatch = l, n.memoizedState = e, [a, l, !1];
  }
  function fd(e) {
    var a = je();
    return md(a, ue, e);
  }
  function md(e, a, l) {
    if (a = dc(
      e,
      a,
      dd
    )[0], e = pi(Va)[0], typeof a == "object" && a !== null && typeof a.then == "function")
      try {
        var n = cn(a);
      } catch (r) {
        throw r === ft ? ii : r;
      }
    else n = a;
    a = je();
    var s = a.queue, c = s.dispatch;
    return l !== a.memoizedState && (Q.flags |= 2048, gt(
      9,
      { destroy: void 0 },
      Lh.bind(null, s, l),
      null
    )), [n, c, e];
  }
  function Lh(e, a) {
    e.action = a;
  }
  function hd(e) {
    var a = je(), l = ue;
    if (l !== null)
      return md(a, l, e);
    je(), a = a.memoizedState, l = je();
    var n = l.queue.dispatch;
    return l.memoizedState = e, [a, n, !1];
  }
  function gt(e, a, l, n) {
    return e = { tag: e, create: l, deps: n, inst: a, next: null }, a = Q.updateQueue, a === null && (a = mi(), Q.updateQueue = a), l = a.lastEffect, l === null ? a.lastEffect = e.next = e : (n = l.next, l.next = e, e.next = n, a.lastEffect = e), e;
  }
  function pd() {
    return je().memoizedState;
  }
  function bi(e, a, l, n) {
    var s = Ye();
    Q.flags |= e, s.memoizedState = gt(
      1 | a,
      { destroy: void 0 },
      l,
      n === void 0 ? null : n
    );
  }
  function gi(e, a, l, n) {
    var s = je();
    n = n === void 0 ? null : n;
    var c = s.memoizedState.inst;
    ue !== null && n !== null && nc(n, ue.memoizedState.deps) ? s.memoizedState = gt(a, c, l, n) : (Q.flags |= e, s.memoizedState = gt(
      1 | a,
      c,
      l,
      n
    ));
  }
  function bd(e, a) {
    bi(8390656, 8, e, a);
  }
  function hc(e, a) {
    gi(2048, 8, e, a);
  }
  function Bh(e) {
    Q.flags |= 4;
    var a = Q.updateQueue;
    if (a === null)
      a = mi(), Q.updateQueue = a, a.events = [e];
    else {
      var l = a.events;
      l === null ? a.events = [e] : l.push(e);
    }
  }
  function gd(e) {
    var a = je().memoizedState;
    return Bh({ ref: a, nextImpl: e }), function() {
      if ((te & 2) !== 0) throw Error(d(440));
      return a.impl.apply(void 0, arguments);
    };
  }
  function xd(e, a) {
    return gi(4, 2, e, a);
  }
  function vd(e, a) {
    return gi(4, 4, e, a);
  }
  function jd(e, a) {
    if (typeof a == "function") {
      e = e();
      var l = a(e);
      return function() {
        typeof l == "function" ? l() : a(null);
      };
    }
    if (a != null)
      return e = e(), a.current = e, function() {
        a.current = null;
      };
  }
  function yd(e, a, l) {
    l = l != null ? l.concat([e]) : null, gi(4, 4, jd.bind(null, a, e), l);
  }
  function pc() {
  }
  function Nd(e, a) {
    var l = je();
    a = a === void 0 ? null : a;
    var n = l.memoizedState;
    return a !== null && nc(a, n[1]) ? n[0] : (l.memoizedState = [e, a], e);
  }
  function Sd(e, a) {
    var l = je();
    a = a === void 0 ? null : a;
    var n = l.memoizedState;
    if (a !== null && nc(a, n[1]))
      return n[0];
    if (n = e(), Gl) {
      Pa(!0);
      try {
        e();
      } finally {
        Pa(!1);
      }
    }
    return l.memoizedState = [n, a], n;
  }
  function bc(e, a, l) {
    return l === void 0 || (Ga & 1073741824) !== 0 && (W & 261930) === 0 ? e.memoizedState = a : (e.memoizedState = l, e = To(), Q.lanes |= e, ml |= e, l);
  }
  function Ed(e, a, l, n) {
    return ta(l, a) ? l : ht.current !== null ? (e = bc(e, l, n), ta(e, a) || (Se = !0), e) : (Ga & 42) === 0 || (Ga & 1073741824) !== 0 && (W & 261930) === 0 ? (Se = !0, e.memoizedState = l) : (e = To(), Q.lanes |= e, ml |= e, a);
  }
  function Td(e, a, l, n, s) {
    var c = M.p;
    M.p = c !== 0 && 8 > c ? c : 8;
    var r = R.T, f = {};
    R.T = f, vc(e, !1, a, l);
    try {
      var h = s(), y = R.S;
      if (y !== null && y(f, h), h !== null && typeof h == "object" && typeof h.then == "function") {
        var A = Mh(
          h,
          n
        );
        un(
          e,
          a,
          A,
          ra(e)
        );
      } else
        un(
          e,
          a,
          n,
          ra(e)
        );
    } catch (k) {
      un(
        e,
        a,
        { then: function() {
        }, status: "rejected", reason: k },
        ra()
      );
    } finally {
      M.p = c, r !== null && f.types !== null && (r.types = f.types), R.T = r;
    }
  }
  function qh() {
  }
  function gc(e, a, l, n) {
    if (e.tag !== 5) throw Error(d(476));
    var s = Ad(e).queue;
    Td(
      e,
      s,
      a,
      V,
      l === null ? qh : function() {
        return Od(e), l(n);
      }
    );
  }
  function Ad(e) {
    var a = e.memoizedState;
    if (a !== null) return a;
    a = {
      memoizedState: V,
      baseState: V,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: Va,
        lastRenderedState: V
      },
      next: null
    };
    var l = {};
    return a.next = {
      memoizedState: l,
      baseState: l,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: Va,
        lastRenderedState: l
      },
      next: null
    }, e.memoizedState = a, e = e.alternate, e !== null && (e.memoizedState = a), a;
  }
  function Od(e) {
    var a = Ad(e);
    a.next === null && (a = e.alternate.memoizedState), un(
      e,
      a.next.queue,
      {},
      ra()
    );
  }
  function xc() {
    return De(Tn);
  }
  function Rd() {
    return je().memoizedState;
  }
  function Cd() {
    return je().memoizedState;
  }
  function Yh(e) {
    for (var a = e.return; a !== null; ) {
      switch (a.tag) {
        case 24:
        case 3:
          var l = ra();
          e = cl(l);
          var n = ul(a, e, l);
          n !== null && (Ie(n, a, l), ln(n, a, l)), a = { cache: Ks() }, e.payload = a;
          return;
      }
      a = a.return;
    }
  }
  function Gh(e, a, l) {
    var n = ra();
    l = {
      lane: n,
      revertLane: 0,
      gesture: null,
      action: l,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, xi(e) ? Dd(a, l) : (l = Hs(e, a, l, n), l !== null && (Ie(l, e, n), zd(l, a, n)));
  }
  function kd(e, a, l) {
    var n = ra();
    un(e, a, l, n);
  }
  function un(e, a, l, n) {
    var s = {
      lane: n,
      revertLane: 0,
      gesture: null,
      action: l,
      hasEagerState: !1,
      eagerState: null,
      next: null
    };
    if (xi(e)) Dd(a, s);
    else {
      var c = e.alternate;
      if (e.lanes === 0 && (c === null || c.lanes === 0) && (c = a.lastRenderedReducer, c !== null))
        try {
          var r = a.lastRenderedState, f = c(r, l);
          if (s.hasEagerState = !0, s.eagerState = f, ta(f, r))
            return In(e, a, s, 0), fe === null && Wn(), !1;
        } catch {
        }
      if (l = Hs(e, a, s, n), l !== null)
        return Ie(l, e, n), zd(l, a, n), !0;
    }
    return !1;
  }
  function vc(e, a, l, n) {
    if (n = {
      lane: 2,
      revertLane: Wc(),
      gesture: null,
      action: n,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, xi(e)) {
      if (a) throw Error(d(479));
    } else
      a = Hs(
        e,
        l,
        n,
        2
      ), a !== null && Ie(a, e, 2);
  }
  function xi(e) {
    var a = e.alternate;
    return e === Q || a !== null && a === Q;
  }
  function Dd(e, a) {
    pt = oi = !0;
    var l = e.pending;
    l === null ? a.next = a : (a.next = l.next, l.next = a), e.pending = a;
  }
  function zd(e, a, l) {
    if ((l & 4194048) !== 0) {
      var n = a.lanes;
      n &= e.pendingLanes, l |= n, a.lanes = l, Lu(e, l);
    }
  }
  var rn = {
    readContext: De,
    use: hi,
    useCallback: be,
    useContext: be,
    useEffect: be,
    useImperativeHandle: be,
    useLayoutEffect: be,
    useInsertionEffect: be,
    useMemo: be,
    useReducer: be,
    useRef: be,
    useState: be,
    useDebugValue: be,
    useDeferredValue: be,
    useTransition: be,
    useSyncExternalStore: be,
    useId: be,
    useHostTransitionStatus: be,
    useFormState: be,
    useActionState: be,
    useOptimistic: be,
    useMemoCache: be,
    useCacheRefresh: be
  };
  rn.useEffectEvent = be;
  var Md = {
    readContext: De,
    use: hi,
    useCallback: function(e, a) {
      return Ye().memoizedState = [
        e,
        a === void 0 ? null : a
      ], e;
    },
    useContext: De,
    useEffect: bd,
    useImperativeHandle: function(e, a, l) {
      l = l != null ? l.concat([e]) : null, bi(
        4194308,
        4,
        jd.bind(null, a, e),
        l
      );
    },
    useLayoutEffect: function(e, a) {
      return bi(4194308, 4, e, a);
    },
    useInsertionEffect: function(e, a) {
      bi(4, 2, e, a);
    },
    useMemo: function(e, a) {
      var l = Ye();
      a = a === void 0 ? null : a;
      var n = e();
      if (Gl) {
        Pa(!0);
        try {
          e();
        } finally {
          Pa(!1);
        }
      }
      return l.memoizedState = [n, a], n;
    },
    useReducer: function(e, a, l) {
      var n = Ye();
      if (l !== void 0) {
        var s = l(a);
        if (Gl) {
          Pa(!0);
          try {
            l(a);
          } finally {
            Pa(!1);
          }
        }
      } else s = a;
      return n.memoizedState = n.baseState = s, e = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: e,
        lastRenderedState: s
      }, n.queue = e, e = e.dispatch = Gh.bind(
        null,
        Q,
        e
      ), [n.memoizedState, e];
    },
    useRef: function(e) {
      var a = Ye();
      return e = { current: e }, a.memoizedState = e;
    },
    useState: function(e) {
      e = fc(e);
      var a = e.queue, l = kd.bind(null, Q, a);
      return a.dispatch = l, [e.memoizedState, l];
    },
    useDebugValue: pc,
    useDeferredValue: function(e, a) {
      var l = Ye();
      return bc(l, e, a);
    },
    useTransition: function() {
      var e = fc(!1);
      return e = Td.bind(
        null,
        Q,
        e.queue,
        !0,
        !1
      ), Ye().memoizedState = e, [!1, e];
    },
    useSyncExternalStore: function(e, a, l) {
      var n = Q, s = Ye();
      if (ee) {
        if (l === void 0)
          throw Error(d(407));
        l = l();
      } else {
        if (l = a(), fe === null)
          throw Error(d(349));
        (W & 127) !== 0 || ed(n, a, l);
      }
      s.memoizedState = l;
      var c = { value: l, getSnapshot: a };
      return s.queue = c, bd(ld.bind(null, n, c, e), [
        e
      ]), n.flags |= 2048, gt(
        9,
        { destroy: void 0 },
        ad.bind(
          null,
          n,
          c,
          l,
          a
        ),
        null
      ), l;
    },
    useId: function() {
      var e = Ye(), a = fe.identifierPrefix;
      if (ee) {
        var l = Ca, n = Ra;
        l = (n & ~(1 << 32 - la(n) - 1)).toString(32) + l, a = "_" + a + "R_" + l, l = fi++, 0 < l && (a += "H" + l.toString(32)), a += "_";
      } else
        l = Uh++, a = "_" + a + "r_" + l.toString(32) + "_";
      return e.memoizedState = a;
    },
    useHostTransitionStatus: xc,
    useFormState: od,
    useActionState: od,
    useOptimistic: function(e) {
      var a = Ye();
      a.memoizedState = a.baseState = e;
      var l = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: null,
        lastRenderedState: null
      };
      return a.queue = l, a = vc.bind(
        null,
        Q,
        !0,
        l
      ), l.dispatch = a, [e, a];
    },
    useMemoCache: rc,
    useCacheRefresh: function() {
      return Ye().memoizedState = Yh.bind(
        null,
        Q
      );
    },
    useEffectEvent: function(e) {
      var a = Ye(), l = { impl: e };
      return a.memoizedState = l, function() {
        if ((te & 2) !== 0)
          throw Error(d(440));
        return l.impl.apply(void 0, arguments);
      };
    }
  }, jc = {
    readContext: De,
    use: hi,
    useCallback: Nd,
    useContext: De,
    useEffect: hc,
    useImperativeHandle: yd,
    useInsertionEffect: xd,
    useLayoutEffect: vd,
    useMemo: Sd,
    useReducer: pi,
    useRef: pd,
    useState: function() {
      return pi(Va);
    },
    useDebugValue: pc,
    useDeferredValue: function(e, a) {
      var l = je();
      return Ed(
        l,
        ue.memoizedState,
        e,
        a
      );
    },
    useTransition: function() {
      var e = pi(Va)[0], a = je().memoizedState;
      return [
        typeof e == "boolean" ? e : cn(e),
        a
      ];
    },
    useSyncExternalStore: Pr,
    useId: Rd,
    useHostTransitionStatus: xc,
    useFormState: fd,
    useActionState: fd,
    useOptimistic: function(e, a) {
      var l = je();
      return id(l, ue, e, a);
    },
    useMemoCache: rc,
    useCacheRefresh: Cd
  };
  jc.useEffectEvent = gd;
  var Ud = {
    readContext: De,
    use: hi,
    useCallback: Nd,
    useContext: De,
    useEffect: hc,
    useImperativeHandle: yd,
    useInsertionEffect: xd,
    useLayoutEffect: vd,
    useMemo: Sd,
    useReducer: oc,
    useRef: pd,
    useState: function() {
      return oc(Va);
    },
    useDebugValue: pc,
    useDeferredValue: function(e, a) {
      var l = je();
      return ue === null ? bc(l, e, a) : Ed(
        l,
        ue.memoizedState,
        e,
        a
      );
    },
    useTransition: function() {
      var e = oc(Va)[0], a = je().memoizedState;
      return [
        typeof e == "boolean" ? e : cn(e),
        a
      ];
    },
    useSyncExternalStore: Pr,
    useId: Rd,
    useHostTransitionStatus: xc,
    useFormState: hd,
    useActionState: hd,
    useOptimistic: function(e, a) {
      var l = je();
      return ue !== null ? id(l, ue, e, a) : (l.baseState = e, [e, l.queue.dispatch]);
    },
    useMemoCache: rc,
    useCacheRefresh: Cd
  };
  Ud.useEffectEvent = gd;
  function yc(e, a, l, n) {
    a = e.memoizedState, l = l(n, a), l = l == null ? a : _({}, a, l), e.memoizedState = l, e.lanes === 0 && (e.updateQueue.baseState = l);
  }
  var Nc = {
    enqueueSetState: function(e, a, l) {
      e = e._reactInternals;
      var n = ra(), s = cl(n);
      s.payload = a, l != null && (s.callback = l), a = ul(e, s, n), a !== null && (Ie(a, e, n), ln(a, e, n));
    },
    enqueueReplaceState: function(e, a, l) {
      e = e._reactInternals;
      var n = ra(), s = cl(n);
      s.tag = 1, s.payload = a, l != null && (s.callback = l), a = ul(e, s, n), a !== null && (Ie(a, e, n), ln(a, e, n));
    },
    enqueueForceUpdate: function(e, a) {
      e = e._reactInternals;
      var l = ra(), n = cl(l);
      n.tag = 2, a != null && (n.callback = a), a = ul(e, n, l), a !== null && (Ie(a, e, l), ln(a, e, l));
    }
  };
  function _d(e, a, l, n, s, c, r) {
    return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(n, c, r) : a.prototype && a.prototype.isPureReactComponent ? !Jt(l, n) || !Jt(s, c) : !0;
  }
  function Hd(e, a, l, n) {
    e = a.state, typeof a.componentWillReceiveProps == "function" && a.componentWillReceiveProps(l, n), typeof a.UNSAFE_componentWillReceiveProps == "function" && a.UNSAFE_componentWillReceiveProps(l, n), a.state !== e && Nc.enqueueReplaceState(a, a.state, null);
  }
  function Vl(e, a) {
    var l = a;
    if ("ref" in a) {
      l = {};
      for (var n in a)
        n !== "ref" && (l[n] = a[n]);
    }
    if (e = e.defaultProps) {
      l === a && (l = _({}, l));
      for (var s in e)
        l[s] === void 0 && (l[s] = e[s]);
    }
    return l;
  }
  function Ld(e) {
    $n(e);
  }
  function Bd(e) {
    console.error(e);
  }
  function qd(e) {
    $n(e);
  }
  function vi(e, a) {
    try {
      var l = e.onUncaughtError;
      l(a.value, { componentStack: a.stack });
    } catch (n) {
      setTimeout(function() {
        throw n;
      });
    }
  }
  function Yd(e, a, l) {
    try {
      var n = e.onCaughtError;
      n(l.value, {
        componentStack: l.stack,
        errorBoundary: a.tag === 1 ? a.stateNode : null
      });
    } catch (s) {
      setTimeout(function() {
        throw s;
      });
    }
  }
  function Sc(e, a, l) {
    return l = cl(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
      vi(e, a);
    }, l;
  }
  function Gd(e) {
    return e = cl(e), e.tag = 3, e;
  }
  function Vd(e, a, l, n) {
    var s = l.type.getDerivedStateFromError;
    if (typeof s == "function") {
      var c = n.value;
      e.payload = function() {
        return s(c);
      }, e.callback = function() {
        Yd(a, l, n);
      };
    }
    var r = l.stateNode;
    r !== null && typeof r.componentDidCatch == "function" && (e.callback = function() {
      Yd(a, l, n), typeof s != "function" && (hl === null ? hl = /* @__PURE__ */ new Set([this]) : hl.add(this));
      var f = n.stack;
      this.componentDidCatch(n.value, {
        componentStack: f !== null ? f : ""
      });
    });
  }
  function Vh(e, a, l, n, s) {
    if (l.flags |= 32768, n !== null && typeof n == "object" && typeof n.then == "function") {
      if (a = l.alternate, a !== null && rt(
        a,
        l,
        s,
        !0
      ), l = ia.current, l !== null) {
        switch (l.tag) {
          case 31:
          case 13:
            return xa === null ? Di() : l.alternate === null && ge === 0 && (ge = 3), l.flags &= -257, l.flags |= 65536, l.lanes = s, n === si ? l.flags |= 16384 : (a = l.updateQueue, a === null ? l.updateQueue = /* @__PURE__ */ new Set([n]) : a.add(n), Jc(e, n, s)), !1;
          case 22:
            return l.flags |= 65536, n === si ? l.flags |= 16384 : (a = l.updateQueue, a === null ? (a = {
              transitions: null,
              markerInstances: null,
              retryQueue: /* @__PURE__ */ new Set([n])
            }, l.updateQueue = a) : (l = a.retryQueue, l === null ? a.retryQueue = /* @__PURE__ */ new Set([n]) : l.add(n)), Jc(e, n, s)), !1;
        }
        throw Error(d(435, l.tag));
      }
      return Jc(e, n, s), Di(), !1;
    }
    if (ee)
      return a = ia.current, a !== null ? ((a.flags & 65536) === 0 && (a.flags |= 256), a.flags |= 65536, a.lanes = s, n !== Vs && (e = Error(d(422), { cause: n }), Wt(ha(e, l)))) : (n !== Vs && (a = Error(d(423), {
        cause: n
      }), Wt(
        ha(a, l)
      )), e = e.current.alternate, e.flags |= 65536, s &= -s, e.lanes |= s, n = ha(n, l), s = Sc(
        e.stateNode,
        n,
        s
      ), Ps(e, s), ge !== 4 && (ge = 2)), !1;
    var c = Error(d(520), { cause: n });
    if (c = ha(c, l), gn === null ? gn = [c] : gn.push(c), ge !== 4 && (ge = 2), a === null) return !0;
    n = ha(n, l), l = a;
    do {
      switch (l.tag) {
        case 3:
          return l.flags |= 65536, e = s & -s, l.lanes |= e, e = Sc(l.stateNode, n, e), Ps(l, e), !1;
        case 1:
          if (a = l.type, c = l.stateNode, (l.flags & 128) === 0 && (typeof a.getDerivedStateFromError == "function" || c !== null && typeof c.componentDidCatch == "function" && (hl === null || !hl.has(c))))
            return l.flags |= 65536, s &= -s, l.lanes |= s, s = Gd(s), Vd(
              s,
              e,
              l,
              n
            ), Ps(l, s), !1;
      }
      l = l.return;
    } while (l !== null);
    return !1;
  }
  var Ec = Error(d(461)), Se = !1;
  function ze(e, a, l, n) {
    a.child = e === null ? Zr(a, null, l, n) : Yl(
      a,
      e.child,
      l,
      n
    );
  }
  function wd(e, a, l, n, s) {
    l = l.render;
    var c = a.ref;
    if ("ref" in n) {
      var r = {};
      for (var f in n)
        f !== "ref" && (r[f] = n[f]);
    } else r = n;
    return Hl(a), n = ic(
      e,
      a,
      l,
      r,
      c,
      s
    ), f = sc(), e !== null && !Se ? (cc(e, a, s), wa(e, a, s)) : (ee && f && Ys(a), a.flags |= 1, ze(e, a, n, s), a.child);
  }
  function Xd(e, a, l, n, s) {
    if (e === null) {
      var c = l.type;
      return typeof c == "function" && !Ls(c) && c.defaultProps === void 0 && l.compare === null ? (a.tag = 15, a.type = c, Qd(
        e,
        a,
        c,
        n,
        s
      )) : (e = ei(
        l.type,
        null,
        n,
        a,
        a.mode,
        s
      ), e.ref = a.ref, e.return = a, a.child = e);
    }
    if (c = e.child, !zc(e, s)) {
      var r = c.memoizedProps;
      if (l = l.compare, l = l !== null ? l : Jt, l(r, n) && e.ref === a.ref)
        return wa(e, a, s);
    }
    return a.flags |= 1, e = La(c, n), e.ref = a.ref, e.return = a, a.child = e;
  }
  function Qd(e, a, l, n, s) {
    if (e !== null) {
      var c = e.memoizedProps;
      if (Jt(c, n) && e.ref === a.ref)
        if (Se = !1, a.pendingProps = n = c, zc(e, s))
          (e.flags & 131072) !== 0 && (Se = !0);
        else
          return a.lanes = e.lanes, wa(e, a, s);
    }
    return Tc(
      e,
      a,
      l,
      n,
      s
    );
  }
  function Zd(e, a, l, n) {
    var s = n.children, c = e !== null ? e.memoizedState : null;
    if (e === null && a.stateNode === null && (a.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), n.mode === "hidden") {
      if ((a.flags & 128) !== 0) {
        if (c = c !== null ? c.baseLanes | l : l, e !== null) {
          for (n = a.child = e.child, s = 0; n !== null; )
            s = s | n.lanes | n.childLanes, n = n.sibling;
          n = s & ~c;
        } else n = 0, a.child = null;
        return Kd(
          e,
          a,
          c,
          l,
          n
        );
      }
      if ((l & 536870912) !== 0)
        a.memoizedState = { baseLanes: 0, cachePool: null }, e !== null && ni(
          a,
          c !== null ? c.cachePool : null
        ), c !== null ? Fr(a, c) : ac(), $r(a);
      else
        return n = a.lanes = 536870912, Kd(
          e,
          a,
          c !== null ? c.baseLanes | l : l,
          l,
          n
        );
    } else
      c !== null ? (ni(a, c.cachePool), Fr(a, c), dl(), a.memoizedState = null) : (e !== null && ni(a, null), ac(), dl());
    return ze(e, a, s, l), a.child;
  }
  function dn(e, a) {
    return e !== null && e.tag === 22 || a.stateNode !== null || (a.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), a.sibling;
  }
  function Kd(e, a, l, n, s) {
    var c = Fs();
    return c = c === null ? null : { parent: ye._currentValue, pool: c }, a.memoizedState = {
      baseLanes: l,
      cachePool: c
    }, e !== null && ni(a, null), ac(), $r(a), e !== null && rt(e, a, n, !0), a.childLanes = s, null;
  }
  function ji(e, a) {
    return a = Ni(
      { mode: a.mode, children: a.children },
      e.mode
    ), a.ref = e.ref, e.child = a, a.return = e, a;
  }
  function Jd(e, a, l) {
    return Yl(a, e.child, null, l), e = ji(a, a.pendingProps), e.flags |= 2, sa(a), a.memoizedState = null, e;
  }
  function wh(e, a, l) {
    var n = a.pendingProps, s = (a.flags & 128) !== 0;
    if (a.flags &= -129, e === null) {
      if (ee) {
        if (n.mode === "hidden")
          return e = ji(a, n), a.lanes = 536870912, dn(null, e);
        if (tc(a), (e = me) ? (e = uf(
          e,
          ga
        ), e = e !== null && e.data === "&" ? e : null, e !== null && (a.memoizedState = {
          dehydrated: e,
          treeContext: ll !== null ? { id: Ra, overflow: Ca } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, l = Dr(e), l.return = a, a.child = l, ke = a, me = null)) : e = null, e === null) throw nl(a);
        return a.lanes = 536870912, null;
      }
      return ji(a, n);
    }
    var c = e.memoizedState;
    if (c !== null) {
      var r = c.dehydrated;
      if (tc(a), s)
        if (a.flags & 256)
          a.flags &= -257, a = Jd(
            e,
            a,
            l
          );
        else if (a.memoizedState !== null)
          a.child = e.child, a.flags |= 128, a = null;
        else throw Error(d(558));
      else if (Se || rt(e, a, l, !1), s = (l & e.childLanes) !== 0, Se || s) {
        if (n = fe, n !== null && (r = Bu(n, l), r !== 0 && r !== c.retryLane))
          throw c.retryLane = r, zl(e, r), Ie(n, e, r), Ec;
        Di(), a = Jd(
          e,
          a,
          l
        );
      } else
        e = c.treeContext, me = va(r.nextSibling), ke = a, ee = !0, tl = null, ga = !1, e !== null && Ur(a, e), a = ji(a, n), a.flags |= 4096;
      return a;
    }
    return e = La(e.child, {
      mode: n.mode,
      children: n.children
    }), e.ref = a.ref, a.child = e, e.return = a, e;
  }
  function yi(e, a) {
    var l = a.ref;
    if (l === null)
      e !== null && e.ref !== null && (a.flags |= 4194816);
    else {
      if (typeof l != "function" && typeof l != "object")
        throw Error(d(284));
      (e === null || e.ref !== l) && (a.flags |= 4194816);
    }
  }
  function Tc(e, a, l, n, s) {
    return Hl(a), l = ic(
      e,
      a,
      l,
      n,
      void 0,
      s
    ), n = sc(), e !== null && !Se ? (cc(e, a, s), wa(e, a, s)) : (ee && n && Ys(a), a.flags |= 1, ze(e, a, l, s), a.child);
  }
  function Fd(e, a, l, n, s, c) {
    return Hl(a), a.updateQueue = null, l = Ir(
      a,
      n,
      l,
      s
    ), Wr(e), n = sc(), e !== null && !Se ? (cc(e, a, c), wa(e, a, c)) : (ee && n && Ys(a), a.flags |= 1, ze(e, a, l, c), a.child);
  }
  function $d(e, a, l, n, s) {
    if (Hl(a), a.stateNode === null) {
      var c = it, r = l.contextType;
      typeof r == "object" && r !== null && (c = De(r)), c = new l(n, c), a.memoizedState = c.state !== null && c.state !== void 0 ? c.state : null, c.updater = Nc, a.stateNode = c, c._reactInternals = a, c = a.stateNode, c.props = n, c.state = a.memoizedState, c.refs = {}, Ws(a), r = l.contextType, c.context = typeof r == "object" && r !== null ? De(r) : it, c.state = a.memoizedState, r = l.getDerivedStateFromProps, typeof r == "function" && (yc(
        a,
        l,
        r,
        n
      ), c.state = a.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof c.getSnapshotBeforeUpdate == "function" || typeof c.UNSAFE_componentWillMount != "function" && typeof c.componentWillMount != "function" || (r = c.state, typeof c.componentWillMount == "function" && c.componentWillMount(), typeof c.UNSAFE_componentWillMount == "function" && c.UNSAFE_componentWillMount(), r !== c.state && Nc.enqueueReplaceState(c, c.state, null), nn(a, n, c, s), tn(), c.state = a.memoizedState), typeof c.componentDidMount == "function" && (a.flags |= 4194308), n = !0;
    } else if (e === null) {
      c = a.stateNode;
      var f = a.memoizedProps, h = Vl(l, f);
      c.props = h;
      var y = c.context, A = l.contextType;
      r = it, typeof A == "object" && A !== null && (r = De(A));
      var k = l.getDerivedStateFromProps;
      A = typeof k == "function" || typeof c.getSnapshotBeforeUpdate == "function", f = a.pendingProps !== f, A || typeof c.UNSAFE_componentWillReceiveProps != "function" && typeof c.componentWillReceiveProps != "function" || (f || y !== r) && Hd(
        a,
        c,
        n,
        r
      ), sl = !1;
      var N = a.memoizedState;
      c.state = N, nn(a, n, c, s), tn(), y = a.memoizedState, f || N !== y || sl ? (typeof k == "function" && (yc(
        a,
        l,
        k,
        n
      ), y = a.memoizedState), (h = sl || _d(
        a,
        l,
        h,
        n,
        N,
        y,
        r
      )) ? (A || typeof c.UNSAFE_componentWillMount != "function" && typeof c.componentWillMount != "function" || (typeof c.componentWillMount == "function" && c.componentWillMount(), typeof c.UNSAFE_componentWillMount == "function" && c.UNSAFE_componentWillMount()), typeof c.componentDidMount == "function" && (a.flags |= 4194308)) : (typeof c.componentDidMount == "function" && (a.flags |= 4194308), a.memoizedProps = n, a.memoizedState = y), c.props = n, c.state = y, c.context = r, n = h) : (typeof c.componentDidMount == "function" && (a.flags |= 4194308), n = !1);
    } else {
      c = a.stateNode, Is(e, a), r = a.memoizedProps, A = Vl(l, r), c.props = A, k = a.pendingProps, N = c.context, y = l.contextType, h = it, typeof y == "object" && y !== null && (h = De(y)), f = l.getDerivedStateFromProps, (y = typeof f == "function" || typeof c.getSnapshotBeforeUpdate == "function") || typeof c.UNSAFE_componentWillReceiveProps != "function" && typeof c.componentWillReceiveProps != "function" || (r !== k || N !== h) && Hd(
        a,
        c,
        n,
        h
      ), sl = !1, N = a.memoizedState, c.state = N, nn(a, n, c, s), tn();
      var E = a.memoizedState;
      r !== k || N !== E || sl || e !== null && e.dependencies !== null && li(e.dependencies) ? (typeof f == "function" && (yc(
        a,
        l,
        f,
        n
      ), E = a.memoizedState), (A = sl || _d(
        a,
        l,
        A,
        n,
        N,
        E,
        h
      ) || e !== null && e.dependencies !== null && li(e.dependencies)) ? (y || typeof c.UNSAFE_componentWillUpdate != "function" && typeof c.componentWillUpdate != "function" || (typeof c.componentWillUpdate == "function" && c.componentWillUpdate(n, E, h), typeof c.UNSAFE_componentWillUpdate == "function" && c.UNSAFE_componentWillUpdate(
        n,
        E,
        h
      )), typeof c.componentDidUpdate == "function" && (a.flags |= 4), typeof c.getSnapshotBeforeUpdate == "function" && (a.flags |= 1024)) : (typeof c.componentDidUpdate != "function" || r === e.memoizedProps && N === e.memoizedState || (a.flags |= 4), typeof c.getSnapshotBeforeUpdate != "function" || r === e.memoizedProps && N === e.memoizedState || (a.flags |= 1024), a.memoizedProps = n, a.memoizedState = E), c.props = n, c.state = E, c.context = h, n = A) : (typeof c.componentDidUpdate != "function" || r === e.memoizedProps && N === e.memoizedState || (a.flags |= 4), typeof c.getSnapshotBeforeUpdate != "function" || r === e.memoizedProps && N === e.memoizedState || (a.flags |= 1024), n = !1);
    }
    return c = n, yi(e, a), n = (a.flags & 128) !== 0, c || n ? (c = a.stateNode, l = n && typeof l.getDerivedStateFromError != "function" ? null : c.render(), a.flags |= 1, e !== null && n ? (a.child = Yl(
      a,
      e.child,
      null,
      s
    ), a.child = Yl(
      a,
      null,
      l,
      s
    )) : ze(e, a, l, s), a.memoizedState = c.state, e = a.child) : e = wa(
      e,
      a,
      s
    ), e;
  }
  function Wd(e, a, l, n) {
    return Ul(), a.flags |= 256, ze(e, a, l, n), a.child;
  }
  var Ac = {
    dehydrated: null,
    treeContext: null,
    retryLane: 0,
    hydrationErrors: null
  };
  function Oc(e) {
    return { baseLanes: e, cachePool: Yr() };
  }
  function Rc(e, a, l) {
    return e = e !== null ? e.childLanes & ~l : 0, a && (e |= ua), e;
  }
  function Id(e, a, l) {
    var n = a.pendingProps, s = !1, c = (a.flags & 128) !== 0, r;
    if ((r = c) || (r = e !== null && e.memoizedState === null ? !1 : (ve.current & 2) !== 0), r && (s = !0, a.flags &= -129), r = (a.flags & 32) !== 0, a.flags &= -33, e === null) {
      if (ee) {
        if (s ? rl(a) : dl(), (e = me) ? (e = uf(
          e,
          ga
        ), e = e !== null && e.data !== "&" ? e : null, e !== null && (a.memoizedState = {
          dehydrated: e,
          treeContext: ll !== null ? { id: Ra, overflow: Ca } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, l = Dr(e), l.return = a, a.child = l, ke = a, me = null)) : e = null, e === null) throw nl(a);
        return du(e) ? a.lanes = 32 : a.lanes = 536870912, null;
      }
      var f = n.children;
      return n = n.fallback, s ? (dl(), s = a.mode, f = Ni(
        { mode: "hidden", children: f },
        s
      ), n = Ml(
        n,
        s,
        l,
        null
      ), f.return = a, n.return = a, f.sibling = n, a.child = f, n = a.child, n.memoizedState = Oc(l), n.childLanes = Rc(
        e,
        r,
        l
      ), a.memoizedState = Ac, dn(null, n)) : (rl(a), Cc(a, f));
    }
    var h = e.memoizedState;
    if (h !== null && (f = h.dehydrated, f !== null)) {
      if (c)
        a.flags & 256 ? (rl(a), a.flags &= -257, a = kc(
          e,
          a,
          l
        )) : a.memoizedState !== null ? (dl(), a.child = e.child, a.flags |= 128, a = null) : (dl(), f = n.fallback, s = a.mode, n = Ni(
          { mode: "visible", children: n.children },
          s
        ), f = Ml(
          f,
          s,
          l,
          null
        ), f.flags |= 2, n.return = a, f.return = a, n.sibling = f, a.child = n, Yl(
          a,
          e.child,
          null,
          l
        ), n = a.child, n.memoizedState = Oc(l), n.childLanes = Rc(
          e,
          r,
          l
        ), a.memoizedState = Ac, a = dn(null, n));
      else if (rl(a), du(f)) {
        if (r = f.nextSibling && f.nextSibling.dataset, r) var y = r.dgst;
        r = y, n = Error(d(419)), n.stack = "", n.digest = r, Wt({ value: n, source: null, stack: null }), a = kc(
          e,
          a,
          l
        );
      } else if (Se || rt(e, a, l, !1), r = (l & e.childLanes) !== 0, Se || r) {
        if (r = fe, r !== null && (n = Bu(r, l), n !== 0 && n !== h.retryLane))
          throw h.retryLane = n, zl(e, n), Ie(r, e, n), Ec;
        ru(f) || Di(), a = kc(
          e,
          a,
          l
        );
      } else
        ru(f) ? (a.flags |= 192, a.child = e.child, a = null) : (e = h.treeContext, me = va(
          f.nextSibling
        ), ke = a, ee = !0, tl = null, ga = !1, e !== null && Ur(a, e), a = Cc(
          a,
          n.children
        ), a.flags |= 4096);
      return a;
    }
    return s ? (dl(), f = n.fallback, s = a.mode, h = e.child, y = h.sibling, n = La(h, {
      mode: "hidden",
      children: n.children
    }), n.subtreeFlags = h.subtreeFlags & 65011712, y !== null ? f = La(
      y,
      f
    ) : (f = Ml(
      f,
      s,
      l,
      null
    ), f.flags |= 2), f.return = a, n.return = a, n.sibling = f, a.child = n, dn(null, n), n = a.child, f = e.child.memoizedState, f === null ? f = Oc(l) : (s = f.cachePool, s !== null ? (h = ye._currentValue, s = s.parent !== h ? { parent: h, pool: h } : s) : s = Yr(), f = {
      baseLanes: f.baseLanes | l,
      cachePool: s
    }), n.memoizedState = f, n.childLanes = Rc(
      e,
      r,
      l
    ), a.memoizedState = Ac, dn(e.child, n)) : (rl(a), l = e.child, e = l.sibling, l = La(l, {
      mode: "visible",
      children: n.children
    }), l.return = a, l.sibling = null, e !== null && (r = a.deletions, r === null ? (a.deletions = [e], a.flags |= 16) : r.push(e)), a.child = l, a.memoizedState = null, l);
  }
  function Cc(e, a) {
    return a = Ni(
      { mode: "visible", children: a },
      e.mode
    ), a.return = e, e.child = a;
  }
  function Ni(e, a) {
    return e = na(22, e, null, a), e.lanes = 0, e;
  }
  function kc(e, a, l) {
    return Yl(a, e.child, null, l), e = Cc(
      a,
      a.pendingProps.children
    ), e.flags |= 2, a.memoizedState = null, e;
  }
  function Pd(e, a, l) {
    e.lanes |= a;
    var n = e.alternate;
    n !== null && (n.lanes |= a), Qs(e.return, a, l);
  }
  function Dc(e, a, l, n, s, c) {
    var r = e.memoizedState;
    r === null ? e.memoizedState = {
      isBackwards: a,
      rendering: null,
      renderingStartTime: 0,
      last: n,
      tail: l,
      tailMode: s,
      treeForkCount: c
    } : (r.isBackwards = a, r.rendering = null, r.renderingStartTime = 0, r.last = n, r.tail = l, r.tailMode = s, r.treeForkCount = c);
  }
  function eo(e, a, l) {
    var n = a.pendingProps, s = n.revealOrder, c = n.tail;
    n = n.children;
    var r = ve.current, f = (r & 2) !== 0;
    if (f ? (r = r & 1 | 2, a.flags |= 128) : r &= 1, U(ve, r), ze(e, a, n, l), n = ee ? $t : 0, !f && e !== null && (e.flags & 128) !== 0)
      e: for (e = a.child; e !== null; ) {
        if (e.tag === 13)
          e.memoizedState !== null && Pd(e, l, a);
        else if (e.tag === 19)
          Pd(e, l, a);
        else if (e.child !== null) {
          e.child.return = e, e = e.child;
          continue;
        }
        if (e === a) break e;
        for (; e.sibling === null; ) {
          if (e.return === null || e.return === a)
            break e;
          e = e.return;
        }
        e.sibling.return = e.return, e = e.sibling;
      }
    switch (s) {
      case "forwards":
        for (l = a.child, s = null; l !== null; )
          e = l.alternate, e !== null && di(e) === null && (s = l), l = l.sibling;
        l = s, l === null ? (s = a.child, a.child = null) : (s = l.sibling, l.sibling = null), Dc(
          a,
          !1,
          s,
          l,
          c,
          n
        );
        break;
      case "backwards":
      case "unstable_legacy-backwards":
        for (l = null, s = a.child, a.child = null; s !== null; ) {
          if (e = s.alternate, e !== null && di(e) === null) {
            a.child = s;
            break;
          }
          e = s.sibling, s.sibling = l, l = s, s = e;
        }
        Dc(
          a,
          !0,
          l,
          null,
          c,
          n
        );
        break;
      case "together":
        Dc(
          a,
          !1,
          null,
          null,
          void 0,
          n
        );
        break;
      default:
        a.memoizedState = null;
    }
    return a.child;
  }
  function wa(e, a, l) {
    if (e !== null && (a.dependencies = e.dependencies), ml |= a.lanes, (l & a.childLanes) === 0)
      if (e !== null) {
        if (rt(
          e,
          a,
          l,
          !1
        ), (l & a.childLanes) === 0)
          return null;
      } else return null;
    if (e !== null && a.child !== e.child)
      throw Error(d(153));
    if (a.child !== null) {
      for (e = a.child, l = La(e, e.pendingProps), a.child = l, l.return = a; e.sibling !== null; )
        e = e.sibling, l = l.sibling = La(e, e.pendingProps), l.return = a;
      l.sibling = null;
    }
    return a.child;
  }
  function zc(e, a) {
    return (e.lanes & a) !== 0 ? !0 : (e = e.dependencies, !!(e !== null && li(e)));
  }
  function Xh(e, a, l) {
    switch (a.tag) {
      case 3:
        qe(a, a.stateNode.containerInfo), il(a, ye, e.memoizedState.cache), Ul();
        break;
      case 27:
      case 5:
        _t(a);
        break;
      case 4:
        qe(a, a.stateNode.containerInfo);
        break;
      case 10:
        il(
          a,
          a.type,
          a.memoizedProps.value
        );
        break;
      case 31:
        if (a.memoizedState !== null)
          return a.flags |= 128, tc(a), null;
        break;
      case 13:
        var n = a.memoizedState;
        if (n !== null)
          return n.dehydrated !== null ? (rl(a), a.flags |= 128, null) : (l & a.child.childLanes) !== 0 ? Id(e, a, l) : (rl(a), e = wa(
            e,
            a,
            l
          ), e !== null ? e.sibling : null);
        rl(a);
        break;
      case 19:
        var s = (e.flags & 128) !== 0;
        if (n = (l & a.childLanes) !== 0, n || (rt(
          e,
          a,
          l,
          !1
        ), n = (l & a.childLanes) !== 0), s) {
          if (n)
            return eo(
              e,
              a,
              l
            );
          a.flags |= 128;
        }
        if (s = a.memoizedState, s !== null && (s.rendering = null, s.tail = null, s.lastEffect = null), U(ve, ve.current), n) break;
        return null;
      case 22:
        return a.lanes = 0, Zd(
          e,
          a,
          l,
          a.pendingProps
        );
      case 24:
        il(a, ye, e.memoizedState.cache);
    }
    return wa(e, a, l);
  }
  function ao(e, a, l) {
    if (e !== null)
      if (e.memoizedProps !== a.pendingProps)
        Se = !0;
      else {
        if (!zc(e, l) && (a.flags & 128) === 0)
          return Se = !1, Xh(
            e,
            a,
            l
          );
        Se = (e.flags & 131072) !== 0;
      }
    else
      Se = !1, ee && (a.flags & 1048576) !== 0 && Mr(a, $t, a.index);
    switch (a.lanes = 0, a.tag) {
      case 16:
        e: {
          var n = a.pendingProps;
          if (e = Bl(a.elementType), a.type = e, typeof e == "function")
            Ls(e) ? (n = Vl(e, n), a.tag = 1, a = $d(
              null,
              a,
              e,
              n,
              l
            )) : (a.tag = 0, a = Tc(
              null,
              a,
              e,
              n,
              l
            ));
          else {
            if (e != null) {
              var s = e.$$typeof;
              if (s === da) {
                a.tag = 11, a = wd(
                  null,
                  a,
                  e,
                  n,
                  l
                );
                break e;
              } else if (s === P) {
                a.tag = 14, a = Xd(
                  null,
                  a,
                  e,
                  n,
                  l
                );
                break e;
              }
            }
            throw a = Ma(e) || e, Error(d(306, a, ""));
          }
        }
        return a;
      case 0:
        return Tc(
          e,
          a,
          a.type,
          a.pendingProps,
          l
        );
      case 1:
        return n = a.type, s = Vl(
          n,
          a.pendingProps
        ), $d(
          e,
          a,
          n,
          s,
          l
        );
      case 3:
        e: {
          if (qe(
            a,
            a.stateNode.containerInfo
          ), e === null) throw Error(d(387));
          n = a.pendingProps;
          var c = a.memoizedState;
          s = c.element, Is(e, a), nn(a, n, null, l);
          var r = a.memoizedState;
          if (n = r.cache, il(a, ye, n), n !== c.cache && Zs(
            a,
            [ye],
            l,
            !0
          ), tn(), n = r.element, c.isDehydrated)
            if (c = {
              element: n,
              isDehydrated: !1,
              cache: r.cache
            }, a.updateQueue.baseState = c, a.memoizedState = c, a.flags & 256) {
              a = Wd(
                e,
                a,
                n,
                l
              );
              break e;
            } else if (n !== s) {
              s = ha(
                Error(d(424)),
                a
              ), Wt(s), a = Wd(
                e,
                a,
                n,
                l
              );
              break e;
            } else
              for (e = a.stateNode.containerInfo, e.nodeType === 9 ? e = e.body : e = e.nodeName === "HTML" ? e.ownerDocument.body : e, me = va(e.firstChild), ke = a, ee = !0, tl = null, ga = !0, l = Zr(
                a,
                null,
                n,
                l
              ), a.child = l; l; )
                l.flags = l.flags & -3 | 4096, l = l.sibling;
          else {
            if (Ul(), n === s) {
              a = wa(
                e,
                a,
                l
              );
              break e;
            }
            ze(e, a, n, l);
          }
          a = a.child;
        }
        return a;
      case 26:
        return yi(e, a), e === null ? (l = hf(
          a.type,
          null,
          a.pendingProps,
          null
        )) ? a.memoizedState = l : ee || (l = a.type, e = a.pendingProps, n = Bi(
          K.current
        ).createElement(l), n[Ce] = a, n[Ze] = e, Me(n, l, e), Oe(n), a.stateNode = n) : a.memoizedState = hf(
          a.type,
          e.memoizedProps,
          a.pendingProps,
          e.memoizedState
        ), null;
      case 27:
        return _t(a), e === null && ee && (n = a.stateNode = of(
          a.type,
          a.pendingProps,
          K.current
        ), ke = a, ga = !0, s = me, xl(a.type) ? (ou = s, me = va(n.firstChild)) : me = s), ze(
          e,
          a,
          a.pendingProps.children,
          l
        ), yi(e, a), e === null && (a.flags |= 4194304), a.child;
      case 5:
        return e === null && ee && ((s = n = me) && (n = jp(
          n,
          a.type,
          a.pendingProps,
          ga
        ), n !== null ? (a.stateNode = n, ke = a, me = va(n.firstChild), ga = !1, s = !0) : s = !1), s || nl(a)), _t(a), s = a.type, c = a.pendingProps, r = e !== null ? e.memoizedProps : null, n = c.children, su(s, c) ? n = null : r !== null && su(s, r) && (a.flags |= 32), a.memoizedState !== null && (s = ic(
          e,
          a,
          _h,
          null,
          null,
          l
        ), Tn._currentValue = s), yi(e, a), ze(e, a, n, l), a.child;
      case 6:
        return e === null && ee && ((e = l = me) && (l = yp(
          l,
          a.pendingProps,
          ga
        ), l !== null ? (a.stateNode = l, ke = a, me = null, e = !0) : e = !1), e || nl(a)), null;
      case 13:
        return Id(e, a, l);
      case 4:
        return qe(
          a,
          a.stateNode.containerInfo
        ), n = a.pendingProps, e === null ? a.child = Yl(
          a,
          null,
          n,
          l
        ) : ze(e, a, n, l), a.child;
      case 11:
        return wd(
          e,
          a,
          a.type,
          a.pendingProps,
          l
        );
      case 7:
        return ze(
          e,
          a,
          a.pendingProps,
          l
        ), a.child;
      case 8:
        return ze(
          e,
          a,
          a.pendingProps.children,
          l
        ), a.child;
      case 12:
        return ze(
          e,
          a,
          a.pendingProps.children,
          l
        ), a.child;
      case 10:
        return n = a.pendingProps, il(a, a.type, n.value), ze(e, a, n.children, l), a.child;
      case 9:
        return s = a.type._context, n = a.pendingProps.children, Hl(a), s = De(s), n = n(s), a.flags |= 1, ze(e, a, n, l), a.child;
      case 14:
        return Xd(
          e,
          a,
          a.type,
          a.pendingProps,
          l
        );
      case 15:
        return Qd(
          e,
          a,
          a.type,
          a.pendingProps,
          l
        );
      case 19:
        return eo(e, a, l);
      case 31:
        return wh(e, a, l);
      case 22:
        return Zd(
          e,
          a,
          l,
          a.pendingProps
        );
      case 24:
        return Hl(a), n = De(ye), e === null ? (s = Fs(), s === null && (s = fe, c = Ks(), s.pooledCache = c, c.refCount++, c !== null && (s.pooledCacheLanes |= l), s = c), a.memoizedState = { parent: n, cache: s }, Ws(a), il(a, ye, s)) : ((e.lanes & l) !== 0 && (Is(e, a), nn(a, null, null, l), tn()), s = e.memoizedState, c = a.memoizedState, s.parent !== n ? (s = { parent: n, cache: n }, a.memoizedState = s, a.lanes === 0 && (a.memoizedState = a.updateQueue.baseState = s), il(a, ye, n)) : (n = c.cache, il(a, ye, n), n !== s.cache && Zs(
          a,
          [ye],
          l,
          !0
        ))), ze(
          e,
          a,
          a.pendingProps.children,
          l
        ), a.child;
      case 29:
        throw a.pendingProps;
    }
    throw Error(d(156, a.tag));
  }
  function Xa(e) {
    e.flags |= 4;
  }
  function Mc(e, a, l, n, s) {
    if ((a = (e.mode & 32) !== 0) && (a = !1), a) {
      if (e.flags |= 16777216, (s & 335544128) === s)
        if (e.stateNode.complete) e.flags |= 8192;
        else if (Co()) e.flags |= 8192;
        else
          throw ql = si, $s;
    } else e.flags &= -16777217;
  }
  function lo(e, a) {
    if (a.type !== "stylesheet" || (a.state.loading & 4) !== 0)
      e.flags &= -16777217;
    else if (e.flags |= 16777216, !vf(a))
      if (Co()) e.flags |= 8192;
      else
        throw ql = si, $s;
  }
  function Si(e, a) {
    a !== null && (e.flags |= 4), e.flags & 16384 && (a = e.tag !== 22 ? _u() : 536870912, e.lanes |= a, yt |= a);
  }
  function on(e, a) {
    if (!ee)
      switch (e.tailMode) {
        case "hidden":
          a = e.tail;
          for (var l = null; a !== null; )
            a.alternate !== null && (l = a), a = a.sibling;
          l === null ? e.tail = null : l.sibling = null;
          break;
        case "collapsed":
          l = e.tail;
          for (var n = null; l !== null; )
            l.alternate !== null && (n = l), l = l.sibling;
          n === null ? a || e.tail === null ? e.tail = null : e.tail.sibling = null : n.sibling = null;
      }
  }
  function he(e) {
    var a = e.alternate !== null && e.alternate.child === e.child, l = 0, n = 0;
    if (a)
      for (var s = e.child; s !== null; )
        l |= s.lanes | s.childLanes, n |= s.subtreeFlags & 65011712, n |= s.flags & 65011712, s.return = e, s = s.sibling;
    else
      for (s = e.child; s !== null; )
        l |= s.lanes | s.childLanes, n |= s.subtreeFlags, n |= s.flags, s.return = e, s = s.sibling;
    return e.subtreeFlags |= n, e.childLanes = l, a;
  }
  function Qh(e, a, l) {
    var n = a.pendingProps;
    switch (Gs(a), a.tag) {
      case 16:
      case 15:
      case 0:
      case 11:
      case 7:
      case 8:
      case 12:
      case 9:
      case 14:
        return he(a), null;
      case 1:
        return he(a), null;
      case 3:
        return l = a.stateNode, n = null, e !== null && (n = e.memoizedState.cache), a.memoizedState.cache !== n && (a.flags |= 2048), Ya(ye), xe(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (e === null || e.child === null) && (ut(a) ? Xa(a) : e === null || e.memoizedState.isDehydrated && (a.flags & 256) === 0 || (a.flags |= 1024, ws())), he(a), null;
      case 26:
        var s = a.type, c = a.memoizedState;
        return e === null ? (Xa(a), c !== null ? (he(a), lo(a, c)) : (he(a), Mc(
          a,
          s,
          null,
          n,
          l
        ))) : c ? c !== e.memoizedState ? (Xa(a), he(a), lo(a, c)) : (he(a), a.flags &= -16777217) : (e = e.memoizedProps, e !== n && Xa(a), he(a), Mc(
          a,
          s,
          e,
          n,
          l
        )), null;
      case 27:
        if (Un(a), l = K.current, s = a.type, e !== null && a.stateNode != null)
          e.memoizedProps !== n && Xa(a);
        else {
          if (!n) {
            if (a.stateNode === null)
              throw Error(d(166));
            return he(a), null;
          }
          e = L.current, ut(a) ? _r(a) : (e = of(s, n, l), a.stateNode = e, Xa(a));
        }
        return he(a), null;
      case 5:
        if (Un(a), s = a.type, e !== null && a.stateNode != null)
          e.memoizedProps !== n && Xa(a);
        else {
          if (!n) {
            if (a.stateNode === null)
              throw Error(d(166));
            return he(a), null;
          }
          if (c = L.current, ut(a))
            _r(a);
          else {
            var r = Bi(
              K.current
            );
            switch (c) {
              case 1:
                c = r.createElementNS(
                  "http://www.w3.org/2000/svg",
                  s
                );
                break;
              case 2:
                c = r.createElementNS(
                  "http://www.w3.org/1998/Math/MathML",
                  s
                );
                break;
              default:
                switch (s) {
                  case "svg":
                    c = r.createElementNS(
                      "http://www.w3.org/2000/svg",
                      s
                    );
                    break;
                  case "math":
                    c = r.createElementNS(
                      "http://www.w3.org/1998/Math/MathML",
                      s
                    );
                    break;
                  case "script":
                    c = r.createElement("div"), c.innerHTML = "<script><\/script>", c = c.removeChild(
                      c.firstChild
                    );
                    break;
                  case "select":
                    c = typeof n.is == "string" ? r.createElement("select", {
                      is: n.is
                    }) : r.createElement("select"), n.multiple ? c.multiple = !0 : n.size && (c.size = n.size);
                    break;
                  default:
                    c = typeof n.is == "string" ? r.createElement(s, { is: n.is }) : r.createElement(s);
                }
            }
            c[Ce] = a, c[Ze] = n;
            e: for (r = a.child; r !== null; ) {
              if (r.tag === 5 || r.tag === 6)
                c.appendChild(r.stateNode);
              else if (r.tag !== 4 && r.tag !== 27 && r.child !== null) {
                r.child.return = r, r = r.child;
                continue;
              }
              if (r === a) break e;
              for (; r.sibling === null; ) {
                if (r.return === null || r.return === a)
                  break e;
                r = r.return;
              }
              r.sibling.return = r.return, r = r.sibling;
            }
            a.stateNode = c;
            e: switch (Me(c, s, n), s) {
              case "button":
              case "input":
              case "select":
              case "textarea":
                n = !!n.autoFocus;
                break e;
              case "img":
                n = !0;
                break e;
              default:
                n = !1;
            }
            n && Xa(a);
          }
        }
        return he(a), Mc(
          a,
          a.type,
          e === null ? null : e.memoizedProps,
          a.pendingProps,
          l
        ), null;
      case 6:
        if (e && a.stateNode != null)
          e.memoizedProps !== n && Xa(a);
        else {
          if (typeof n != "string" && a.stateNode === null)
            throw Error(d(166));
          if (e = K.current, ut(a)) {
            if (e = a.stateNode, l = a.memoizedProps, n = null, s = ke, s !== null)
              switch (s.tag) {
                case 27:
                case 5:
                  n = s.memoizedProps;
              }
            e[Ce] = a, e = !!(e.nodeValue === l || n !== null && n.suppressHydrationWarning === !0 || Po(e.nodeValue, l)), e || nl(a, !0);
          } else
            e = Bi(e).createTextNode(
              n
            ), e[Ce] = a, a.stateNode = e;
        }
        return he(a), null;
      case 31:
        if (l = a.memoizedState, e === null || e.memoizedState !== null) {
          if (n = ut(a), l !== null) {
            if (e === null) {
              if (!n) throw Error(d(318));
              if (e = a.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(d(557));
              e[Ce] = a;
            } else
              Ul(), (a.flags & 128) === 0 && (a.memoizedState = null), a.flags |= 4;
            he(a), e = !1;
          } else
            l = ws(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = l), e = !0;
          if (!e)
            return a.flags & 256 ? (sa(a), a) : (sa(a), null);
          if ((a.flags & 128) !== 0)
            throw Error(d(558));
        }
        return he(a), null;
      case 13:
        if (n = a.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
          if (s = ut(a), n !== null && n.dehydrated !== null) {
            if (e === null) {
              if (!s) throw Error(d(318));
              if (s = a.memoizedState, s = s !== null ? s.dehydrated : null, !s) throw Error(d(317));
              s[Ce] = a;
            } else
              Ul(), (a.flags & 128) === 0 && (a.memoizedState = null), a.flags |= 4;
            he(a), s = !1;
          } else
            s = ws(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = s), s = !0;
          if (!s)
            return a.flags & 256 ? (sa(a), a) : (sa(a), null);
        }
        return sa(a), (a.flags & 128) !== 0 ? (a.lanes = l, a) : (l = n !== null, e = e !== null && e.memoizedState !== null, l && (n = a.child, s = null, n.alternate !== null && n.alternate.memoizedState !== null && n.alternate.memoizedState.cachePool !== null && (s = n.alternate.memoizedState.cachePool.pool), c = null, n.memoizedState !== null && n.memoizedState.cachePool !== null && (c = n.memoizedState.cachePool.pool), c !== s && (n.flags |= 2048)), l !== e && l && (a.child.flags |= 8192), Si(a, a.updateQueue), he(a), null);
      case 4:
        return xe(), e === null && au(a.stateNode.containerInfo), he(a), null;
      case 10:
        return Ya(a.type), he(a), null;
      case 19:
        if (D(ve), n = a.memoizedState, n === null) return he(a), null;
        if (s = (a.flags & 128) !== 0, c = n.rendering, c === null)
          if (s) on(n, !1);
          else {
            if (ge !== 0 || e !== null && (e.flags & 128) !== 0)
              for (e = a.child; e !== null; ) {
                if (c = di(e), c !== null) {
                  for (a.flags |= 128, on(n, !1), e = c.updateQueue, a.updateQueue = e, Si(a, e), a.subtreeFlags = 0, e = l, l = a.child; l !== null; )
                    kr(l, e), l = l.sibling;
                  return U(
                    ve,
                    ve.current & 1 | 2
                  ), ee && Ba(a, n.treeForkCount), a.child;
                }
                e = e.sibling;
              }
            n.tail !== null && ea() > Ri && (a.flags |= 128, s = !0, on(n, !1), a.lanes = 4194304);
          }
        else {
          if (!s)
            if (e = di(c), e !== null) {
              if (a.flags |= 128, s = !0, e = e.updateQueue, a.updateQueue = e, Si(a, e), on(n, !0), n.tail === null && n.tailMode === "hidden" && !c.alternate && !ee)
                return he(a), null;
            } else
              2 * ea() - n.renderingStartTime > Ri && l !== 536870912 && (a.flags |= 128, s = !0, on(n, !1), a.lanes = 4194304);
          n.isBackwards ? (c.sibling = a.child, a.child = c) : (e = n.last, e !== null ? e.sibling = c : a.child = c, n.last = c);
        }
        return n.tail !== null ? (e = n.tail, n.rendering = e, n.tail = e.sibling, n.renderingStartTime = ea(), e.sibling = null, l = ve.current, U(
          ve,
          s ? l & 1 | 2 : l & 1
        ), ee && Ba(a, n.treeForkCount), e) : (he(a), null);
      case 22:
      case 23:
        return sa(a), lc(), n = a.memoizedState !== null, e !== null ? e.memoizedState !== null !== n && (a.flags |= 8192) : n && (a.flags |= 8192), n ? (l & 536870912) !== 0 && (a.flags & 128) === 0 && (he(a), a.subtreeFlags & 6 && (a.flags |= 8192)) : he(a), l = a.updateQueue, l !== null && Si(a, l.retryQueue), l = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (l = e.memoizedState.cachePool.pool), n = null, a.memoizedState !== null && a.memoizedState.cachePool !== null && (n = a.memoizedState.cachePool.pool), n !== l && (a.flags |= 2048), e !== null && D(Ll), null;
      case 24:
        return l = null, e !== null && (l = e.memoizedState.cache), a.memoizedState.cache !== l && (a.flags |= 2048), Ya(ye), he(a), null;
      case 25:
        return null;
      case 30:
        return null;
    }
    throw Error(d(156, a.tag));
  }
  function Zh(e, a) {
    switch (Gs(a), a.tag) {
      case 1:
        return e = a.flags, e & 65536 ? (a.flags = e & -65537 | 128, a) : null;
      case 3:
        return Ya(ye), xe(), e = a.flags, (e & 65536) !== 0 && (e & 128) === 0 ? (a.flags = e & -65537 | 128, a) : null;
      case 26:
      case 27:
      case 5:
        return Un(a), null;
      case 31:
        if (a.memoizedState !== null) {
          if (sa(a), a.alternate === null)
            throw Error(d(340));
          Ul();
        }
        return e = a.flags, e & 65536 ? (a.flags = e & -65537 | 128, a) : null;
      case 13:
        if (sa(a), e = a.memoizedState, e !== null && e.dehydrated !== null) {
          if (a.alternate === null)
            throw Error(d(340));
          Ul();
        }
        return e = a.flags, e & 65536 ? (a.flags = e & -65537 | 128, a) : null;
      case 19:
        return D(ve), null;
      case 4:
        return xe(), null;
      case 10:
        return Ya(a.type), null;
      case 22:
      case 23:
        return sa(a), lc(), e !== null && D(Ll), e = a.flags, e & 65536 ? (a.flags = e & -65537 | 128, a) : null;
      case 24:
        return Ya(ye), null;
      case 25:
        return null;
      default:
        return null;
    }
  }
  function to(e, a) {
    switch (Gs(a), a.tag) {
      case 3:
        Ya(ye), xe();
        break;
      case 26:
      case 27:
      case 5:
        Un(a);
        break;
      case 4:
        xe();
        break;
      case 31:
        a.memoizedState !== null && sa(a);
        break;
      case 13:
        sa(a);
        break;
      case 19:
        D(ve);
        break;
      case 10:
        Ya(a.type);
        break;
      case 22:
      case 23:
        sa(a), lc(), e !== null && D(Ll);
        break;
      case 24:
        Ya(ye);
    }
  }
  function fn(e, a) {
    try {
      var l = a.updateQueue, n = l !== null ? l.lastEffect : null;
      if (n !== null) {
        var s = n.next;
        l = s;
        do {
          if ((l.tag & e) === e) {
            n = void 0;
            var c = l.create, r = l.inst;
            n = c(), r.destroy = n;
          }
          l = l.next;
        } while (l !== s);
      }
    } catch (f) {
      se(a, a.return, f);
    }
  }
  function ol(e, a, l) {
    try {
      var n = a.updateQueue, s = n !== null ? n.lastEffect : null;
      if (s !== null) {
        var c = s.next;
        n = c;
        do {
          if ((n.tag & e) === e) {
            var r = n.inst, f = r.destroy;
            if (f !== void 0) {
              r.destroy = void 0, s = a;
              var h = l, y = f;
              try {
                y();
              } catch (A) {
                se(
                  s,
                  h,
                  A
                );
              }
            }
          }
          n = n.next;
        } while (n !== c);
      }
    } catch (A) {
      se(a, a.return, A);
    }
  }
  function no(e) {
    var a = e.updateQueue;
    if (a !== null) {
      var l = e.stateNode;
      try {
        Jr(a, l);
      } catch (n) {
        se(e, e.return, n);
      }
    }
  }
  function io(e, a, l) {
    l.props = Vl(
      e.type,
      e.memoizedProps
    ), l.state = e.memoizedState;
    try {
      l.componentWillUnmount();
    } catch (n) {
      se(e, a, n);
    }
  }
  function mn(e, a) {
    try {
      var l = e.ref;
      if (l !== null) {
        switch (e.tag) {
          case 26:
          case 27:
          case 5:
            var n = e.stateNode;
            break;
          case 30:
            n = e.stateNode;
            break;
          default:
            n = e.stateNode;
        }
        typeof l == "function" ? e.refCleanup = l(n) : l.current = n;
      }
    } catch (s) {
      se(e, a, s);
    }
  }
  function ka(e, a) {
    var l = e.ref, n = e.refCleanup;
    if (l !== null)
      if (typeof n == "function")
        try {
          n();
        } catch (s) {
          se(e, a, s);
        } finally {
          e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
        }
      else if (typeof l == "function")
        try {
          l(null);
        } catch (s) {
          se(e, a, s);
        }
      else l.current = null;
  }
  function so(e) {
    var a = e.type, l = e.memoizedProps, n = e.stateNode;
    try {
      e: switch (a) {
        case "button":
        case "input":
        case "select":
        case "textarea":
          l.autoFocus && n.focus();
          break e;
        case "img":
          l.src ? n.src = l.src : l.srcSet && (n.srcset = l.srcSet);
      }
    } catch (s) {
      se(e, e.return, s);
    }
  }
  function Uc(e, a, l) {
    try {
      var n = e.stateNode;
      hp(n, e.type, l, a), n[Ze] = a;
    } catch (s) {
      se(e, e.return, s);
    }
  }
  function co(e) {
    return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && xl(e.type) || e.tag === 4;
  }
  function _c(e) {
    e: for (; ; ) {
      for (; e.sibling === null; ) {
        if (e.return === null || co(e.return)) return null;
        e = e.return;
      }
      for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18; ) {
        if (e.tag === 27 && xl(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
        e.child.return = e, e = e.child;
      }
      if (!(e.flags & 2)) return e.stateNode;
    }
  }
  function Hc(e, a, l) {
    var n = e.tag;
    if (n === 5 || n === 6)
      e = e.stateNode, a ? (l.nodeType === 9 ? l.body : l.nodeName === "HTML" ? l.ownerDocument.body : l).insertBefore(e, a) : (a = l.nodeType === 9 ? l.body : l.nodeName === "HTML" ? l.ownerDocument.body : l, a.appendChild(e), l = l._reactRootContainer, l != null || a.onclick !== null || (a.onclick = _a));
    else if (n !== 4 && (n === 27 && xl(e.type) && (l = e.stateNode, a = null), e = e.child, e !== null))
      for (Hc(e, a, l), e = e.sibling; e !== null; )
        Hc(e, a, l), e = e.sibling;
  }
  function Ei(e, a, l) {
    var n = e.tag;
    if (n === 5 || n === 6)
      e = e.stateNode, a ? l.insertBefore(e, a) : l.appendChild(e);
    else if (n !== 4 && (n === 27 && xl(e.type) && (l = e.stateNode), e = e.child, e !== null))
      for (Ei(e, a, l), e = e.sibling; e !== null; )
        Ei(e, a, l), e = e.sibling;
  }
  function uo(e) {
    var a = e.stateNode, l = e.memoizedProps;
    try {
      for (var n = e.type, s = a.attributes; s.length; )
        a.removeAttributeNode(s[0]);
      Me(a, n, l), a[Ce] = e, a[Ze] = l;
    } catch (c) {
      se(e, e.return, c);
    }
  }
  var Qa = !1, Ee = !1, Lc = !1, ro = typeof WeakSet == "function" ? WeakSet : Set, Re = null;
  function Kh(e, a) {
    if (e = e.containerInfo, nu = Qi, e = yr(e), ks(e)) {
      if ("selectionStart" in e)
        var l = {
          start: e.selectionStart,
          end: e.selectionEnd
        };
      else
        e: {
          l = (l = e.ownerDocument) && l.defaultView || window;
          var n = l.getSelection && l.getSelection();
          if (n && n.rangeCount !== 0) {
            l = n.anchorNode;
            var s = n.anchorOffset, c = n.focusNode;
            n = n.focusOffset;
            try {
              l.nodeType, c.nodeType;
            } catch {
              l = null;
              break e;
            }
            var r = 0, f = -1, h = -1, y = 0, A = 0, k = e, N = null;
            a: for (; ; ) {
              for (var E; k !== l || s !== 0 && k.nodeType !== 3 || (f = r + s), k !== c || n !== 0 && k.nodeType !== 3 || (h = r + n), k.nodeType === 3 && (r += k.nodeValue.length), (E = k.firstChild) !== null; )
                N = k, k = E;
              for (; ; ) {
                if (k === e) break a;
                if (N === l && ++y === s && (f = r), N === c && ++A === n && (h = r), (E = k.nextSibling) !== null) break;
                k = N, N = k.parentNode;
              }
              k = E;
            }
            l = f === -1 || h === -1 ? null : { start: f, end: h };
          } else l = null;
        }
      l = l || { start: 0, end: 0 };
    } else l = null;
    for (iu = { focusedElem: e, selectionRange: l }, Qi = !1, Re = a; Re !== null; )
      if (a = Re, e = a.child, (a.subtreeFlags & 1028) !== 0 && e !== null)
        e.return = a, Re = e;
      else
        for (; Re !== null; ) {
          switch (a = Re, c = a.alternate, e = a.flags, a.tag) {
            case 0:
              if ((e & 4) !== 0 && (e = a.updateQueue, e = e !== null ? e.events : null, e !== null))
                for (l = 0; l < e.length; l++)
                  s = e[l], s.ref.impl = s.nextImpl;
              break;
            case 11:
            case 15:
              break;
            case 1:
              if ((e & 1024) !== 0 && c !== null) {
                e = void 0, l = a, s = c.memoizedProps, c = c.memoizedState, n = l.stateNode;
                try {
                  var H = Vl(
                    l.type,
                    s
                  );
                  e = n.getSnapshotBeforeUpdate(
                    H,
                    c
                  ), n.__reactInternalSnapshotBeforeUpdate = e;
                } catch (G) {
                  se(
                    l,
                    l.return,
                    G
                  );
                }
              }
              break;
            case 3:
              if ((e & 1024) !== 0) {
                if (e = a.stateNode.containerInfo, l = e.nodeType, l === 9)
                  uu(e);
                else if (l === 1)
                  switch (e.nodeName) {
                    case "HEAD":
                    case "HTML":
                    case "BODY":
                      uu(e);
                      break;
                    default:
                      e.textContent = "";
                  }
              }
              break;
            case 5:
            case 26:
            case 27:
            case 6:
            case 4:
            case 17:
              break;
            default:
              if ((e & 1024) !== 0) throw Error(d(163));
          }
          if (e = a.sibling, e !== null) {
            e.return = a.return, Re = e;
            break;
          }
          Re = a.return;
        }
  }
  function oo(e, a, l) {
    var n = l.flags;
    switch (l.tag) {
      case 0:
      case 11:
      case 15:
        Ka(e, l), n & 4 && fn(5, l);
        break;
      case 1:
        if (Ka(e, l), n & 4)
          if (e = l.stateNode, a === null)
            try {
              e.componentDidMount();
            } catch (r) {
              se(l, l.return, r);
            }
          else {
            var s = Vl(
              l.type,
              a.memoizedProps
            );
            a = a.memoizedState;
            try {
              e.componentDidUpdate(
                s,
                a,
                e.__reactInternalSnapshotBeforeUpdate
              );
            } catch (r) {
              se(
                l,
                l.return,
                r
              );
            }
          }
        n & 64 && no(l), n & 512 && mn(l, l.return);
        break;
      case 3:
        if (Ka(e, l), n & 64 && (e = l.updateQueue, e !== null)) {
          if (a = null, l.child !== null)
            switch (l.child.tag) {
              case 27:
              case 5:
                a = l.child.stateNode;
                break;
              case 1:
                a = l.child.stateNode;
            }
          try {
            Jr(e, a);
          } catch (r) {
            se(l, l.return, r);
          }
        }
        break;
      case 27:
        a === null && n & 4 && uo(l);
      case 26:
      case 5:
        Ka(e, l), a === null && n & 4 && so(l), n & 512 && mn(l, l.return);
        break;
      case 12:
        Ka(e, l);
        break;
      case 31:
        Ka(e, l), n & 4 && ho(e, l);
        break;
      case 13:
        Ka(e, l), n & 4 && po(e, l), n & 64 && (e = l.memoizedState, e !== null && (e = e.dehydrated, e !== null && (l = lp.bind(
          null,
          l
        ), Np(e, l))));
        break;
      case 22:
        if (n = l.memoizedState !== null || Qa, !n) {
          a = a !== null && a.memoizedState !== null || Ee, s = Qa;
          var c = Ee;
          Qa = n, (Ee = a) && !c ? Ja(
            e,
            l,
            (l.subtreeFlags & 8772) !== 0
          ) : Ka(e, l), Qa = s, Ee = c;
        }
        break;
      case 30:
        break;
      default:
        Ka(e, l);
    }
  }
  function fo(e) {
    var a = e.alternate;
    a !== null && (e.alternate = null, fo(a)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (a = e.stateNode, a !== null && ms(a)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
  }
  var pe = null, Je = !1;
  function Za(e, a, l) {
    for (l = l.child; l !== null; )
      mo(e, a, l), l = l.sibling;
  }
  function mo(e, a, l) {
    if (aa && typeof aa.onCommitFiberUnmount == "function")
      try {
        aa.onCommitFiberUnmount(Ht, l);
      } catch {
      }
    switch (l.tag) {
      case 26:
        Ee || ka(l, a), Za(
          e,
          a,
          l
        ), l.memoizedState ? l.memoizedState.count-- : l.stateNode && (l = l.stateNode, l.parentNode.removeChild(l));
        break;
      case 27:
        Ee || ka(l, a);
        var n = pe, s = Je;
        xl(l.type) && (pe = l.stateNode, Je = !1), Za(
          e,
          a,
          l
        ), Nn(l.stateNode), pe = n, Je = s;
        break;
      case 5:
        Ee || ka(l, a);
      case 6:
        if (n = pe, s = Je, pe = null, Za(
          e,
          a,
          l
        ), pe = n, Je = s, pe !== null)
          if (Je)
            try {
              (pe.nodeType === 9 ? pe.body : pe.nodeName === "HTML" ? pe.ownerDocument.body : pe).removeChild(l.stateNode);
            } catch (c) {
              se(
                l,
                a,
                c
              );
            }
          else
            try {
              pe.removeChild(l.stateNode);
            } catch (c) {
              se(
                l,
                a,
                c
              );
            }
        break;
      case 18:
        pe !== null && (Je ? (e = pe, sf(
          e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e,
          l.stateNode
        ), Ct(e)) : sf(pe, l.stateNode));
        break;
      case 4:
        n = pe, s = Je, pe = l.stateNode.containerInfo, Je = !0, Za(
          e,
          a,
          l
        ), pe = n, Je = s;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        ol(2, l, a), Ee || ol(4, l, a), Za(
          e,
          a,
          l
        );
        break;
      case 1:
        Ee || (ka(l, a), n = l.stateNode, typeof n.componentWillUnmount == "function" && io(
          l,
          a,
          n
        )), Za(
          e,
          a,
          l
        );
        break;
      case 21:
        Za(
          e,
          a,
          l
        );
        break;
      case 22:
        Ee = (n = Ee) || l.memoizedState !== null, Za(
          e,
          a,
          l
        ), Ee = n;
        break;
      default:
        Za(
          e,
          a,
          l
        );
    }
  }
  function ho(e, a) {
    if (a.memoizedState === null && (e = a.alternate, e !== null && (e = e.memoizedState, e !== null))) {
      e = e.dehydrated;
      try {
        Ct(e);
      } catch (l) {
        se(a, a.return, l);
      }
    }
  }
  function po(e, a) {
    if (a.memoizedState === null && (e = a.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null))))
      try {
        Ct(e);
      } catch (l) {
        se(a, a.return, l);
      }
  }
  function Jh(e) {
    switch (e.tag) {
      case 31:
      case 13:
      case 19:
        var a = e.stateNode;
        return a === null && (a = e.stateNode = new ro()), a;
      case 22:
        return e = e.stateNode, a = e._retryCache, a === null && (a = e._retryCache = new ro()), a;
      default:
        throw Error(d(435, e.tag));
    }
  }
  function Ti(e, a) {
    var l = Jh(e);
    a.forEach(function(n) {
      if (!l.has(n)) {
        l.add(n);
        var s = tp.bind(null, e, n);
        n.then(s, s);
      }
    });
  }
  function Fe(e, a) {
    var l = a.deletions;
    if (l !== null)
      for (var n = 0; n < l.length; n++) {
        var s = l[n], c = e, r = a, f = r;
        e: for (; f !== null; ) {
          switch (f.tag) {
            case 27:
              if (xl(f.type)) {
                pe = f.stateNode, Je = !1;
                break e;
              }
              break;
            case 5:
              pe = f.stateNode, Je = !1;
              break e;
            case 3:
            case 4:
              pe = f.stateNode.containerInfo, Je = !0;
              break e;
          }
          f = f.return;
        }
        if (pe === null) throw Error(d(160));
        mo(c, r, s), pe = null, Je = !1, c = s.alternate, c !== null && (c.return = null), s.return = null;
      }
    if (a.subtreeFlags & 13886)
      for (a = a.child; a !== null; )
        bo(a, e), a = a.sibling;
  }
  var Sa = null;
  function bo(e, a) {
    var l = e.alternate, n = e.flags;
    switch (e.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        Fe(a, e), $e(e), n & 4 && (ol(3, e, e.return), fn(3, e), ol(5, e, e.return));
        break;
      case 1:
        Fe(a, e), $e(e), n & 512 && (Ee || l === null || ka(l, l.return)), n & 64 && Qa && (e = e.updateQueue, e !== null && (n = e.callbacks, n !== null && (l = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = l === null ? n : l.concat(n))));
        break;
      case 26:
        var s = Sa;
        if (Fe(a, e), $e(e), n & 512 && (Ee || l === null || ka(l, l.return)), n & 4) {
          var c = l !== null ? l.memoizedState : null;
          if (n = e.memoizedState, l === null)
            if (n === null)
              if (e.stateNode === null) {
                e: {
                  n = e.type, l = e.memoizedProps, s = s.ownerDocument || s;
                  a: switch (n) {
                    case "title":
                      c = s.getElementsByTagName("title")[0], (!c || c[qt] || c[Ce] || c.namespaceURI === "http://www.w3.org/2000/svg" || c.hasAttribute("itemprop")) && (c = s.createElement(n), s.head.insertBefore(
                        c,
                        s.querySelector("head > title")
                      )), Me(c, n, l), c[Ce] = e, Oe(c), n = c;
                      break e;
                    case "link":
                      var r = gf(
                        "link",
                        "href",
                        s
                      ).get(n + (l.href || ""));
                      if (r) {
                        for (var f = 0; f < r.length; f++)
                          if (c = r[f], c.getAttribute("href") === (l.href == null || l.href === "" ? null : l.href) && c.getAttribute("rel") === (l.rel == null ? null : l.rel) && c.getAttribute("title") === (l.title == null ? null : l.title) && c.getAttribute("crossorigin") === (l.crossOrigin == null ? null : l.crossOrigin)) {
                            r.splice(f, 1);
                            break a;
                          }
                      }
                      c = s.createElement(n), Me(c, n, l), s.head.appendChild(c);
                      break;
                    case "meta":
                      if (r = gf(
                        "meta",
                        "content",
                        s
                      ).get(n + (l.content || ""))) {
                        for (f = 0; f < r.length; f++)
                          if (c = r[f], c.getAttribute("content") === (l.content == null ? null : "" + l.content) && c.getAttribute("name") === (l.name == null ? null : l.name) && c.getAttribute("property") === (l.property == null ? null : l.property) && c.getAttribute("http-equiv") === (l.httpEquiv == null ? null : l.httpEquiv) && c.getAttribute("charset") === (l.charSet == null ? null : l.charSet)) {
                            r.splice(f, 1);
                            break a;
                          }
                      }
                      c = s.createElement(n), Me(c, n, l), s.head.appendChild(c);
                      break;
                    default:
                      throw Error(d(468, n));
                  }
                  c[Ce] = e, Oe(c), n = c;
                }
                e.stateNode = n;
              } else
                xf(
                  s,
                  e.type,
                  e.stateNode
                );
            else
              e.stateNode = bf(
                s,
                n,
                e.memoizedProps
              );
          else
            c !== n ? (c === null ? l.stateNode !== null && (l = l.stateNode, l.parentNode.removeChild(l)) : c.count--, n === null ? xf(
              s,
              e.type,
              e.stateNode
            ) : bf(
              s,
              n,
              e.memoizedProps
            )) : n === null && e.stateNode !== null && Uc(
              e,
              e.memoizedProps,
              l.memoizedProps
            );
        }
        break;
      case 27:
        Fe(a, e), $e(e), n & 512 && (Ee || l === null || ka(l, l.return)), l !== null && n & 4 && Uc(
          e,
          e.memoizedProps,
          l.memoizedProps
        );
        break;
      case 5:
        if (Fe(a, e), $e(e), n & 512 && (Ee || l === null || ka(l, l.return)), e.flags & 32) {
          s = e.stateNode;
          try {
            Il(s, "");
          } catch (H) {
            se(e, e.return, H);
          }
        }
        n & 4 && e.stateNode != null && (s = e.memoizedProps, Uc(
          e,
          s,
          l !== null ? l.memoizedProps : s
        )), n & 1024 && (Lc = !0);
        break;
      case 6:
        if (Fe(a, e), $e(e), n & 4) {
          if (e.stateNode === null)
            throw Error(d(162));
          n = e.memoizedProps, l = e.stateNode;
          try {
            l.nodeValue = n;
          } catch (H) {
            se(e, e.return, H);
          }
        }
        break;
      case 3:
        if (Gi = null, s = Sa, Sa = qi(a.containerInfo), Fe(a, e), Sa = s, $e(e), n & 4 && l !== null && l.memoizedState.isDehydrated)
          try {
            Ct(a.containerInfo);
          } catch (H) {
            se(e, e.return, H);
          }
        Lc && (Lc = !1, go(e));
        break;
      case 4:
        n = Sa, Sa = qi(
          e.stateNode.containerInfo
        ), Fe(a, e), $e(e), Sa = n;
        break;
      case 12:
        Fe(a, e), $e(e);
        break;
      case 31:
        Fe(a, e), $e(e), n & 4 && (n = e.updateQueue, n !== null && (e.updateQueue = null, Ti(e, n)));
        break;
      case 13:
        Fe(a, e), $e(e), e.child.flags & 8192 && e.memoizedState !== null != (l !== null && l.memoizedState !== null) && (Oi = ea()), n & 4 && (n = e.updateQueue, n !== null && (e.updateQueue = null, Ti(e, n)));
        break;
      case 22:
        s = e.memoizedState !== null;
        var h = l !== null && l.memoizedState !== null, y = Qa, A = Ee;
        if (Qa = y || s, Ee = A || h, Fe(a, e), Ee = A, Qa = y, $e(e), n & 8192)
          e: for (a = e.stateNode, a._visibility = s ? a._visibility & -2 : a._visibility | 1, s && (l === null || h || Qa || Ee || wl(e)), l = null, a = e; ; ) {
            if (a.tag === 5 || a.tag === 26) {
              if (l === null) {
                h = l = a;
                try {
                  if (c = h.stateNode, s)
                    r = c.style, typeof r.setProperty == "function" ? r.setProperty("display", "none", "important") : r.display = "none";
                  else {
                    f = h.stateNode;
                    var k = h.memoizedProps.style, N = k != null && k.hasOwnProperty("display") ? k.display : null;
                    f.style.display = N == null || typeof N == "boolean" ? "" : ("" + N).trim();
                  }
                } catch (H) {
                  se(h, h.return, H);
                }
              }
            } else if (a.tag === 6) {
              if (l === null) {
                h = a;
                try {
                  h.stateNode.nodeValue = s ? "" : h.memoizedProps;
                } catch (H) {
                  se(h, h.return, H);
                }
              }
            } else if (a.tag === 18) {
              if (l === null) {
                h = a;
                try {
                  var E = h.stateNode;
                  s ? cf(E, !0) : cf(h.stateNode, !1);
                } catch (H) {
                  se(h, h.return, H);
                }
              }
            } else if ((a.tag !== 22 && a.tag !== 23 || a.memoizedState === null || a === e) && a.child !== null) {
              a.child.return = a, a = a.child;
              continue;
            }
            if (a === e) break e;
            for (; a.sibling === null; ) {
              if (a.return === null || a.return === e) break e;
              l === a && (l = null), a = a.return;
            }
            l === a && (l = null), a.sibling.return = a.return, a = a.sibling;
          }
        n & 4 && (n = e.updateQueue, n !== null && (l = n.retryQueue, l !== null && (n.retryQueue = null, Ti(e, l))));
        break;
      case 19:
        Fe(a, e), $e(e), n & 4 && (n = e.updateQueue, n !== null && (e.updateQueue = null, Ti(e, n)));
        break;
      case 30:
        break;
      case 21:
        break;
      default:
        Fe(a, e), $e(e);
    }
  }
  function $e(e) {
    var a = e.flags;
    if (a & 2) {
      try {
        for (var l, n = e.return; n !== null; ) {
          if (co(n)) {
            l = n;
            break;
          }
          n = n.return;
        }
        if (l == null) throw Error(d(160));
        switch (l.tag) {
          case 27:
            var s = l.stateNode, c = _c(e);
            Ei(e, c, s);
            break;
          case 5:
            var r = l.stateNode;
            l.flags & 32 && (Il(r, ""), l.flags &= -33);
            var f = _c(e);
            Ei(e, f, r);
            break;
          case 3:
          case 4:
            var h = l.stateNode.containerInfo, y = _c(e);
            Hc(
              e,
              y,
              h
            );
            break;
          default:
            throw Error(d(161));
        }
      } catch (A) {
        se(e, e.return, A);
      }
      e.flags &= -3;
    }
    a & 4096 && (e.flags &= -4097);
  }
  function go(e) {
    if (e.subtreeFlags & 1024)
      for (e = e.child; e !== null; ) {
        var a = e;
        go(a), a.tag === 5 && a.flags & 1024 && a.stateNode.reset(), e = e.sibling;
      }
  }
  function Ka(e, a) {
    if (a.subtreeFlags & 8772)
      for (a = a.child; a !== null; )
        oo(e, a.alternate, a), a = a.sibling;
  }
  function wl(e) {
    for (e = e.child; e !== null; ) {
      var a = e;
      switch (a.tag) {
        case 0:
        case 11:
        case 14:
        case 15:
          ol(4, a, a.return), wl(a);
          break;
        case 1:
          ka(a, a.return);
          var l = a.stateNode;
          typeof l.componentWillUnmount == "function" && io(
            a,
            a.return,
            l
          ), wl(a);
          break;
        case 27:
          Nn(a.stateNode);
        case 26:
        case 5:
          ka(a, a.return), wl(a);
          break;
        case 22:
          a.memoizedState === null && wl(a);
          break;
        case 30:
          wl(a);
          break;
        default:
          wl(a);
      }
      e = e.sibling;
    }
  }
  function Ja(e, a, l) {
    for (l = l && (a.subtreeFlags & 8772) !== 0, a = a.child; a !== null; ) {
      var n = a.alternate, s = e, c = a, r = c.flags;
      switch (c.tag) {
        case 0:
        case 11:
        case 15:
          Ja(
            s,
            c,
            l
          ), fn(4, c);
          break;
        case 1:
          if (Ja(
            s,
            c,
            l
          ), n = c, s = n.stateNode, typeof s.componentDidMount == "function")
            try {
              s.componentDidMount();
            } catch (y) {
              se(n, n.return, y);
            }
          if (n = c, s = n.updateQueue, s !== null) {
            var f = n.stateNode;
            try {
              var h = s.shared.hiddenCallbacks;
              if (h !== null)
                for (s.shared.hiddenCallbacks = null, s = 0; s < h.length; s++)
                  Kr(h[s], f);
            } catch (y) {
              se(n, n.return, y);
            }
          }
          l && r & 64 && no(c), mn(c, c.return);
          break;
        case 27:
          uo(c);
        case 26:
        case 5:
          Ja(
            s,
            c,
            l
          ), l && n === null && r & 4 && so(c), mn(c, c.return);
          break;
        case 12:
          Ja(
            s,
            c,
            l
          );
          break;
        case 31:
          Ja(
            s,
            c,
            l
          ), l && r & 4 && ho(s, c);
          break;
        case 13:
          Ja(
            s,
            c,
            l
          ), l && r & 4 && po(s, c);
          break;
        case 22:
          c.memoizedState === null && Ja(
            s,
            c,
            l
          ), mn(c, c.return);
          break;
        case 30:
          break;
        default:
          Ja(
            s,
            c,
            l
          );
      }
      a = a.sibling;
    }
  }
  function Bc(e, a) {
    var l = null;
    e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (l = e.memoizedState.cachePool.pool), e = null, a.memoizedState !== null && a.memoizedState.cachePool !== null && (e = a.memoizedState.cachePool.pool), e !== l && (e != null && e.refCount++, l != null && It(l));
  }
  function qc(e, a) {
    e = null, a.alternate !== null && (e = a.alternate.memoizedState.cache), a = a.memoizedState.cache, a !== e && (a.refCount++, e != null && It(e));
  }
  function Ea(e, a, l, n) {
    if (a.subtreeFlags & 10256)
      for (a = a.child; a !== null; )
        xo(
          e,
          a,
          l,
          n
        ), a = a.sibling;
  }
  function xo(e, a, l, n) {
    var s = a.flags;
    switch (a.tag) {
      case 0:
      case 11:
      case 15:
        Ea(
          e,
          a,
          l,
          n
        ), s & 2048 && fn(9, a);
        break;
      case 1:
        Ea(
          e,
          a,
          l,
          n
        );
        break;
      case 3:
        Ea(
          e,
          a,
          l,
          n
        ), s & 2048 && (e = null, a.alternate !== null && (e = a.alternate.memoizedState.cache), a = a.memoizedState.cache, a !== e && (a.refCount++, e != null && It(e)));
        break;
      case 12:
        if (s & 2048) {
          Ea(
            e,
            a,
            l,
            n
          ), e = a.stateNode;
          try {
            var c = a.memoizedProps, r = c.id, f = c.onPostCommit;
            typeof f == "function" && f(
              r,
              a.alternate === null ? "mount" : "update",
              e.passiveEffectDuration,
              -0
            );
          } catch (h) {
            se(a, a.return, h);
          }
        } else
          Ea(
            e,
            a,
            l,
            n
          );
        break;
      case 31:
        Ea(
          e,
          a,
          l,
          n
        );
        break;
      case 13:
        Ea(
          e,
          a,
          l,
          n
        );
        break;
      case 23:
        break;
      case 22:
        c = a.stateNode, r = a.alternate, a.memoizedState !== null ? c._visibility & 2 ? Ea(
          e,
          a,
          l,
          n
        ) : hn(e, a) : c._visibility & 2 ? Ea(
          e,
          a,
          l,
          n
        ) : (c._visibility |= 2, xt(
          e,
          a,
          l,
          n,
          (a.subtreeFlags & 10256) !== 0 || !1
        )), s & 2048 && Bc(r, a);
        break;
      case 24:
        Ea(
          e,
          a,
          l,
          n
        ), s & 2048 && qc(a.alternate, a);
        break;
      default:
        Ea(
          e,
          a,
          l,
          n
        );
    }
  }
  function xt(e, a, l, n, s) {
    for (s = s && ((a.subtreeFlags & 10256) !== 0 || !1), a = a.child; a !== null; ) {
      var c = e, r = a, f = l, h = n, y = r.flags;
      switch (r.tag) {
        case 0:
        case 11:
        case 15:
          xt(
            c,
            r,
            f,
            h,
            s
          ), fn(8, r);
          break;
        case 23:
          break;
        case 22:
          var A = r.stateNode;
          r.memoizedState !== null ? A._visibility & 2 ? xt(
            c,
            r,
            f,
            h,
            s
          ) : hn(
            c,
            r
          ) : (A._visibility |= 2, xt(
            c,
            r,
            f,
            h,
            s
          )), s && y & 2048 && Bc(
            r.alternate,
            r
          );
          break;
        case 24:
          xt(
            c,
            r,
            f,
            h,
            s
          ), s && y & 2048 && qc(r.alternate, r);
          break;
        default:
          xt(
            c,
            r,
            f,
            h,
            s
          );
      }
      a = a.sibling;
    }
  }
  function hn(e, a) {
    if (a.subtreeFlags & 10256)
      for (a = a.child; a !== null; ) {
        var l = e, n = a, s = n.flags;
        switch (n.tag) {
          case 22:
            hn(l, n), s & 2048 && Bc(
              n.alternate,
              n
            );
            break;
          case 24:
            hn(l, n), s & 2048 && qc(n.alternate, n);
            break;
          default:
            hn(l, n);
        }
        a = a.sibling;
      }
  }
  var pn = 8192;
  function vt(e, a, l) {
    if (e.subtreeFlags & pn)
      for (e = e.child; e !== null; )
        vo(
          e,
          a,
          l
        ), e = e.sibling;
  }
  function vo(e, a, l) {
    switch (e.tag) {
      case 26:
        vt(
          e,
          a,
          l
        ), e.flags & pn && e.memoizedState !== null && Up(
          l,
          Sa,
          e.memoizedState,
          e.memoizedProps
        );
        break;
      case 5:
        vt(
          e,
          a,
          l
        );
        break;
      case 3:
      case 4:
        var n = Sa;
        Sa = qi(e.stateNode.containerInfo), vt(
          e,
          a,
          l
        ), Sa = n;
        break;
      case 22:
        e.memoizedState === null && (n = e.alternate, n !== null && n.memoizedState !== null ? (n = pn, pn = 16777216, vt(
          e,
          a,
          l
        ), pn = n) : vt(
          e,
          a,
          l
        ));
        break;
      default:
        vt(
          e,
          a,
          l
        );
    }
  }
  function jo(e) {
    var a = e.alternate;
    if (a !== null && (e = a.child, e !== null)) {
      a.child = null;
      do
        a = e.sibling, e.sibling = null, e = a;
      while (e !== null);
    }
  }
  function bn(e) {
    var a = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (a !== null)
        for (var l = 0; l < a.length; l++) {
          var n = a[l];
          Re = n, No(
            n,
            e
          );
        }
      jo(e);
    }
    if (e.subtreeFlags & 10256)
      for (e = e.child; e !== null; )
        yo(e), e = e.sibling;
  }
  function yo(e) {
    switch (e.tag) {
      case 0:
      case 11:
      case 15:
        bn(e), e.flags & 2048 && ol(9, e, e.return);
        break;
      case 3:
        bn(e);
        break;
      case 12:
        bn(e);
        break;
      case 22:
        var a = e.stateNode;
        e.memoizedState !== null && a._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (a._visibility &= -3, Ai(e)) : bn(e);
        break;
      default:
        bn(e);
    }
  }
  function Ai(e) {
    var a = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (a !== null)
        for (var l = 0; l < a.length; l++) {
          var n = a[l];
          Re = n, No(
            n,
            e
          );
        }
      jo(e);
    }
    for (e = e.child; e !== null; ) {
      switch (a = e, a.tag) {
        case 0:
        case 11:
        case 15:
          ol(8, a, a.return), Ai(a);
          break;
        case 22:
          l = a.stateNode, l._visibility & 2 && (l._visibility &= -3, Ai(a));
          break;
        default:
          Ai(a);
      }
      e = e.sibling;
    }
  }
  function No(e, a) {
    for (; Re !== null; ) {
      var l = Re;
      switch (l.tag) {
        case 0:
        case 11:
        case 15:
          ol(8, l, a);
          break;
        case 23:
        case 22:
          if (l.memoizedState !== null && l.memoizedState.cachePool !== null) {
            var n = l.memoizedState.cachePool.pool;
            n != null && n.refCount++;
          }
          break;
        case 24:
          It(l.memoizedState.cache);
      }
      if (n = l.child, n !== null) n.return = l, Re = n;
      else
        e: for (l = e; Re !== null; ) {
          n = Re;
          var s = n.sibling, c = n.return;
          if (fo(n), n === l) {
            Re = null;
            break e;
          }
          if (s !== null) {
            s.return = c, Re = s;
            break e;
          }
          Re = c;
        }
    }
  }
  var Fh = {
    getCacheForType: function(e) {
      var a = De(ye), l = a.data.get(e);
      return l === void 0 && (l = e(), a.data.set(e, l)), l;
    },
    cacheSignal: function() {
      return De(ye).controller.signal;
    }
  }, $h = typeof WeakMap == "function" ? WeakMap : Map, te = 0, fe = null, J = null, W = 0, ie = 0, ca = null, fl = !1, jt = !1, Yc = !1, Fa = 0, ge = 0, ml = 0, Xl = 0, Gc = 0, ua = 0, yt = 0, gn = null, We = null, Vc = !1, Oi = 0, So = 0, Ri = 1 / 0, Ci = null, hl = null, Ae = 0, pl = null, Nt = null, $a = 0, wc = 0, Xc = null, Eo = null, xn = 0, Qc = null;
  function ra() {
    return (te & 2) !== 0 && W !== 0 ? W & -W : R.T !== null ? Wc() : qu();
  }
  function To() {
    if (ua === 0)
      if ((W & 536870912) === 0 || ee) {
        var e = Ln;
        Ln <<= 1, (Ln & 3932160) === 0 && (Ln = 262144), ua = e;
      } else ua = 536870912;
    return e = ia.current, e !== null && (e.flags |= 32), ua;
  }
  function Ie(e, a, l) {
    (e === fe && (ie === 2 || ie === 9) || e.cancelPendingCommit !== null) && (St(e, 0), bl(
      e,
      W,
      ua,
      !1
    )), Bt(e, l), ((te & 2) === 0 || e !== fe) && (e === fe && ((te & 2) === 0 && (Xl |= l), ge === 4 && bl(
      e,
      W,
      ua,
      !1
    )), Da(e));
  }
  function Ao(e, a, l) {
    if ((te & 6) !== 0) throw Error(d(327));
    var n = !l && (a & 127) === 0 && (a & e.expiredLanes) === 0 || Lt(e, a), s = n ? Ph(e, a) : Kc(e, a, !0), c = n;
    do {
      if (s === 0) {
        jt && !n && bl(e, a, 0, !1);
        break;
      } else {
        if (l = e.current.alternate, c && !Wh(l)) {
          s = Kc(e, a, !1), c = !1;
          continue;
        }
        if (s === 2) {
          if (c = a, e.errorRecoveryDisabledLanes & c)
            var r = 0;
          else
            r = e.pendingLanes & -536870913, r = r !== 0 ? r : r & 536870912 ? 536870912 : 0;
          if (r !== 0) {
            a = r;
            e: {
              var f = e;
              s = gn;
              var h = f.current.memoizedState.isDehydrated;
              if (h && (St(f, r).flags |= 256), r = Kc(
                f,
                r,
                !1
              ), r !== 2) {
                if (Yc && !h) {
                  f.errorRecoveryDisabledLanes |= c, Xl |= c, s = 4;
                  break e;
                }
                c = We, We = s, c !== null && (We === null ? We = c : We.push.apply(
                  We,
                  c
                ));
              }
              s = r;
            }
            if (c = !1, s !== 2) continue;
          }
        }
        if (s === 1) {
          St(e, 0), bl(e, a, 0, !0);
          break;
        }
        e: {
          switch (n = e, c = s, c) {
            case 0:
            case 1:
              throw Error(d(345));
            case 4:
              if ((a & 4194048) !== a) break;
            case 6:
              bl(
                n,
                a,
                ua,
                !fl
              );
              break e;
            case 2:
              We = null;
              break;
            case 3:
            case 5:
              break;
            default:
              throw Error(d(329));
          }
          if ((a & 62914560) === a && (s = Oi + 300 - ea(), 10 < s)) {
            if (bl(
              n,
              a,
              ua,
              !fl
            ), qn(n, 0, !0) !== 0) break e;
            $a = a, n.timeoutHandle = tf(
              Oo.bind(
                null,
                n,
                l,
                We,
                Ci,
                Vc,
                a,
                ua,
                Xl,
                yt,
                fl,
                c,
                "Throttled",
                -0,
                0
              ),
              s
            );
            break e;
          }
          Oo(
            n,
            l,
            We,
            Ci,
            Vc,
            a,
            ua,
            Xl,
            yt,
            fl,
            c,
            null,
            -0,
            0
          );
        }
      }
      break;
    } while (!0);
    Da(e);
  }
  function Oo(e, a, l, n, s, c, r, f, h, y, A, k, N, E) {
    if (e.timeoutHandle = -1, k = a.subtreeFlags, k & 8192 || (k & 16785408) === 16785408) {
      k = {
        stylesheets: null,
        count: 0,
        imgCount: 0,
        imgBytes: 0,
        suspenseyImages: [],
        waitingForImages: !0,
        waitingForViewTransition: !1,
        unsuspend: _a
      }, vo(
        a,
        c,
        k
      );
      var H = (c & 62914560) === c ? Oi - ea() : (c & 4194048) === c ? So - ea() : 0;
      if (H = _p(
        k,
        H
      ), H !== null) {
        $a = c, e.cancelPendingCommit = H(
          _o.bind(
            null,
            e,
            a,
            c,
            l,
            n,
            s,
            r,
            f,
            h,
            A,
            k,
            null,
            N,
            E
          )
        ), bl(e, c, r, !y);
        return;
      }
    }
    _o(
      e,
      a,
      c,
      l,
      n,
      s,
      r,
      f,
      h
    );
  }
  function Wh(e) {
    for (var a = e; ; ) {
      var l = a.tag;
      if ((l === 0 || l === 11 || l === 15) && a.flags & 16384 && (l = a.updateQueue, l !== null && (l = l.stores, l !== null)))
        for (var n = 0; n < l.length; n++) {
          var s = l[n], c = s.getSnapshot;
          s = s.value;
          try {
            if (!ta(c(), s)) return !1;
          } catch {
            return !1;
          }
        }
      if (l = a.child, a.subtreeFlags & 16384 && l !== null)
        l.return = a, a = l;
      else {
        if (a === e) break;
        for (; a.sibling === null; ) {
          if (a.return === null || a.return === e) return !0;
          a = a.return;
        }
        a.sibling.return = a.return, a = a.sibling;
      }
    }
    return !0;
  }
  function bl(e, a, l, n) {
    a &= ~Gc, a &= ~Xl, e.suspendedLanes |= a, e.pingedLanes &= ~a, n && (e.warmLanes |= a), n = e.expirationTimes;
    for (var s = a; 0 < s; ) {
      var c = 31 - la(s), r = 1 << c;
      n[c] = -1, s &= ~r;
    }
    l !== 0 && Hu(e, l, a);
  }
  function ki() {
    return (te & 6) === 0 ? (vn(0), !1) : !0;
  }
  function Zc() {
    if (J !== null) {
      if (ie === 0)
        var e = J.return;
      else
        e = J, qa = _l = null, uc(e), mt = null, en = 0, e = J;
      for (; e !== null; )
        to(e.alternate, e), e = e.return;
      J = null;
    }
  }
  function St(e, a) {
    var l = e.timeoutHandle;
    l !== -1 && (e.timeoutHandle = -1, gp(l)), l = e.cancelPendingCommit, l !== null && (e.cancelPendingCommit = null, l()), $a = 0, Zc(), fe = e, J = l = La(e.current, null), W = a, ie = 0, ca = null, fl = !1, jt = Lt(e, a), Yc = !1, yt = ua = Gc = Xl = ml = ge = 0, We = gn = null, Vc = !1, (a & 8) !== 0 && (a |= a & 32);
    var n = e.entangledLanes;
    if (n !== 0)
      for (e = e.entanglements, n &= a; 0 < n; ) {
        var s = 31 - la(n), c = 1 << s;
        a |= e[s], n &= ~c;
      }
    return Fa = a, Wn(), l;
  }
  function Ro(e, a) {
    Q = null, R.H = rn, a === ft || a === ii ? (a = wr(), ie = 3) : a === $s ? (a = wr(), ie = 4) : ie = a === Ec ? 8 : a !== null && typeof a == "object" && typeof a.then == "function" ? 6 : 1, ca = a, J === null && (ge = 1, vi(
      e,
      ha(a, e.current)
    ));
  }
  function Co() {
    var e = ia.current;
    return e === null ? !0 : (W & 4194048) === W ? xa === null : (W & 62914560) === W || (W & 536870912) !== 0 ? e === xa : !1;
  }
  function ko() {
    var e = R.H;
    return R.H = rn, e === null ? rn : e;
  }
  function Do() {
    var e = R.A;
    return R.A = Fh, e;
  }
  function Di() {
    ge = 4, fl || (W & 4194048) !== W && ia.current !== null || (jt = !0), (ml & 134217727) === 0 && (Xl & 134217727) === 0 || fe === null || bl(
      fe,
      W,
      ua,
      !1
    );
  }
  function Kc(e, a, l) {
    var n = te;
    te |= 2;
    var s = ko(), c = Do();
    (fe !== e || W !== a) && (Ci = null, St(e, a)), a = !1;
    var r = ge;
    e: do
      try {
        if (ie !== 0 && J !== null) {
          var f = J, h = ca;
          switch (ie) {
            case 8:
              Zc(), r = 6;
              break e;
            case 3:
            case 2:
            case 9:
            case 6:
              ia.current === null && (a = !0);
              var y = ie;
              if (ie = 0, ca = null, Et(e, f, h, y), l && jt) {
                r = 0;
                break e;
              }
              break;
            default:
              y = ie, ie = 0, ca = null, Et(e, f, h, y);
          }
        }
        Ih(), r = ge;
        break;
      } catch (A) {
        Ro(e, A);
      }
    while (!0);
    return a && e.shellSuspendCounter++, qa = _l = null, te = n, R.H = s, R.A = c, J === null && (fe = null, W = 0, Wn()), r;
  }
  function Ih() {
    for (; J !== null; ) zo(J);
  }
  function Ph(e, a) {
    var l = te;
    te |= 2;
    var n = ko(), s = Do();
    fe !== e || W !== a ? (Ci = null, Ri = ea() + 500, St(e, a)) : jt = Lt(
      e,
      a
    );
    e: do
      try {
        if (ie !== 0 && J !== null) {
          a = J;
          var c = ca;
          a: switch (ie) {
            case 1:
              ie = 0, ca = null, Et(e, a, c, 1);
              break;
            case 2:
            case 9:
              if (Gr(c)) {
                ie = 0, ca = null, Mo(a);
                break;
              }
              a = function() {
                ie !== 2 && ie !== 9 || fe !== e || (ie = 7), Da(e);
              }, c.then(a, a);
              break e;
            case 3:
              ie = 7;
              break e;
            case 4:
              ie = 5;
              break e;
            case 7:
              Gr(c) ? (ie = 0, ca = null, Mo(a)) : (ie = 0, ca = null, Et(e, a, c, 7));
              break;
            case 5:
              var r = null;
              switch (J.tag) {
                case 26:
                  r = J.memoizedState;
                case 5:
                case 27:
                  var f = J;
                  if (r ? vf(r) : f.stateNode.complete) {
                    ie = 0, ca = null;
                    var h = f.sibling;
                    if (h !== null) J = h;
                    else {
                      var y = f.return;
                      y !== null ? (J = y, zi(y)) : J = null;
                    }
                    break a;
                  }
              }
              ie = 0, ca = null, Et(e, a, c, 5);
              break;
            case 6:
              ie = 0, ca = null, Et(e, a, c, 6);
              break;
            case 8:
              Zc(), ge = 6;
              break e;
            default:
              throw Error(d(462));
          }
        }
        ep();
        break;
      } catch (A) {
        Ro(e, A);
      }
    while (!0);
    return qa = _l = null, R.H = n, R.A = s, te = l, J !== null ? 0 : (fe = null, W = 0, Wn(), ge);
  }
  function ep() {
    for (; J !== null && !Sm(); )
      zo(J);
  }
  function zo(e) {
    var a = ao(e.alternate, e, Fa);
    e.memoizedProps = e.pendingProps, a === null ? zi(e) : J = a;
  }
  function Mo(e) {
    var a = e, l = a.alternate;
    switch (a.tag) {
      case 15:
      case 0:
        a = Fd(
          l,
          a,
          a.pendingProps,
          a.type,
          void 0,
          W
        );
        break;
      case 11:
        a = Fd(
          l,
          a,
          a.pendingProps,
          a.type.render,
          a.ref,
          W
        );
        break;
      case 5:
        uc(a);
      default:
        to(l, a), a = J = kr(a, Fa), a = ao(l, a, Fa);
    }
    e.memoizedProps = e.pendingProps, a === null ? zi(e) : J = a;
  }
  function Et(e, a, l, n) {
    qa = _l = null, uc(a), mt = null, en = 0;
    var s = a.return;
    try {
      if (Vh(
        e,
        s,
        a,
        l,
        W
      )) {
        ge = 1, vi(
          e,
          ha(l, e.current)
        ), J = null;
        return;
      }
    } catch (c) {
      if (s !== null) throw J = s, c;
      ge = 1, vi(
        e,
        ha(l, e.current)
      ), J = null;
      return;
    }
    a.flags & 32768 ? (ee || n === 1 ? e = !0 : jt || (W & 536870912) !== 0 ? e = !1 : (fl = e = !0, (n === 2 || n === 9 || n === 3 || n === 6) && (n = ia.current, n !== null && n.tag === 13 && (n.flags |= 16384))), Uo(a, e)) : zi(a);
  }
  function zi(e) {
    var a = e;
    do {
      if ((a.flags & 32768) !== 0) {
        Uo(
          a,
          fl
        );
        return;
      }
      e = a.return;
      var l = Qh(
        a.alternate,
        a,
        Fa
      );
      if (l !== null) {
        J = l;
        return;
      }
      if (a = a.sibling, a !== null) {
        J = a;
        return;
      }
      J = a = e;
    } while (a !== null);
    ge === 0 && (ge = 5);
  }
  function Uo(e, a) {
    do {
      var l = Zh(e.alternate, e);
      if (l !== null) {
        l.flags &= 32767, J = l;
        return;
      }
      if (l = e.return, l !== null && (l.flags |= 32768, l.subtreeFlags = 0, l.deletions = null), !a && (e = e.sibling, e !== null)) {
        J = e;
        return;
      }
      J = e = l;
    } while (e !== null);
    ge = 6, J = null;
  }
  function _o(e, a, l, n, s, c, r, f, h) {
    e.cancelPendingCommit = null;
    do
      Mi();
    while (Ae !== 0);
    if ((te & 6) !== 0) throw Error(d(327));
    if (a !== null) {
      if (a === e.current) throw Error(d(177));
      if (c = a.lanes | a.childLanes, c |= _s, Mm(
        e,
        l,
        c,
        r,
        f,
        h
      ), e === fe && (J = fe = null, W = 0), Nt = a, pl = e, $a = l, wc = c, Xc = s, Eo = n, (a.subtreeFlags & 10256) !== 0 || (a.flags & 10256) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, np(_n, function() {
        return Yo(), null;
      })) : (e.callbackNode = null, e.callbackPriority = 0), n = (a.flags & 13878) !== 0, (a.subtreeFlags & 13878) !== 0 || n) {
        n = R.T, R.T = null, s = M.p, M.p = 2, r = te, te |= 4;
        try {
          Kh(e, a, l);
        } finally {
          te = r, M.p = s, R.T = n;
        }
      }
      Ae = 1, Ho(), Lo(), Bo();
    }
  }
  function Ho() {
    if (Ae === 1) {
      Ae = 0;
      var e = pl, a = Nt, l = (a.flags & 13878) !== 0;
      if ((a.subtreeFlags & 13878) !== 0 || l) {
        l = R.T, R.T = null;
        var n = M.p;
        M.p = 2;
        var s = te;
        te |= 4;
        try {
          bo(a, e);
          var c = iu, r = yr(e.containerInfo), f = c.focusedElem, h = c.selectionRange;
          if (r !== f && f && f.ownerDocument && jr(
            f.ownerDocument.documentElement,
            f
          )) {
            if (h !== null && ks(f)) {
              var y = h.start, A = h.end;
              if (A === void 0 && (A = y), "selectionStart" in f)
                f.selectionStart = y, f.selectionEnd = Math.min(
                  A,
                  f.value.length
                );
              else {
                var k = f.ownerDocument || document, N = k && k.defaultView || window;
                if (N.getSelection) {
                  var E = N.getSelection(), H = f.textContent.length, G = Math.min(h.start, H), de = h.end === void 0 ? G : Math.min(h.end, H);
                  !E.extend && G > de && (r = de, de = G, G = r);
                  var x = vr(
                    f,
                    G
                  ), p = vr(
                    f,
                    de
                  );
                  if (x && p && (E.rangeCount !== 1 || E.anchorNode !== x.node || E.anchorOffset !== x.offset || E.focusNode !== p.node || E.focusOffset !== p.offset)) {
                    var j = k.createRange();
                    j.setStart(x.node, x.offset), E.removeAllRanges(), G > de ? (E.addRange(j), E.extend(p.node, p.offset)) : (j.setEnd(p.node, p.offset), E.addRange(j));
                  }
                }
              }
            }
            for (k = [], E = f; E = E.parentNode; )
              E.nodeType === 1 && k.push({
                element: E,
                left: E.scrollLeft,
                top: E.scrollTop
              });
            for (typeof f.focus == "function" && f.focus(), f = 0; f < k.length; f++) {
              var C = k[f];
              C.element.scrollLeft = C.left, C.element.scrollTop = C.top;
            }
          }
          Qi = !!nu, iu = nu = null;
        } finally {
          te = s, M.p = n, R.T = l;
        }
      }
      e.current = a, Ae = 2;
    }
  }
  function Lo() {
    if (Ae === 2) {
      Ae = 0;
      var e = pl, a = Nt, l = (a.flags & 8772) !== 0;
      if ((a.subtreeFlags & 8772) !== 0 || l) {
        l = R.T, R.T = null;
        var n = M.p;
        M.p = 2;
        var s = te;
        te |= 4;
        try {
          oo(e, a.alternate, a);
        } finally {
          te = s, M.p = n, R.T = l;
        }
      }
      Ae = 3;
    }
  }
  function Bo() {
    if (Ae === 4 || Ae === 3) {
      Ae = 0, Em();
      var e = pl, a = Nt, l = $a, n = Eo;
      (a.subtreeFlags & 10256) !== 0 || (a.flags & 10256) !== 0 ? Ae = 5 : (Ae = 0, Nt = pl = null, qo(e, e.pendingLanes));
      var s = e.pendingLanes;
      if (s === 0 && (hl = null), os(l), a = a.stateNode, aa && typeof aa.onCommitFiberRoot == "function")
        try {
          aa.onCommitFiberRoot(
            Ht,
            a,
            void 0,
            (a.current.flags & 128) === 128
          );
        } catch {
        }
      if (n !== null) {
        a = R.T, s = M.p, M.p = 2, R.T = null;
        try {
          for (var c = e.onRecoverableError, r = 0; r < n.length; r++) {
            var f = n[r];
            c(f.value, {
              componentStack: f.stack
            });
          }
        } finally {
          R.T = a, M.p = s;
        }
      }
      ($a & 3) !== 0 && Mi(), Da(e), s = e.pendingLanes, (l & 261930) !== 0 && (s & 42) !== 0 ? e === Qc ? xn++ : (xn = 0, Qc = e) : xn = 0, vn(0);
    }
  }
  function qo(e, a) {
    (e.pooledCacheLanes &= a) === 0 && (a = e.pooledCache, a != null && (e.pooledCache = null, It(a)));
  }
  function Mi() {
    return Ho(), Lo(), Bo(), Yo();
  }
  function Yo() {
    if (Ae !== 5) return !1;
    var e = pl, a = wc;
    wc = 0;
    var l = os($a), n = R.T, s = M.p;
    try {
      M.p = 32 > l ? 32 : l, R.T = null, l = Xc, Xc = null;
      var c = pl, r = $a;
      if (Ae = 0, Nt = pl = null, $a = 0, (te & 6) !== 0) throw Error(d(331));
      var f = te;
      if (te |= 4, yo(c.current), xo(
        c,
        c.current,
        r,
        l
      ), te = f, vn(0, !1), aa && typeof aa.onPostCommitFiberRoot == "function")
        try {
          aa.onPostCommitFiberRoot(Ht, c);
        } catch {
        }
      return !0;
    } finally {
      M.p = s, R.T = n, qo(e, a);
    }
  }
  function Go(e, a, l) {
    a = ha(l, a), a = Sc(e.stateNode, a, 2), e = ul(e, a, 2), e !== null && (Bt(e, 2), Da(e));
  }
  function se(e, a, l) {
    if (e.tag === 3)
      Go(e, e, l);
    else
      for (; a !== null; ) {
        if (a.tag === 3) {
          Go(
            a,
            e,
            l
          );
          break;
        } else if (a.tag === 1) {
          var n = a.stateNode;
          if (typeof a.type.getDerivedStateFromError == "function" || typeof n.componentDidCatch == "function" && (hl === null || !hl.has(n))) {
            e = ha(l, e), l = Gd(2), n = ul(a, l, 2), n !== null && (Vd(
              l,
              n,
              a,
              e
            ), Bt(n, 2), Da(n));
            break;
          }
        }
        a = a.return;
      }
  }
  function Jc(e, a, l) {
    var n = e.pingCache;
    if (n === null) {
      n = e.pingCache = new $h();
      var s = /* @__PURE__ */ new Set();
      n.set(a, s);
    } else
      s = n.get(a), s === void 0 && (s = /* @__PURE__ */ new Set(), n.set(a, s));
    s.has(l) || (Yc = !0, s.add(l), e = ap.bind(null, e, a, l), a.then(e, e));
  }
  function ap(e, a, l) {
    var n = e.pingCache;
    n !== null && n.delete(a), e.pingedLanes |= e.suspendedLanes & l, e.warmLanes &= ~l, fe === e && (W & l) === l && (ge === 4 || ge === 3 && (W & 62914560) === W && 300 > ea() - Oi ? (te & 2) === 0 && St(e, 0) : Gc |= l, yt === W && (yt = 0)), Da(e);
  }
  function Vo(e, a) {
    a === 0 && (a = _u()), e = zl(e, a), e !== null && (Bt(e, a), Da(e));
  }
  function lp(e) {
    var a = e.memoizedState, l = 0;
    a !== null && (l = a.retryLane), Vo(e, l);
  }
  function tp(e, a) {
    var l = 0;
    switch (e.tag) {
      case 31:
      case 13:
        var n = e.stateNode, s = e.memoizedState;
        s !== null && (l = s.retryLane);
        break;
      case 19:
        n = e.stateNode;
        break;
      case 22:
        n = e.stateNode._retryCache;
        break;
      default:
        throw Error(d(314));
    }
    n !== null && n.delete(a), Vo(e, l);
  }
  function np(e, a) {
    return cs(e, a);
  }
  var Ui = null, Tt = null, Fc = !1, _i = !1, $c = !1, gl = 0;
  function Da(e) {
    e !== Tt && e.next === null && (Tt === null ? Ui = Tt = e : Tt = Tt.next = e), _i = !0, Fc || (Fc = !0, sp());
  }
  function vn(e, a) {
    if (!$c && _i) {
      $c = !0;
      do
        for (var l = !1, n = Ui; n !== null; ) {
          if (e !== 0) {
            var s = n.pendingLanes;
            if (s === 0) var c = 0;
            else {
              var r = n.suspendedLanes, f = n.pingedLanes;
              c = (1 << 31 - la(42 | e) + 1) - 1, c &= s & ~(r & ~f), c = c & 201326741 ? c & 201326741 | 1 : c ? c | 2 : 0;
            }
            c !== 0 && (l = !0, Zo(n, c));
          } else
            c = W, c = qn(
              n,
              n === fe ? c : 0,
              n.cancelPendingCommit !== null || n.timeoutHandle !== -1
            ), (c & 3) === 0 || Lt(n, c) || (l = !0, Zo(n, c));
          n = n.next;
        }
      while (l);
      $c = !1;
    }
  }
  function ip() {
    wo();
  }
  function wo() {
    _i = Fc = !1;
    var e = 0;
    gl !== 0 && bp() && (e = gl);
    for (var a = ea(), l = null, n = Ui; n !== null; ) {
      var s = n.next, c = Xo(n, a);
      c === 0 ? (n.next = null, l === null ? Ui = s : l.next = s, s === null && (Tt = l)) : (l = n, (e !== 0 || (c & 3) !== 0) && (_i = !0)), n = s;
    }
    Ae !== 0 && Ae !== 5 || vn(e), gl !== 0 && (gl = 0);
  }
  function Xo(e, a) {
    for (var l = e.suspendedLanes, n = e.pingedLanes, s = e.expirationTimes, c = e.pendingLanes & -62914561; 0 < c; ) {
      var r = 31 - la(c), f = 1 << r, h = s[r];
      h === -1 ? ((f & l) === 0 || (f & n) !== 0) && (s[r] = zm(f, a)) : h <= a && (e.expiredLanes |= f), c &= ~f;
    }
    if (a = fe, l = W, l = qn(
      e,
      e === a ? l : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), n = e.callbackNode, l === 0 || e === a && (ie === 2 || ie === 9) || e.cancelPendingCommit !== null)
      return n !== null && n !== null && us(n), e.callbackNode = null, e.callbackPriority = 0;
    if ((l & 3) === 0 || Lt(e, l)) {
      if (a = l & -l, a === e.callbackPriority) return a;
      switch (n !== null && us(n), os(l)) {
        case 2:
        case 8:
          l = Mu;
          break;
        case 32:
          l = _n;
          break;
        case 268435456:
          l = Uu;
          break;
        default:
          l = _n;
      }
      return n = Qo.bind(null, e), l = cs(l, n), e.callbackPriority = a, e.callbackNode = l, a;
    }
    return n !== null && n !== null && us(n), e.callbackPriority = 2, e.callbackNode = null, 2;
  }
  function Qo(e, a) {
    if (Ae !== 0 && Ae !== 5)
      return e.callbackNode = null, e.callbackPriority = 0, null;
    var l = e.callbackNode;
    if (Mi() && e.callbackNode !== l)
      return null;
    var n = W;
    return n = qn(
      e,
      e === fe ? n : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), n === 0 ? null : (Ao(e, n, a), Xo(e, ea()), e.callbackNode != null && e.callbackNode === l ? Qo.bind(null, e) : null);
  }
  function Zo(e, a) {
    if (Mi()) return null;
    Ao(e, a, !0);
  }
  function sp() {
    xp(function() {
      (te & 6) !== 0 ? cs(
        zu,
        ip
      ) : wo();
    });
  }
  function Wc() {
    if (gl === 0) {
      var e = dt;
      e === 0 && (e = Hn, Hn <<= 1, (Hn & 261888) === 0 && (Hn = 256)), gl = e;
    }
    return gl;
  }
  function Ko(e) {
    return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : wn("" + e);
  }
  function Jo(e, a) {
    var l = a.ownerDocument.createElement("input");
    return l.name = a.name, l.value = a.value, e.id && l.setAttribute("form", e.id), a.parentNode.insertBefore(l, a), e = new FormData(e), l.parentNode.removeChild(l), e;
  }
  function cp(e, a, l, n, s) {
    if (a === "submit" && l && l.stateNode === s) {
      var c = Ko(
        (s[Ze] || null).action
      ), r = n.submitter;
      r && (a = (a = r[Ze] || null) ? Ko(a.formAction) : r.getAttribute("formAction"), a !== null && (c = a, r = null));
      var f = new Kn(
        "action",
        "action",
        null,
        n,
        s
      );
      e.push({
        event: f,
        listeners: [
          {
            instance: null,
            listener: function() {
              if (n.defaultPrevented) {
                if (gl !== 0) {
                  var h = r ? Jo(s, r) : new FormData(s);
                  gc(
                    l,
                    {
                      pending: !0,
                      data: h,
                      method: s.method,
                      action: c
                    },
                    null,
                    h
                  );
                }
              } else
                typeof c == "function" && (f.preventDefault(), h = r ? Jo(s, r) : new FormData(s), gc(
                  l,
                  {
                    pending: !0,
                    data: h,
                    method: s.method,
                    action: c
                  },
                  c,
                  h
                ));
            },
            currentTarget: s
          }
        ]
      });
    }
  }
  for (var Ic = 0; Ic < Us.length; Ic++) {
    var Pc = Us[Ic], up = Pc.toLowerCase(), rp = Pc[0].toUpperCase() + Pc.slice(1);
    Na(
      up,
      "on" + rp
    );
  }
  Na(Er, "onAnimationEnd"), Na(Tr, "onAnimationIteration"), Na(Ar, "onAnimationStart"), Na("dblclick", "onDoubleClick"), Na("focusin", "onFocus"), Na("focusout", "onBlur"), Na(Th, "onTransitionRun"), Na(Ah, "onTransitionStart"), Na(Oh, "onTransitionCancel"), Na(Or, "onTransitionEnd"), $l("onMouseEnter", ["mouseout", "mouseover"]), $l("onMouseLeave", ["mouseout", "mouseover"]), $l("onPointerEnter", ["pointerout", "pointerover"]), $l("onPointerLeave", ["pointerout", "pointerover"]), Rl(
    "onChange",
    "change click focusin focusout input keydown keyup selectionchange".split(" ")
  ), Rl(
    "onSelect",
    "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(
      " "
    )
  ), Rl("onBeforeInput", [
    "compositionend",
    "keypress",
    "textInput",
    "paste"
  ]), Rl(
    "onCompositionEnd",
    "compositionend focusout keydown keypress keyup mousedown".split(" ")
  ), Rl(
    "onCompositionStart",
    "compositionstart focusout keydown keypress keyup mousedown".split(" ")
  ), Rl(
    "onCompositionUpdate",
    "compositionupdate focusout keydown keypress keyup mousedown".split(" ")
  );
  var jn = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(
    " "
  ), dp = new Set(
    "beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(jn)
  );
  function Fo(e, a) {
    a = (a & 4) !== 0;
    for (var l = 0; l < e.length; l++) {
      var n = e[l], s = n.event;
      n = n.listeners;
      e: {
        var c = void 0;
        if (a)
          for (var r = n.length - 1; 0 <= r; r--) {
            var f = n[r], h = f.instance, y = f.currentTarget;
            if (f = f.listener, h !== c && s.isPropagationStopped())
              break e;
            c = f, s.currentTarget = y;
            try {
              c(s);
            } catch (A) {
              $n(A);
            }
            s.currentTarget = null, c = h;
          }
        else
          for (r = 0; r < n.length; r++) {
            if (f = n[r], h = f.instance, y = f.currentTarget, f = f.listener, h !== c && s.isPropagationStopped())
              break e;
            c = f, s.currentTarget = y;
            try {
              c(s);
            } catch (A) {
              $n(A);
            }
            s.currentTarget = null, c = h;
          }
      }
    }
  }
  function F(e, a) {
    var l = a[fs];
    l === void 0 && (l = a[fs] = /* @__PURE__ */ new Set());
    var n = e + "__bubble";
    l.has(n) || ($o(a, e, 2, !1), l.add(n));
  }
  function eu(e, a, l) {
    var n = 0;
    a && (n |= 4), $o(
      l,
      e,
      n,
      a
    );
  }
  var Hi = "_reactListening" + Math.random().toString(36).slice(2);
  function au(e) {
    if (!e[Hi]) {
      e[Hi] = !0, Vu.forEach(function(l) {
        l !== "selectionchange" && (dp.has(l) || eu(l, !1, e), eu(l, !0, e));
      });
      var a = e.nodeType === 9 ? e : e.ownerDocument;
      a === null || a[Hi] || (a[Hi] = !0, eu("selectionchange", !1, a));
    }
  }
  function $o(e, a, l, n) {
    switch (Af(a)) {
      case 2:
        var s = Bp;
        break;
      case 8:
        s = qp;
        break;
      default:
        s = bu;
    }
    l = s.bind(
      null,
      a,
      l,
      e
    ), s = void 0, !ys || a !== "touchstart" && a !== "touchmove" && a !== "wheel" || (s = !0), n ? s !== void 0 ? e.addEventListener(a, l, {
      capture: !0,
      passive: s
    }) : e.addEventListener(a, l, !0) : s !== void 0 ? e.addEventListener(a, l, {
      passive: s
    }) : e.addEventListener(a, l, !1);
  }
  function lu(e, a, l, n, s) {
    var c = n;
    if ((a & 1) === 0 && (a & 2) === 0 && n !== null)
      e: for (; ; ) {
        if (n === null) return;
        var r = n.tag;
        if (r === 3 || r === 4) {
          var f = n.stateNode.containerInfo;
          if (f === s) break;
          if (r === 4)
            for (r = n.return; r !== null; ) {
              var h = r.tag;
              if ((h === 3 || h === 4) && r.stateNode.containerInfo === s)
                return;
              r = r.return;
            }
          for (; f !== null; ) {
            if (r = Kl(f), r === null) return;
            if (h = r.tag, h === 5 || h === 6 || h === 26 || h === 27) {
              n = c = r;
              continue e;
            }
            f = f.parentNode;
          }
        }
        n = n.return;
      }
    er(function() {
      var y = c, A = vs(l), k = [];
      e: {
        var N = Rr.get(e);
        if (N !== void 0) {
          var E = Kn, H = e;
          switch (e) {
            case "keypress":
              if (Qn(l) === 0) break e;
            case "keydown":
            case "keyup":
              E = th;
              break;
            case "focusin":
              H = "focus", E = Ts;
              break;
            case "focusout":
              H = "blur", E = Ts;
              break;
            case "beforeblur":
            case "afterblur":
              E = Ts;
              break;
            case "click":
              if (l.button === 2) break e;
            case "auxclick":
            case "dblclick":
            case "mousedown":
            case "mousemove":
            case "mouseup":
            case "mouseout":
            case "mouseover":
            case "contextmenu":
              E = tr;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              E = Qm;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              E = sh;
              break;
            case Er:
            case Tr:
            case Ar:
              E = Jm;
              break;
            case Or:
              E = uh;
              break;
            case "scroll":
            case "scrollend":
              E = wm;
              break;
            case "wheel":
              E = dh;
              break;
            case "copy":
            case "cut":
            case "paste":
              E = $m;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              E = ir;
              break;
            case "toggle":
            case "beforetoggle":
              E = fh;
          }
          var G = (a & 4) !== 0, de = !G && (e === "scroll" || e === "scrollend"), x = G ? N !== null ? N + "Capture" : null : N;
          G = [];
          for (var p = y, j; p !== null; ) {
            var C = p;
            if (j = C.stateNode, C = C.tag, C !== 5 && C !== 26 && C !== 27 || j === null || x === null || (C = Gt(p, x), C != null && G.push(
              yn(p, C, j)
            )), de) break;
            p = p.return;
          }
          0 < G.length && (N = new E(
            N,
            H,
            null,
            l,
            A
          ), k.push({ event: N, listeners: G }));
        }
      }
      if ((a & 7) === 0) {
        e: {
          if (N = e === "mouseover" || e === "pointerover", E = e === "mouseout" || e === "pointerout", N && l !== xs && (H = l.relatedTarget || l.fromElement) && (Kl(H) || H[Zl]))
            break e;
          if ((E || N) && (N = A.window === A ? A : (N = A.ownerDocument) ? N.defaultView || N.parentWindow : window, E ? (H = l.relatedTarget || l.toElement, E = y, H = H ? Kl(H) : null, H !== null && (de = g(H), G = H.tag, H !== de || G !== 5 && G !== 27 && G !== 6) && (H = null)) : (E = null, H = y), E !== H)) {
            if (G = tr, C = "onMouseLeave", x = "onMouseEnter", p = "mouse", (e === "pointerout" || e === "pointerover") && (G = ir, C = "onPointerLeave", x = "onPointerEnter", p = "pointer"), de = E == null ? N : Yt(E), j = H == null ? N : Yt(H), N = new G(
              C,
              p + "leave",
              E,
              l,
              A
            ), N.target = de, N.relatedTarget = j, C = null, Kl(A) === y && (G = new G(
              x,
              p + "enter",
              H,
              l,
              A
            ), G.target = j, G.relatedTarget = de, C = G), de = C, E && H)
              a: {
                for (G = op, x = E, p = H, j = 0, C = x; C; C = G(C))
                  j++;
                C = 0;
                for (var q = p; q; q = G(q))
                  C++;
                for (; 0 < j - C; )
                  x = G(x), j--;
                for (; 0 < C - j; )
                  p = G(p), C--;
                for (; j--; ) {
                  if (x === p || p !== null && x === p.alternate) {
                    G = x;
                    break a;
                  }
                  x = G(x), p = G(p);
                }
                G = null;
              }
            else G = null;
            E !== null && Wo(
              k,
              N,
              E,
              G,
              !1
            ), H !== null && de !== null && Wo(
              k,
              de,
              H,
              G,
              !0
            );
          }
        }
        e: {
          if (N = y ? Yt(y) : window, E = N.nodeName && N.nodeName.toLowerCase(), E === "select" || E === "input" && N.type === "file")
            var ae = mr;
          else if (or(N))
            if (hr)
              ae = Nh;
            else {
              ae = jh;
              var B = vh;
            }
          else
            E = N.nodeName, !E || E.toLowerCase() !== "input" || N.type !== "checkbox" && N.type !== "radio" ? y && gs(y.elementType) && (ae = mr) : ae = yh;
          if (ae && (ae = ae(e, y))) {
            fr(
              k,
              ae,
              l,
              A
            );
            break e;
          }
          B && B(e, N, y), e === "focusout" && y && N.type === "number" && y.memoizedProps.value != null && bs(N, "number", N.value);
        }
        switch (B = y ? Yt(y) : window, e) {
          case "focusin":
            (or(B) || B.contentEditable === "true") && (lt = B, Ds = y, Ft = null);
            break;
          case "focusout":
            Ft = Ds = lt = null;
            break;
          case "mousedown":
            zs = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            zs = !1, Nr(k, l, A);
            break;
          case "selectionchange":
            if (Eh) break;
          case "keydown":
          case "keyup":
            Nr(k, l, A);
        }
        var Z;
        if (Os)
          e: {
            switch (e) {
              case "compositionstart":
                var I = "onCompositionStart";
                break e;
              case "compositionend":
                I = "onCompositionEnd";
                break e;
              case "compositionupdate":
                I = "onCompositionUpdate";
                break e;
            }
            I = void 0;
          }
        else
          at ? rr(e, l) && (I = "onCompositionEnd") : e === "keydown" && l.keyCode === 229 && (I = "onCompositionStart");
        I && (sr && l.locale !== "ko" && (at || I !== "onCompositionStart" ? I === "onCompositionEnd" && at && (Z = ar()) : (al = A, Ns = "value" in al ? al.value : al.textContent, at = !0)), B = Li(y, I), 0 < B.length && (I = new nr(
          I,
          e,
          null,
          l,
          A
        ), k.push({ event: I, listeners: B }), Z ? I.data = Z : (Z = dr(l), Z !== null && (I.data = Z)))), (Z = hh ? ph(e, l) : bh(e, l)) && (I = Li(y, "onBeforeInput"), 0 < I.length && (B = new nr(
          "onBeforeInput",
          "beforeinput",
          null,
          l,
          A
        ), k.push({
          event: B,
          listeners: I
        }), B.data = Z)), cp(
          k,
          e,
          y,
          l,
          A
        );
      }
      Fo(k, a);
    });
  }
  function yn(e, a, l) {
    return {
      instance: e,
      listener: a,
      currentTarget: l
    };
  }
  function Li(e, a) {
    for (var l = a + "Capture", n = []; e !== null; ) {
      var s = e, c = s.stateNode;
      if (s = s.tag, s !== 5 && s !== 26 && s !== 27 || c === null || (s = Gt(e, l), s != null && n.unshift(
        yn(e, s, c)
      ), s = Gt(e, a), s != null && n.push(
        yn(e, s, c)
      )), e.tag === 3) return n;
      e = e.return;
    }
    return [];
  }
  function op(e) {
    if (e === null) return null;
    do
      e = e.return;
    while (e && e.tag !== 5 && e.tag !== 27);
    return e || null;
  }
  function Wo(e, a, l, n, s) {
    for (var c = a._reactName, r = []; l !== null && l !== n; ) {
      var f = l, h = f.alternate, y = f.stateNode;
      if (f = f.tag, h !== null && h === n) break;
      f !== 5 && f !== 26 && f !== 27 || y === null || (h = y, s ? (y = Gt(l, c), y != null && r.unshift(
        yn(l, y, h)
      )) : s || (y = Gt(l, c), y != null && r.push(
        yn(l, y, h)
      ))), l = l.return;
    }
    r.length !== 0 && e.push({ event: a, listeners: r });
  }
  var fp = /\r\n?/g, mp = /\u0000|\uFFFD/g;
  function Io(e) {
    return (typeof e == "string" ? e : "" + e).replace(fp, `
`).replace(mp, "");
  }
  function Po(e, a) {
    return a = Io(a), Io(e) === a;
  }
  function re(e, a, l, n, s, c) {
    switch (l) {
      case "children":
        typeof n == "string" ? a === "body" || a === "textarea" && n === "" || Il(e, n) : (typeof n == "number" || typeof n == "bigint") && a !== "body" && Il(e, "" + n);
        break;
      case "className":
        Gn(e, "class", n);
        break;
      case "tabIndex":
        Gn(e, "tabindex", n);
        break;
      case "dir":
      case "role":
      case "viewBox":
      case "width":
      case "height":
        Gn(e, l, n);
        break;
      case "style":
        Iu(e, n, c);
        break;
      case "data":
        if (a !== "object") {
          Gn(e, "data", n);
          break;
        }
      case "src":
      case "href":
        if (n === "" && (a !== "a" || l !== "href")) {
          e.removeAttribute(l);
          break;
        }
        if (n == null || typeof n == "function" || typeof n == "symbol" || typeof n == "boolean") {
          e.removeAttribute(l);
          break;
        }
        n = wn("" + n), e.setAttribute(l, n);
        break;
      case "action":
      case "formAction":
        if (typeof n == "function") {
          e.setAttribute(
            l,
            "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')"
          );
          break;
        } else
          typeof c == "function" && (l === "formAction" ? (a !== "input" && re(e, a, "name", s.name, s, null), re(
            e,
            a,
            "formEncType",
            s.formEncType,
            s,
            null
          ), re(
            e,
            a,
            "formMethod",
            s.formMethod,
            s,
            null
          ), re(
            e,
            a,
            "formTarget",
            s.formTarget,
            s,
            null
          )) : (re(e, a, "encType", s.encType, s, null), re(e, a, "method", s.method, s, null), re(e, a, "target", s.target, s, null)));
        if (n == null || typeof n == "symbol" || typeof n == "boolean") {
          e.removeAttribute(l);
          break;
        }
        n = wn("" + n), e.setAttribute(l, n);
        break;
      case "onClick":
        n != null && (e.onclick = _a);
        break;
      case "onScroll":
        n != null && F("scroll", e);
        break;
      case "onScrollEnd":
        n != null && F("scrollend", e);
        break;
      case "dangerouslySetInnerHTML":
        if (n != null) {
          if (typeof n != "object" || !("__html" in n))
            throw Error(d(61));
          if (l = n.__html, l != null) {
            if (s.children != null) throw Error(d(60));
            e.innerHTML = l;
          }
        }
        break;
      case "multiple":
        e.multiple = n && typeof n != "function" && typeof n != "symbol";
        break;
      case "muted":
        e.muted = n && typeof n != "function" && typeof n != "symbol";
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "defaultValue":
      case "defaultChecked":
      case "innerHTML":
      case "ref":
        break;
      case "autoFocus":
        break;
      case "xlinkHref":
        if (n == null || typeof n == "function" || typeof n == "boolean" || typeof n == "symbol") {
          e.removeAttribute("xlink:href");
          break;
        }
        l = wn("" + n), e.setAttributeNS(
          "http://www.w3.org/1999/xlink",
          "xlink:href",
          l
        );
        break;
      case "contentEditable":
      case "spellCheck":
      case "draggable":
      case "value":
      case "autoReverse":
      case "externalResourcesRequired":
      case "focusable":
      case "preserveAlpha":
        n != null && typeof n != "function" && typeof n != "symbol" ? e.setAttribute(l, "" + n) : e.removeAttribute(l);
        break;
      case "inert":
      case "allowFullScreen":
      case "async":
      case "autoPlay":
      case "controls":
      case "default":
      case "defer":
      case "disabled":
      case "disablePictureInPicture":
      case "disableRemotePlayback":
      case "formNoValidate":
      case "hidden":
      case "loop":
      case "noModule":
      case "noValidate":
      case "open":
      case "playsInline":
      case "readOnly":
      case "required":
      case "reversed":
      case "scoped":
      case "seamless":
      case "itemScope":
        n && typeof n != "function" && typeof n != "symbol" ? e.setAttribute(l, "") : e.removeAttribute(l);
        break;
      case "capture":
      case "download":
        n === !0 ? e.setAttribute(l, "") : n !== !1 && n != null && typeof n != "function" && typeof n != "symbol" ? e.setAttribute(l, n) : e.removeAttribute(l);
        break;
      case "cols":
      case "rows":
      case "size":
      case "span":
        n != null && typeof n != "function" && typeof n != "symbol" && !isNaN(n) && 1 <= n ? e.setAttribute(l, n) : e.removeAttribute(l);
        break;
      case "rowSpan":
      case "start":
        n == null || typeof n == "function" || typeof n == "symbol" || isNaN(n) ? e.removeAttribute(l) : e.setAttribute(l, n);
        break;
      case "popover":
        F("beforetoggle", e), F("toggle", e), Yn(e, "popover", n);
        break;
      case "xlinkActuate":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:actuate",
          n
        );
        break;
      case "xlinkArcrole":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:arcrole",
          n
        );
        break;
      case "xlinkRole":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:role",
          n
        );
        break;
      case "xlinkShow":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:show",
          n
        );
        break;
      case "xlinkTitle":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:title",
          n
        );
        break;
      case "xlinkType":
        Ua(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:type",
          n
        );
        break;
      case "xmlBase":
        Ua(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:base",
          n
        );
        break;
      case "xmlLang":
        Ua(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:lang",
          n
        );
        break;
      case "xmlSpace":
        Ua(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:space",
          n
        );
        break;
      case "is":
        Yn(e, "is", n);
        break;
      case "innerText":
      case "textContent":
        break;
      default:
        (!(2 < l.length) || l[0] !== "o" && l[0] !== "O" || l[1] !== "n" && l[1] !== "N") && (l = Gm.get(l) || l, Yn(e, l, n));
    }
  }
  function tu(e, a, l, n, s, c) {
    switch (l) {
      case "style":
        Iu(e, n, c);
        break;
      case "dangerouslySetInnerHTML":
        if (n != null) {
          if (typeof n != "object" || !("__html" in n))
            throw Error(d(61));
          if (l = n.__html, l != null) {
            if (s.children != null) throw Error(d(60));
            e.innerHTML = l;
          }
        }
        break;
      case "children":
        typeof n == "string" ? Il(e, n) : (typeof n == "number" || typeof n == "bigint") && Il(e, "" + n);
        break;
      case "onScroll":
        n != null && F("scroll", e);
        break;
      case "onScrollEnd":
        n != null && F("scrollend", e);
        break;
      case "onClick":
        n != null && (e.onclick = _a);
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "innerHTML":
      case "ref":
        break;
      case "innerText":
      case "textContent":
        break;
      default:
        if (!wu.hasOwnProperty(l))
          e: {
            if (l[0] === "o" && l[1] === "n" && (s = l.endsWith("Capture"), a = l.slice(2, s ? l.length - 7 : void 0), c = e[Ze] || null, c = c != null ? c[l] : null, typeof c == "function" && e.removeEventListener(a, c, s), typeof n == "function")) {
              typeof c != "function" && c !== null && (l in e ? e[l] = null : e.hasAttribute(l) && e.removeAttribute(l)), e.addEventListener(a, n, s);
              break e;
            }
            l in e ? e[l] = n : n === !0 ? e.setAttribute(l, "") : Yn(e, l, n);
          }
    }
  }
  function Me(e, a, l) {
    switch (a) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "img":
        F("error", e), F("load", e);
        var n = !1, s = !1, c;
        for (c in l)
          if (l.hasOwnProperty(c)) {
            var r = l[c];
            if (r != null)
              switch (c) {
                case "src":
                  n = !0;
                  break;
                case "srcSet":
                  s = !0;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  throw Error(d(137, a));
                default:
                  re(e, a, c, r, l, null);
              }
          }
        s && re(e, a, "srcSet", l.srcSet, l, null), n && re(e, a, "src", l.src, l, null);
        return;
      case "input":
        F("invalid", e);
        var f = c = r = s = null, h = null, y = null;
        for (n in l)
          if (l.hasOwnProperty(n)) {
            var A = l[n];
            if (A != null)
              switch (n) {
                case "name":
                  s = A;
                  break;
                case "type":
                  r = A;
                  break;
                case "checked":
                  h = A;
                  break;
                case "defaultChecked":
                  y = A;
                  break;
                case "value":
                  c = A;
                  break;
                case "defaultValue":
                  f = A;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  if (A != null)
                    throw Error(d(137, a));
                  break;
                default:
                  re(e, a, n, A, l, null);
              }
          }
        Ju(
          e,
          c,
          f,
          h,
          y,
          r,
          s,
          !1
        );
        return;
      case "select":
        F("invalid", e), n = r = c = null;
        for (s in l)
          if (l.hasOwnProperty(s) && (f = l[s], f != null))
            switch (s) {
              case "value":
                c = f;
                break;
              case "defaultValue":
                r = f;
                break;
              case "multiple":
                n = f;
              default:
                re(e, a, s, f, l, null);
            }
        a = c, l = r, e.multiple = !!n, a != null ? Wl(e, !!n, a, !1) : l != null && Wl(e, !!n, l, !0);
        return;
      case "textarea":
        F("invalid", e), c = s = n = null;
        for (r in l)
          if (l.hasOwnProperty(r) && (f = l[r], f != null))
            switch (r) {
              case "value":
                n = f;
                break;
              case "defaultValue":
                s = f;
                break;
              case "children":
                c = f;
                break;
              case "dangerouslySetInnerHTML":
                if (f != null) throw Error(d(91));
                break;
              default:
                re(e, a, r, f, l, null);
            }
        $u(e, n, s, c);
        return;
      case "option":
        for (h in l)
          l.hasOwnProperty(h) && (n = l[h], n != null) && (h === "selected" ? e.selected = n && typeof n != "function" && typeof n != "symbol" : re(e, a, h, n, l, null));
        return;
      case "dialog":
        F("beforetoggle", e), F("toggle", e), F("cancel", e), F("close", e);
        break;
      case "iframe":
      case "object":
        F("load", e);
        break;
      case "video":
      case "audio":
        for (n = 0; n < jn.length; n++)
          F(jn[n], e);
        break;
      case "image":
        F("error", e), F("load", e);
        break;
      case "details":
        F("toggle", e);
        break;
      case "embed":
      case "source":
      case "link":
        F("error", e), F("load", e);
      case "area":
      case "base":
      case "br":
      case "col":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "track":
      case "wbr":
      case "menuitem":
        for (y in l)
          if (l.hasOwnProperty(y) && (n = l[y], n != null))
            switch (y) {
              case "children":
              case "dangerouslySetInnerHTML":
                throw Error(d(137, a));
              default:
                re(e, a, y, n, l, null);
            }
        return;
      default:
        if (gs(a)) {
          for (A in l)
            l.hasOwnProperty(A) && (n = l[A], n !== void 0 && tu(
              e,
              a,
              A,
              n,
              l,
              void 0
            ));
          return;
        }
    }
    for (f in l)
      l.hasOwnProperty(f) && (n = l[f], n != null && re(e, a, f, n, l, null));
  }
  function hp(e, a, l, n) {
    switch (a) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "input":
        var s = null, c = null, r = null, f = null, h = null, y = null, A = null;
        for (E in l) {
          var k = l[E];
          if (l.hasOwnProperty(E) && k != null)
            switch (E) {
              case "checked":
                break;
              case "value":
                break;
              case "defaultValue":
                h = k;
              default:
                n.hasOwnProperty(E) || re(e, a, E, null, n, k);
            }
        }
        for (var N in n) {
          var E = n[N];
          if (k = l[N], n.hasOwnProperty(N) && (E != null || k != null))
            switch (N) {
              case "type":
                c = E;
                break;
              case "name":
                s = E;
                break;
              case "checked":
                y = E;
                break;
              case "defaultChecked":
                A = E;
                break;
              case "value":
                r = E;
                break;
              case "defaultValue":
                f = E;
                break;
              case "children":
              case "dangerouslySetInnerHTML":
                if (E != null)
                  throw Error(d(137, a));
                break;
              default:
                E !== k && re(
                  e,
                  a,
                  N,
                  E,
                  n,
                  k
                );
            }
        }
        ps(
          e,
          r,
          f,
          h,
          y,
          A,
          c,
          s
        );
        return;
      case "select":
        E = r = f = N = null;
        for (c in l)
          if (h = l[c], l.hasOwnProperty(c) && h != null)
            switch (c) {
              case "value":
                break;
              case "multiple":
                E = h;
              default:
                n.hasOwnProperty(c) || re(
                  e,
                  a,
                  c,
                  null,
                  n,
                  h
                );
            }
        for (s in n)
          if (c = n[s], h = l[s], n.hasOwnProperty(s) && (c != null || h != null))
            switch (s) {
              case "value":
                N = c;
                break;
              case "defaultValue":
                f = c;
                break;
              case "multiple":
                r = c;
              default:
                c !== h && re(
                  e,
                  a,
                  s,
                  c,
                  n,
                  h
                );
            }
        a = f, l = r, n = E, N != null ? Wl(e, !!l, N, !1) : !!n != !!l && (a != null ? Wl(e, !!l, a, !0) : Wl(e, !!l, l ? [] : "", !1));
        return;
      case "textarea":
        E = N = null;
        for (f in l)
          if (s = l[f], l.hasOwnProperty(f) && s != null && !n.hasOwnProperty(f))
            switch (f) {
              case "value":
                break;
              case "children":
                break;
              default:
                re(e, a, f, null, n, s);
            }
        for (r in n)
          if (s = n[r], c = l[r], n.hasOwnProperty(r) && (s != null || c != null))
            switch (r) {
              case "value":
                N = s;
                break;
              case "defaultValue":
                E = s;
                break;
              case "children":
                break;
              case "dangerouslySetInnerHTML":
                if (s != null) throw Error(d(91));
                break;
              default:
                s !== c && re(e, a, r, s, n, c);
            }
        Fu(e, N, E);
        return;
      case "option":
        for (var H in l)
          N = l[H], l.hasOwnProperty(H) && N != null && !n.hasOwnProperty(H) && (H === "selected" ? e.selected = !1 : re(
            e,
            a,
            H,
            null,
            n,
            N
          ));
        for (h in n)
          N = n[h], E = l[h], n.hasOwnProperty(h) && N !== E && (N != null || E != null) && (h === "selected" ? e.selected = N && typeof N != "function" && typeof N != "symbol" : re(
            e,
            a,
            h,
            N,
            n,
            E
          ));
        return;
      case "img":
      case "link":
      case "area":
      case "base":
      case "br":
      case "col":
      case "embed":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "source":
      case "track":
      case "wbr":
      case "menuitem":
        for (var G in l)
          N = l[G], l.hasOwnProperty(G) && N != null && !n.hasOwnProperty(G) && re(e, a, G, null, n, N);
        for (y in n)
          if (N = n[y], E = l[y], n.hasOwnProperty(y) && N !== E && (N != null || E != null))
            switch (y) {
              case "children":
              case "dangerouslySetInnerHTML":
                if (N != null)
                  throw Error(d(137, a));
                break;
              default:
                re(
                  e,
                  a,
                  y,
                  N,
                  n,
                  E
                );
            }
        return;
      default:
        if (gs(a)) {
          for (var de in l)
            N = l[de], l.hasOwnProperty(de) && N !== void 0 && !n.hasOwnProperty(de) && tu(
              e,
              a,
              de,
              void 0,
              n,
              N
            );
          for (A in n)
            N = n[A], E = l[A], !n.hasOwnProperty(A) || N === E || N === void 0 && E === void 0 || tu(
              e,
              a,
              A,
              N,
              n,
              E
            );
          return;
        }
    }
    for (var x in l)
      N = l[x], l.hasOwnProperty(x) && N != null && !n.hasOwnProperty(x) && re(e, a, x, null, n, N);
    for (k in n)
      N = n[k], E = l[k], !n.hasOwnProperty(k) || N === E || N == null && E == null || re(e, a, k, N, n, E);
  }
  function ef(e) {
    switch (e) {
      case "css":
      case "script":
      case "font":
      case "img":
      case "image":
      case "input":
      case "link":
        return !0;
      default:
        return !1;
    }
  }
  function pp() {
    if (typeof performance.getEntriesByType == "function") {
      for (var e = 0, a = 0, l = performance.getEntriesByType("resource"), n = 0; n < l.length; n++) {
        var s = l[n], c = s.transferSize, r = s.initiatorType, f = s.duration;
        if (c && f && ef(r)) {
          for (r = 0, f = s.responseEnd, n += 1; n < l.length; n++) {
            var h = l[n], y = h.startTime;
            if (y > f) break;
            var A = h.transferSize, k = h.initiatorType;
            A && ef(k) && (h = h.responseEnd, r += A * (h < f ? 1 : (f - y) / (h - y)));
          }
          if (--n, a += 8 * (c + r) / (s.duration / 1e3), e++, 10 < e) break;
        }
      }
      if (0 < e) return a / e / 1e6;
    }
    return navigator.connection && (e = navigator.connection.downlink, typeof e == "number") ? e : 5;
  }
  var nu = null, iu = null;
  function Bi(e) {
    return e.nodeType === 9 ? e : e.ownerDocument;
  }
  function af(e) {
    switch (e) {
      case "http://www.w3.org/2000/svg":
        return 1;
      case "http://www.w3.org/1998/Math/MathML":
        return 2;
      default:
        return 0;
    }
  }
  function lf(e, a) {
    if (e === 0)
      switch (a) {
        case "svg":
          return 1;
        case "math":
          return 2;
        default:
          return 0;
      }
    return e === 1 && a === "foreignObject" ? 0 : e;
  }
  function su(e, a) {
    return e === "textarea" || e === "noscript" || typeof a.children == "string" || typeof a.children == "number" || typeof a.children == "bigint" || typeof a.dangerouslySetInnerHTML == "object" && a.dangerouslySetInnerHTML !== null && a.dangerouslySetInnerHTML.__html != null;
  }
  var cu = null;
  function bp() {
    var e = window.event;
    return e && e.type === "popstate" ? e === cu ? !1 : (cu = e, !0) : (cu = null, !1);
  }
  var tf = typeof setTimeout == "function" ? setTimeout : void 0, gp = typeof clearTimeout == "function" ? clearTimeout : void 0, nf = typeof Promise == "function" ? Promise : void 0, xp = typeof queueMicrotask == "function" ? queueMicrotask : typeof nf < "u" ? function(e) {
    return nf.resolve(null).then(e).catch(vp);
  } : tf;
  function vp(e) {
    setTimeout(function() {
      throw e;
    });
  }
  function xl(e) {
    return e === "head";
  }
  function sf(e, a) {
    var l = a, n = 0;
    do {
      var s = l.nextSibling;
      if (e.removeChild(l), s && s.nodeType === 8)
        if (l = s.data, l === "/$" || l === "/&") {
          if (n === 0) {
            e.removeChild(s), Ct(a);
            return;
          }
          n--;
        } else if (l === "$" || l === "$?" || l === "$~" || l === "$!" || l === "&")
          n++;
        else if (l === "html")
          Nn(e.ownerDocument.documentElement);
        else if (l === "head") {
          l = e.ownerDocument.head, Nn(l);
          for (var c = l.firstChild; c; ) {
            var r = c.nextSibling, f = c.nodeName;
            c[qt] || f === "SCRIPT" || f === "STYLE" || f === "LINK" && c.rel.toLowerCase() === "stylesheet" || l.removeChild(c), c = r;
          }
        } else
          l === "body" && Nn(e.ownerDocument.body);
      l = s;
    } while (l);
    Ct(a);
  }
  function cf(e, a) {
    var l = e;
    e = 0;
    do {
      var n = l.nextSibling;
      if (l.nodeType === 1 ? a ? (l._stashedDisplay = l.style.display, l.style.display = "none") : (l.style.display = l._stashedDisplay || "", l.getAttribute("style") === "" && l.removeAttribute("style")) : l.nodeType === 3 && (a ? (l._stashedText = l.nodeValue, l.nodeValue = "") : l.nodeValue = l._stashedText || ""), n && n.nodeType === 8)
        if (l = n.data, l === "/$") {
          if (e === 0) break;
          e--;
        } else
          l !== "$" && l !== "$?" && l !== "$~" && l !== "$!" || e++;
      l = n;
    } while (l);
  }
  function uu(e) {
    var a = e.firstChild;
    for (a && a.nodeType === 10 && (a = a.nextSibling); a; ) {
      var l = a;
      switch (a = a.nextSibling, l.nodeName) {
        case "HTML":
        case "HEAD":
        case "BODY":
          uu(l), ms(l);
          continue;
        case "SCRIPT":
        case "STYLE":
          continue;
        case "LINK":
          if (l.rel.toLowerCase() === "stylesheet") continue;
      }
      e.removeChild(l);
    }
  }
  function jp(e, a, l, n) {
    for (; e.nodeType === 1; ) {
      var s = l;
      if (e.nodeName.toLowerCase() !== a.toLowerCase()) {
        if (!n && (e.nodeName !== "INPUT" || e.type !== "hidden"))
          break;
      } else if (n) {
        if (!e[qt])
          switch (a) {
            case "meta":
              if (!e.hasAttribute("itemprop")) break;
              return e;
            case "link":
              if (c = e.getAttribute("rel"), c === "stylesheet" && e.hasAttribute("data-precedence"))
                break;
              if (c !== s.rel || e.getAttribute("href") !== (s.href == null || s.href === "" ? null : s.href) || e.getAttribute("crossorigin") !== (s.crossOrigin == null ? null : s.crossOrigin) || e.getAttribute("title") !== (s.title == null ? null : s.title))
                break;
              return e;
            case "style":
              if (e.hasAttribute("data-precedence")) break;
              return e;
            case "script":
              if (c = e.getAttribute("src"), (c !== (s.src == null ? null : s.src) || e.getAttribute("type") !== (s.type == null ? null : s.type) || e.getAttribute("crossorigin") !== (s.crossOrigin == null ? null : s.crossOrigin)) && c && e.hasAttribute("async") && !e.hasAttribute("itemprop"))
                break;
              return e;
            default:
              return e;
          }
      } else if (a === "input" && e.type === "hidden") {
        var c = s.name == null ? null : "" + s.name;
        if (s.type === "hidden" && e.getAttribute("name") === c)
          return e;
      } else return e;
      if (e = va(e.nextSibling), e === null) break;
    }
    return null;
  }
  function yp(e, a, l) {
    if (a === "") return null;
    for (; e.nodeType !== 3; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !l || (e = va(e.nextSibling), e === null)) return null;
    return e;
  }
  function uf(e, a) {
    for (; e.nodeType !== 8; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !a || (e = va(e.nextSibling), e === null)) return null;
    return e;
  }
  function ru(e) {
    return e.data === "$?" || e.data === "$~";
  }
  function du(e) {
    return e.data === "$!" || e.data === "$?" && e.ownerDocument.readyState !== "loading";
  }
  function Np(e, a) {
    var l = e.ownerDocument;
    if (e.data === "$~") e._reactRetry = a;
    else if (e.data !== "$?" || l.readyState !== "loading")
      a();
    else {
      var n = function() {
        a(), l.removeEventListener("DOMContentLoaded", n);
      };
      l.addEventListener("DOMContentLoaded", n), e._reactRetry = n;
    }
  }
  function va(e) {
    for (; e != null; e = e.nextSibling) {
      var a = e.nodeType;
      if (a === 1 || a === 3) break;
      if (a === 8) {
        if (a = e.data, a === "$" || a === "$!" || a === "$?" || a === "$~" || a === "&" || a === "F!" || a === "F")
          break;
        if (a === "/$" || a === "/&") return null;
      }
    }
    return e;
  }
  var ou = null;
  function rf(e) {
    e = e.nextSibling;
    for (var a = 0; e; ) {
      if (e.nodeType === 8) {
        var l = e.data;
        if (l === "/$" || l === "/&") {
          if (a === 0)
            return va(e.nextSibling);
          a--;
        } else
          l !== "$" && l !== "$!" && l !== "$?" && l !== "$~" && l !== "&" || a++;
      }
      e = e.nextSibling;
    }
    return null;
  }
  function df(e) {
    e = e.previousSibling;
    for (var a = 0; e; ) {
      if (e.nodeType === 8) {
        var l = e.data;
        if (l === "$" || l === "$!" || l === "$?" || l === "$~" || l === "&") {
          if (a === 0) return e;
          a--;
        } else l !== "/$" && l !== "/&" || a++;
      }
      e = e.previousSibling;
    }
    return null;
  }
  function of(e, a, l) {
    switch (a = Bi(l), e) {
      case "html":
        if (e = a.documentElement, !e) throw Error(d(452));
        return e;
      case "head":
        if (e = a.head, !e) throw Error(d(453));
        return e;
      case "body":
        if (e = a.body, !e) throw Error(d(454));
        return e;
      default:
        throw Error(d(451));
    }
  }
  function Nn(e) {
    for (var a = e.attributes; a.length; )
      e.removeAttributeNode(a[0]);
    ms(e);
  }
  var ja = /* @__PURE__ */ new Map(), ff = /* @__PURE__ */ new Set();
  function qi(e) {
    return typeof e.getRootNode == "function" ? e.getRootNode() : e.nodeType === 9 ? e : e.ownerDocument;
  }
  var Wa = M.d;
  M.d = {
    f: Sp,
    r: Ep,
    D: Tp,
    C: Ap,
    L: Op,
    m: Rp,
    X: kp,
    S: Cp,
    M: Dp
  };
  function Sp() {
    var e = Wa.f(), a = ki();
    return e || a;
  }
  function Ep(e) {
    var a = Jl(e);
    a !== null && a.tag === 5 && a.type === "form" ? Od(a) : Wa.r(e);
  }
  var At = typeof document > "u" ? null : document;
  function mf(e, a, l) {
    var n = At;
    if (n && typeof a == "string" && a) {
      var s = fa(a);
      s = 'link[rel="' + e + '"][href="' + s + '"]', typeof l == "string" && (s += '[crossorigin="' + l + '"]'), ff.has(s) || (ff.add(s), e = { rel: e, crossOrigin: l, href: a }, n.querySelector(s) === null && (a = n.createElement("link"), Me(a, "link", e), Oe(a), n.head.appendChild(a)));
    }
  }
  function Tp(e) {
    Wa.D(e), mf("dns-prefetch", e, null);
  }
  function Ap(e, a) {
    Wa.C(e, a), mf("preconnect", e, a);
  }
  function Op(e, a, l) {
    Wa.L(e, a, l);
    var n = At;
    if (n && e && a) {
      var s = 'link[rel="preload"][as="' + fa(a) + '"]';
      a === "image" && l && l.imageSrcSet ? (s += '[imagesrcset="' + fa(
        l.imageSrcSet
      ) + '"]', typeof l.imageSizes == "string" && (s += '[imagesizes="' + fa(
        l.imageSizes
      ) + '"]')) : s += '[href="' + fa(e) + '"]';
      var c = s;
      switch (a) {
        case "style":
          c = Ot(e);
          break;
        case "script":
          c = Rt(e);
      }
      ja.has(c) || (e = _(
        {
          rel: "preload",
          href: a === "image" && l && l.imageSrcSet ? void 0 : e,
          as: a
        },
        l
      ), ja.set(c, e), n.querySelector(s) !== null || a === "style" && n.querySelector(Sn(c)) || a === "script" && n.querySelector(En(c)) || (a = n.createElement("link"), Me(a, "link", e), Oe(a), n.head.appendChild(a)));
    }
  }
  function Rp(e, a) {
    Wa.m(e, a);
    var l = At;
    if (l && e) {
      var n = a && typeof a.as == "string" ? a.as : "script", s = 'link[rel="modulepreload"][as="' + fa(n) + '"][href="' + fa(e) + '"]', c = s;
      switch (n) {
        case "audioworklet":
        case "paintworklet":
        case "serviceworker":
        case "sharedworker":
        case "worker":
        case "script":
          c = Rt(e);
      }
      if (!ja.has(c) && (e = _({ rel: "modulepreload", href: e }, a), ja.set(c, e), l.querySelector(s) === null)) {
        switch (n) {
          case "audioworklet":
          case "paintworklet":
          case "serviceworker":
          case "sharedworker":
          case "worker":
          case "script":
            if (l.querySelector(En(c)))
              return;
        }
        n = l.createElement("link"), Me(n, "link", e), Oe(n), l.head.appendChild(n);
      }
    }
  }
  function Cp(e, a, l) {
    Wa.S(e, a, l);
    var n = At;
    if (n && e) {
      var s = Fl(n).hoistableStyles, c = Ot(e);
      a = a || "default";
      var r = s.get(c);
      if (!r) {
        var f = { loading: 0, preload: null };
        if (r = n.querySelector(
          Sn(c)
        ))
          f.loading = 5;
        else {
          e = _(
            { rel: "stylesheet", href: e, "data-precedence": a },
            l
          ), (l = ja.get(c)) && fu(e, l);
          var h = r = n.createElement("link");
          Oe(h), Me(h, "link", e), h._p = new Promise(function(y, A) {
            h.onload = y, h.onerror = A;
          }), h.addEventListener("load", function() {
            f.loading |= 1;
          }), h.addEventListener("error", function() {
            f.loading |= 2;
          }), f.loading |= 4, Yi(r, a, n);
        }
        r = {
          type: "stylesheet",
          instance: r,
          count: 1,
          state: f
        }, s.set(c, r);
      }
    }
  }
  function kp(e, a) {
    Wa.X(e, a);
    var l = At;
    if (l && e) {
      var n = Fl(l).hoistableScripts, s = Rt(e), c = n.get(s);
      c || (c = l.querySelector(En(s)), c || (e = _({ src: e, async: !0 }, a), (a = ja.get(s)) && mu(e, a), c = l.createElement("script"), Oe(c), Me(c, "link", e), l.head.appendChild(c)), c = {
        type: "script",
        instance: c,
        count: 1,
        state: null
      }, n.set(s, c));
    }
  }
  function Dp(e, a) {
    Wa.M(e, a);
    var l = At;
    if (l && e) {
      var n = Fl(l).hoistableScripts, s = Rt(e), c = n.get(s);
      c || (c = l.querySelector(En(s)), c || (e = _({ src: e, async: !0, type: "module" }, a), (a = ja.get(s)) && mu(e, a), c = l.createElement("script"), Oe(c), Me(c, "link", e), l.head.appendChild(c)), c = {
        type: "script",
        instance: c,
        count: 1,
        state: null
      }, n.set(s, c));
    }
  }
  function hf(e, a, l, n) {
    var s = (s = K.current) ? qi(s) : null;
    if (!s) throw Error(d(446));
    switch (e) {
      case "meta":
      case "title":
        return null;
      case "style":
        return typeof l.precedence == "string" && typeof l.href == "string" ? (a = Ot(l.href), l = Fl(
          s
        ).hoistableStyles, n = l.get(a), n || (n = {
          type: "style",
          instance: null,
          count: 0,
          state: null
        }, l.set(a, n)), n) : { type: "void", instance: null, count: 0, state: null };
      case "link":
        if (l.rel === "stylesheet" && typeof l.href == "string" && typeof l.precedence == "string") {
          e = Ot(l.href);
          var c = Fl(
            s
          ).hoistableStyles, r = c.get(e);
          if (r || (s = s.ownerDocument || s, r = {
            type: "stylesheet",
            instance: null,
            count: 0,
            state: { loading: 0, preload: null }
          }, c.set(e, r), (c = s.querySelector(
            Sn(e)
          )) && !c._p && (r.instance = c, r.state.loading = 5), ja.has(e) || (l = {
            rel: "preload",
            as: "style",
            href: l.href,
            crossOrigin: l.crossOrigin,
            integrity: l.integrity,
            media: l.media,
            hrefLang: l.hrefLang,
            referrerPolicy: l.referrerPolicy
          }, ja.set(e, l), c || zp(
            s,
            e,
            l,
            r.state
          ))), a && n === null)
            throw Error(d(528, ""));
          return r;
        }
        if (a && n !== null)
          throw Error(d(529, ""));
        return null;
      case "script":
        return a = l.async, l = l.src, typeof l == "string" && a && typeof a != "function" && typeof a != "symbol" ? (a = Rt(l), l = Fl(
          s
        ).hoistableScripts, n = l.get(a), n || (n = {
          type: "script",
          instance: null,
          count: 0,
          state: null
        }, l.set(a, n)), n) : { type: "void", instance: null, count: 0, state: null };
      default:
        throw Error(d(444, e));
    }
  }
  function Ot(e) {
    return 'href="' + fa(e) + '"';
  }
  function Sn(e) {
    return 'link[rel="stylesheet"][' + e + "]";
  }
  function pf(e) {
    return _({}, e, {
      "data-precedence": e.precedence,
      precedence: null
    });
  }
  function zp(e, a, l, n) {
    e.querySelector('link[rel="preload"][as="style"][' + a + "]") ? n.loading = 1 : (a = e.createElement("link"), n.preload = a, a.addEventListener("load", function() {
      return n.loading |= 1;
    }), a.addEventListener("error", function() {
      return n.loading |= 2;
    }), Me(a, "link", l), Oe(a), e.head.appendChild(a));
  }
  function Rt(e) {
    return '[src="' + fa(e) + '"]';
  }
  function En(e) {
    return "script[async]" + e;
  }
  function bf(e, a, l) {
    if (a.count++, a.instance === null)
      switch (a.type) {
        case "style":
          var n = e.querySelector(
            'style[data-href~="' + fa(l.href) + '"]'
          );
          if (n)
            return a.instance = n, Oe(n), n;
          var s = _({}, l, {
            "data-href": l.href,
            "data-precedence": l.precedence,
            href: null,
            precedence: null
          });
          return n = (e.ownerDocument || e).createElement(
            "style"
          ), Oe(n), Me(n, "style", s), Yi(n, l.precedence, e), a.instance = n;
        case "stylesheet":
          s = Ot(l.href);
          var c = e.querySelector(
            Sn(s)
          );
          if (c)
            return a.state.loading |= 4, a.instance = c, Oe(c), c;
          n = pf(l), (s = ja.get(s)) && fu(n, s), c = (e.ownerDocument || e).createElement("link"), Oe(c);
          var r = c;
          return r._p = new Promise(function(f, h) {
            r.onload = f, r.onerror = h;
          }), Me(c, "link", n), a.state.loading |= 4, Yi(c, l.precedence, e), a.instance = c;
        case "script":
          return c = Rt(l.src), (s = e.querySelector(
            En(c)
          )) ? (a.instance = s, Oe(s), s) : (n = l, (s = ja.get(c)) && (n = _({}, l), mu(n, s)), e = e.ownerDocument || e, s = e.createElement("script"), Oe(s), Me(s, "link", n), e.head.appendChild(s), a.instance = s);
        case "void":
          return null;
        default:
          throw Error(d(443, a.type));
      }
    else
      a.type === "stylesheet" && (a.state.loading & 4) === 0 && (n = a.instance, a.state.loading |= 4, Yi(n, l.precedence, e));
    return a.instance;
  }
  function Yi(e, a, l) {
    for (var n = l.querySelectorAll(
      'link[rel="stylesheet"][data-precedence],style[data-precedence]'
    ), s = n.length ? n[n.length - 1] : null, c = s, r = 0; r < n.length; r++) {
      var f = n[r];
      if (f.dataset.precedence === a) c = f;
      else if (c !== s) break;
    }
    c ? c.parentNode.insertBefore(e, c.nextSibling) : (a = l.nodeType === 9 ? l.head : l, a.insertBefore(e, a.firstChild));
  }
  function fu(e, a) {
    e.crossOrigin == null && (e.crossOrigin = a.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = a.referrerPolicy), e.title == null && (e.title = a.title);
  }
  function mu(e, a) {
    e.crossOrigin == null && (e.crossOrigin = a.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = a.referrerPolicy), e.integrity == null && (e.integrity = a.integrity);
  }
  var Gi = null;
  function gf(e, a, l) {
    if (Gi === null) {
      var n = /* @__PURE__ */ new Map(), s = Gi = /* @__PURE__ */ new Map();
      s.set(l, n);
    } else
      s = Gi, n = s.get(l), n || (n = /* @__PURE__ */ new Map(), s.set(l, n));
    if (n.has(e)) return n;
    for (n.set(e, null), l = l.getElementsByTagName(e), s = 0; s < l.length; s++) {
      var c = l[s];
      if (!(c[qt] || c[Ce] || e === "link" && c.getAttribute("rel") === "stylesheet") && c.namespaceURI !== "http://www.w3.org/2000/svg") {
        var r = c.getAttribute(a) || "";
        r = e + r;
        var f = n.get(r);
        f ? f.push(c) : n.set(r, [c]);
      }
    }
    return n;
  }
  function xf(e, a, l) {
    e = e.ownerDocument || e, e.head.insertBefore(
      l,
      a === "title" ? e.querySelector("head > title") : null
    );
  }
  function Mp(e, a, l) {
    if (l === 1 || a.itemProp != null) return !1;
    switch (e) {
      case "meta":
      case "title":
        return !0;
      case "style":
        if (typeof a.precedence != "string" || typeof a.href != "string" || a.href === "")
          break;
        return !0;
      case "link":
        if (typeof a.rel != "string" || typeof a.href != "string" || a.href === "" || a.onLoad || a.onError)
          break;
        return a.rel === "stylesheet" ? (e = a.disabled, typeof a.precedence == "string" && e == null) : !0;
      case "script":
        if (a.async && typeof a.async != "function" && typeof a.async != "symbol" && !a.onLoad && !a.onError && a.src && typeof a.src == "string")
          return !0;
    }
    return !1;
  }
  function vf(e) {
    return !(e.type === "stylesheet" && (e.state.loading & 3) === 0);
  }
  function Up(e, a, l, n) {
    if (l.type === "stylesheet" && (typeof n.media != "string" || matchMedia(n.media).matches !== !1) && (l.state.loading & 4) === 0) {
      if (l.instance === null) {
        var s = Ot(n.href), c = a.querySelector(
          Sn(s)
        );
        if (c) {
          a = c._p, a !== null && typeof a == "object" && typeof a.then == "function" && (e.count++, e = Vi.bind(e), a.then(e, e)), l.state.loading |= 4, l.instance = c, Oe(c);
          return;
        }
        c = a.ownerDocument || a, n = pf(n), (s = ja.get(s)) && fu(n, s), c = c.createElement("link"), Oe(c);
        var r = c;
        r._p = new Promise(function(f, h) {
          r.onload = f, r.onerror = h;
        }), Me(c, "link", n), l.instance = c;
      }
      e.stylesheets === null && (e.stylesheets = /* @__PURE__ */ new Map()), e.stylesheets.set(l, a), (a = l.state.preload) && (l.state.loading & 3) === 0 && (e.count++, l = Vi.bind(e), a.addEventListener("load", l), a.addEventListener("error", l));
    }
  }
  var hu = 0;
  function _p(e, a) {
    return e.stylesheets && e.count === 0 && Xi(e, e.stylesheets), 0 < e.count || 0 < e.imgCount ? function(l) {
      var n = setTimeout(function() {
        if (e.stylesheets && Xi(e, e.stylesheets), e.unsuspend) {
          var c = e.unsuspend;
          e.unsuspend = null, c();
        }
      }, 6e4 + a);
      0 < e.imgBytes && hu === 0 && (hu = 62500 * pp());
      var s = setTimeout(
        function() {
          if (e.waitingForImages = !1, e.count === 0 && (e.stylesheets && Xi(e, e.stylesheets), e.unsuspend)) {
            var c = e.unsuspend;
            e.unsuspend = null, c();
          }
        },
        (e.imgBytes > hu ? 50 : 800) + a
      );
      return e.unsuspend = l, function() {
        e.unsuspend = null, clearTimeout(n), clearTimeout(s);
      };
    } : null;
  }
  function Vi() {
    if (this.count--, this.count === 0 && (this.imgCount === 0 || !this.waitingForImages)) {
      if (this.stylesheets) Xi(this, this.stylesheets);
      else if (this.unsuspend) {
        var e = this.unsuspend;
        this.unsuspend = null, e();
      }
    }
  }
  var wi = null;
  function Xi(e, a) {
    e.stylesheets = null, e.unsuspend !== null && (e.count++, wi = /* @__PURE__ */ new Map(), a.forEach(Hp, e), wi = null, Vi.call(e));
  }
  function Hp(e, a) {
    if (!(a.state.loading & 4)) {
      var l = wi.get(e);
      if (l) var n = l.get(null);
      else {
        l = /* @__PURE__ */ new Map(), wi.set(e, l);
        for (var s = e.querySelectorAll(
          "link[data-precedence],style[data-precedence]"
        ), c = 0; c < s.length; c++) {
          var r = s[c];
          (r.nodeName === "LINK" || r.getAttribute("media") !== "not all") && (l.set(r.dataset.precedence, r), n = r);
        }
        n && l.set(null, n);
      }
      s = a.instance, r = s.getAttribute("data-precedence"), c = l.get(r) || n, c === n && l.set(null, s), l.set(r, s), this.count++, n = Vi.bind(this), s.addEventListener("load", n), s.addEventListener("error", n), c ? c.parentNode.insertBefore(s, c.nextSibling) : (e = e.nodeType === 9 ? e.head : e, e.insertBefore(s, e.firstChild)), a.state.loading |= 4;
    }
  }
  var Tn = {
    $$typeof: Ue,
    Provider: null,
    Consumer: null,
    _currentValue: V,
    _currentValue2: V,
    _threadCount: 0
  };
  function Lp(e, a, l, n, s, c, r, f, h) {
    this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = rs(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = rs(0), this.hiddenUpdates = rs(null), this.identifierPrefix = n, this.onUncaughtError = s, this.onCaughtError = c, this.onRecoverableError = r, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = h, this.incompleteTransitions = /* @__PURE__ */ new Map();
  }
  function jf(e, a, l, n, s, c, r, f, h, y, A, k) {
    return e = new Lp(
      e,
      a,
      l,
      r,
      h,
      y,
      A,
      k,
      f
    ), a = 1, c === !0 && (a |= 24), c = na(3, null, null, a), e.current = c, c.stateNode = e, a = Ks(), a.refCount++, e.pooledCache = a, a.refCount++, c.memoizedState = {
      element: n,
      isDehydrated: l,
      cache: a
    }, Ws(c), e;
  }
  function yf(e) {
    return e ? (e = it, e) : it;
  }
  function Nf(e, a, l, n, s, c) {
    s = yf(s), n.context === null ? n.context = s : n.pendingContext = s, n = cl(a), n.payload = { element: l }, c = c === void 0 ? null : c, c !== null && (n.callback = c), l = ul(e, n, a), l !== null && (Ie(l, e, a), ln(l, e, a));
  }
  function Sf(e, a) {
    if (e = e.memoizedState, e !== null && e.dehydrated !== null) {
      var l = e.retryLane;
      e.retryLane = l !== 0 && l < a ? l : a;
    }
  }
  function pu(e, a) {
    Sf(e, a), (e = e.alternate) && Sf(e, a);
  }
  function Ef(e) {
    if (e.tag === 13 || e.tag === 31) {
      var a = zl(e, 67108864);
      a !== null && Ie(a, e, 67108864), pu(e, 67108864);
    }
  }
  function Tf(e) {
    if (e.tag === 13 || e.tag === 31) {
      var a = ra();
      a = ds(a);
      var l = zl(e, a);
      l !== null && Ie(l, e, a), pu(e, a);
    }
  }
  var Qi = !0;
  function Bp(e, a, l, n) {
    var s = R.T;
    R.T = null;
    var c = M.p;
    try {
      M.p = 2, bu(e, a, l, n);
    } finally {
      M.p = c, R.T = s;
    }
  }
  function qp(e, a, l, n) {
    var s = R.T;
    R.T = null;
    var c = M.p;
    try {
      M.p = 8, bu(e, a, l, n);
    } finally {
      M.p = c, R.T = s;
    }
  }
  function bu(e, a, l, n) {
    if (Qi) {
      var s = gu(n);
      if (s === null)
        lu(
          e,
          a,
          n,
          Zi,
          l
        ), Of(e, n);
      else if (Gp(
        s,
        e,
        a,
        l,
        n
      ))
        n.stopPropagation();
      else if (Of(e, n), a & 4 && -1 < Yp.indexOf(e)) {
        for (; s !== null; ) {
          var c = Jl(s);
          if (c !== null)
            switch (c.tag) {
              case 3:
                if (c = c.stateNode, c.current.memoizedState.isDehydrated) {
                  var r = Ol(c.pendingLanes);
                  if (r !== 0) {
                    var f = c;
                    for (f.pendingLanes |= 2, f.entangledLanes |= 2; r; ) {
                      var h = 1 << 31 - la(r);
                      f.entanglements[1] |= h, r &= ~h;
                    }
                    Da(c), (te & 6) === 0 && (Ri = ea() + 500, vn(0));
                  }
                }
                break;
              case 31:
              case 13:
                f = zl(c, 2), f !== null && Ie(f, c, 2), ki(), pu(c, 2);
            }
          if (c = gu(n), c === null && lu(
            e,
            a,
            n,
            Zi,
            l
          ), c === s) break;
          s = c;
        }
        s !== null && n.stopPropagation();
      } else
        lu(
          e,
          a,
          n,
          null,
          l
        );
    }
  }
  function gu(e) {
    return e = vs(e), xu(e);
  }
  var Zi = null;
  function xu(e) {
    if (Zi = null, e = Kl(e), e !== null) {
      var a = g(e);
      if (a === null) e = null;
      else {
        var l = a.tag;
        if (l === 13) {
          if (e = S(a), e !== null) return e;
          e = null;
        } else if (l === 31) {
          if (e = T(a), e !== null) return e;
          e = null;
        } else if (l === 3) {
          if (a.stateNode.current.memoizedState.isDehydrated)
            return a.tag === 3 ? a.stateNode.containerInfo : null;
          e = null;
        } else a !== e && (e = null);
      }
    }
    return Zi = e, null;
  }
  function Af(e) {
    switch (e) {
      case "beforetoggle":
      case "cancel":
      case "click":
      case "close":
      case "contextmenu":
      case "copy":
      case "cut":
      case "auxclick":
      case "dblclick":
      case "dragend":
      case "dragstart":
      case "drop":
      case "focusin":
      case "focusout":
      case "input":
      case "invalid":
      case "keydown":
      case "keypress":
      case "keyup":
      case "mousedown":
      case "mouseup":
      case "paste":
      case "pause":
      case "play":
      case "pointercancel":
      case "pointerdown":
      case "pointerup":
      case "ratechange":
      case "reset":
      case "resize":
      case "seeked":
      case "submit":
      case "toggle":
      case "touchcancel":
      case "touchend":
      case "touchstart":
      case "volumechange":
      case "change":
      case "selectionchange":
      case "textInput":
      case "compositionstart":
      case "compositionend":
      case "compositionupdate":
      case "beforeblur":
      case "afterblur":
      case "beforeinput":
      case "blur":
      case "fullscreenchange":
      case "focus":
      case "hashchange":
      case "popstate":
      case "select":
      case "selectstart":
        return 2;
      case "drag":
      case "dragenter":
      case "dragexit":
      case "dragleave":
      case "dragover":
      case "mousemove":
      case "mouseout":
      case "mouseover":
      case "pointermove":
      case "pointerout":
      case "pointerover":
      case "scroll":
      case "touchmove":
      case "wheel":
      case "mouseenter":
      case "mouseleave":
      case "pointerenter":
      case "pointerleave":
        return 8;
      case "message":
        switch (Tm()) {
          case zu:
            return 2;
          case Mu:
            return 8;
          case _n:
          case Am:
            return 32;
          case Uu:
            return 268435456;
          default:
            return 32;
        }
      default:
        return 32;
    }
  }
  var vu = !1, vl = null, jl = null, yl = null, An = /* @__PURE__ */ new Map(), On = /* @__PURE__ */ new Map(), Nl = [], Yp = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(
    " "
  );
  function Of(e, a) {
    switch (e) {
      case "focusin":
      case "focusout":
        vl = null;
        break;
      case "dragenter":
      case "dragleave":
        jl = null;
        break;
      case "mouseover":
      case "mouseout":
        yl = null;
        break;
      case "pointerover":
      case "pointerout":
        An.delete(a.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        On.delete(a.pointerId);
    }
  }
  function Rn(e, a, l, n, s, c) {
    return e === null || e.nativeEvent !== c ? (e = {
      blockedOn: a,
      domEventName: l,
      eventSystemFlags: n,
      nativeEvent: c,
      targetContainers: [s]
    }, a !== null && (a = Jl(a), a !== null && Ef(a)), e) : (e.eventSystemFlags |= n, a = e.targetContainers, s !== null && a.indexOf(s) === -1 && a.push(s), e);
  }
  function Gp(e, a, l, n, s) {
    switch (a) {
      case "focusin":
        return vl = Rn(
          vl,
          e,
          a,
          l,
          n,
          s
        ), !0;
      case "dragenter":
        return jl = Rn(
          jl,
          e,
          a,
          l,
          n,
          s
        ), !0;
      case "mouseover":
        return yl = Rn(
          yl,
          e,
          a,
          l,
          n,
          s
        ), !0;
      case "pointerover":
        var c = s.pointerId;
        return An.set(
          c,
          Rn(
            An.get(c) || null,
            e,
            a,
            l,
            n,
            s
          )
        ), !0;
      case "gotpointercapture":
        return c = s.pointerId, On.set(
          c,
          Rn(
            On.get(c) || null,
            e,
            a,
            l,
            n,
            s
          )
        ), !0;
    }
    return !1;
  }
  function Rf(e) {
    var a = Kl(e.target);
    if (a !== null) {
      var l = g(a);
      if (l !== null) {
        if (a = l.tag, a === 13) {
          if (a = S(l), a !== null) {
            e.blockedOn = a, Yu(e.priority, function() {
              Tf(l);
            });
            return;
          }
        } else if (a === 31) {
          if (a = T(l), a !== null) {
            e.blockedOn = a, Yu(e.priority, function() {
              Tf(l);
            });
            return;
          }
        } else if (a === 3 && l.stateNode.current.memoizedState.isDehydrated) {
          e.blockedOn = l.tag === 3 ? l.stateNode.containerInfo : null;
          return;
        }
      }
    }
    e.blockedOn = null;
  }
  function Ki(e) {
    if (e.blockedOn !== null) return !1;
    for (var a = e.targetContainers; 0 < a.length; ) {
      var l = gu(e.nativeEvent);
      if (l === null) {
        l = e.nativeEvent;
        var n = new l.constructor(
          l.type,
          l
        );
        xs = n, l.target.dispatchEvent(n), xs = null;
      } else
        return a = Jl(l), a !== null && Ef(a), e.blockedOn = l, !1;
      a.shift();
    }
    return !0;
  }
  function Cf(e, a, l) {
    Ki(e) && l.delete(a);
  }
  function Vp() {
    vu = !1, vl !== null && Ki(vl) && (vl = null), jl !== null && Ki(jl) && (jl = null), yl !== null && Ki(yl) && (yl = null), An.forEach(Cf), On.forEach(Cf);
  }
  function Ji(e, a) {
    e.blockedOn === a && (e.blockedOn = null, vu || (vu = !0, i.unstable_scheduleCallback(
      i.unstable_NormalPriority,
      Vp
    )));
  }
  var Fi = null;
  function kf(e) {
    Fi !== e && (Fi = e, i.unstable_scheduleCallback(
      i.unstable_NormalPriority,
      function() {
        Fi === e && (Fi = null);
        for (var a = 0; a < e.length; a += 3) {
          var l = e[a], n = e[a + 1], s = e[a + 2];
          if (typeof n != "function") {
            if (xu(n || l) === null)
              continue;
            break;
          }
          var c = Jl(l);
          c !== null && (e.splice(a, 3), a -= 3, gc(
            c,
            {
              pending: !0,
              data: s,
              method: l.method,
              action: n
            },
            n,
            s
          ));
        }
      }
    ));
  }
  function Ct(e) {
    function a(h) {
      return Ji(h, e);
    }
    vl !== null && Ji(vl, e), jl !== null && Ji(jl, e), yl !== null && Ji(yl, e), An.forEach(a), On.forEach(a);
    for (var l = 0; l < Nl.length; l++) {
      var n = Nl[l];
      n.blockedOn === e && (n.blockedOn = null);
    }
    for (; 0 < Nl.length && (l = Nl[0], l.blockedOn === null); )
      Rf(l), l.blockedOn === null && Nl.shift();
    if (l = (e.ownerDocument || e).$$reactFormReplay, l != null)
      for (n = 0; n < l.length; n += 3) {
        var s = l[n], c = l[n + 1], r = s[Ze] || null;
        if (typeof c == "function")
          r || kf(l);
        else if (r) {
          var f = null;
          if (c && c.hasAttribute("formAction")) {
            if (s = c, r = c[Ze] || null)
              f = r.formAction;
            else if (xu(s) !== null) continue;
          } else f = r.action;
          typeof f == "function" ? l[n + 1] = f : (l.splice(n, 3), n -= 3), kf(l);
        }
      }
  }
  function Df() {
    function e(c) {
      c.canIntercept && c.info === "react-transition" && c.intercept({
        handler: function() {
          return new Promise(function(r) {
            return s = r;
          });
        },
        focusReset: "manual",
        scroll: "manual"
      });
    }
    function a() {
      s !== null && (s(), s = null), n || setTimeout(l, 20);
    }
    function l() {
      if (!n && !navigation.transition) {
        var c = navigation.currentEntry;
        c && c.url != null && navigation.navigate(c.url, {
          state: c.getState(),
          info: "react-transition",
          history: "replace"
        });
      }
    }
    if (typeof navigation == "object") {
      var n = !1, s = null;
      return navigation.addEventListener("navigate", e), navigation.addEventListener("navigatesuccess", a), navigation.addEventListener("navigateerror", a), setTimeout(l, 100), function() {
        n = !0, navigation.removeEventListener("navigate", e), navigation.removeEventListener("navigatesuccess", a), navigation.removeEventListener("navigateerror", a), s !== null && (s(), s = null);
      };
    }
  }
  function ju(e) {
    this._internalRoot = e;
  }
  $i.prototype.render = ju.prototype.render = function(e) {
    var a = this._internalRoot;
    if (a === null) throw Error(d(409));
    var l = a.current, n = ra();
    Nf(l, n, e, a, null, null);
  }, $i.prototype.unmount = ju.prototype.unmount = function() {
    var e = this._internalRoot;
    if (e !== null) {
      this._internalRoot = null;
      var a = e.containerInfo;
      Nf(e.current, 2, null, e, null, null), ki(), a[Zl] = null;
    }
  };
  function $i(e) {
    this._internalRoot = e;
  }
  $i.prototype.unstable_scheduleHydration = function(e) {
    if (e) {
      var a = qu();
      e = { blockedOn: null, target: e, priority: a };
      for (var l = 0; l < Nl.length && a !== 0 && a < Nl[l].priority; l++) ;
      Nl.splice(l, 0, e), l === 0 && Rf(e);
    }
  };
  var zf = u.version;
  if (zf !== "19.2.0")
    throw Error(
      d(
        527,
        zf,
        "19.2.0"
      )
    );
  M.findDOMNode = function(e) {
    var a = e._reactInternals;
    if (a === void 0)
      throw typeof e.render == "function" ? Error(d(188)) : (e = Object.keys(e).join(","), Error(d(268, e)));
    return e = v(a), e = e !== null ? z(e) : null, e = e === null ? null : e.stateNode, e;
  };
  var wp = {
    bundleType: 0,
    version: "19.2.0",
    rendererPackageName: "react-dom",
    currentDispatcherRef: R,
    reconcilerVersion: "19.2.0"
  };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var Wi = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!Wi.isDisabled && Wi.supportsFiber)
      try {
        Ht = Wi.inject(
          wp
        ), aa = Wi;
      } catch {
      }
  }
  return kn.createRoot = function(e, a) {
    if (!m(e)) throw Error(d(299));
    var l = !1, n = "", s = Ld, c = Bd, r = qd;
    return a != null && (a.unstable_strictMode === !0 && (l = !0), a.identifierPrefix !== void 0 && (n = a.identifierPrefix), a.onUncaughtError !== void 0 && (s = a.onUncaughtError), a.onCaughtError !== void 0 && (c = a.onCaughtError), a.onRecoverableError !== void 0 && (r = a.onRecoverableError)), a = jf(
      e,
      1,
      !1,
      null,
      null,
      l,
      n,
      null,
      s,
      c,
      r,
      Df
    ), e[Zl] = a.current, au(e), new ju(a);
  }, kn.hydrateRoot = function(e, a, l) {
    if (!m(e)) throw Error(d(299));
    var n = !1, s = "", c = Ld, r = Bd, f = qd, h = null;
    return l != null && (l.unstable_strictMode === !0 && (n = !0), l.identifierPrefix !== void 0 && (s = l.identifierPrefix), l.onUncaughtError !== void 0 && (c = l.onUncaughtError), l.onCaughtError !== void 0 && (r = l.onCaughtError), l.onRecoverableError !== void 0 && (f = l.onRecoverableError), l.formState !== void 0 && (h = l.formState)), a = jf(
      e,
      1,
      !0,
      a,
      l ?? null,
      n,
      s,
      h,
      c,
      r,
      f,
      Df
    ), a.context = yf(null), l = a.current, n = ra(), n = ds(n), s = cl(n), s.callback = null, ul(l, s, n), l = n, a.current.lanes = l, Bt(a, l), Da(a), e[Zl] = a.current, au(e), new $i(a);
  }, kn.version = "19.2.0", kn;
}
var If;
function wb() {
  if (If) return Eu.exports;
  If = 1;
  function i() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(i);
      } catch (u) {
        console.error(u);
      }
  }
  return i(), Eu.exports = Vb(), Eu.exports;
}
var Xb = wb();
function Qb(i) {
  return i === "live" ? "#35a653" : i === "full" ? "#d9a62f" : "#3a382a";
}
function Zb({ room: i, onJoin: u }) {
  const o = i.seats >= i.cap, d = i.visibility === "private", [m, g] = Te.useState("COPY"), S = Te.useRef(void 0);
  Te.useEffect(() => () => window.clearTimeout(S.current), []);
  async function T() {
    window.clearTimeout(S.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(i.code), g("COPIED"), S.current = window.setTimeout(() => g("COPY"), 900);
    } catch {
      g("COPY FAILED");
    }
  }
  return /* @__PURE__ */ t.jsxs("div", { className: "room-row", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "room-main", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "room-top", children: [
        d ? /* @__PURE__ */ t.jsx("span", { className: "t-label f12 room-code", children: i.code }) : /* @__PURE__ */ t.jsx("span", { className: "t-label f12 room-code room-code-public", children: "OPEN TABLE" }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f13 room-name", children: i.name }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", style: { marginLeft: 4 }, children: d ? "PRIVATE" : "PUBLIC · DIRECT JOIN" }),
        /* @__PURE__ */ t.jsxs("span", { className: "room-meta-item room-state-tag", children: [
          /* @__PURE__ */ t.jsx("span", { className: "st-dot", style: { background: Qb(i.state) } }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.state })
        ] })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "room-meta", children: [
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3 room-meta-item", children: [
          "SEATS ",
          i.seats,
          "/",
          i.cap
        ] }),
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3 room-meta-item", children: [
          "BANK ",
          i.bank
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400 room-meta-item", children: i.boardVariant.toUpperCase() }),
        i.addOns.length > 0 && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3 room-meta-item", children: i.addOns.join(" · ") }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g-muted room-meta-item", children: i.note })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "room-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", "data-join": d ? i.code : void 0, "data-join-id": d ? void 0 : i.roomId, disabled: o, onClick: () => u(i), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: o ? "FULL" : "JOIN" }) }),
      d && /* @__PURE__ */ t.jsx("button", { className: "btn-dark", "data-copy": i.code, title: "Copy code", onClick: T, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: m }) })
    ] })
  ] });
}
function Kb({ rooms: i, loading: u, query: o, onJoin: d, onEmptyAction: m }) {
  return u ? /* @__PURE__ */ t.jsx("div", { className: "rooms-empty t-body", children: "CHECKING PUBLIC TABLES…" }) : i.length ? i.map((g) => /* @__PURE__ */ t.jsx(Zb, { room: g, onJoin: d }, g.roomId || g.code)) : /* @__PURE__ */ t.jsxs("div", { className: "rooms-empty t-body", children: [
    o ? `NO TABLES MATCH "${o.toUpperCase()}".` : "NO PUBLIC TABLES RIGHT NOW. HOST ONE OR ENTER A CODE.",
    /* @__PURE__ */ t.jsxs("div", { className: "rooms-empty-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-rooms-empty-action": "create", onClick: () => m("create"), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "HOST A TABLE" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-rooms-empty-action": "join", onClick: () => m("join"), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "ENTER A CODE" }) })
    ] })
  ] });
}
function Pf(i) {
  return i === "rulesProfile" ? "Starting Preset" : i.replace(/([A-Z])/g, " $1").replace(/^./, (u) => u.toUpperCase());
}
function Jb({ row: i, disabled: u, model: o }) {
  const d = u ? !0 : void 0;
  if (i.kind === "toggle") {
    const m = Pf(i.id);
    return /* @__PURE__ */ t.jsx("button", { className: i.value ? "tog is-on" : "tog", "data-setting": i.id, "aria-label": m, "aria-pressed": i.value, title: m, disabled: u, "aria-disabled": d, onClick: () => o.onToggle(i.id) });
  }
  if (i.kind === "stepper")
    return /* @__PURE__ */ t.jsxs("div", { className: "stepper", children: [
      /* @__PURE__ */ t.jsx("button", { className: "stepper-btn", "data-step": i.id, "data-dir": "-1", disabled: u, "aria-disabled": d, onClick: () => o.onStep(i.id, -1), children: "−" }),
      /* @__PURE__ */ t.jsx("div", { className: "stepper-val", children: i.value }),
      /* @__PURE__ */ t.jsx("button", { className: "stepper-btn", "data-step": i.id, "data-dir": "1", disabled: u, "aria-disabled": d, onClick: () => o.onStep(i.id, 1), children: "+" })
    ] });
  if (i.kind === "brain") {
    const { exhausted: m } = i;
    return /* @__PURE__ */ t.jsxs("span", { className: "setting-control-stack", children: [
      /* @__PURE__ */ t.jsxs("select", { className: m ? "setting-select is-error" : "setting-select", "data-setting": "botBrain", "aria-describedby": "bot-brain-help", value: i.value, disabled: u, "aria-disabled": d, onChange: (g) => o.onSelect(i.id, g.currentTarget.value), children: [
        /* @__PURE__ */ t.jsx("option", { value: "ai", disabled: m, children: m ? "AI COMPUTER · CREDITS EXHAUSTED" : "AI COMPUTER" }),
        /* @__PURE__ */ t.jsx("option", { value: "no-ai", children: "NO-AI COMPUTER" })
      ] }),
      /* @__PURE__ */ t.jsx("span", { id: "bot-brain-help", className: "sr-only", children: m ? "AI COMPUTER is unavailable. Select NO-AI COMPUTER to use the offline house brain." : "AI COMPUTER uses the provider and falls back automatically when unavailable." }),
      m && /* @__PURE__ */ t.jsx("span", { className: "setting-status setting-status-error", "data-bot-provider-copy": "", children: "AI CREDITS EXHAUSTED" })
    ] });
  }
  return /* @__PURE__ */ t.jsx("select", { className: "setting-select", "data-setting": i.id, "aria-label": Pf(i.id), value: i.value, disabled: u, "aria-disabled": d, onChange: (m) => o.onSelect(i.id, m.currentTarget.value), children: i.options.map(([m, g]) => /* @__PURE__ */ t.jsx("option", { value: m, children: g }, m)) });
}
function Fb({ rows: i, locked: u, model: o }) {
  return i.map((d) => /* @__PURE__ */ t.jsxs("div", { className: d.numeric ? "setting-row-num" : "setting-row", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "setting-label", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: d.label }),
      /* @__PURE__ */ t.jsx("span", { className: "setting-desc", children: d.description })
    ] }),
    /* @__PURE__ */ t.jsx(Jb, { row: d, disabled: u, model: o })
  ] }, d.id));
}
function $b(i) {
  const u = i.setupLocked || i.hostLocked;
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    u && /* @__PURE__ */ t.jsxs("div", { className: "settings-rule lobby-lock-note", children: [
      /* @__PURE__ */ t.jsx("strong", { style: { color: "var(--gold-300)" }, children: i.setupLocked ? "FINISH SETUP TO CONTINUE" : "HOST CONTROLS THIS TABLE" }),
      /* @__PURE__ */ t.jsx("br", {}),
      i.setupLocked ? 'Your active design is ready. Press "Enter Parlor" on the left to seat the table, or change it there for this table only.' : "The room host owns settings and starts the round. You can review the rules while you wait."
    ] }),
    i.sections.map((o) => /* @__PURE__ */ t.jsxs("div", { className: "lobby-section", children: [
      /* @__PURE__ */ t.jsx("div", { className: "lobby-section-head", children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: o.title }) }),
      /* @__PURE__ */ t.jsx(Fb, { rows: o.rows, locked: u, model: i })
    ] }, o.title))
  ] });
}
const Wb = /^#[0-9a-f]{6}$/i;
function Ge({ grid: i, size: u }) {
  const o = i[0]?.length ?? 0;
  return !o || !i.length ? null : /* @__PURE__ */ t.jsx("svg", { width: o * u, height: i.length * u, viewBox: `0 0 ${o} ${i.length}`, shapeRendering: "crispEdges", "aria-hidden": "true", children: i.flatMap((d, m) => d.map((g, S) => typeof g == "number" && g || typeof g == "string" && Wb.test(g) ? /* @__PURE__ */ t.jsx("rect", { x: S, y: m, width: "1", height: "1", fill: String(g) }, `${S}:${m}`) : null)) });
}
function Ib({ choices: i, onSelect: u }) {
  return i.length === 0 ? /* @__PURE__ */ t.jsx("p", { className: "setup-empty-custom", children: "No custom designs yet. Create one from the home screen, then pick it here." }) : i.map((o) => /* @__PURE__ */ t.jsxs("button", { type: "button", className: `setup-option${o.custom ? " setup-option-profile" : ""}${o.active ? " is-active" : ""}${o.taken ? " is-taken" : ""}`, "data-app": o.id, disabled: o.taken, "aria-disabled": o.taken ? !0 : void 0, title: o.taken ? "This icon is taken at the table" : void 0, onClick: () => u(o.id), children: [
    /* @__PURE__ */ t.jsx("div", { className: "setup-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...o.avatar }) }),
    /* @__PURE__ */ t.jsxs("div", { children: [
      /* @__PURE__ */ t.jsx("div", { className: "t-label f13", style: { color: o.color }, children: o.name }),
      /* @__PURE__ */ t.jsx("div", { className: "t-micro ink-3 setup-state", children: o.status })
    ] })
  ] }, o.id));
}
const Pb = {
  host: "HOST",
  computer: "COMPUTER",
  ready: "READY",
  waiting: "NOT READY"
};
function em({ rows: i, size: u, fill: o }) {
  const d = Math.max(...i.map((m) => m.length));
  return /* @__PURE__ */ t.jsx("svg", { width: d * u, height: i.length * u, viewBox: `0 0 ${d} ${i.length}`, shapeRendering: "crispEdges", "aria-hidden": "true", children: i.map((m, g) => Array.from(m, (S, T) => S === "1" ? /* @__PURE__ */ t.jsx("rect", { x: T, y: g, width: "1", height: "1", fill: o }, `${g}:${T}`) : null)) });
}
const eg = Te.memo(function({ seat: u, marks: o, remaining: d, time: m, urgent: g }) {
  const S = u.online ? { background: "#35a653", boxShadow: "0 0 5px rgb(53 166 83 / 60%)" } : { background: "#3a382a", boxShadow: "none" };
  return /* @__PURE__ */ t.jsxs(
    "button",
    {
      className: `player-row player-row-action${u.active ? " is-active" : ""}${u.spectating ? " is-spectating" : ""}${u.eliminated ? " is-eliminated" : ""}`,
      type: "button",
      "data-player-id": u.id,
      "aria-label": `Open player card for ${u.name}${u.spectating ? ", spectating" : u.eliminated ? ", bankrupt" : ""}`,
      children: [
        u.active && /* @__PURE__ */ t.jsx("span", { className: "player-row-arrow", children: /* @__PURE__ */ t.jsx(em, { rows: o.arrow, size: 3, fill: o.fill }) }),
        /* @__PURE__ */ t.jsx("div", { className: `player-row-avatar${u.spectating ? " player-row-avatar-spectating" : ""}`, children: /* @__PURE__ */ t.jsx(Ge, { ...u.avatar }) }),
        /* @__PURE__ */ t.jsxs("div", { className: "player-row-main", children: [
          /* @__PURE__ */ t.jsxs("div", { className: "player-row-nameline", children: [
            u.active && /* @__PURE__ */ t.jsx(em, { rows: o.crown, size: 2, fill: o.fill }),
            /* @__PURE__ */ t.jsx("span", { className: "t-label player-row-name", style: { color: u.nameColor }, children: u.name }),
            u.role && /* @__PURE__ */ t.jsx("span", { className: `player-row-tag player-row-tag-${u.role} t-micro`, children: Pb[u.role] }),
            u.timer && d !== null && /* @__PURE__ */ t.jsx(
              "span",
              {
                className: "player-row-timer",
                "data-timer-player": u.timer.playerId,
                "data-urgent": String(g),
                role: "timer",
                title: `${u.name} is inactive and will be removed when this reaches 0:00`,
                "aria-label": `${u.name} inactive, ${m} left`,
                children: m
              }
            )
          ] }),
          u.spectating && /* @__PURE__ */ t.jsx("span", { className: "t-micro player-row-spectating-label", children: "SPECTATING" }),
          /* @__PURE__ */ t.jsx("div", { className: "t-label player-row-cash numeric", children: "$" + u.cash })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { className: "player-row-right", children: [
          u.eliminated ? /* @__PURE__ */ t.jsx("span", { className: "player-row-dot player-row-dot-spectating" }) : /* @__PURE__ */ t.jsx("span", { className: "player-row-dot", style: S }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u.status })
        ] })
      ]
    }
  );
});
function ag({ players: i, addSeat: u, marks: o, now: d, formatTime: m, urgentMs: g }) {
  const [, S] = Te.useReducer((v) => v + 1, 0), T = d(), O = i.some(({ timer: v }) => v !== null && v.deadline > T);
  return Te.useEffect(() => {
    if (!O) return;
    const v = window.setInterval(S, 1e3);
    return () => window.clearInterval(v);
  }, [O]), /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    i.map((v) => {
      const z = v.timer ? Math.max(0, v.timer.deadline - T) : null;
      return /* @__PURE__ */ t.jsx(
        eg,
        {
          seat: v,
          marks: o,
          remaining: z,
          time: z === null ? "" : m(z),
          urgent: z !== null && z <= g
        },
        v.id
      );
    }),
    u && /* @__PURE__ */ t.jsxs("button", { className: "player-add-row", type: "button", "data-add-computer": "", children: [
      /* @__PURE__ */ t.jsx("span", { className: "player-row-avatar", "aria-hidden": "true", children: "+" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "Add computer player" })
    ] })
  ] });
}
function am({ entry: i, active: u }) {
  const o = i.id === u;
  return /* @__PURE__ */ t.jsxs(
    "button",
    {
      className: "rules-index-link" + (o ? " is-active" : ""),
      type: "button",
      "data-rules-section": i.id,
      "aria-current": o ? "page" : void 0,
      children: [
        /* @__PURE__ */ t.jsx("span", { className: "rules-index-number", children: i.number }),
        /* @__PURE__ */ t.jsx("span", { children: i.label })
      ]
    }
  );
}
function lm({ turn: i, direction: u }) {
  return /* @__PURE__ */ t.jsxs("button", { className: "btn-dark rules-page-turn", type: "button", "data-rules-section": i.id, disabled: i.disabled, children: [
    /* @__PURE__ */ t.jsx("span", { "aria-hidden": "true", children: u === "previous" ? "‹" : "›" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: i.label })
  ] });
}
function lg() {
  return /* @__PURE__ */ t.jsx("article", { className: "rules-book-page", children: /* @__PURE__ */ t.jsx("div", { className: "rules-book-page-scroll", children: /* @__PURE__ */ t.jsxs("div", { className: "rules-empty", children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "NO MATCH IN THIS MANUAL" }),
    /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: "Try another phrase." })
  ] }) }) });
}
function tg({ core: i, more: u, indexExpanded: o, chapter: d, previous: m, next: g }) {
  const S = d?.id, T = i.length + u.length, O = u.some((v) => v.id === S);
  return /* @__PURE__ */ t.jsxs("div", { className: "rules-shell", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "rules-intro panel noise", children: [
      /* @__PURE__ */ t.jsx("div", { className: "rules-intro-icon", children: /* @__PURE__ */ t.jsx("img", { src: "/assets/rules-book.svg", alt: "", width: "36", height: "36" }) }),
      /* @__PURE__ */ t.jsxs("div", { className: "rules-intro-copy", children: [
        /* @__PURE__ */ t.jsx("h1", { className: "t-section g100", id: "rules-page-title", children: "How to play Poorup" }),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: "Plain rules, one short chapter at a time." })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "rules-toolbar", children: /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3", children: [
        T,
        " CHAPTERS"
      ] }) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "rules-book-spread", children: [
      /* @__PURE__ */ t.jsxs("aside", { className: "rules-index panel noise" + (o ? " is-index-open" : ""), "aria-label": "Rules sections", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "rules-index-head", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "CONTENTS" }),
          /* @__PURE__ */ t.jsxs(
            "button",
            {
              className: "btn-dark rules-chapters-toggle",
              type: "button",
              "data-rules-chapters-toggle": "",
              "aria-controls": "rules-index-nav",
              "aria-expanded": o,
              children: [
                /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: o ? "CLOSE CHAPTERS" : "CHAPTERS" }),
                /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: T })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ t.jsxs("nav", { className: "rules-index-nav", id: "rules-index-nav", "aria-label": "Rules chapters", children: [
          i.map((v) => /* @__PURE__ */ t.jsx(am, { entry: v, active: S }, v.id)),
          /* @__PURE__ */ t.jsxs("details", { className: "rules-more", open: O, children: [
            /* @__PURE__ */ t.jsxs("summary", { className: "t-label f11", children: [
              "MORE SYSTEMS · ",
              u.length
            ] }),
            u.map((v) => /* @__PURE__ */ t.jsx(am, { entry: v, active: S }, v.id))
          ] })
        ] })
      ] }),
      d ? /* @__PURE__ */ t.jsxs("article", { className: "rules-book-page noise", "aria-labelledby": "rules-book-page-heading", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "rules-book-page-scroll thin-scroll", id: "rules-book-page-scroll", children: [
          /* @__PURE__ */ t.jsx("span", { id: "rules-" + d.id }),
          /* @__PURE__ */ t.jsx("div", { className: "rules-article-head", children: /* @__PURE__ */ t.jsxs("div", { children: [
            /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "rules-book-page-heading", tabIndex: -1, children: d.title }),
            /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 rules-article-summary", children: d.summary })
          ] }) }),
          d.boardNote && /* @__PURE__ */ t.jsxs("div", { className: "rules-inline-note", children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "ACTIVE BOARD" }),
            /* @__PURE__ */ t.jsx("span", { className: "t-body ink-2", children: d.boardNote })
          ] }),
          /* @__PURE__ */ t.jsx("div", { className: "rules-article-body", dangerouslySetInnerHTML: { __html: d.officialRulesHtml } })
        ] }),
        /* @__PURE__ */ t.jsxs("footer", { className: "rules-book-page-footer", children: [
          /* @__PURE__ */ t.jsx(lm, { turn: m, direction: "previous" }),
          /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3", children: [
            d.number,
            " / ",
            String(T).padStart(2, "0")
          ] }),
          /* @__PURE__ */ t.jsx(lm, { turn: g, direction: "next" })
        ] })
      ] }) : /* @__PURE__ */ t.jsx(lg, {})
    ] })
  ] }, String(S) + ":" + o);
}
function ng({ metric: i }) {
  return /* @__PURE__ */ t.jsx("div", { className: "ranking-metric-navigation", children: /* @__PURE__ */ t.jsxs("label", { className: "ranking-metric-picker", children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "RANKING METRIC" }),
    /* @__PURE__ */ t.jsx("select", { className: "field", "data-ranking-metric": "", defaultValue: i.id, children: i.choices.map(({ id: u, label: o }) => /* @__PURE__ */ t.jsx("option", { value: u, children: o }, u)) })
  ] }) });
}
function ig({ lookup: i }) {
  switch (i.kind) {
    case "loading":
      return /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", "data-ranking-search-status": "", "aria-live": "polite", children: "SEARCHING…" });
    case "error":
      return /* @__PURE__ */ t.jsx("span", { className: "t-micro red", "data-ranking-search-status": "", role: "alert", children: i.message });
    case "results":
      return i.players.map(({ id: u, username: o, displayName: d }) => /* @__PURE__ */ t.jsxs("button", { className: "ranking-search-result", type: "button", "data-ranking-player": u, children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: d }),
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3", children: [
          "@",
          o
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g300", children: "VIEW" })
      ] }, u));
    case "empty":
      return /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "NO EXACT USERNAME MATCH." });
    case "idle":
      return null;
  }
}
function sg({ search: i }) {
  return /* @__PURE__ */ t.jsxs("section", { className: "rankings-search-band panel noise is-search-collapsible" + (i.expanded ? " is-search-open" : ""), children: [
    /* @__PURE__ */ t.jsxs(
      "button",
      {
        className: "btn-dark rankings-search-toggle",
        type: "button",
        "data-ranking-search-toggle": "",
        "aria-controls": "rankings-page-search-form",
        "aria-expanded": i.expanded,
        children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "FIND A PLAYER" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.expanded ? "CLOSE" : "OPEN" })
        ]
      }
    ),
    /* @__PURE__ */ t.jsxs("form", { className: "rankings-search", id: "rankings-page-search-form", "data-ranking-search-form": "", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "rankings-search-field", children: [
        /* @__PURE__ */ t.jsx("label", { className: "rankings-search-label", htmlFor: "rankings-page-search", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "FIND A PLAYER" }) }),
        /* @__PURE__ */ t.jsxs("div", { className: "rankings-search-controls", children: [
          /* @__PURE__ */ t.jsx(
            "input",
            {
              className: "field",
              id: "rankings-page-search",
              name: "ranking-username",
              "data-ranking-search-input": "",
              autoComplete: "off",
              maxLength: 16,
              pattern: "[A-Za-z0-9_]{3,16}",
              placeholder: "EXACT USERNAME…",
              defaultValue: i.query,
              "aria-describedby": "rankings-page-search-help"
            }
          ),
          /* @__PURE__ */ t.jsx("button", { className: "btn-dark rankings-search-submit", type: "submit", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "FIND" }) })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", id: "rankings-page-search-help", children: "Exact username lookup · public identity only" })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "rankings-search-results", children: /* @__PURE__ */ t.jsx(ig, { lookup: i.lookup }) })
    ] })
  ] });
}
function tm({ message: i }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "social-empty ranking-error", role: "alert", children: [
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: i }),
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-ranking-retry": "", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "TRY AGAIN" }) })
  ] });
}
const cg = { "01": " is-first-place", "02": " is-second-place", "03": " is-third-place" };
function ug({ ledger: i, valueTone: u }) {
  switch (i.kind) {
    case "loading":
      return /* @__PURE__ */ t.jsxs("div", { className: "social-empty ranking-loading", role: "status", "aria-live": "polite", children: [
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: "SYNCING VERIFIED RECORDS…" }),
        /* @__PURE__ */ t.jsx("div", { className: "ranking-loading-rows", "aria-hidden": "true", children: [0, 1, 2, 3].map((o) => /* @__PURE__ */ t.jsxs("span", { className: "ranking-loading-row", children: [
          /* @__PURE__ */ t.jsx("span", {}),
          /* @__PURE__ */ t.jsx("span", {}),
          /* @__PURE__ */ t.jsx("span", {})
        ] }, o)) })
      ] });
    case "error":
      return /* @__PURE__ */ t.jsx(tm, { message: i.message });
    case "empty":
      return /* @__PURE__ */ t.jsxs("div", { className: "social-empty ranking-empty-state", children: [
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: i.title }),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3", children: i.hint }),
        i.showAll && /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-ranking-scope": "all", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "SHOW ALL-TIME RANKINGS" }) })
      ] });
    case "rows":
      return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        i.refresh && /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", "data-ranking-status": "", "aria-live": "polite", children: "REFRESHING… LAST VERIFIED SNAPSHOT SHOWN." }),
        i.error && /* @__PURE__ */ t.jsx(tm, { message: i.error }),
        i.rows.map((o) => /* @__PURE__ */ t.jsxs("button", { className: "ranking-row" + (cg[o.place] ?? ""), type: "button", "data-ranking-player": o.id, children: [
          /* @__PURE__ */ t.jsx("span", { className: "ranking-place t-label f13", children: o.place }),
          /* @__PURE__ */ t.jsx("span", { className: "ranking-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...o.avatar }) }),
          /* @__PURE__ */ t.jsxs("span", { className: "ranking-player", children: [
            /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: o.displayName }),
            /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: o.byline }),
            /* @__PURE__ */ t.jsx("span", { className: "t-micro ranking-trend ranking-trend-" + o.trend.direction, "aria-label": o.trend.label, children: o.trend.text })
          ] }),
          /* @__PURE__ */ t.jsx("strong", { className: "ranking-value t-label f16 " + u, children: o.value })
        ] }, o.id + ":" + o.place))
      ] });
  }
}
function rg({ page: i }) {
  return i.count <= 1 ? null : /* @__PURE__ */ t.jsxs("nav", { className: "ranking-pagination", "aria-label": "Leaderboard pages", children: [
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-ranking-page": "-1", "aria-label": "Previous leaderboard page", disabled: i.number === 1, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "PREVIOUS" }) }),
    /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3", "aria-live": "polite", children: [
      "PAGE ",
      i.number,
      " OF ",
      i.count
    ] }),
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-ranking-page": "1", "aria-label": "Next leaderboard page", disabled: i.number >= i.count, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "NEXT" }) })
  ] });
}
function dg({ revision: i, self: u, syncLabel: o, scope: d, metric: m, valueTone: g, page: S, search: T, ledger: O }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "rankings-page-shell is-page", children: [
    /* @__PURE__ */ t.jsxs("section", { className: "rankings-hero panel noise", children: [
      /* @__PURE__ */ t.jsx("div", { className: "rankings-hero-mark", children: /* @__PURE__ */ t.jsx("img", { src: "/assets/rankings-podium.svg", alt: "", width: "32", height: "32" }) }),
      /* @__PURE__ */ t.jsxs("div", { className: "rankings-hero-copy", children: [
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "rankings-page-title", children: "Global Rankings" }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "PARLOR RECORDS · VERIFIED" }),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "rankings-page-description", children: "One clear ledger for the people who keep finishing the table." })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "rankings-hero-stats", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "rankings-hero-stat", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "YOUR RANK" }),
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 " + u.tone, children: u.rank }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u.stat })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { className: "rankings-hero-stat", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "DATA" }),
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g300", children: o }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "SERVER SNAPSHOT" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx(sg, { search: T }),
    /* @__PURE__ */ t.jsx("div", { className: "rankings-main-grid", "data-ranking-layout": "", children: /* @__PURE__ */ t.jsxs("section", { className: "rankings-stage panel noise", "data-ranking-stage": "", tabIndex: 0, "aria-labelledby": "rankings-page-ledger-title", children: [
      /* @__PURE__ */ t.jsx("div", { className: "rankings-stage-head", children: /* @__PURE__ */ t.jsxs("div", { className: "rankings-stage-copy", children: [
        /* @__PURE__ */ t.jsxs("h3", { className: "t-section g100", id: "rankings-page-ledger-title", children: [
          m.label,
          " standings"
        ] }),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "rankings-page-metric-description", "aria-live": "polite", children: m.description })
      ] }) }),
      /* @__PURE__ */ t.jsxs("div", { className: "rankings-stage-toolbar", children: [
        /* @__PURE__ */ t.jsx(ng, { metric: m }),
        /* @__PURE__ */ t.jsx("div", { className: "ranking-scopes", role: "toolbar", "aria-label": "Time filter", children: d.choices.map(({ id: v, label: z }) => /* @__PURE__ */ t.jsx(
          "button",
          {
            className: "ranking-scope" + (d.id === v ? " is-active" : ""),
            type: "button",
            "data-ranking-scope": v,
            "aria-pressed": d.id === v,
            children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: z })
          },
          v
        )) }),
        /* @__PURE__ */ t.jsxs("span", { className: "ranking-stage-count", "aria-live": "polite", children: [
          S.total,
          " ",
          S.total === 1 ? "PLAYER" : "PLAYERS"
        ] })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "ranking-list thin-scroll", role: "region", "aria-busy": O.kind === "loading" || O.kind === "rows" && O.refresh, "aria-label": d.label + " " + m.label + " leaderboard", children: /* @__PURE__ */ t.jsx(ug, { ledger: O, valueTone: g }) }),
      /* @__PURE__ */ t.jsx(rg, { page: S })
    ] }) })
  ] }, i);
}
function og({ face: i, name: u, handle: o, stateLabel: d, isAccount: m, action: g, stats: S }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "profile-hero-main", children: [
      /* @__PURE__ */ t.jsx("div", { className: "profile-hero-avatar", id: "profile-hero-avatar", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx(Ge, { ...i }) }),
      /* @__PURE__ */ t.jsxs("div", { className: "profile-hero-copy", children: [
        /* @__PURE__ */ t.jsx("div", { className: "t-micro g400", children: "PLAYER IDENTITY" }),
        /* @__PURE__ */ t.jsx("div", { className: "profile-hero-name", id: "profile-hero-name", tabIndex: -1, role: "heading", "aria-level": 1, children: u }),
        /* @__PURE__ */ t.jsx("div", { className: "profile-hero-handle t-body ink-2", id: "profile-hero-handle", children: o }),
        /* @__PURE__ */ t.jsx("div", { className: "profile-hero-state t-micro" + (m ? " is-account" : ""), id: "profile-hero-state", children: d })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark profile-hero-account", id: "profile-hero-account-btn", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: g }) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "profile-stat-rail", "aria-label": "Player statistics", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "profile-stat", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "GAMES" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 g100", id: "profile-stat-games", children: S.games })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "profile-stat", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "WINS" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 green", id: "profile-stat-wins", children: S.wins })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "profile-stat", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "WIN RATE" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 g300", id: "profile-stat-rate", children: S.rate })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "profile-stat", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "BANKRUPTCIES" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 g-muted", id: "profile-stat-bankruptcies", children: S.bankruptcies })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "profile-stat profile-stat-joined", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "JOINED" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g-muted", id: "profile-stat-joined", children: S.joined })
      ] })
    ] })
  ] });
}
function nm({ count: i }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "section-title", children: [
    /* @__PURE__ */ t.jsx("span", { "data-sprite": "diamond", "data-size": "3" }),
    /* @__PURE__ */ t.jsx("h2", { className: "t-section g300", children: "Completed rounds" }),
    i && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", role: "status", "aria-live": "polite", children: i })
  ] });
}
function im({ id: i, label: u, pressed: o }) {
  return /* @__PURE__ */ t.jsx("button", { type: "button", className: "profile-history-filter" + (o ? " is-active" : ""), "aria-pressed": o, "data-profile-history-filter": i, children: u });
}
function fg({ results: i, boards: u, selectedBoard: o, houseRules: d, bulk: m }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "profile-history-toolbar", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "profile-history-filters", role: "group", "aria-label": "Filter completed rounds", children: [
      i.map((g) => /* @__PURE__ */ t.jsx(im, { ...g }, g.id)),
      u.length > 1 && /* @__PURE__ */ t.jsxs("label", { className: "profile-history-select", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "BOARD" }),
        /* @__PURE__ */ t.jsxs("select", { "data-profile-history-filter": "board", defaultValue: o === "all" ? void 0 : o, children: [
          /* @__PURE__ */ t.jsx("option", { value: "all", children: "ALL BOARDS" }),
          u.map((g) => /* @__PURE__ */ t.jsx("option", { value: g, children: g.toUpperCase() }, g))
        ] })
      ] }),
      d && /* @__PURE__ */ t.jsx(im, { ...d })
    ] }),
    m && /* @__PURE__ */ t.jsxs("div", { className: "profile-history-bulk", children: [
      /* @__PURE__ */ t.jsx("button", { type: "button", className: "profile-history-filter", "data-profile-history-bulk": "expand", children: "EXPAND ALL" }),
      /* @__PURE__ */ t.jsx("button", { type: "button", className: "profile-history-filter", "data-profile-history-bulk": "collapse", children: "COLLAPSE ALL" })
    ] })
  ] });
}
function mg(i) {
  switch (i.kind) {
    case "computer":
      return i.matches.length ? i.matches.map(({ date: u, result: o, tone: d, description: m }, g) => /* @__PURE__ */ t.jsxs("div", { className: "player-profile-match", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f11 " + d, children: o }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: m })
      ] }, i.revision + ":" + g)) : /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3 social-empty", children: "NO MATCHES YET." }, i.revision);
    case "empty":
      return /* @__PURE__ */ t.jsxs("section", { className: "panel noise pad-16 profile-empty-panel", children: [
        /* @__PURE__ */ t.jsx(nm, {}),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: i.message }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "Only completed server rounds appear here. Guest play remains available without an account." })
      ] }, i.revision);
    case "account":
      return /* @__PURE__ */ t.jsxs("section", { className: "panel noise pad-16", children: [
        /* @__PURE__ */ t.jsx(nm, { count: i.count }),
        /* @__PURE__ */ t.jsxs("div", { className: "profile-history-strip", role: "group", "aria-label": "Round history summary", children: [
          i.summary.cells.map(([u, o, d]) => /* @__PURE__ */ t.jsxs("div", { className: "profile-history-strip-cell", children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u }),
            /* @__PURE__ */ t.jsx("strong", { className: "t-label f14 " + d, children: o })
          ] }, u)),
          i.summary.showTrend && /* @__PURE__ */ t.jsx("div", { className: "profile-history-trend", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "ENDING CASH TREND" }) })
        ] }),
        /* @__PURE__ */ t.jsx(fg, { ...i.toolbar }),
        i.showRows ? /* @__PURE__ */ t.jsx("div", { className: "profile-history-list" }) : /* @__PURE__ */ t.jsxs("div", { className: "profile-history-empty", role: "status", children: [
          /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: "NO ROUNDS MATCH THESE FILTERS." }),
          /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark", "data-profile-history-filter": "clear", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "CLEAR FILTERS" }) })
        ] }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 profile-history-note", children: i.note })
      ] }, i.revision);
  }
}
const sm = [
  { id: "results", label: "RESULTS" },
  { id: "economy", label: "ECONOMY" },
  { id: "deals-events", label: "DEALS & EVENTS" }
];
function cm({ records: i }) {
  return /* @__PURE__ */ t.jsx("dl", { className: "profile-stat-list", children: i.map(([u, o]) => /* @__PURE__ */ t.jsxs("div", { className: "profile-stat-record", children: [
    /* @__PURE__ */ t.jsx("dt", { className: "t-micro ink-3", children: u }),
    /* @__PURE__ */ t.jsx("dd", { className: "t-label f14 g100", children: o })
  ] }, u)) });
}
function hg({ headline: i, recent: u, emptyResults: o, records: d, economy: m, activity: g }) {
  const S = {
    results: /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      u.length ? /* @__PURE__ */ t.jsx("ol", { className: "profile-recent-results", "aria-label": "Recent completed match outcomes", children: u.map(({ date: T, outcome: O, tone: v }, z) => /* @__PURE__ */ t.jsxs("li", { className: "profile-result-row", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: T }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 " + v, children: O })
      ] }, z)) }) : /* @__PURE__ */ t.jsx("p", { className: "profile-results-empty t-body ink-2", children: o }),
      /* @__PURE__ */ t.jsx("section", { className: "profile-personal-records", "aria-label": "Personal records", children: d.map(([T, O]) => /* @__PURE__ */ t.jsxs("div", { className: "profile-personal-record", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: T }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: O })
      ] }, T)) })
    ] }),
    economy: /* @__PURE__ */ t.jsx(cm, { records: m }),
    "deals-events": /* @__PURE__ */ t.jsx(cm, { records: g })
  };
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("section", { className: "profile-stats-overview panel noise", "aria-label": "Statistics overview", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "PERFORMANCE" }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", children: "Statistics" })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "profile-stats-headline", children: i.map(([T, O, v]) => /* @__PURE__ */ t.jsxs("div", { className: "profile-stats-kpi", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: T }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f18 " + v, children: O })
      ] }, T)) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "profile-stats-categories", children: [
      /* @__PURE__ */ t.jsx("div", { className: "profile-stat-tabs", role: "tablist", "aria-label": "Statistics categories", children: sm.map(({ id: T, label: O }, v) => /* @__PURE__ */ t.jsx(
        "button",
        {
          className: "profile-stat-tab" + (v === 0 ? " is-active" : ""),
          type: "button",
          role: "tab",
          id: "profile-stat-tab-" + T,
          "aria-selected": v === 0,
          "aria-controls": "profile-stat-panel-" + T,
          tabIndex: v === 0 ? 0 : -1,
          "data-profile-stat-tab": T,
          children: O
        },
        T
      )) }),
      sm.map(({ id: T }, O) => /* @__PURE__ */ t.jsx(
        "section",
        {
          className: "profile-stat-tab-panel",
          role: "tabpanel",
          id: "profile-stat-panel-" + T,
          "aria-labelledby": "profile-stat-tab-" + T,
          tabIndex: 0,
          hidden: O !== 0,
          children: S[T]
        },
        T
      ))
    ] })
  ] });
}
function pg({ title: i, cue: u }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "global-event-ribbon-label", children: "GLOBAL EVENT" }),
    /* @__PURE__ */ t.jsx("strong", { className: "global-event-ribbon-title", id: "global-event-ribbon-title", children: i }),
    /* @__PURE__ */ t.jsx("span", { className: "global-event-ribbon-cue", id: "global-event-ribbon-cue", children: u })
  ] });
}
function Dn({ sprite: i, name: u, size: o, className: d, id: m }) {
  return /* @__PURE__ */ t.jsx("span", { className: d, id: m, "aria-hidden": "true", dangerouslySetInnerHTML: { __html: i(u, o) } });
}
function um({ items: i, compact: u = !1, sprite: o }) {
  return /* @__PURE__ */ t.jsx(t.Fragment, { children: i.map(
    ({ key: d, label: m, value: g, direction: S }) => /* @__PURE__ */ t.jsxs("span", { className: u ? "global-event-compact-chip t-micro" : "global-event-effect t-micro", children: [
      S && /* @__PURE__ */ t.jsx(Dn, { sprite: o, name: S === "up" ? "trendUp" : "trendDown", size: 1, className: "global-event-trend global-event-trend-" + S }),
      (S ? " " : "") + m + (u ? " " : " · ") + g
    ] }, d)
  ) });
}
function bg(i) {
  const u = (o) => o ? " is-hidden" : "";
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "global-event-header", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "global-event-badge-group", children: [
        /* @__PURE__ */ t.jsx(Dn, { className: "global-event-emblem", id: "global-event-emblem", sprite: i.sprite, name: i.categoryIcon, size: 2 }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400 global-event-kicker", id: "global-event-kicker", children: i.kicker })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "global-event-status-group", children: [
        /* @__PURE__ */ t.jsxs("span", { className: "global-event-rounds-badge", id: "global-event-rounds-badge", children: [
          /* @__PURE__ */ t.jsx(Dn, { className: "global-event-timer-icon", id: "global-event-timer-icon", sprite: i.sprite, name: "hourglass", size: 2 }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", id: "global-event-rounds", children: i.rounds })
        ] }),
        " ",
        /* @__PURE__ */ t.jsxs("button", { className: "global-event-toggle", id: "global-event-toggle", type: "button", "aria-expanded": !i.compact, "aria-controls": "global-event-body-wrap", title: i.compact ? "Expand event details" : "Hide event details", children: [
          /* @__PURE__ */ t.jsx("span", { className: "global-event-toggle-label", id: "global-event-toggle-label", children: i.compact ? "SHOW" : "HIDE" }),
          /* @__PURE__ */ t.jsx(Dn, { className: "global-event-toggle-icon", id: "global-event-toggle-icon", sprite: i.sprite, name: i.compact ? "chevronDown" : "chevronUp", size: 2 })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "global-event-body-wrap" + u(i.compact), id: "global-event-body-wrap", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "global-event-main", children: [
        /* @__PURE__ */ t.jsx("h2", { className: "t-section", id: "global-event-title", children: i.title }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-2", id: "global-event-copy", children: i.summary })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "global-event-effects", id: "global-event-effects", children: /* @__PURE__ */ t.jsx(um, { items: i.effects, sprite: i.sprite }) }),
      /* @__PURE__ */ t.jsx("div", { className: "global-event-meta", children: /* @__PURE__ */ t.jsx("div", { className: "global-event-choices", id: "global-event-choices", children: i.voting && i.choices.map((o) => /* @__PURE__ */ t.jsx("button", { className: "global-event-choice", type: "button", "data-global-choice": o.id, disabled: i.locked, title: o.title, children: o.label }, o.id)) }) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "global-event-compact-row" + u(!i.compact), id: "global-event-compact-row", children: [
      /* @__PURE__ */ t.jsx("span", { className: "global-event-compact-title", id: "global-event-compact-title", children: i.compactTitle }),
      " ",
      /* @__PURE__ */ t.jsx("span", { className: "global-event-compact-rounds", id: "global-event-compact-rounds", children: i.rounds }),
      /* @__PURE__ */ t.jsx("div", { className: "global-event-compact-effects", id: "global-event-compact-effects", children: /* @__PURE__ */ t.jsx(um, { items: i.effects.slice(0, 3), sprite: i.sprite, compact: !0 }) }),
      /* @__PURE__ */ t.jsx("button", { className: "global-event-compact-vote" + u(!i.voting), id: "global-event-compact-vote", type: "button", "aria-controls": "global-event-body-wrap", "aria-expanded": !i.compact, children: i.voting && /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsx(Dn, { className: "global-event-vote-icon", sprite: i.sprite, name: "ballot", size: 2 }),
        " VOTE REQUIRED"
      ] }) })
    ] })
  ] });
}
function Ou({ label: i, value: u, attribute: o }) {
  return /* @__PURE__ */ t.jsxs("div", { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i }),
    /* @__PURE__ */ t.jsx("strong", { [o]: "", children: u })
  ] });
}
function gg(i) {
  return i.kind === "feedback" ? /* @__PURE__ */ t.jsx("p", { className: "room-vote-panel panel noise t-body", role: "status", "aria-live": "polite", children: i.text }) : i.kind === "confirm" ? /* @__PURE__ */ t.jsxs("section", { className: "room-vote-panel panel noise", "aria-labelledby": "room-vote-title", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "room-vote-head", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "ROOM VOTE · CONFIRM" }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "room-vote-title", children: "Remove " + i.target + "?" })
      ] }),
      /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark", "data-votekick-action": "cancel", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "CANCEL" }) })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: "If passed, this player leaves this room. Their assets and debts are settled." }),
    /* @__PURE__ */ t.jsx("button", { type: "button", className: "cta-red room-vote-confirm", "data-votekick-action": "start", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "START THE VOTE" }) })
  ] }) : /* @__PURE__ */ t.jsxs("section", { className: "room-vote-panel panel noise", "aria-labelledby": "room-vote-title", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "room-vote-head", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro g400", children: [
          "ROOM VOTE · ",
          /* @__PURE__ */ t.jsx("span", { "data-votekick-label": "", children: i.status })
        ] }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "room-vote-title", children: i.target })
      ] }),
      i.active ? /* @__PURE__ */ t.jsx("span", { className: "room-vote-expiry", "data-votekick-expiry": "", "aria-label": i.seconds + " seconds remaining", children: i.seconds + "s" }) : /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark", "data-votekick-action": "dismiss", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "DISMISS" }) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "room-vote-counts", children: [
      /* @__PURE__ */ t.jsx(Ou, { label: "YES", attribute: "data-votekick-yes", value: i.yes }),
      /* @__PURE__ */ t.jsx(Ou, { label: "NO", attribute: "data-votekick-no", value: i.no }),
      /* @__PURE__ */ t.jsx(Ou, { label: "NEEDED", attribute: "data-votekick-needed", value: i.needed })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "room-vote-progress", "data-votekick-progress": "", role: "progressbar", "aria-label": "Yes votes", "aria-valuemin": 0, "aria-valuemax": i.eligible, "aria-valuenow": i.yes, children: /* @__PURE__ */ t.jsx("span", { style: { width: i.progress + "%" } }) }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 room-vote-consequence", "data-votekick-consequence": "", children: i.result }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", "data-votekick-note": "", tabIndex: -1, children: i.note }),
    i.active && !i.isTarget && /* @__PURE__ */ t.jsxs("div", { className: "room-vote-actions", children: [
      /* @__PURE__ */ t.jsx("button", { type: "button", className: "cta-red", "data-votekick-choice": "yes", disabled: i.disabled, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "VOTE YES" }) }),
      /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark", "data-votekick-choice": "no", disabled: i.disabled, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "VOTE NO" }) })
    ] }),
    /* @__PURE__ */ t.jsx("span", { className: "sr-only", "data-votekick-status": "", role: "status", "aria-live": i.announcement ? "polite" : "off", children: i.announcement })
  ] }, i.voteId);
}
function xg({ id: i, category: u, rarity: o, rarityClass: d, cardClass: m, iconHref: g, title: S, short: T, accessibleName: O, provenance: v }) {
  return /* @__PURE__ */ t.jsxs("button", { className: m, type: "button", "data-achievement-id": i, "aria-haspopup": "dialog", "aria-label": O, children: [
    /* @__PURE__ */ t.jsx("span", { className: "achievement-icon-wrap", children: /* @__PURE__ */ t.jsx("svg", { className: "achievement-icon", viewBox: "0 0 32 32", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: g }) }) }),
    /* @__PURE__ */ t.jsxs("span", { className: "achievement-card-main", children: [
      /* @__PURE__ */ t.jsxs("span", { className: "achievement-card-top", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro achievement-category", children: u }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro achievement-rarity " + d, children: o })
      ] }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 achievement-title", children: S }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3 achievement-short", children: T }),
      v && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: v })
    ] })
  ] });
}
function vg({ cards: i, emptyMessage: u }) {
  return i.length ? i.map((o) => /* @__PURE__ */ t.jsx(xg, { ...o }, o.id)) : /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3 achievements-empty", children: u });
}
function jg({ accent: i, iconClass: u, iconHref: o, category: d, rarity: m, rarityClass: g, title: S, status: T, copy: O, note: v }) {
  const z = { "--achievement-accent": i };
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "achievement-modal-rail", style: z }),
    /* @__PURE__ */ t.jsxs("div", { className: "achievement-detail-body", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "achievement-detail-head", children: [
        /* @__PURE__ */ t.jsx("div", { className: "achievement-detail-icon " + u, children: /* @__PURE__ */ t.jsx("svg", { className: "achievement-icon", viewBox: "0 0 32 32", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: o }) }) }),
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsxs("div", { className: "achievement-detail-kicker", children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: d }),
            /* @__PURE__ */ t.jsx("span", { className: "t-micro " + g, children: m })
          ] }),
          /* @__PURE__ */ t.jsx("h2", { className: "t-section achievement-detail-title", id: "achievement-detail-title", children: S })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "achievement-detail-state t-micro", children: T })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "achievement-detail-copy", children: [
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "achievement-detail-description", children: O }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro achievement-detail-note", children: v })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark achievement-detail-close", id: "achievement-detail-close", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "CLOSE DETAILS" }) })
    ] })
  ] });
}
function yg({ clock: i }) {
  const u = Te.useSyncExternalStore(i.subscribe, i.read);
  return /* @__PURE__ */ t.jsxs("div", { className: "auction-timer-wrap", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "auction-timer-top", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "TIME LEFT" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", id: "auction-timer", children: u == null ? "SYNCING" : (u / 1e3).toFixed(1) + "s" })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "auction-bar-track", children: /* @__PURE__ */ t.jsx("div", { id: "auction-bar", className: "auction-bar-fill" + (u != null && u <= 2e3 ? " is-low" : ""), style: u == null ? void 0 : { transform: "scaleX(" + Math.min(1, u / i.durationMs) + ")" } }) })
  ] });
}
function Ng(i) {
  const u = Te.useRef(null), { paintDeedIcon: o } = i;
  return Te.useLayoutEffect(() => {
    u.current && o(u.current);
  }, [o]), /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "auction-rail", style: { background: i.accent } }),
    /* @__PURE__ */ t.jsxs("div", { className: "auction-body", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "auction-head", children: [
        /* @__PURE__ */ t.jsx("div", { className: "auction-icon", ref: u }),
        /* @__PURE__ */ t.jsxs("div", { className: "pop-headtext", children: [
          /* @__PURE__ */ t.jsx("div", { className: "t-micro g400", children: "AUCTION · " + i.kind }),
          /* @__PURE__ */ t.jsx("h3", { className: "t-section auction-title", id: "auction-card-title", children: i.name })
        ] }),
        /* @__PURE__ */ t.jsx("button", { className: "btn-dark auction-close", type: "button", id: "auction-close", onClick: i.onClose, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "CLOSE" }) })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "auction-bid-box", children: [
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("div", { className: "t-micro ink-3", children: "HIGH BID" }),
          /* @__PURE__ */ t.jsx("div", { className: "auction-bid-val", id: "auction-bid", children: i.bid })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { className: "auction-leader", children: [
          /* @__PURE__ */ t.jsx("div", { className: "t-micro ink-3", children: "LEADER" }),
          /* @__PURE__ */ t.jsx("div", { className: "t-label auction-leader-name", id: "auction-leader", style: { color: i.leader ? i.leader.color : "var(--text-muted)" }, children: i.leader?.name ?? "NO BIDS YET" })
        ] })
      ] }),
      /* @__PURE__ */ t.jsx(yg, { clock: i.clock }),
      /* @__PURE__ */ t.jsx("div", { className: "auction-bids", children: i.raises.map(
        (d) => /* @__PURE__ */ t.jsxs("button", { className: "btn-dark auction-bid-btn", "data-bid": d.step, "aria-disabled": d.disabled, title: d.title || void 0, onClick: (m) => i.onRaise(d.step, m.currentTarget), children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "BID $" + d.amount }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro", children: "+" + d.step + " RAISE" })
        ] }, d.step)
      ) }),
      /* @__PURE__ */ t.jsx("div", { className: "auction-players", id: "auction-players", children: i.people.map(
        (d) => /* @__PURE__ */ t.jsxs("div", { className: "auction-player" + (d.leading ? " is-leading" : ""), children: [
          /* @__PURE__ */ t.jsx("span", { className: "auction-player-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...d.avatar }) }),
          /* @__PURE__ */ t.jsx("span", { className: "t-label auction-player-name", style: { color: d.color }, children: d.name }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro auction-player-status " + d.tone, children: d.status })
        ] }, d.id)
      ) }),
      /* @__PURE__ */ t.jsx("p", { className: "sr-only", id: "auction-status", "aria-live": "polite", "aria-atomic": "true", children: i.announcement }),
      /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 auction-foot", children: "EACH BID RESETS THE 5s CLOCK · LAST BIDDER WINS" })
    ] })
  ] });
}
const Sg = "Declaring ends your round now. Your cash and properties pass to the creditor or the bank, your items are sold, and open trades and contracts are cancelled. This cannot be undone.";
function Eg({ model: i }) {
  const u = /* @__PURE__ */ t.jsx("button", { className: "cta-red bank-btn", id: "bank-declare-confirm", onClick: i.onConfirm, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "Confirm Bankruptcy" }) }), o = /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "bank-declare-cancel", onClick: i.onCancel, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Keep Playing" }) });
  return /* @__PURE__ */ t.jsxs("div", { className: "bank-actions", "data-armed": "1", children: [
    u,
    o
  ] });
}
function Tg(i) {
  const { amount: u, creditor: o, reason: d, shortfall: m } = i;
  return /* @__PURE__ */ t.jsxs("div", { className: "bank-body", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "bank-head", children: [
      /* @__PURE__ */ t.jsx("span", { className: "bank-icon", children: "!" }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("div", { className: "t-micro red", children: m ? "CAN'T COVER IT" : "PAYMENT DUE" }),
        /* @__PURE__ */ t.jsxs("h3", { className: "t-section bank-title", id: "bankruptcy-card-title", children: [
          "$",
          /* @__PURE__ */ t.jsx("span", { className: "numeric", children: u }),
          " due"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-dismiss", id: "bank-dismiss", type: "button", "aria-label": "CLOSE: return to the table", onClick: i.onClose, children: "CLOSE" }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 bank-copy", children: i.confirming ? Sg : m ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      `${d}. You’re $`,
      /* @__PURE__ */ t.jsx("span", { className: "numeric", children: m }),
      ` short. Review your holdings, trades, and financing before deciding whether to leave the table. Creditor: ${o}.`
    ] }) : `${d}. Your cash covers this payment. Creditor: ${o}.` }),
    i.confirming ? /* @__PURE__ */ t.jsx(Eg, { model: i }) : /* @__PURE__ */ t.jsxs("div", { className: "bank-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "bank-liquidate", type: "button", onClick: i.onHoldings, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Holdings" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "bank-trade", type: "button", onClick: i.onTrade, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Trade" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "bank-financing", type: "button", onClick: i.onFinancing, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Financing" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red bank-btn", id: "bank-declare", type: "button", onClick: i.onArm, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Declare Bankruptcy" }) })
    ] })
  ] });
}
function Ag({ rows: i }) {
  return /* @__PURE__ */ t.jsx("div", { className: "go-summary", children: i.map((u) => /* @__PURE__ */ t.jsxs("div", { className: "go-summary-row" + (u.winner ? " is-winner" : ""), children: [
    /* @__PURE__ */ t.jsx("span", { className: "go-kicker", children: u.place }),
    /* @__PURE__ */ t.jsx("span", { className: "go-player", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f13", style: { color: u.color }, children: u.name }) }),
    /* @__PURE__ */ t.jsx("span", { className: "t-label f13 " + (u.winner ? "green" : "ink-2"), children: u.status })
  ] }, u.id)) });
}
function Og(i) {
  const { title: u, verdict: o, endReason: d, scoreMetric: m, rows: g, highlights: S, canRematch: T } = i;
  return /* @__PURE__ */ t.jsxs("div", { className: "bank-body", children: [
    /* @__PURE__ */ t.jsx("div", { className: "bank-head", style: { justifyContent: "center", textAlign: "center" }, children: /* @__PURE__ */ t.jsxs("div", { children: [
      /* @__PURE__ */ t.jsx("div", { className: "go-kicker g400", children: "Game over" }),
      /* @__PURE__ */ t.jsx("h3", { className: "go-name", id: "gameover-card-title", children: u }),
      o && /* @__PURE__ */ t.jsx("p", { className: "t-body go-verdict", id: "go-verdict", children: o }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "go-end-reason", children: d })
    ] }) }),
    /* @__PURE__ */ t.jsx(Ag, { rows: g }),
    S.length > 0 && /* @__PURE__ */ t.jsx("dl", { className: "go-recap", children: S.map(({ label: O, detail: v }) => /* @__PURE__ */ t.jsxs("div", { children: [
      /* @__PURE__ */ t.jsx("dt", { className: "t-micro ink-3", children: O }),
      /* @__PURE__ */ t.jsx("dd", { className: "t-label f12", children: v })
    ] }, O)) }),
    /* @__PURE__ */ t.jsxs("details", { className: "go-score-details", children: [
      /* @__PURE__ */ t.jsx("summary", { children: "Final scores" }),
      /* @__PURE__ */ t.jsx("div", { className: "go-score-heading t-micro ink-3", children: m }),
      /* @__PURE__ */ t.jsx("dl", { className: "go-final-scores", children: g.map((O) => /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("dt", { className: "t-label f11", children: O.name }),
        /* @__PURE__ */ t.jsx("dd", { className: "t-label f12", children: O.score })
      ] }, O.id)) })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "go-actions", children: [
      /* @__PURE__ */ t.jsx(
        "button",
        {
          className: "cta-red bank-btn",
          id: "go-rematch",
          disabled: !T,
          "aria-describedby": T ? void 0 : "go-rematch-note",
          onClick: i.onRematch,
          children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "Rematch" })
        }
      ),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-btn", id: "go-home", onClick: i.onLeave, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f13", children: "Back to Lobby" }) }),
      /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", id: "go-rematch-note", children: T ? "" : "The host starts the rematch." })
    ] })
  ] });
}
function rm({ tokens: i }) {
  return i.map(({ kind: u, value: o }, d) => u === "number" ? /* @__PURE__ */ t.jsx("span", { className: "log-num", children: o }, d) : o);
}
function Rg({ placement: i, rows: u }) {
  return i === "drawer" ? u.length ? u.map((o) => /* @__PURE__ */ t.jsxs("p", { className: "t-body log-line", children: [
    /* @__PURE__ */ t.jsx("span", { className: "log-n", children: o.ordinal + " " }),
    /* @__PURE__ */ t.jsx(rm, { tokens: o.tokens })
  ] }, o.age)) : /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3", children: "NO ENTRIES YET." }) : u.map((o) => /* @__PURE__ */ t.jsx("p", { className: "board-feed-line", "data-age": o.age, children: /* @__PURE__ */ t.jsx(rm, { tokens: o.tokens }) }, o.age));
}
const Cg = 80;
function Ii(i) {
  return (i + Math.floor(Math.random() * 5)) % 6 + 1;
}
function kg(i, u) {
  return i.some(([o, d]) => o === u % 3 && d === Math.floor(u / 3));
}
function Dg({ faces: i, pips: u, animateFaces: o, waiting: d }) {
  const [m, g] = Te.useState([1, 1]);
  return Te.useLayoutEffect(() => {
    if (!o) return;
    g([Ii(1), Ii(1)]);
    const S = window.setInterval(() => {
      g(([T, O]) => [Ii(T), Ii(O)]);
    }, Cg);
    return () => window.clearInterval(S);
  }, [o]), d ? [0, 1].map((S) => /* @__PURE__ */ t.jsx("div", { className: "die-blank", role: "img", "aria-label": "Die: not rolled yet", children: "-" }, S)) : (o ? m : i).map((S, T) => {
    const O = u[S] ?? u[1] ?? [], v = o ? "Die: rolling" : `Die: ${u[S] ? S : 1}`;
    return /* @__PURE__ */ t.jsx("div", { className: o ? "die dice-rolling" : "die", role: "img", "aria-label": v, children: Array.from({ length: 9 }, (z, _) => /* @__PURE__ */ t.jsx("span", { className: kg(O, _) ? "on" : "" }, _)) }, T);
  });
}
const Ru = (i, u) => `btn-dark hud-jail-action${i}${u ? "" : " is-hidden"}`;
function zg({ primary: i, jailFine: u, jailCard: o, flight: d, otherDisabled: m, onPrimary: g, onPayFine: S, onUseCard: T, onFlight: O }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "hud-jail-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: Ru("", u), id: "pay-jail-fine", type: "button", disabled: m, onClick: S, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "PAY $50 TO LEAVE JAIL" }) }),
      /* @__PURE__ */ t.jsx("button", { className: Ru("", o), id: "use-jail-free", type: "button", disabled: m, onClick: T, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "USE GET OUT OF PRISON CARD" }) }),
      /* @__PURE__ */ t.jsx("button", { className: Ru(" hud-fly-action", d), id: "open-flight-desk", type: "button", "aria-haspopup": "dialog", "aria-controls": "flight-modal", disabled: m, onClick: (v) => O(v.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "FLY FROM HERE" }) })
    ] }),
    /* @__PURE__ */ t.jsxs("button", { className: "cta-red hud-roll noise", id: "roll-btn", disabled: i.disabled, onClick: g, children: [
      /* @__PURE__ */ t.jsx("span", { "data-sprite": "dice", "data-size": "4" }),
      /* @__PURE__ */ t.jsx("span", { className: "cta-text", id: "roll-label", children: i.label })
    ] })
  ] });
}
function Mg({ title: i, price: u, canAfford: o, auction: d, funding: m, onChoice: g }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("p", { className: "hud-choice-title t-label", children: i }),
    /* @__PURE__ */ t.jsxs("div", { className: "hud-choice-buttons", children: [
      /* @__PURE__ */ t.jsx("button", { className: "cta-red hud-choice-btn", id: "hud-choice-buy", type: "button", "data-choice": "buy", disabled: !o, onClick: (S) => g("buy", S.currentTarget), children: /* @__PURE__ */ t.jsxs("span", { className: "t-label", children: [
        "BUY ",
        u
      ] }) }),
      d ? /* @__PURE__ */ t.jsx("button", { className: "btn-dark hud-choice-btn", id: "hud-choice-auction", type: "button", "data-choice": "auction", onClick: (S) => g("auction", S.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "AUCTION" }) }) : /* @__PURE__ */ t.jsx("button", { className: "btn-dark hud-choice-btn", id: "hud-choice-pass", type: "button", "data-choice": "pass", onClick: (S) => g("pass", S.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "PASS" }) }),
      m && /* @__PURE__ */ t.jsx("button", { className: "btn-dark hud-choice-btn", id: "hud-choice-sponsor", type: "button", "data-choice": "sponsor", onClick: (S) => g("sponsor", S.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "FUNDING" }) })
    ] })
  ] });
}
function Ug() {
  return /* @__PURE__ */ t.jsx("svg", { width: "15", height: "15", viewBox: "0 0 3 3", shapeRendering: "crispEdges", "aria-hidden": "true", children: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]].map(([i, u]) => /* @__PURE__ */ t.jsx("rect", { x: i, y: u, width: "1", height: "1", fill: "var(--theme-icon-primary,#cfa75f)" }, `${i}:${u}`)) });
}
function _g({ level: i, house: u, hotel: o }) {
  return i === 0 ? /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "-" }) : i === 5 ? /* @__PURE__ */ t.jsx(Ge, { ...o, size: 2 }) : Array.from({ length: i }, (d, m) => /* @__PURE__ */ t.jsx(Ge, { ...u, size: 2 }, m));
}
function Hg({ value: i, onAction: u }) {
  return i.kind === "deed" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark deed-detail-context-sell", id: "deed-detail-trade-deed", disabled: !i.enabled, "aria-describedby": "deed-detail-trade-deed-note", onClick: (o) => u("trade", o.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: i.label }) }),
    /* @__PURE__ */ t.jsx("p", { className: "deed-detail-context-note", id: "deed-detail-trade-deed-note", children: i.note })
  ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("button", { className: "btn-dark deed-detail-context-sell", id: "deed-detail-sell", disabled: !i.enabled, "aria-describedby": i.note ? "deed-detail-sell-note" : void 0, onClick: (o) => u("sell", o.currentTarget), children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label", children: i.label }),
      /* @__PURE__ */ t.jsxs("span", { className: "t-micro", children: [
        "+$",
        i.credit
      ] })
    ] }),
    i.note && /* @__PURE__ */ t.jsx("span", { className: "deed-detail-context-note", id: "deed-detail-sell-note", children: i.note })
  ] });
}
function Lg({ steps: i, house: u, hotel: o }) {
  return /* @__PURE__ */ t.jsx("div", { className: "deed-detail-ladder", role: "group", "aria-label": "Rent schedule", children: i.map((d) => /* @__PURE__ */ t.jsxs("div", { className: d.current ? "deed-detail-row is-current" : "deed-detail-row", children: [
    /* @__PURE__ */ t.jsxs("span", { className: "deed-detail-row-label", children: [
      /* @__PURE__ */ t.jsx("span", { className: "deed-detail-row-pips", children: /* @__PURE__ */ t.jsx(_g, { level: d.index, house: u, hotel: o }) }),
      /* @__PURE__ */ t.jsx("span", { className: `t-label f11 ${d.current ? "g100" : "g-muted"}`, children: d.label })
    ] }),
    d.current && /* @__PURE__ */ t.jsx("span", { className: "t-micro deed-detail-now", children: "NOW" }),
    /* @__PURE__ */ t.jsxs("span", { className: "deed-detail-row-rent", children: [
      "$",
      d.rent
    ] })
  ] }, d.index)) });
}
function Bg({ build: i, onAction: u }) {
  return /* @__PURE__ */ t.jsx("div", { className: "deed-detail-primary-build", children: i && /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("button", { className: `${i.enabled ? "cta-red" : "btn-dark deed-detail-buy-blocked"} deed-detail-build-btn`, id: "deed-detail-buy", disabled: !i.enabled, onClick: (o) => u("build", o.currentTarget), children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label", children: i.label }),
      /* @__PURE__ */ t.jsxs("span", { className: "t-micro", children: [
        "$",
        i.cost
      ] })
    ] }),
    !i.enabled && i.reason && /* @__PURE__ */ t.jsx("p", { className: "deed-detail-build-msg", children: i.reason })
  ] }) });
}
function qg({ mortgage: i, mortgaged: u, onAction: o }) {
  return i ? /* @__PURE__ */ t.jsx("button", { className: `btn-dark deed-detail-close${u ? " deed-detail-redeem" : ""}`, id: "deed-detail-mortgage", disabled: !i.enabled, "aria-describedby": i.reason ? "deed-detail-mortgage-reason" : void 0, onClick: (d) => o("mortgage", d.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: i.label }) }) : null;
}
function Yg({ name: i, caption: u, accent: o, mortgaged: d, currentRent: m, steps: g, house: S, hotel: T, controls: O, mortgage: v, actionNotice: z, onAction: _ }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "deed-detail-rail", style: { background: o } }),
    /* @__PURE__ */ t.jsxs("div", { className: d ? "deed-detail-body deed-detail-is-mortgaged" : "deed-detail-body", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "deed-detail-head", children: [
        /* @__PURE__ */ t.jsx("div", { className: "deed-detail-icon", children: /* @__PURE__ */ t.jsx(Ug, {}) }),
        /* @__PURE__ */ t.jsxs("div", { className: "pop-headtext", children: [
          /* @__PURE__ */ t.jsx("div", { className: "t-micro g400", children: u }),
          /* @__PURE__ */ t.jsx("h3", { className: "t-section deed-detail-title", id: "deed-card-title", children: i })
        ] }),
        /* @__PURE__ */ t.jsx("button", { className: "btn-dark surface-close deed-detail-close", id: "deed-detail-close", type: "button", "aria-label": "Close deed details", title: "Close deed details", onClick: ($) => _("close", $.currentTarget), children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) })
      ] }),
      d && /* @__PURE__ */ t.jsxs("div", { className: "deed-detail-mortgage-status", children: [
        /* @__PURE__ */ t.jsxs("svg", { width: "18", height: "18", viewBox: "0 0 18 18", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", children: [
          /* @__PURE__ */ t.jsx("path", { d: "M5 8V5a4 4 0 0 1 8 0v3M3 8h12v9H3z" }),
          /* @__PURE__ */ t.jsx("path", { d: "M9 11v3" })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "MORTGAGED · RENT PAUSED" })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "deed-detail-stats", children: /* @__PURE__ */ t.jsxs("div", { className: "pop-row", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "CURRENT RENT" }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 v green", children: m })
      ] }) }),
      /* @__PURE__ */ t.jsx(Lg, { steps: g, house: S, hotel: T }),
      /* @__PURE__ */ t.jsx(Bg, { build: O?.build, onAction: _ }),
      /* @__PURE__ */ t.jsxs("div", { className: "deed-detail-actions", children: [
        /* @__PURE__ */ t.jsx(qg, { mortgage: v, mortgaged: d, onAction: _ }),
        O && /* @__PURE__ */ t.jsx(Hg, { value: O.sell, onAction: _ })
      ] }),
      v?.reason && /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "deed-detail-mortgage-reason", children: v.reason })
    ] }),
    z && /* @__PURE__ */ t.jsx("p", { className: "action-status t-micro", "aria-live": "off", "aria-atomic": "true", children: z })
  ] });
}
function Gg({ cash: i, itemQuantity: u, tradePartners: o, deeds: d }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "rail-wallet", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "rail-wallet-cash", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "CASH" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100 numeric", children: i })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "rail-wallet-actions", children: [
        u > 0 && /* @__PURE__ */ t.jsx("button", { className: "btn-dark rail-mini-btn", type: "button", "data-wallet-open": "items", "aria-haspopup": "dialog", "aria-controls": "wallet-modal", children: /* @__PURE__ */ t.jsxs("span", { className: "t-label f11", children: [
          "ITEMS ",
          u
        ] }) }),
        /* @__PURE__ */ t.jsx("button", { className: "btn-dark rail-mini-btn", type: "button", "data-wallet-open": "account", "aria-haspopup": "dialog", "aria-controls": "wallet-modal", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "WALLET" }) })
      ] })
    ] }),
    o.length > 0 && /* @__PURE__ */ t.jsxs("section", { className: "rail-section rail-trade", "aria-labelledby": "rail-trade-heading", children: [
      /* @__PURE__ */ t.jsx("div", { className: "rail-section-head", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", id: "rail-trade-heading", children: "TRADE WITH" }) }),
      /* @__PURE__ */ t.jsx("div", { className: "trade-chip-row", children: o.map((m) => /* @__PURE__ */ t.jsxs("button", { className: "trade-chip", type: "button", "data-trade": m.id, "aria-label": `Trade with ${m.name}`, children: [
        /* @__PURE__ */ t.jsx("span", { className: "trade-chip-av", children: /* @__PURE__ */ t.jsx(Ge, { ...m.avatar }) }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11", style: { color: m.textColor }, children: m.name })
      ] }, m.id)) })
    ] }),
    /* @__PURE__ */ t.jsxs("section", { className: "rail-section holdings-deeds", "aria-labelledby": "holdings-deeds-heading", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "rail-section-head", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", id: "holdings-deeds-heading", children: "MY PROPERTIES" }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: d.length })
      ] }),
      d.length === 0 ? /* @__PURE__ */ t.jsx("p", { className: "t-body right-rail-empty", children: "NO PROPERTIES YET. LAND ON A VACANT LOT AND BUY IT." }) : /* @__PURE__ */ t.jsx("div", { className: "prop-list", children: d.map((m) => /* @__PURE__ */ t.jsxs("button", { className: m.mortgaged ? "prop-row is-mortgaged" : "prop-row", type: "button", "data-deed": m.index, "data-deed-open": m.index, "aria-label": `Manage ${m.name}`, children: [
        /* @__PURE__ */ t.jsx("span", { className: "prop-dot", style: { background: m.color } }),
        /* @__PURE__ */ t.jsx("span", { className: "prop-name t-label", children: m.name }),
        m.meta && /* @__PURE__ */ t.jsx("span", { className: `prop-meta prop-meta-${m.meta.kind}`, children: m.meta.text })
      ] }, m.index)) })
    ] })
  ] });
}
function Vg({ account: i, cash: u, reserved: o, upgrading: d, onUpgrade: m }) {
  const { enabled: g, tier: S, name: T, rebate: O, cashback: v, next: z, ledger: _ } = i;
  return /* @__PURE__ */ t.jsxs("section", { className: "wallet-view", id: "wallet-view-account", role: "tabpanel", "aria-labelledby": "wallet-tab-account", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "wallet-balance-grid", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "CASH ON HAND" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 green", children: u })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "RESERVED" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f16 g300", children: o })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: g ? "wallet-account-card" : "wallet-account-card is-off", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "slip-head", children: [
        /* @__PURE__ */ t.jsx("span", { className: "slip-icon", "aria-hidden": "true", "data-sprite": "note", "data-size": "4" }),
        g ? /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsxs("span", { className: "t-micro g400", children: [
            "BANK ACCOUNT · TIER ",
            S
          ] }),
          /* @__PURE__ */ t.jsx("h3", { className: "t-label f16 g100", children: T })
        ] }) : /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: "BANK ACCOUNTS ARE OFF" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "THE HOST CAN SWITCH THEM ON IN TABLE RULES" })
        ] })
      ] }),
      g && /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsxs("dl", { className: "wallet-account-rows", children: [
          /* @__PURE__ */ t.jsxs("div", { children: [
            /* @__PURE__ */ t.jsx("dt", { className: "t-micro ink-3", children: "REBATE" }),
            /* @__PURE__ */ t.jsx("dd", { className: "t-label f12 g100", children: O })
          ] }),
          /* @__PURE__ */ t.jsxs("div", { children: [
            /* @__PURE__ */ t.jsx("dt", { className: "t-micro ink-3", children: "CASHBACK EARNED" }),
            /* @__PURE__ */ t.jsx("dd", { className: "t-label f12 g100", children: v })
          ] })
        ] }),
        /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "Rebates apply to market and flight fees only." })
      ] })
    ] }),
    g && (z ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsxs("div", { className: "wallet-upgrade-row", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "wallet-upgrade-copy", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "NEXT TIER" }),
          /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: z.title }),
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: z.rebate })
        ] }),
        /* @__PURE__ */ t.jsx("button", { className: "cta-red wallet-primary", type: "button", "data-wallet-upgrade": "", disabled: d || !z.available, "aria-busy": d ? !0 : void 0, onClick: m, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: d ? "PROCESSING…" : `UPGRADE ${z.price}` }) })
      ] }),
      z.reason && /* @__PURE__ */ t.jsx("p", { className: "t-micro red wallet-upgrade-reason", role: "status", children: z.reason })
    ] }) : /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 wallet-upgrade-done", children: "TOP TIER · NOTHING LEFT TO BUY" })),
    /* @__PURE__ */ t.jsxs("section", { className: "wallet-ledger", children: [
      /* @__PURE__ */ t.jsx("div", { className: "rail-section-head", children: /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "RECENT WALLET LEDGER" }) }),
      _.length === 0 ? /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3", children: "NO WALLET ENTRIES THIS ROUND." }) : _.map(($, Le) => /* @__PURE__ */ t.jsxs("div", { className: "wallet-ledger-row", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: $.title }),
        /* @__PURE__ */ t.jsx("strong", { className: `t-label f11 ${$.credit ? "green" : "red"}`, children: $.amount })
      ] }, Le))
    ] })
  ] });
}
function ym({ name: i, size: u }) {
  return i ? /* @__PURE__ */ t.jsx("span", { className: "holding-item-glyph", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx("svg", { width: "24", height: "24", viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: `/assets/item-icons.svg#${i}` }) }) }) : /* @__PURE__ */ t.jsx("span", { className: "holding-item-glyph", "aria-hidden": "true", "data-sprite": "chest", "data-size": u });
}
function wg({ item: i, onItem: u, onSelect: o }) {
  return /* @__PURE__ */ t.jsxs("article", { className: i.selected ? "wallet-item-row is-selected" : "wallet-item-row", children: [
    /* @__PURE__ */ t.jsxs("button", { className: "wallet-item-select", type: "button", "data-wallet-item-select": i.id, "aria-label": `View details for ${i.name}`, onClick: () => o(i.id), children: [
      /* @__PURE__ */ t.jsx(ym, { name: i.glyph, size: 3 }),
      /* @__PURE__ */ t.jsxs("span", { className: "wallet-item-copy", children: [
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: i.name }),
        /* @__PURE__ */ t.jsxs("span", { className: "wallet-item-meta t-micro g300", children: [
          /* @__PURE__ */ t.jsx("span", { children: i.value }),
          i.maturity && /* @__PURE__ */ t.jsx("span", { className: "wallet-item-maturity", children: i.maturity })
        ] }),
        i.note && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.note })
      ] })
    ] }),
    i.actions.length > 0 && /* @__PURE__ */ t.jsx("div", { className: "wallet-item-actions", children: i.actions.map((d) => /* @__PURE__ */ t.jsx(
      "button",
      {
        className: "btn-dark",
        type: "button",
        "data-wallet-item-action": d.action,
        "data-wallet-item-id": i.id,
        disabled: !d.available || d.pending,
        "aria-busy": d.pending ? !0 : void 0,
        title: d.reason || void 0,
        onClick: () => u(d.action, i.id),
        children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: d.title })
      },
      d.action
    )) })
  ] });
}
function Xg({ items: i, selected: u, status: o, rewardsEnabled: d, onItem: m, onSelect: g }) {
  return /* @__PURE__ */ t.jsxs("section", { className: "wallet-view", id: "wallet-view-items", role: "tabpanel", "aria-labelledby": "wallet-tab-items", children: [
    i.length > 0 ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsxs("div", { className: "wallet-items-head", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "ROUND INVENTORY" }),
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3", children: [
          i.length,
          " HELD"
        ] })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "wallet-items-list thin-scroll", id: "wallet-items-list", tabIndex: 0, "aria-label": "Your items", children: i.map((S) => /* @__PURE__ */ t.jsx(wg, { item: S, onItem: m, onSelect: g }, S.id)) }),
      u && /* @__PURE__ */ t.jsxs("div", { className: "wallet-item-detail", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "ITEM DETAILS" }),
        /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: u.name }),
        /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", children: u.description }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u.value })
      ] })
    ] }) : /* @__PURE__ */ t.jsxs("div", { className: "wallet-empty", children: [
      /* @__PURE__ */ t.jsx(ym, { name: "", size: 4 }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f13 g100", children: "NO ITEMS THIS ROUND" }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3", children: d ? "Surprise and Treasure can award bonds and keepsakes." : "Item rewards are off. Prison cards still appear here when earned." })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "wallet-item-status t-body ink-2", id: "wallet-item-status", tabIndex: -1, role: "status", "aria-live": "polite", children: o })
  ] });
}
const Qg = ["account", "items"];
function Zg(i) {
  function u(o) {
    if (!(o.target instanceof HTMLElement)) return;
    const d = o.target.closest("[role=tab]");
    !d || !["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(o.key) || (o.preventDefault(), i.onTab(d.dataset.walletView === "account" ? "items" : "account"));
  }
  return /* @__PURE__ */ t.jsxs("div", { className: "wallet-modal-body", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "wallet-modal-head", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "PRIVATE ROUND LEDGER" }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "wallet-modal-title", children: "Wallet & Items" }),
        /* @__PURE__ */ t.jsx("p", { className: "sr-only", id: "wallet-modal-description", children: "Your cash, account tier, and earned items stay in one place." })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark surface-close", id: "wallet-modal-close", type: "button", "aria-label": "Close wallet and items", title: "Close wallet and items", onClick: i.onClose, children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "wallet-tabs", role: "tablist", "aria-label": "Wallet views", onKeyDown: u, children: Qg.map((o) => /* @__PURE__ */ t.jsxs("button", { className: o === i.view ? "wallet-tab is-active" : "wallet-tab", id: `wallet-tab-${o}`, type: "button", role: "tab", "aria-selected": o === i.view, "aria-controls": `wallet-view-${o}`, "data-wallet-view": o, onClick: () => i.onTab(o), children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: o.toUpperCase() }),
      o === "items" && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: i.items.length })
    ] }, o)) }),
    i.view === "account" ? /* @__PURE__ */ t.jsx(Vg, { ...i }) : /* @__PURE__ */ t.jsx(Xg, { ...i })
  ] });
}
function Kg({ principal: i, total: u, premium: o, interestRate: d, collateral: m, due: g, consequence: S }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "bank-offer-content", children: [
      /* @__PURE__ */ t.jsxs("header", { className: "bank-offer-head", children: [
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "bank-loan-title", children: "Emergency bank loan" }),
        /* @__PURE__ */ t.jsx("button", { className: "btn-dark bank-offer-close", type: "button", "data-bank-loan-close": "", "aria-label": "Close emergency bank loan", children: /* @__PURE__ */ t.jsxs("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", children: [
          /* @__PURE__ */ t.jsx("line", { x1: "4", y1: "4", x2: "12", y2: "12" }),
          /* @__PURE__ */ t.jsx("line", { x1: "12", y1: "4", x2: "4", y2: "12" })
        ] }) })
      ] }),
      /* @__PURE__ */ t.jsxs("p", { className: "t-body ink-2", id: "bank-loan-description", children: [
        "You receive ",
        /* @__PURE__ */ t.jsx("strong", { className: "g100", children: i }),
        " now."
      ] }),
      /* @__PURE__ */ t.jsxs("dl", { className: "bank-offer-terms", children: [
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("dt", { className: "t-body ink-2", children: "Repay" }),
          /* @__PURE__ */ t.jsxs("dd", { className: "t-label g100", children: [
            /* @__PURE__ */ t.jsx("strong", { children: u }),
            /* @__PURE__ */ t.jsxs("span", { className: "bank-offer-interest t-body ink-2", children: [
              o,
              " interest · ",
              d
            ] })
          ] })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { children: [
          /* @__PURE__ */ t.jsx("dt", { className: "t-body ink-2", children: "Due" }),
          /* @__PURE__ */ t.jsxs("dd", { className: "t-label g100", children: [
            "Round ",
            g
          ] })
        ] }),
        /* @__PURE__ */ t.jsxs("div", { className: "bank-offer-collateral", children: [
          /* @__PURE__ */ t.jsx("dt", { className: "t-body ink-2", children: "Collateral" }),
          /* @__PURE__ */ t.jsx("dd", { className: "t-label g100", children: m })
        ] })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 bank-offer-consequence", children: S }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body bank-offer-status", "data-bank-offer-status": "", role: "status", "aria-live": "off", "aria-atomic": "true" })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "bank-offer-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-bank-offer-cancel": "", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f13", children: "Cancel" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red", type: "button", "data-bank-offer-confirm": "", children: /* @__PURE__ */ t.jsxs("span", { className: "cta-text cta-text-sm", children: [
        "Borrow ",
        i
      ] }) })
    ] })
  ] });
}
function Jg({ origin: i, options: u, label: o, canBook: d, onClose: m, onBook: g, onSelect: S }) {
  return /* @__PURE__ */ t.jsxs("div", { className: "flight-body", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "flight-head", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro g400", children: "FLIGHT DESK" }),
        /* @__PURE__ */ t.jsxs("h2", { className: "t-section g100", id: "flight-card-title", children: [
          "Fly from ",
          i
        ] })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark surface-close", id: "flight-close", type: "button", "aria-label": "Close flight desk", title: "Close flight desk", onClick: m, children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) })
    ] }),
    u.length > 0 ? /* @__PURE__ */ t.jsx("div", { className: "flight-list", role: "radiogroup", "aria-label": "Destination airport", children: u.map((T) => /* @__PURE__ */ t.jsxs("button", { className: T.selected ? "flight-row is-selected" : "flight-row", type: "button", role: "radio", "aria-checked": T.selected, "data-flight-tile": T.tileIndex, disabled: !T.affordable, onClick: () => S(T.tileIndex), children: [
      /* @__PURE__ */ t.jsxs("span", { className: "flight-row-main", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f13 g100", children: T.name }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: T.line })
      ] }),
      /* @__PURE__ */ t.jsxs("span", { className: "flight-row-price", children: [
        !T.affordable && /* @__PURE__ */ t.jsx("span", { className: "t-micro red", children: "CAN'T AFFORD" }),
        /* @__PURE__ */ t.jsx("strong", { className: T.free ? "t-label f16 green" : "t-label f16 g100", children: T.price })
      ] })
    ] }, T.tileIndex)) }) : /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 flight-empty", children: "No flights are available right now." }),
    /* @__PURE__ */ t.jsx("button", { className: "cta-red flight-go", id: "flight-go", type: "button", disabled: !d, onClick: g, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: o }) })
  ] });
}
function Pi({ name: i, label: u, initial: o, min: d = 1, max: m }) {
  return /* @__PURE__ */ t.jsxs("label", { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: u }),
    /* @__PURE__ */ t.jsx("input", { className: "field", id: `market-desk-${i}`, type: "number", min: d, max: m, defaultValue: o, inputMode: "numeric" })
  ] });
}
function Fg({ model: i, onAction: u }) {
  return /* @__PURE__ */ t.jsxs("details", { className: "market-advanced-settings", children: [
    /* @__PURE__ */ t.jsx("summary", { children: "ADVANCED · MARGIN / SHORT / DERIVATIVES" }),
    /* @__PURE__ */ t.jsxs("div", { className: "market-desk-tools", children: [
      /* @__PURE__ */ t.jsx(Pi, { name: "margin", label: "REDUCE MARGIN", initial: 50 }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark", type: "button", "data-market-advanced": "reduce-margin", onClick: (o) => u(o.currentTarget), children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "REDUCE" }) })
    ] }),
    i.optionFields && /* @__PURE__ */ t.jsxs("div", { className: "market-desk-option-fields", children: [
      /* @__PURE__ */ t.jsx(Pi, { name: "strike", label: "STRIKE", min: 10, initial: 100 }),
      /* @__PURE__ */ t.jsx(Pi, { name: "premium", label: "PREMIUM", initial: 10 }),
      /* @__PURE__ */ t.jsx(Pi, { name: "expiry", label: "EXPIRY ROUNDS", max: 20, initial: 3 }),
      /* @__PURE__ */ t.jsxs("label", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "OPTION SIDE" }),
        /* @__PURE__ */ t.jsxs("select", { className: "field", id: "market-desk-option-side", defaultValue: "call", children: [
          /* @__PURE__ */ t.jsx("option", { value: "call", children: "CALL" }),
          /* @__PURE__ */ t.jsx("option", { value: "put", children: "PUT" })
        ] })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "POSITION" }),
        /* @__PURE__ */ t.jsxs("select", { className: "field", id: "market-desk-role", defaultValue: "writer", children: [
          /* @__PURE__ */ t.jsx("option", { value: "writer", children: "WRITE · COLLATERALIZED" }),
          /* @__PURE__ */ t.jsx("option", { value: "buyer", children: "BUY · PREMIUM" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "market-desk-actions", children: [
      i.actions.map(({ action: o, label: d, optionId: m }) => /* @__PURE__ */ t.jsx(
        "button",
        {
          type: "button",
          className: "btn-dark",
          "data-market-advanced": o,
          "data-market-id": i.index,
          "data-market-option-id": m || void 0,
          onClick: (g) => u(g.currentTarget),
          children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: d })
        },
        `${o}:${m || ""}`
      )),
      i.optionsUnavailable && /* @__PURE__ */ t.jsx("span", { className: "market-derivatives-unavailable", role: "status", children: "Options aren't available on this table yet." }),
      !i.actions.length && !i.optionsUnavailable && /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "No advanced actions available for this index." })
    ] })
  ] });
}
const $g = [["all", "ALL AVAILABLE"], ["8", "LAST 8 ROUNDS"], ["16", "LAST 16 ROUNDS"], ["32", "LAST 32 ROUNDS"]];
function Wg(i) {
  function u(o, d) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(o.key)) return;
    o.preventDefault();
    const m = i.sectors.length, g = o.key === "Home" ? 0 : o.key === "End" ? m - 1 : (d + (o.key === "ArrowDown" ? 1 : -1) + m) % m, S = i.sectors[g];
    S && !o.currentTarget.disabled && i.onSector(S.id);
  }
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("nav", { className: "market-sector-list", "aria-label": "Market sectors", children: i.sectors.map((o, d) => /* @__PURE__ */ t.jsxs(
      "button",
      {
        id: `market-sector-${o.id}`,
        type: "button",
        className: o.id === i.index ? "market-sector-button is-selected" : "market-sector-button",
        "data-market-sector": o.id,
        "aria-pressed": o.id === i.index,
        disabled: i.pending,
        onClick: () => i.onSector(o.id),
        onKeyDown: (m) => u(m, d),
        children: [
          /* @__PURE__ */ t.jsx("span", { children: o.name }),
          /* @__PURE__ */ t.jsx("span", { className: "market-sector-price", children: o.price })
        ]
      },
      o.id
    )) }),
    /* @__PURE__ */ t.jsxs("section", { className: "market-selected-quote", "aria-live": "polite", "aria-atomic": "true", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("h3", { className: "t-section g100", id: "market-selected-index-name", children: i.label }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: `SHARED GAME QUOTE · ROUND ${i.round} · ${i.event}` })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "market-current-price", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "CURRENT PRICE" }),
        /* @__PURE__ */ t.jsx("strong", { className: "market-current-price-value", children: i.currentPrice }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 g300", "data-market-movement": "", children: i.movement })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "market-position-strip", "aria-label": `Your position in ${i.label}`, children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "HELD" }),
        /* @__PURE__ */ t.jsx("strong", { children: `${i.quantity} UNITS` })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "AVERAGE COST PER UNIT" }),
        /* @__PURE__ */ t.jsx("strong", { children: i.averageCost })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "UNREALIZED P&L" }),
        /* @__PURE__ */ t.jsx("strong", { children: i.unrealized })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "REALIZED P&L" }),
        /* @__PURE__ */ t.jsx("strong", { children: i.realized })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("section", { className: "market-history", "aria-labelledby": "market-history-title", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "market-history-head", children: [
        /* @__PURE__ */ t.jsx("h3", { id: "market-history-title", className: "t-label f11 g100", children: `${i.label} · SHARED PRICE HISTORY` }),
        /* @__PURE__ */ t.jsxs("label", { className: "market-history-range", children: [
          /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "CHART RANGE" }),
          /* @__PURE__ */ t.jsx("select", { className: "field", id: "market-desk-history-range", value: i.range, onChange: (o) => i.onHistoryRange(o.currentTarget.value), children: $g.map(([o, d]) => /* @__PURE__ */ t.jsx("option", { value: o, children: d }, o)) })
        ] })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "market-history-range-note t-micro ink-3", children: `${i.rangeLabel} · ${i.pointCount} DATA POINTS` }),
      /* @__PURE__ */ t.jsx("p", { className: "market-chart-summary sr-only", id: "market-chart-summary", children: i.summary }),
      /* @__PURE__ */ t.jsx("div", { className: "market-quote-chart", "data-market-quote-chart": "", role: "img", "aria-label": `${i.label} shared quote history`, "aria-describedby": "market-chart-summary" }),
      i.pointCount === 0 && /* @__PURE__ */ t.jsx("p", { className: "market-history-empty", role: "status", children: "No quote history is available yet. The current shared quote is shown above." })
    ] })
  ] });
}
const Ig = ["buy", "sell"];
function Pg(i) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "market-ticket-head", children: [
      /* @__PURE__ */ t.jsx("h3", { className: "t-label f11 g100", id: "market-trade-ticket-title", children: "TRADE TICKET" }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro g300", children: "SERVER SETTLED" })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "market-ticket-instrument t-micro ink-2", children: `${i.label} · ${i.currentPrice} PER UNIT` }),
    /* @__PURE__ */ t.jsxs("div", { className: "market-order-fields", children: [
      /* @__PURE__ */ t.jsxs("fieldset", { className: "market-order-side", children: [
        /* @__PURE__ */ t.jsx("legend", { className: "t-micro ink-3", children: "ACTION" }),
        /* @__PURE__ */ t.jsx("div", { role: "group", "aria-label": "Order action", children: Ig.map((u) => /* @__PURE__ */ t.jsx(
          "button",
          {
            type: "button",
            className: i.side === u ? "market-order-side-button is-active" : "market-order-side-button",
            "data-market-order-side": u,
            "aria-pressed": i.side === u,
            disabled: i.pending,
            onClick: () => i.onSide(u),
            children: u.toUpperCase()
          },
          u
        )) })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "UNITS" }),
        /* @__PURE__ */ t.jsx(
          "input",
          {
            className: "field",
            id: "market-desk-quantity",
            type: "number",
            min: 1,
            max: 1e3,
            defaultValue: i.quantity,
            inputMode: "numeric",
            "aria-describedby": "market-quantity-error",
            "aria-invalid": !!i.quantityError,
            disabled: i.pending,
            onInput: i.onQuantity,
            onChange: i.onQuantity
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("p", { id: "market-quantity-error", className: "t-micro ink-3", role: "status", "aria-live": "polite", children: i.quantityError }),
    /* @__PURE__ */ t.jsxs("div", { className: "market-order-breakdown", "data-market-preview": "", "aria-live": "polite", children: [
      /* @__PURE__ */ t.jsx("span", { "data-market-quote": "", children: i.quote }),
      /* @__PURE__ */ t.jsx("span", { "data-market-gross": "", children: i.gross }),
      /* @__PURE__ */ t.jsx("span", { "data-market-fee": "", children: i.fee }),
      /* @__PURE__ */ t.jsx("span", { className: "market-breakdown-cash", "data-market-cash": "", children: i.cash }),
      /* @__PURE__ */ t.jsx("strong", { "data-market-total": "", children: i.total })
    ] }),
    i.advanced && /* @__PURE__ */ t.jsx(Fg, { model: i.advanced, onAction: i.onAdvanced }),
    /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 economy-note", children: "Existing obligations can block an order before any cash moves." }),
    /* @__PURE__ */ t.jsx(
      "button",
      {
        className: "cta-red market-order-submit",
        type: "button",
        id: "market-order-submit",
        "data-market-basic-order": "",
        "data-market-id": i.index,
        "data-market-side": i.side,
        disabled: i.restricted,
        "aria-busy": i.pending ? !0 : void 0,
        onClick: (u) => i.onOrder(u.currentTarget),
        children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: i.submit })
      }
    )
  ] });
}
function ex({ view: i, onDeed: u, onCash: o }) {
  const d = i.side === "me", m = d ? "trade-my-cash" : "trade-their-cash", g = d ? "CASH TO OFFER" : "CASH TO REQUEST", S = Te.useRef(null);
  return Te.useLayoutEffect(() => {
    if (!S.current) return;
    const T = i.max > 0 ? Number(S.current.value) / i.max * 100 : 0;
    S.current.style.setProperty("--fill", `${T}%`);
  }, [i.cash, i.max]), /* @__PURE__ */ t.jsxs("div", { className: "trade-side", children: [
    /* @__PURE__ */ t.jsxs("div", { className: "trade-side-head", children: [
      /* @__PURE__ */ t.jsx("div", { className: "trade-player-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...i.avatar }) }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f13", style: { color: i.textColor }, children: i.name }),
        /* @__PURE__ */ t.jsxs("span", { className: "t-micro ink-3 trade-cash-label", children: [
          "CASH ON HAND ",
          /* @__PURE__ */ t.jsx("span", { className: "num", children: i.balance })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ t.jsx("div", { className: "trade-deed-list thin-scroll", role: "group", tabIndex: 0, "aria-label": d ? "Deeds to offer" : "Deeds to request", children: i.deeds.length ? i.deeds.map((T) => /* @__PURE__ */ t.jsxs(
      "button",
      {
        type: "button",
        className: `trade-deed${T.selected ? " is-selected" : ""}${T.mortgaged ? " is-mortgaged" : ""}`,
        "data-side": i.side,
        "data-deed": T.index,
        disabled: !!T.reason,
        "aria-pressed": T.selected,
        "aria-label": T.reason ? `${T.name}. ${T.reason}` : void 0,
        title: T.reason || void 0,
        onClick: () => u(i.side, T.index),
        children: [
          /* @__PURE__ */ t.jsx("span", { className: "trade-deed-rail", style: { background: T.rail } }),
          /* @__PURE__ */ t.jsxs("span", { className: "trade-deed-name", children: [
            T.name,
            T.reason && /* @__PURE__ */ t.jsx("span", { className: "trade-deed-block-reason", children: T.reason })
          ] }),
          T.mortgaged && /* @__PURE__ */ t.jsx("span", { className: "t-micro red trade-deed-mortgage-badge", children: "MORTGAGED" }),
          /* @__PURE__ */ t.jsx("span", { className: "trade-deed-price", children: T.price }),
          /* @__PURE__ */ t.jsx("span", { className: "trade-deed-check" })
        ]
      },
      T.index
    )) : /* @__PURE__ */ t.jsx("p", { className: "t-body trade-empty", children: d ? "NO DEEDS TO OFFER" : "NO DEEDS TO REQUEST" }) }),
    /* @__PURE__ */ t.jsxs("label", { className: "trade-cash-field", children: [
      /* @__PURE__ */ t.jsxs("span", { className: "t-label f11 g-muted", id: m + "-label", children: [
        g + " (max ",
        /* @__PURE__ */ t.jsx("span", { className: "num", children: "$" + i.max }),
        ")"
      ] }),
      /* @__PURE__ */ t.jsx(
        "input",
        {
          type: "number",
          min: 0,
          max: i.max,
          step: 10,
          className: "field",
          id: m,
          value: i.cash,
          "aria-labelledby": m + "-label",
          onChange: (T) => o(i.side, T.currentTarget)
        }
      )
    ] }),
    /* @__PURE__ */ t.jsx(
      "input",
      {
        ref: S,
        type: "range",
        className: "trade-range",
        id: m + "-range",
        min: 0,
        max: i.max,
        step: 10,
        value: i.cash,
        "aria-label": g + " slider",
        onChange: (T) => o(i.side, T.currentTarget)
      }
    )
  ] });
}
function ax({ sides: i, onCash: u, onDeed: o }) {
  return /* @__PURE__ */ t.jsx(t.Fragment, { children: i.map((d) => /* @__PURE__ */ t.jsx(ex, { view: d, onCash: u, onDeed: o }, d.side)) });
}
function dm({ count: i, cash: u }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "num", children: i }),
    i === 1 ? " deed + " : " deeds + ",
    /* @__PURE__ */ t.jsx("span", { className: "num", children: u })
  ] });
}
function lx(i) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "YOU SEND" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g300", id: "trade-send-summary", children: /* @__PURE__ */ t.jsx(dm, { count: i.sentCount, cash: i.sentCash }) }),
    /* @__PURE__ */ t.jsx("span", { className: "trade-arrow", children: "⇄" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: "YOU RECEIVE" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-label f12 green", id: "trade-receive-summary", children: /* @__PURE__ */ t.jsx(dm, { count: i.receivedCount, cash: i.receivedCash }) })
  ] });
}
function om({ side: i }) {
  return /* @__PURE__ */ t.jsxs("section", { className: "trade-side offer-side", "aria-label": i.heading, children: [
    /* @__PURE__ */ t.jsxs("div", { className: "trade-side-head", children: [
      /* @__PURE__ */ t.jsx("div", { className: "trade-player-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...i.face }) }),
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("h3", { className: "t-label f13 g100", children: i.heading }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-2", children: i.name })
      ] })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "offer-cash", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f11 ink-2", children: "CASH" }),
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f20 g100", children: i.cash })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "offer-deeds", children: [
      /* @__PURE__ */ t.jsx("span", { className: "t-label f11 ink-2", children: "DEEDS · " + i.deeds.length }),
      i.deeds.length ? /* @__PURE__ */ t.jsx("ul", { className: "trade-deed-list thin-scroll", tabIndex: 0, "aria-label": i.heading + " deeds", children: i.deeds.map((u) => /* @__PURE__ */ t.jsxs("li", { className: "trade-deed offer-deed", children: [
        /* @__PURE__ */ t.jsx("span", { className: "trade-deed-rail", style: { background: u.rail } }),
        /* @__PURE__ */ t.jsxs("span", { className: "trade-deed-name", children: [
          u.name,
          u.mortgaged && /* @__PURE__ */ t.jsx("span", { className: "t-micro red", children: " · MORTGAGED" })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "trade-deed-price", children: u.price })
      ] }, u.index)) }) : /* @__PURE__ */ t.jsx("p", { className: "t-body trade-empty", children: "No deeds" })
    ] })
  ] });
}
function tx({ sender: i, receive: u, give: o }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "trade-body offer-review", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "trade-head", children: [
        /* @__PURE__ */ t.jsxs("div", { className: "section-title", children: [
          /* @__PURE__ */ t.jsx("img", { src: "/assets/negotiation.svg", width: 28, height: 28, alt: "" }),
          /* @__PURE__ */ t.jsx("h2", { className: "t-section g300", id: "offer-card-title", children: "Trade offer" })
        ] }),
        /* @__PURE__ */ t.jsx("button", { className: "btn-dark surface-close", id: "offer-close", type: "button", "aria-label": "Close offer and keep it pending", title: "Close offer and keep it pending", children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 trade-copy", children: i + " sent this offer. Review both sides before accepting." }),
      /* @__PURE__ */ t.jsxs("div", { className: "trade-cols offer-columns", children: [
        /* @__PURE__ */ t.jsx(om, { side: u }),
        /* @__PURE__ */ t.jsx(om, { side: o })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 offer-note", children: "Accept transfers the cash and deeds listed on both sides. Negotiate opens this offer in the trade builder." }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body red offer-review-status", "data-offer-review-status": "", role: "status", "aria-live": "off" })
    ] }),
    /* @__PURE__ */ t.jsxs("div", { className: "trade-actions offer-review-actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark offer-btn", id: "offer-decline", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Decline" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark offer-btn", id: "offer-counter", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "Negotiate" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red offer-btn", id: "offer-accept", type: "button", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: "Accept trade" }) })
    ] })
  ] });
}
function nx({ code: i, nickname: u, signedIn: o, pending: d, buttonText: m, error: g, invalidCode: S, onCode: T, onNickname: O, onSubmit: v }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 rooms-copy", id: "join-room-description", children: o ? "Enter the room code. Your account display name will be used at the table." : "Enter the room code and the name you want to use at the table." }),
    /* @__PURE__ */ t.jsxs("form", { className: "room-create-form", id: "join-form", noValidate: !0, onSubmit: (z) => {
      if (z.preventDefault(), d) return;
      const _ = new FormData(z.currentTarget);
      v(String(_.get("roomCode") ?? i), String(_.get("nickname") ?? u));
    }, children: [
      /* @__PURE__ */ t.jsxs("label", { className: "room-create-field", htmlFor: "room-join", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Room Code" }),
        /* @__PURE__ */ t.jsx("input", { className: "field room-create-input room-create-code", id: "room-join", name: "roomCode", maxLength: 6, minLength: 6, inputMode: "text", pattern: "[A-Za-z0-9]{6}", placeholder: "ABC123", autoComplete: "off", spellCheck: !1, required: !0, value: i, "aria-invalid": S ? !0 : void 0, onChange: (z) => T(z.currentTarget.value) })
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: o ? "room-create-field is-hidden" : "room-create-field", id: "join-nickname-field", htmlFor: "join-nickname", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Player Name" }),
        /* @__PURE__ */ t.jsx("input", { className: "field room-create-input", id: "join-nickname", name: "nickname", maxLength: 12, inputMode: "text", autoComplete: "nickname", placeholder: "MARLOWE", required: !o, disabled: o, value: u, onChange: (z) => O(z.currentTarget.value) })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "account-form-error", id: "join-form-error", role: "alert", "aria-live": "assertive", children: g }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red room-create-btn", type: "submit", id: "join-room-submit", disabled: d, children: /* @__PURE__ */ t.jsx("span", { className: "cta-text f20", children: m }) })
    ] })
  ] });
}
function ix(i) {
  return /^[A-Z0-9]{6}$/.test(i);
}
function sx({ name: i, code: u, visibility: o, invalid: d, onName: m, onCode: g, onVisibility: S, onCodeAttempted: T, onCreate: O }) {
  const v = o === "private", z = ix(u), _ = v && !z;
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 rooms-copy", children: "Set the table. Pick who can find it." }),
    /* @__PURE__ */ t.jsxs("div", { className: "room-create-form", children: [
      /* @__PURE__ */ t.jsxs("label", { className: "room-create-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Table Name" }),
        /* @__PURE__ */ t.jsx("input", { className: "field room-create-input", id: "room-create-name", name: "roomName", maxLength: 18, inputMode: "text", autoComplete: "off", placeholder: "Leave blank for a house name", value: i, onChange: ($) => m($.currentTarget.value) })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: "room-create-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", id: "room-create-visibility-label", children: "Room Visibility" }),
        /* @__PURE__ */ t.jsxs("div", { className: "room-create-visibility-selector", id: "room-create-visibility-selector", role: "group", "aria-labelledby": "room-create-visibility-label", children: [
          /* @__PURE__ */ t.jsxs("button", { type: "button", className: v ? "room-create-visibility-option" : "room-create-visibility-option is-active", "data-vis": "public", "aria-pressed": !v, onClick: () => S("public"), children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: "OPEN (PUBLIC)" }),
            /* @__PURE__ */ t.jsx("span", { className: "t-body ink-2", children: "Anyone can find this table." })
          ] }),
          /* @__PURE__ */ t.jsxs("button", { type: "button", className: v ? "room-create-visibility-option is-active" : "room-create-visibility-option", "data-vis": "private", "aria-pressed": v, onClick: () => S("private"), children: [
            /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g100", children: "PRIVATE (INVITE ONLY)" }),
            /* @__PURE__ */ t.jsx("span", { className: "t-body ink-2", children: "Guests need your code." })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ t.jsxs("div", { className: v ? "room-create-field" : "room-create-field is-hidden", id: "room-create-private-code-field", children: [
        /* @__PURE__ */ t.jsx("label", { className: "t-label f12 g-muted", htmlFor: "room-create-code", children: "Private Room Code" }),
        /* @__PURE__ */ t.jsxs("div", { className: "room-create-code-entry", children: [
          /* @__PURE__ */ t.jsx(
            "input",
            {
              className: "field room-create-input room-create-code",
              id: "room-create-code",
              name: "privateRoomCode",
              maxLength: 6,
              minLength: 6,
              inputMode: "text",
              pattern: "[A-Za-z0-9]{6}",
              placeholder: "ABC123",
              autoComplete: "off",
              spellCheck: !1,
              "aria-invalid": d,
              value: u,
              onChange: ($) => g($.currentTarget.value),
              onBlur: T,
              onKeyDown: ($) => {
                $.key === "Enter" && _ && T();
              }
            }
          ),
          /* @__PURE__ */ t.jsx("span", { className: `t-micro room-create-code-status${v ? z ? " is-valid" : " is-invalid" : ""}`, id: "room-create-code-status", "aria-live": "polite", children: v ? z ? "READY" : `${u.length}/6 CHARACTERS` : "NOT NEEDED FOR PUBLIC TABLES" })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-body ink-2 room-create-code-help", id: "room-create-code-help", children: "Hand this code to your guests." })
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2 room-create-local", id: "room-create-local-note", children: "You can set the board and rules in the lobby." }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red room-create-btn", type: "button", id: "room-create-btn", disabled: _, "aria-describedby": _ ? "room-create-code-status" : void 0, onClick: () => O(i), children: /* @__PURE__ */ t.jsx("span", { className: "cta-text f20", children: "Create & Host Table" }) })
    ] })
  ] });
}
const cx = {
  bottom: { top: 0, left: 0, right: 0, height: "var(--tile-strip-size)", borderBottom: "1px solid var(--edge-0)" },
  top: { bottom: 0, left: 0, right: 0, height: "var(--tile-strip-size)", borderTop: "1px solid var(--edge-0)" },
  left: { top: 0, bottom: 0, right: 0, width: "var(--tile-strip-size)", borderLeft: "1px solid var(--edge-0)" },
  right: { top: 0, bottom: 0, left: 0, width: "var(--tile-strip-size)", borderRight: "1px solid var(--edge-0)" }
};
function zt({ markup: i, classes: u, fragment: o = !1 }) {
  return /* @__PURE__ */ t.jsx("span", { className: o ? "tile-artwork-fragment" : u, dangerouslySetInnerHTML: { __html: i } });
}
function ux({ tile: i }) {
  return i.kind === "corner-go" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "go-big", children: "GO" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-name", style: { color: "#a79d7d" }, children: "COLLECT" }),
    /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-price", style: { color: "#cfa75f" }, children: "$200" })
  ] }) : i.kind === "corner-jail" ? /* @__PURE__ */ t.jsxs("span", { className: "passing-by-corner-layout", children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-name passing-by-corner-label", children: "PASSING BY" }),
    /* @__PURE__ */ t.jsx("span", { className: "passing-by-prison-zone", "aria-hidden": "true", children: /* @__PURE__ */ t.jsx(zt, { fragment: !0, markup: i.artwork }) }),
    /* @__PURE__ */ t.jsx("span", { className: "passing-by-token-anchor passing-by-token-anchor-pass", "data-tile-anchor": "passing", "aria-hidden": "true" }),
    /* @__PURE__ */ t.jsx("span", { className: "passing-by-token-anchor passing-by-token-anchor-prison", "data-tile-anchor": "prison", "aria-hidden": "true" })
  ] }) : i.kind === "corner-go-jail" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx(zt, { fragment: !0, markup: i.artwork }),
    /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-name", style: { color: "var(--red-bright)" }, children: "PRISON" })
  ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-name", children: i.name }),
    /* @__PURE__ */ t.jsx(zt, { fragment: !0, markup: i.artwork })
  ] });
}
function rx({ tile: i }) {
  const u = /* @__PURE__ */ t.jsx("span", { className: "t-tile tile-name", children: i.name }), o = i.price == null ? null : /* @__PURE__ */ t.jsxs("span", { className: "t-tile tile-price", children: [
    i.kind === "tax" ? "PAY " : "",
    "$",
    i.price
  ] });
  return i.kind === "property" ? /* @__PURE__ */ t.jsxs("span", { className: "tile-face", children: [
    u,
    o
  ] }) : i.kind === "chance" ? /* @__PURE__ */ t.jsx("span", { className: "tile-face tile-face-special", children: /* @__PURE__ */ t.jsx(zt, { classes: "tile-icon tile-icon-large", markup: i.artwork }) }) : i.kind === "chest" ? /* @__PURE__ */ t.jsxs("span", { className: "tile-face tile-face-special tile-face-chest", children: [
    u,
    /* @__PURE__ */ t.jsx(zt, { classes: "tile-icon tile-icon-large", markup: i.artwork })
  ] }) : i.kind === "tax" ? /* @__PURE__ */ t.jsxs("span", { className: "tile-face tile-face-special tile-face-tax", children: [
    u,
    /* @__PURE__ */ t.jsx("span", { className: "tile-meta", children: o })
  ] }) : /* @__PURE__ */ t.jsxs("span", { className: "tile-face tile-face-special", children: [
    u,
    /* @__PURE__ */ t.jsxs("span", { className: "tile-meta", children: [
      /* @__PURE__ */ t.jsx(zt, { classes: "tile-icon", markup: i.artwork }),
      o
    ] })
  ] });
}
function dx({ tile: i }) {
  if (i.corner) return /* @__PURE__ */ t.jsx(ux, { tile: i });
  const u = { background: `color-mix(in srgb, ${i.groupColor} 78%, var(--surface-2))`, ...cx[i.side] }, o = i.owner;
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    i.group && /* @__PURE__ */ t.jsx("span", { className: "tile-strip", style: u }),
    /* @__PURE__ */ t.jsx("span", { className: "tile-owner", style: { display: o ? "block" : "none" }, children: o && /* @__PURE__ */ t.jsx(Ge, { ...o.avatar }) }),
    /* @__PURE__ */ t.jsx(rx, { tile: i })
  ] });
}
function ox(i) {
  const u = { gridColumn: i.col, gridRow: i.row };
  return i.owner && (u["--tile-owner"] = i.owner.color), u;
}
const fx = Te.memo(function({ tile: u, onInspect: o }) {
  const d = Te.useRef(null), m = !!u.owner;
  Te.useLayoutEffect(() => {
    const S = d.current;
    S?.classList.toggle("is-corner", u.corner), S?.classList.toggle("is-highlight", u.highlighted), S?.classList.toggle("is-mortgaged", u.mortgaged), S?.classList.toggle("is-owned", m);
  }, [u.corner, u.highlighted, u.mortgaged, m]);
  const g = u.building;
  return /* @__PURE__ */ t.jsxs("button", { ref: d, className: u.className, "data-tile": u.index, tabIndex: -1, "aria-label": u.label, "aria-disabled": u.inspectable ? void 0 : !0, style: ox(u), onClick: (S) => {
    u.inspectable && o(u.index, S.currentTarget);
  }, children: [
    /* @__PURE__ */ t.jsx(dx, { tile: u }),
    /* @__PURE__ */ t.jsx("span", { className: `tile-build side-${u.side}`, children: g && Array.from({ length: g.count }, (S, T) => /* @__PURE__ */ t.jsx(Ge, { ...g.face }, T)) })
  ] });
});
function mx({ tiles: i, generation: u, onInspect: o }) {
  return i.map((d) => /* @__PURE__ */ t.jsx(fx, { tile: d, onInspect: o }, `${u}:${d.index}`));
}
const hx = Te.memo(function({ row: u }) {
  return u.kind === "system" ? /* @__PURE__ */ t.jsxs("p", { className: "t-body chat-line", children: [
    /* @__PURE__ */ t.jsx("span", { className: "ink-3", children: "» " }),
    /* @__PURE__ */ t.jsx("span", { className: "g-muted", children: u.text })
  ] }) : /* @__PURE__ */ t.jsxs("p", { className: "t-body chat-line", children: [
    /* @__PURE__ */ t.jsxs("span", { style: { color: u.color }, children: [
      u.who,
      ":"
    ] }),
    " ",
    /* @__PURE__ */ t.jsx("span", { className: "ink-2", children: u.text })
  ] });
});
function px({ rows: i }) {
  return i.map((u) => /* @__PURE__ */ t.jsx(hx, { row: u }, u.key));
}
function bx({ options: i }) {
  return i.map(
    ({ id: u, selected: o, ariaLabel: d, descriptionId: m, image: g, heading: S, description: T, soundtrack: O }) => /* @__PURE__ */ t.jsxs("label", { className: "theme-choice", "data-theme-choice-label": u, children: [
      /* @__PURE__ */ t.jsx(
        "input",
        {
          type: "radio",
          name: "poorup-theme",
          value: u,
          "data-theme-choice": u,
          "aria-checked": o,
          "aria-describedby": m,
          tabIndex: o ? 0 : -1,
          defaultChecked: o,
          "aria-label": d
        }
      ),
      /* @__PURE__ */ t.jsx("span", { className: "theme-choice-art", children: /* @__PURE__ */ t.jsx("img", { src: g, alt: "", width: "88", height: "42", "aria-hidden": "true" }) }),
      /* @__PURE__ */ t.jsxs("span", { className: "theme-choice-copy", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f11 theme-choice-name", children: S }),
        /* @__PURE__ */ t.jsx("span", { className: "theme-choice-description", id: m, children: T }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro theme-choice-track", children: O })
      ] })
    ] }, u)
  );
}
function gx({ emptyMessage: i, rows: u }) {
  return i ? /* @__PURE__ */ t.jsx("p", { className: "t-body ink-3 social-empty", children: i }) : /* @__PURE__ */ t.jsx(t.Fragment, { children: u.map(({ id: o, name: d, line: m, face: g }, S) => /* @__PURE__ */ t.jsxs("div", { className: "social-player-row", children: [
    /* @__PURE__ */ t.jsx("div", { className: "social-player-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...g }) }),
    /* @__PURE__ */ t.jsxs("div", { className: "social-player-main", children: [
      /* @__PURE__ */ t.jsx("strong", { className: "t-label f12 g100", children: d }),
      /* @__PURE__ */ t.jsx("span", { className: "t-micro ink-3", children: m })
    ] }),
    /* @__PURE__ */ t.jsx("button", { className: "btn-dark social-player-open", type: "button", "data-social-player": o, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f11", children: "VIEW" }) })
  ] }, `${o}:${S}`)) });
}
function xx({ mode: i, title: u, description: o, submitLabel: d }) {
  const m = i === "register";
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsxs("div", { className: "account-modal-head", children: [
      /* @__PURE__ */ t.jsxs("div", { children: [
        /* @__PURE__ */ t.jsx("div", { className: "t-micro g400", children: "POORUP IDENTITY" }),
        /* @__PURE__ */ t.jsx("h2", { className: "t-section g100", id: "account-modal-title", children: u })
      ] }),
      /* @__PURE__ */ t.jsx("button", { className: "btn-dark surface-close", id: "account-modal-close", type: "button", "aria-label": "Close account dialog", title: "Close account dialog", children: /* @__PURE__ */ t.jsx("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ t.jsx("use", { href: "#ui-close" }) }) })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "t-body ink-2", id: "account-modal-description", children: o }),
    /* @__PURE__ */ t.jsxs("div", { className: "account-modal-tabs", role: "toolbar", "aria-label": "Account actions", children: [
      /* @__PURE__ */ t.jsx("button", { className: "rooms-tab" + (m ? " is-active" : ""), id: "account-tab-register", type: "button", "aria-pressed": m, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "CREATE ACCOUNT" }) }),
      /* @__PURE__ */ t.jsx("button", { className: "rooms-tab" + (m ? "" : " is-active"), id: "account-tab-login", type: "button", "aria-pressed": !m, children: /* @__PURE__ */ t.jsx("span", { className: "t-label f12", children: "SIGN IN" }) })
    ] }),
    /* @__PURE__ */ t.jsxs("form", { className: "account-form", id: "account-form", children: [
      /* @__PURE__ */ t.jsxs("label", { className: "account-field", id: "account-username-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Username" }),
        /* @__PURE__ */ t.jsx(
          "input",
          {
            className: "field",
            id: "account-username-input",
            name: "username",
            maxLength: 16,
            minLength: 3,
            pattern: "[A-Za-z0-9_]{3,16}",
            autoComplete: "username",
            "aria-describedby": m ? "account-username-status" : void 0,
            required: !0,
            placeholder: "night_player"
          }
        ),
        m && /* @__PURE__ */ t.jsx("span", { className: "account-username-status t-micro ink-3", id: "account-username-status", role: "status", "aria-live": "polite", children: "3–16 letters, numbers, or underscores" })
      ] }),
      m && /* @__PURE__ */ t.jsxs("label", { className: "account-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Display Name" }),
        /* @__PURE__ */ t.jsx(
          "input",
          {
            className: "field",
            id: "account-display-input",
            name: "displayName",
            maxLength: 18,
            autoComplete: "nickname",
            required: !0,
            placeholder: "Marlowe",
            defaultValue: ""
          }
        )
      ] }),
      /* @__PURE__ */ t.jsxs("label", { className: "account-field", children: [
        /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Password" }),
        /* @__PURE__ */ t.jsx(
          "input",
          {
            className: "field",
            id: "account-password-input",
            name: "password",
            type: "password",
            minLength: 8,
            maxLength: 72,
            autoComplete: m ? "new-password" : "current-password",
            required: !0,
            placeholder: "8 characters minimum"
          }
        )
      ] }),
      /* @__PURE__ */ t.jsx("p", { className: "account-form-error", id: "account-form-error", "aria-live": "off" }),
      /* @__PURE__ */ t.jsx("button", { className: "cta-red account-submit", type: "submit", children: /* @__PURE__ */ t.jsx("span", { className: "cta-text cta-text-sm", children: d }) })
    ] }),
    /* @__PURE__ */ t.jsx("p", { className: "t-micro ink-3 account-modal-foot", children: "Guest play remains available without an account. Passwords are never shown in the game UI." })
  ] });
}
function vx(i) {
  return `profile-library-tile${i.selected ? " is-active" : ""}${i.draft ? " is-draft" : ""}${i.editing ? " is-editing" : ""}`;
}
function jx(i) {
  return i.draft ? "UNSAVED DRAFT · LIVE PREVIEW" : i.editing ? "EDITING · LIVE PREVIEW" : i.selected ? "ACTIVE DESIGN" : "TAP TO SELECT";
}
function yx({ x: i, y: u }) {
  return `Paint pixel row ${u + 1} column ${i + 1}`;
}
function fm(i) {
  return (u) => {
    u && (u.defaultValue = i);
  };
}
function Nx({ kind: i, value: u }) {
  return i === "username" ? /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Username" }),
    /* @__PURE__ */ t.jsx("input", { className: "field", id: "account-username-input", ref: fm(u), readOnly: !0, "aria-readonly": "true" })
  ] }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("span", { className: "t-label f12 g-muted", children: "Display Name" }),
    /* @__PURE__ */ t.jsx(
      "input",
      {
        className: "field",
        id: "account-display-input",
        name: "displayName",
        maxLength: 18,
        autoComplete: "nickname",
        required: !0,
        placeholder: "Marlowe",
        ref: fm(u)
      }
    )
  ] });
}
function Sx({ kind: i, colors: u, redraw: o }) {
  const d = i === "token", m = d ? "profile-swatch" : "face-swatch";
  return u.map(({ color: g, active: S }) => /* @__PURE__ */ t.jsx(
    "button",
    {
      type: "button",
      className: m + (S ? " is-active" : ""),
      style: { background: g },
      "data-color": d ? g : void 0,
      "data-ink": d ? void 0 : g,
      title: g,
      "aria-label": `${d ? "Player" : "Paint"} color ${g}`,
      "aria-pressed": S
    },
    `${o}:${g}`
  ));
}
function Ex({ face: i, name: u, color: o }) {
  return /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
    /* @__PURE__ */ t.jsx("div", { className: "profile-preview-av", id: "profile-preview-av", children: /* @__PURE__ */ t.jsx(Ge, { ...i }) }),
    /* @__PURE__ */ t.jsxs("div", { className: "profile-preview-info", children: [
      /* @__PURE__ */ t.jsxs("div", { className: "profile-library-name-row", children: [
        /* @__PURE__ */ t.jsx("span", { className: "profile-library-name-chip", id: "profile-preview-chip", style: { background: o }, "aria-hidden": "true" }),
        /* @__PURE__ */ t.jsx("span", { className: "t-label f13", id: "profile-preview-name", children: u })
      ] }),
      /* @__PURE__ */ t.jsx("div", { className: "t-micro ink-3", children: "$1,500 · seat preview" })
    ] })
  ] });
}
function Tx({ tiles: i }) {
  return i.length ? i.map((u) => {
    const o = /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
      /* @__PURE__ */ t.jsx("span", { className: "profile-library-tile-avatar", children: /* @__PURE__ */ t.jsx(Ge, { ...u.face }) }),
      /* @__PURE__ */ t.jsxs("span", { className: "profile-library-tile-info", children: [
        /* @__PURE__ */ t.jsxs("span", { className: "profile-library-name-row", children: [
          /* @__PURE__ */ t.jsx("span", { className: "profile-library-name-chip", style: { background: u.color }, "aria-hidden": "true" }),
          /* @__PURE__ */ t.jsx("span", { className: "t-label profile-library-tile-name", children: u.name })
        ] }),
        /* @__PURE__ */ t.jsx("span", { className: "t-micro " + (u.draft ? "g400" : "ink-3"), children: jx(u) })
      ] })
    ] });
    return /* @__PURE__ */ t.jsxs("div", { className: vx(u), children: [
      u.draft ? /* @__PURE__ */ t.jsx("div", { className: "profile-library-tile-select profile-library-tile-draft", "aria-label": "Unsaved design preview", children: o }) : /* @__PURE__ */ t.jsx("button", { className: "profile-library-tile-select", type: "button", "data-profile-select": u.id, "aria-pressed": u.selected, children: o }),
      /* @__PURE__ */ t.jsx("div", { className: "profile-library-tile-actions", children: u.draft ? /* @__PURE__ */ t.jsx("span", { className: "t-micro g400 profile-library-draft-badge", children: "DRAFT" }) : /* @__PURE__ */ t.jsxs(t.Fragment, { children: [
        /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark", "data-profile-edit": u.id, children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "EDIT" }) }),
        /* @__PURE__ */ t.jsx("button", { type: "button", className: "btn-dark profile-library-delete", "data-profile-delete": u.id, children: /* @__PURE__ */ t.jsx("span", { className: "t-label", children: "DELETE" }) })
      ] }) })
    ] }, u.id);
  }) : /* @__PURE__ */ t.jsxs("p", { className: "profile-library-empty", children: [
    "No custom designs yet. Press ",
    /* @__PURE__ */ t.jsx("strong", { style: { color: "var(--gold-300)" }, children: "+ NEW DESIGN" }),
    " to draw your first player."
  ] });
}
function Ax({ cells: i }) {
  return i.map((u) => /* @__PURE__ */ t.jsx(
    "button",
    {
      type: "button",
      className: "face-cell",
      tabIndex: u.tabIndex,
      "data-x": u.x,
      "data-y": u.y,
      style: u.fill ? { backgroundColor: String(u.fill), backgroundImage: "none" } : void 0,
      "aria-label": yx(u)
    },
    `${u.x}:${u.y}`
  ));
}
const es = /* @__PURE__ */ new WeakMap();
function Y(i, u) {
  let o = es.get(i);
  o || (o = Xb.createRoot(i), es.set(i, o), i.dataset.clientRenderer = "react");
  const d = o;
  pb.flushSync(() => d.render(u));
}
function He(i) {
  es.get(i)?.unmount(), es.delete(i);
}
const Cx = {
  pageHeader: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Wp, { ...u })),
  gameRoomHeader: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Ip, { ...u })),
  gameTurnLabel: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Pp, { ...u })),
  desktopView: Kp,
  cardReveal: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Hf, { ...u })),
  cardGallery: (i, u) => Y(i, u.map((o, d) => /* @__PURE__ */ t.jsx(Hf, { ...o }, d))),
  voluntaryExit: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(eb, { ...u })) : (He(i), delete i.dataset.clientRenderer);
  },
  financingPanel: (i, u) => Y(i, /* @__PURE__ */ t.jsx(cb, { ...u }, u.revision)),
  playerContractOffer: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(ub, { ...u })) : He(i);
  },
  sponsorship: (i, u) => Y(i, /* @__PURE__ */ t.jsx(mb, { ...u }, u.kind === "funding" ? u.id : u.revision)),
  chatFeed: (i, u) => Y(i, /* @__PURE__ */ t.jsx(px, { ...u })),
  themeChoices: (i, u) => Y(i, /* @__PURE__ */ t.jsx(bx, { ...u })),
  socialFriends: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(gx, { ...u })) : He(i);
  },
  accountEntry: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(xx, { ...u })) : He(i);
  },
  accountEditField: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Nx, { ...u })) : He(i);
  },
  profileAppearance: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Ex, { ...u })),
  profileSwatches: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Sx, { ...u })),
  profileLibrary: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Tx, { ...u }, u.revision)),
  profileFaceCanvas: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Ax, { ...u }, u.revision)),
  roomsDirectory: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Kb, { ...u })),
  lobbySettings: (i, u) => Y(i, /* @__PURE__ */ t.jsx($b, { ...u })),
  setupGrid: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Ib, { ...u })),
  players: (i, u) => Y(i, /* @__PURE__ */ t.jsx(ag, { ...u })),
  rulesBook: (i, u) => Y(i, /* @__PURE__ */ t.jsx(tg, { ...u })),
  rankingsPage: (i, u) => Y(i, /* @__PURE__ */ t.jsx(dg, { ...u })),
  profileHeader: (i, u) => Y(i, /* @__PURE__ */ t.jsx(og, { ...u })),
  profileHistory: (i, u) => Y(i, /* @__PURE__ */ t.jsx(mg, { ...u })),
  profileStatistics: (i, u) => Y(i, /* @__PURE__ */ t.jsx(hg, { ...u }, u.revision)),
  eventBanner: (i, u) => Y(i, /* @__PURE__ */ t.jsx(bg, { ...u })),
  eventRibbon: (i, u) => Y(i, /* @__PURE__ */ t.jsx(pg, { ...u })),
  roomVote: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(gg, { ...u })) : (He(i), delete i.dataset.clientRenderer);
  },
  achievements: (i, u) => Y(i, /* @__PURE__ */ t.jsx(vg, { ...u })),
  achievementDetails: (i, u) => Y(i, /* @__PURE__ */ t.jsx(jg, { ...u })),
  liveAuction: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Ng, { ...u })) : He(i);
  },
  debtDecision: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Tg, { ...u })) : (He(i), delete i.dataset.clientRenderer);
  },
  roundResults: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Og, { ...u })),
  gameLog: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Rg, { ...u })),
  hudDice: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Dg, { ...u })),
  hudActions: (i, u) => Y(i, /* @__PURE__ */ t.jsx(zg, { ...u })),
  purchaseChoice: (i, u) => Y(i, u ? /* @__PURE__ */ t.jsx(Mg, { ...u }) : null),
  propertyDeed: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Yg, { ...u })) : He(i);
  },
  holdings: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Gg, { ...u })) : He(i);
  },
  wallet: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Zg, { ...u })),
  bankLoanOffer: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Kg, { ...u })) : He(i);
  },
  flightDesk: (i, u) => Y(i, /* @__PURE__ */ t.jsx(Jg, { ...u })),
  marketQuote: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Wg, { ...u })) : He(i);
  },
  marketTicket: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(Pg, { ...u })) : He(i);
  },
  tradeColumns: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(ax, { ...u })) : He(i);
  },
  tradeTotals: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(lx, { ...u })) : He(i);
  },
  tradeOfferReview: (i, u) => {
    u ? Y(i, /* @__PURE__ */ t.jsx(tx, { ...u })) : He(i);
  },
  roomJoin: (i, u) => Y(i, /* @__PURE__ */ t.jsx(nx, { ...u })),
  roomCreate: (i, u) => Y(i, /* @__PURE__ */ t.jsx(sx, { ...u })),
  boardTiles: (i, u) => Y(i, /* @__PURE__ */ t.jsx(mx, { ...u }))
};
export {
  Cx as clientRenderers,
  Rx as createRoomProjectionDispatch,
  Ox as sendCoreGameCommand
};
