"use client";

export function PrintButton() {
  return (
    <button
      className="print-button"
      onClick={() => window.print()}
      type="button"
    >
      印刷する
    </button>
  );
}
