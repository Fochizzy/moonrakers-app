import React, {useEffect, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {flightCardThumbnail} from "@moonrakers/analytics-contract";
import {placeCardPreview} from "@/components/analytics/cardPreviewPlacement";
import {colors} from "@/theme/colors";

/** Shows the card large beside its small picture while a mouse is on it, or while it has keyboard focus. */
export default function CardHoverPreview({art, children}: {art: string; children: ReactNode}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<ReturnType<typeof placeCardPreview> | null>(null);
  const hide = () => setPlace(null);
  function show() {
    const box = anchor.current?.getBoundingClientRect();
    if (!box) return;
    const small = anchor.current?.querySelector("img");
    const ratio = small?.naturalWidth && small.naturalHeight ? small.naturalWidth / small.naturalHeight : box.width / box.height;
    setPlace(placeCardPreview(box, ratio, {width: window.innerWidth, height: window.innerHeight}));
  }
  const open = place !== null;
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return <div ref={anchor} style={{display: "flex", flexShrink: 0}}
    onPointerEnter={event => { if (event.pointerType !== "touch") show(); }} onPointerLeave={hide}
    onFocus={event => { if (event.target.matches(":focus-visible")) show(); }} onBlur={hide}>
    {children}
    {/* The small picture shows at once, and the large one covers it when it has loaded. */}
    {place && createPortal(<div aria-hidden data-testid="card-preview" style={{position: "fixed", ...place, zIndex: 1000, pointerEvents: "none",
      borderRadius: 14, overflow: "hidden", backgroundColor: colors.background.deep,
      backgroundImage: `url("${art}"), url("${flightCardThumbnail(art)}")`, backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat",
      boxShadow: `0 12px 40px ${colors.background.deep}`, outline: `1px solid ${colors.border.strong}`}}/>, document.body)}
  </div>;
}
