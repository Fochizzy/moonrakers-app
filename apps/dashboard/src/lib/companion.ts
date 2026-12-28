import { APP_ROUTES, type AppRoute } from "../../../../utils/appRoutes";

export { APP_ROUTES };

export function companionHref(route: AppRoute = APP_ROUTES.home) {
  return "/app" + route;
}
