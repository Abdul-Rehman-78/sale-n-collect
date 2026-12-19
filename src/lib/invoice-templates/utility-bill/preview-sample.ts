import sampleJson from "@/lib/invoice-templates/inv_fbr_utility_bill/bundle/sample-data.json";
import {
  BILL_HEADER_HEIGHT_MM,
  BILL_HEADER_INNER_WIDTH_MM,
  BILL_HEADER_WIDTH_MM,
  BILL_LOGO_WIDTH_MM,
  ELECTRICITY_BILL_HEADER,
  BILL_TITLE_BASE_WIDTH_MM,
  UTILITY_BILL_TEMPLATE_ID,
  isRentalBillTemplateId,
  type BillHeaderConfig,
  type UtilityBillConfig,
} from "@/lib/invoice-templates/utility-bill/config";
import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { buildUtilityBillRenderData, renderUtilityBillHtml } from "@/lib/invoice-templates/utility-bill/render";

/** A fixed sample bill (the reference invoice's figures) used to preview company settings. */
const SAMPLE_CREATION_DATE = "2026-11-01";
const SAMPLE_PARTY: UtilityBillPartyData = {
  name: "IRFANAHMAD",
  cnic: "35202-2349171-7",
  ntn: "",
  address: "",
  houseNo: "130-M1",
  tariffCategory: "Residential",
  meter: { number: "", type: "", previousReading: null },
};
const SAMPLE_VALUES = {
  "doc.date": SAMPLE_CREATION_DATE,
  "doc.billingPeriod": "2026-10",
  "doc.readingDate": "2026-10-26",
  "meter.number": "202013004008",
  "meter.previousReading": 38006,
  "meter.currentReading": 38731,
  "lines.valueExSt": 42030,
};
/** Rental sample: one month's rent, no meter. */
const SAMPLE_RENTAL_VALUES = {
  "doc.date": SAMPLE_CREATION_DATE,
  "doc.billingPeriod": "2026-11",
  "buyer.houseNo": "130-M1",
  "lines.rate": 45000,
};

/**
 * HTML of the sample bill printed with the given company settings. Pure, so the settings editor
 * can run it in the browser and show changes as they are typed.
 */
export function renderBillPreviewHtml(
  config: UtilityBillConfig,
  company: { name: string; ntn: string; strn: string; address: string; province: string },
  templateId: string = UTILITY_BILL_TEMPLATE_ID,
  options: { interactive?: boolean } = {},
): string {
  const rental = isRentalBillTemplateId(templateId);
  const resolution = resolveUtilityBill({
    templateId,
    values: rental ? SAMPLE_RENTAL_VALUES : SAMPLE_VALUES,
    openedKeys: new Set(),
    creationDate: SAMPLE_CREATION_DATE,
    party: SAMPLE_PARTY,
    config,
  });
  const sampleQr = (sampleJson as { doc: { fbrQrDataUrl: string } }).doc.fbrQrDataUrl;
  const html = renderUtilityBillHtml(
    buildUtilityBillRenderData({
      templateId,
      number: "SI-0024",
      fbrInvoiceNumber: "7234288DIXSNND4710637",
      fbrQrDataUrl: sampleQr,
      seller: company,
      buyer: {
        name: SAMPLE_PARTY.name,
        cnicOrNtn: SAMPLE_PARTY.cnic,
        address: SAMPLE_PARTY.address,
        houseNo: SAMPLE_PARTY.houseNo,
        tariffCategory: SAMPLE_PARTY.tariffCategory,
      },
      resolution,
      config,
    }),
    templateId,
  );
  // The screen stylesheet paints the page grey with an 8mm margin around the sheet. Print already
  // uses white (see @media print), so the preview drops the grey and sits the sheet on white.
  if (!options.interactive) return `${html}<style>${PREVIEW_SCREEN_OVERRIDES}</style>`;
  // The editor preview: drag handles for the rental header, which posts its layout back.
  const editor = `<style>${HEADER_EDITOR_CSS}</style><script>${headerEditorScript(config.header, !rental)}</script>`;
  return `${html}<style>${PREVIEW_SCREEN_OVERRIDES}</style>${editor}`;
}

const PREVIEW_SCREEN_OVERRIDES = "html,body{background:#fff}.sheet{margin:0 auto}";

/** CSS for the drag handles. Only the live preview gets these; printed bills never do. */
const HEADER_EDITOR_CSS =
  ".bh-drag{cursor:move;touch-action:none;}" +
  ".bh-drag:hover{outline:1px dashed #2563eb;outline-offset:2px;}" +
  ".bh-handle{position:absolute;width:9px;height:9px;background:#2563eb;border:1px solid #fff;border-radius:2px;cursor:nwse-resize;touch-action:none;z-index:2;}";

/**
 * Script for the live preview: drag the logo or the title to move it, drag the title's corner handle
 * to resize it. The logo keeps the FBR logo's size. While moving, it snaps to the page centre and edges, to the other header item and to the
 * bill's sections, and shows pink guide lines (like Canva). It posts the final header back to the
 * editor on release. Positions are stored in mm.
 */
function headerEditorScript(header: BillHeaderConfig, logoLocked: boolean): string {
  const initial = JSON.stringify(logoLocked ? { ...header, logo: ELECTRICITY_BILL_HEADER.logo } : header);
  return `(function () {
  var MM = 3.7795275591, W = ${BILL_HEADER_WIDTH_MM}, H = ${BILL_HEADER_HEIGHT_MM}, BASE = ${BILL_TITLE_BASE_WIDTH_MM}, SNAP = 1.5;
  var header = document.querySelector('.bill-header');
  var logo = document.querySelector('.seller-logo');
  var title = document.querySelector('.company');
  if (!header || !logo || !title) return;
  var s = ${initial};
  var SECTIONS = ['.bill-copy.customer', '.copy-label', '.details-grid', '.accounting-grid', '.totals-panel', '.bank-panel'];
  var guides = [];
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function zoom() { return (header.getBoundingClientRect().width / header.offsetWidth) || 1; }
  function fit() {
    s.logo.widthMm = ${logoLocked ? ELECTRICITY_BILL_HEADER.logo.widthMm : BILL_LOGO_WIDTH_MM};
    s.title.scale = clamp(s.title.scale, 0.6, 1.6);
    s.logo.x = clamp(s.logo.x, 0, Math.max(0, ${BILL_HEADER_INNER_WIDTH_MM} - s.logo.widthMm));
    s.title.x = clamp(s.title.x, 0, Math.max(0, W - BASE * s.title.scale));
    apply();
    s.logo.y = clamp(s.logo.y, 0, Math.max(0, H - logo.offsetHeight / MM));
    s.title.y = clamp(s.title.y, 0, Math.max(0, H - title.offsetHeight / MM));
    apply();
  }
  function apply() {
    logo.style.left = s.logo.x + 'mm'; logo.style.top = s.logo.y + 'mm'; logo.style.width = s.logo.widthMm + 'mm';
    title.style.left = s.title.x + 'mm'; title.style.top = s.title.y + 'mm'; title.style.width = (BASE * s.title.scale) + 'mm';
    header.style.setProperty('--title-scale', String(s.title.scale));
    placeHandles();
  }
  function placeHandles() {
    var th = title.offsetHeight / MM, tw = BASE * s.title.scale;
    titleHandle.style.left = 'calc(' + s.title.x + 'mm + ' + tw + 'mm - 5px)';
    titleHandle.style.top = 'calc(' + s.title.y + 'mm + ' + th + 'mm - 5px)';
  }
  function clearGuides() { guides.forEach(function (g) { g.remove(); }); guides = []; }
  function guideLayer(style) {
    var g = document.createElement('div');
    g.style.cssText = 'position:absolute;pointer-events:none;z-index:5;background:#e11d8a;' + style;
    document.body.appendChild(g); guides.push(g); return g;
  }
  function drawV(xmm) {
    var r = header.getBoundingClientRect();
    guideLayer('top:' + window.scrollY + 'px;height:' + document.documentElement.scrollHeight + 'px;width:1px;left:' + (r.left + xmm * MM + window.scrollX) + 'px;');
  }
  function drawH(ymm) {
    var r = header.getBoundingClientRect();
    guideLayer('left:' + window.scrollX + 'px;width:' + document.documentElement.scrollWidth + 'px;height:1px;top:' + (r.top + ymm * MM + window.scrollY) + 'px;');
  }
  // Edges and centres the dragged item can snap to, in header mm. The other header item and the
  // bill's sections count; the dragged item itself does not.
  function targets(other) {
    var r = header.getBoundingClientRect();
    var xs = [0, W / 2, W], ys = [0, H / 2, H];
    function addRect(b) {
      xs.push((b.left - r.left) / MM, (b.left + b.width / 2 - r.left) / MM, (b.right - r.left) / MM);
      ys.push((b.top - r.top) / MM, (b.bottom - r.top) / MM);
    }
    addRect(other.getBoundingClientRect());
    SECTIONS.forEach(function (q) {
      document.querySelectorAll(q).forEach(function (el) { addRect(el.getBoundingClientRect()); });
    });
    return { xs: xs, ys: ys };
  }
  function nearest(points, cands) {
    var best = null;
    points.forEach(function (p) {
      cands.forEach(function (c) {
        var d = c - p;
        if (Math.abs(d) <= SNAP && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d: d, c: c };
      });
    });
    return best;
  }
  function snapMove(kind) {
    var el = kind === 'logo' ? logo : title, other = kind === 'logo' ? title : logo;
    var w = kind === 'logo' ? s.logo.widthMm : BASE * s.title.scale;
    var h = el.offsetHeight / MM;
    var pos = kind === 'logo' ? s.logo : s.title;
    var t = targets(other);
    var hx = nearest([pos.x, pos.x + w / 2, pos.x + w], t.xs);
    if (hx) pos.x += hx.d;
    var hy = nearest([pos.y, pos.y + h / 2, pos.y + h], t.ys);
    if (hy) pos.y += hy.d;
    if (hx) drawV(hx.c);
    if (hy) drawH(hy.c);
  }
  function makeHandle() {
    var d = document.createElement('div');
    d.className = 'bh-handle';
    header.appendChild(d);
    return d;
  }
  var titleHandle = makeHandle();
  if (!${logoLocked}) logo.classList.add('bh-drag');
  title.classList.add('bh-drag');
  var drag = null;
  function start(e, kind, mode) {
    if (kind === 'logo' && ${logoLocked}) return;
    e.preventDefault(); e.stopPropagation();
    drag = { kind: kind, mode: mode, sx: e.clientX, sy: e.clientY, z: zoom(), start: JSON.parse(JSON.stringify(s)) };
  }
  function move(e) {
    if (!drag) return;
    var dx = (e.clientX - drag.sx) / drag.z / MM, dy = (e.clientY - drag.sy) / drag.z / MM, st = drag.start;
    clearGuides();
    if (drag.kind === 'logo') {
      s.logo.x = st.logo.x + dx; s.logo.y = st.logo.y + dy; snapMove('logo');
    } else {
      if (drag.mode === 'move') { s.title.x = st.title.x + dx; s.title.y = st.title.y + dy; snapMove('title'); }
      else { s.title.scale = st.title.scale + dx / BASE; }
    }
    fit();
  }
  function end() {
    if (!drag) return;
    drag = null;
    clearGuides();
    window.parent.postMessage({ type: 'bill-header', header: s }, '*');
  }
  logo.addEventListener('pointerdown', function (e) { start(e, 'logo', 'move'); });
  title.addEventListener('pointerdown', function (e) { start(e, 'title', 'move'); });
  titleHandle.addEventListener('pointerdown', function (e) { start(e, 'title', 'resize'); });
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  apply();
  fit();
  // The logo's height is only known once its image loads, so the handles are placed again then.
  logo.addEventListener('load', fit);
  window.addEventListener('load', fit);
  // The editor shows this preview in a tab that starts hidden, so the sizes read as zero until it
  // is shown. Place the handles again whenever the header gets a size.
  if (window.ResizeObserver) new ResizeObserver(placeHandles).observe(header);
})();`;
}
