"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAvatarAction } from "./actions";

// The one place on the Home page that needs JavaScript: the photo is shrunk
// in the browser (to 400px, as a JPEG) before it is sent, so a phone camera
// picture of several megabytes never reaches the server or the database.

const SIZE = 400;

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  // Centre-crop to a square.
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("no blob");
  return blob;
}

export function AvatarUploader() {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMessage(null);
    startTransition(async () => {
      let blob: Blob;
      try {
        blob = await shrink(file);
      } catch {
        setMessage("That file could not be read as a photo.");
        return;
      }
      const form = new FormData();
      form.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
      const result = await saveAvatarAction(form);
      if (result.error) setMessage(result.error);
      else router.refresh();
    });
  }

  return (
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} className="sr-only" aria-label="Choose a photo" data-testid="avatar-input" />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        className="text-xs font-semibold text-info-fg underline-offset-2 hover:underline disabled:opacity-50"
      >
        {pending ? "Saving…" : "Change photo"}
      </button>
      {message ? (
        <p role="alert" className="mt-1 text-xs text-danger-fg">
          {message}
        </p>
      ) : null}
    </div>
  );
}
