"use client";

export type Bento42HandwrittenInvoice = {
  title: string;
  invoiceNo: string;
  date: string;
  buyer: string;
  line1: string;
  line2: string;
  total: string;
  fbrNote: string;
};

export function Bento42HandwrittenInvoice({
  invoice,
}: {
  invoice: Bento42HandwrittenInvoice;
}) {
  return (
    <div className="bento-42-invoice-scene" aria-hidden>
      <div className="bento-42-invoice-paper">
        <svg
          className="bento-42-invoice-svg"
          viewBox="0 0 280 300"
          preserveAspectRatio="xMidYMid meet"
        >
          <path
            className="bento-42-invoice-sheet"
            d="M18 14 Q22 8 36 10 L244 8 Q258 6 262 20 L260 278 Q262 292 248 290 L32 288 Q18 290 20 274 Z"
          />
          <path className="bento-42-invoice-rule" d="M36 118 H244" />
          <path className="bento-42-invoice-rule" d="M36 148 H244" />
          <path className="bento-42-invoice-rule" d="M36 178 H244" />
          <path className="bento-42-invoice-rule bento-42-invoice-rule--faint" d="M36 208 H200" />
          <ellipse className="bento-42-invoice-total-ring" cx="198" cy="232" rx="52" ry="22" />
          <path
            className="bento-42-invoice-scribble"
            d="M228 252 Q248 240 258 258"
          />
          <rect
            className="bento-42-invoice-fbr-box"
            x="196"
            y="252"
            width="58"
            height="28"
            rx="4"
          />
          <path className="bento-42-invoice-fbr-x" d="M202 258 L248 274 M248 258 L202 274" />
          <path
            className="bento-42-invoice-scribble"
            d="M42 92 Q58 78 72 88 T98 84"
          />
          <path
            className="bento-42-invoice-scribble"
            d="M52 268 Q70 256 88 262"
          />
          <g className="bento-42-sketch-text">
            <text x="36" y="57" className="bento-42-sketch-title">{invoice.title}</text>
            <text x="36" y="83" fontSize="17">{invoice.invoiceNo}</text>
            <text x="244" y="83" textAnchor="end" fontSize="16">{invoice.date}</text>
            <text x="36" y="111" fontSize="20" fontWeight="600">{invoice.buyer}</text>
            <text x="36" y="143" fontSize="17">{invoice.line1}</text>
            <text x="36" y="174" fontSize="17">{invoice.line2}</text>
            <text x="236" y="200" textAnchor="end" className="bento-42-sketch-annotation">18%?</text>
            <text x="244" y="238" textAnchor="end" fontSize="21" fontWeight="600">{invoice.total}</text>
            <text x="244" y="275" textAnchor="end" className="bento-42-sketch-fbr">{invoice.fbrNote}</text>
          </g>
        </svg>
      </div>
    </div>
  );
}
