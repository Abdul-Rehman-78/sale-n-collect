export function InvoiceTitleSection({ title }: { title: string }) {
  return (
    <div className="inv-title-section mb-3 text-center">
      <h2 className="text-lg font-bold tracking-wide">{title}</h2>
    </div>
  );
}
