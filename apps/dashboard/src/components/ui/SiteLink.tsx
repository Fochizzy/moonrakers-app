import type { ComponentPropsWithoutRef } from "react";
import Link from "next/link";

type Props = ComponentPropsWithoutRef<"a"> & { href: string };

// App routes belong to Expo Router. A document navigation lets it take over.
export function SiteLink({ href, ...props }: Props) {
  return href.startsWith("/app/")
    ? <a href={href} {...props} />
    : <Link href={href} {...props} />;
}
