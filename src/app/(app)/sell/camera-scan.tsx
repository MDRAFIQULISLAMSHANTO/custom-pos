"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (options: { formats: string[] }) => Detector;

/** Phone camera fallback using the browser's built-in BarcodeDetector (Chrome on Android). */
export function CameraScan({ open, onOpenChange, onCode }: { open: boolean; onOpenChange: (open: boolean) => void; onCode: (code: string) => void }) {
  const t = useTranslations("sell");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const Ctor = typeof window === "undefined" ? undefined : (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  const unsupported = failed || !Ctor || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!open || !Ctor || !navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    const detector = new Ctor({ formats: ["ean_13", "ean_8", "code_128", "upc_a", "upc_e", "code_39"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!videoRef.current || stopped) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const tick = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            if (found[0]?.rawValue) {
              onCode(found[0].rawValue);
              onOpenChange(false);
              return;
            }
          } catch {
            // keep scanning
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, onCode, onOpenChange, Ctor]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("cameraTitle")}</DialogTitle>
        </DialogHeader>
        {unsupported ? (
          <p className="text-sm text-muted-foreground">{t("cameraUnsupported")}</p>
        ) : (
          <video ref={videoRef} className="aspect-[4/3] w-full rounded-2xl bg-black object-cover" muted playsInline />
        )}
      </DialogContent>
    </Dialog>
  );
}
