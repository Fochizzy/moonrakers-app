import type { CSSProperties, ReactNode } from "react";

export function TableScroll({
  children,
  label,
  style,
}: {
  children: ReactNode;
  label: string;
  style?: CSSProperties;
}) {
  return (
    <div aria-label={label} className="table-scroll" role="region" style={style} tabIndex={0}>
      {children}
    </div>
  );
}
