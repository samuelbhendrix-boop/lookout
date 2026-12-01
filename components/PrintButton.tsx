"use client";
/** Print the page, or save it as a PDF from the browser's print dialog. The navigation is left out of the print. */
export function PrintButton({ label = "Print or save as PDF", className = "btn-ghost text-xs" }: { label?: string; className?: string }) {
  return <button type="button" className={`${className} print:hidden`} onClick={() => window.print()}>{label}</button>;
}
