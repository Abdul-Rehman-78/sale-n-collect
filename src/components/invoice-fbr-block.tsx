import { FBR_DIGITAL_INVOICING_LOGO, FBR_QR_PRINT_PX } from "@/lib/document-print";

export function InvoiceFbrBlock({
  fbrIrn,
  fbrInvoiceNumber,
  fbrQrPayload,
  fbrDemo,
  invoiceNumber,
}: {
  fbrIrn: string | null;
  fbrInvoiceNumber?: string | null;
  fbrQrPayload: string | null;
  fbrDemo?: boolean;
  invoiceNumber: string;
}) {
  const displayNumber = fbrInvoiceNumber || fbrIrn || invoiceNumber;
  return (
    <div className="inv-fbr-header shrink-0 text-center">
      <div className="inv-fbr-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={FBR_DIGITAL_INVOICING_LOGO}
          alt="FBR Digital Invoicing System"
          width={FBR_QR_PRINT_PX}
          height={FBR_QR_PRINT_PX}
          className="inv-fbr-logo object-contain"
          draggable={false}
        />
        {fbrQrPayload ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fbrQrPayload}
            alt="FBR QR code"
            width={FBR_QR_PRINT_PX}
            height={FBR_QR_PRINT_PX}
            className="inv-fbr-qr"
            draggable={false}
          />
        ) : null}
      </div>
      <p className="inv-fbr-invoice-no font-bold break-all">{displayNumber}</p>
      {fbrDemo ? <p className="text-[8px] text-muted-foreground">(Demo)</p> : null}
    </div>
  );
}
