import type {ReactNode} from "react";

/** Phones have no pointer to hover with. There, pressing the picture opens it; the website's version is CardHoverPreview.web.tsx. */
export default function CardHoverPreview({children}: {art: string; children: ReactNode}) {
  return children;
}
