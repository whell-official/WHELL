"use client";
import { useCallback, useEffect, useState } from "react";
import { ImageOff, LoaderCircle, Lock } from "lucide-react";
import { resolveMediaSrc } from "@/lib/storage/media-preview";

export interface SecureMediaImageProps {
  previewUrl?: string | null;
  publicUrl?: string | null;
  alt?: string;
  name?: string;
  className?: string;
}

export function SecureMediaImage({
  previewUrl,
  publicUrl,
  alt = "",
  name,
  className = "h-full w-full object-cover",
}: SecureMediaImageProps) {
  const [src, setSrc] = useState<string | null>(() => publicUrl || null);
  const [status, setStatus] = useState<"loading" | "ready" | "forbidden" | "error">(
    publicUrl ? "ready" : previewUrl ? "loading" : "error"
  );
  const [retried, setRetried] = useState(false);

  const load = useCallback(async () => {
    if (publicUrl) {
      setSrc(publicUrl);
      setStatus("ready");
      return;
    }
    if (!previewUrl) {
      setSrc(null);
      setStatus("error");
      return;
    }
    setStatus("loading");
    const result = await resolveMediaSrc({ previewUrl, publicUrl: null });
    if (result.ok) {
      setSrc(result.src);
      setStatus("ready");
    } else {
      setSrc(null);
      setStatus(result.reason === "forbidden" ? "forbidden" : "error");
    }
  }, [previewUrl, publicUrl]);

  useEffect(() => {
    setRetried(false);
    void load();
  }, [load]);

  const handleImageError = async () => {
    // Recover from an expired presigned URL by requesting a fresh one once.
    if (!publicUrl && previewUrl && !retried) {
      setRetried(true);
      const refreshed = await resolveMediaSrc({ previewUrl, publicUrl: null });
      if (refreshed.ok) {
        setSrc(refreshed.src);
        setStatus("ready");
        return;
      }
      setStatus(refreshed.reason === "forbidden" ? "forbidden" : "error");
      return;
    }
    setStatus("error");
  };

  if (status === "loading") {
    return (
      <div className="flex h-full w-full items-center justify-center text-[var(--muted)]" aria-label={`Loading ${name || "preview"}`}>
        <LoaderCircle size={18} className="animate-spin" />
      </div>
    );
  }

  if (status === "forbidden") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[var(--muted)]">
        <Lock size={16} />
        <span className="text-[10px]">Restricted</span>
      </div>
    );
  }

  if (status === "error" || !src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[var(--faint)]">
        <ImageOff size={16} />
        <span className="text-[10px]">Preview unavailable</span>
      </div>
    );
  }

  return <img src={src} alt={alt} className={className} onError={() => void handleImageError()} />;
}
