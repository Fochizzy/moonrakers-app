import { companionHref } from "@/lib/companion";

export function FullAppLink() {
  return (
    <a className="btn btn--primary" href={companionHref()}>
      Open full app
    </a>
  );
}
