import { redirect } from "next/navigation";
import { APP_ROUTES, companionHref } from "@/lib/companion";

export default function BuildLabPage() {
  redirect(companionHref(APP_ROUTES.buildLab));
}
