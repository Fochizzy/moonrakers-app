import { redirect } from "next/navigation";
import { APP_ROUTES, companionHref } from "@/lib/companion";

export default function CombosPage() {
  redirect(companionHref(APP_ROUTES.combos));
}
