"use client";

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { barcodeFormat, type BarcodeType } from "@/lib/barcode";

/** A bar this wide still scans off a 203 dpi label printer; wider only wastes label. */
const MODULE_MM = 0.33;

/** The bars of a code, as tall as the box they are put in. */
export function BarcodeImage({ value, type = "auto" }: { value: string; type?: BarcodeType }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    try {
      JsBarcode(svg, value, { format: barcodeFormat(value, type), displayValue: false, flat: true, margin: 0, width: 1, height: 40 });
      // One unit is one bar width, so the code keeps its natural size on a wide label.
      svg.style.width = `min(100%, ${svg.viewBox.baseVal.width * MODULE_MM}mm)`;
      svg.style.height = "100%";
    } catch {
      // Letters no barcode can carry, such as Bangla: the number is still printed.
      svg.replaceChildren();
    }
  }, [value, type]);
  return <svg ref={ref} preserveAspectRatio="none" aria-hidden />;
}
