import { useState } from "react";
import { useMutation } from "@/lib/live";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { dominantColor } from "@/lib/color";
import { isPending } from "@/lib/optimistic";

type Props = {
  bookId?: Id<"books">;
  title: string;
  authors?: string[];
  coverUrl?: string | null;
  color?: string;
  /** Width / height of the cover, when known. Its space is held at this shape until the image is in. */
  aspect?: number;
  tilt?: boolean;
  className?: string;
  sizes?: string;
  /** On screen as the page opens: fetch and decode with the first paint rather than after it. */
  eager?: boolean;
  /** Page count; thicker books cast a longer shadow. */
  pages?: number;
};

/** Shrinks the title on a drawn cover when its longest word would not fit on one line (about 12 letters do). */
const titleScale = (title: string) => Math.min(1, 12 / Math.max(...title.split(/\s|(?<=-)/).map((w) => w.length)));

/** A cover rendered as a closed hardcover: spine + hinge, back board lip, a real shadow that deepens with page count. */
export function Book({ bookId, title, authors, coverUrl, color, aspect, tilt, className, eager, pages }: Props) {
  const [failed, setFailed] = useState(false);
  const setColor = useMutation(api.books.setCoverColor);
  const setAspect = useMutation(api.books.setCoverAspect);
  const showImg = coverUrl && !failed;
  return (
    <div className={clsx("book", tilt && "tilt", className)} style={{ ["--c" as string]: color ?? "#7a6a58", ...(pages ? { ["--pp" as string]: pages } : {}) }}>
      {showImg ? (
        <img
          src={coverUrl}
          alt={`Cover of ${title}`}
          crossOrigin="anonymous"
          // Hold the cover's box before it loads (most covers are near 2:3). The image's own shape wins once it is in.
          width={Math.round((aspect ?? 2 / 3) * 10000)}
          height={10000}
          loading={eager ? "eager" : "lazy"}
          decoding={eager ? "sync" : "async"}
          draggable={false}
          onError={() => setFailed(true)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth < 20) return setFailed(true);
            if (!bookId || isPending(bookId)) return;
            if (!color) {
              const c = dominantColor(img);
              if (c) void setColor({ bookId, color: c });
            }
            const shape = Math.round((img.naturalWidth / img.naturalHeight) * 10000) / 10000;
            // Until the backend has this function a call fails; the cover then keeps the default shape.
            if (Math.abs(shape - (aspect ?? 0)) > 0.001) void setAspect({ bookId, aspect: shape }).catch(() => {});
          }}
        />
      ) : (
        <div className="book-blank" role="img" aria-label={`${title}, no cover`}>
          <span className="book-title" style={{ ["--fit" as string]: titleScale(title) }}>{title}</span>
          <span className="book-author">{authors?.[0]}</span>
        </div>
      )}
      <span className="book-board" aria-hidden />
      <span className="book-shadow" aria-hidden />
    </div>
  );
}
