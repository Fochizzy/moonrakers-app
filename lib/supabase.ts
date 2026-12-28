import { createClient, processLock, type SupabaseClient } from "@supabase/supabase-js";

type SupabaseEnv = {
  url: string;
  publishableKey: string;
};

type SupabaseEnvSource = Record<string, string | undefined>;

type SessionStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

type NativeBindings = {
  AppState: {
    addEventListener: (
      type: "change",
      listener: (state: string) => void,
    ) => unknown;
  };
  AsyncStorage: SessionStorage;
  platformOs: string;
};

function isReactNativeRuntime() {
  return typeof navigator !== "undefined" && navigator.product === "ReactNative";
}

// Expo's web export embeds the same app manifest as the native build, so the
// browser app resolves app.config.js's public Supabase defaults exactly like
// Android does instead of requiring EXPO_PUBLIC_* to be inlined at build time.
function isBrowserRuntime() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

// Left unset in a browser, supabase-js (2.107+) coordinates refreshes without a
// lock: one refresh at a time per tab, and a commit guard that drops a rotated
// session if another tab replaced it first, so two open tabs cannot both spend
// the same refresh token. Passing a lock opts back into the deprecated mutex
// path (see @supabase/auth-js migrations/lockless-coordination.md).
// processLock is kept where there is no Web Locks API: React Native, Node and
// older browsers, which this code has always given it.
function usesBrowserAuthLock() {
  return (
    isBrowserRuntime() &&
    !isReactNativeRuntime() &&
    typeof navigator !== "undefined" &&
    typeof navigator.locks?.request === "function"
  );
}

function loadExpoExtraSupabaseEnv(): SupabaseEnvSource {
  if (!isReactNativeRuntime() && !isBrowserRuntime()) {
    return {};
  }

  try {
    const constantsModule = require("expo-constants") as typeof import("expo-constants");
    const Constants = constantsModule.default;
    const extra = (Constants.expoConfig?.extra ?? {}) as Record<
      string,
      string | null | undefined
    >;

    return {
      EXPO_PUBLIC_SUPABASE_URL:
        typeof extra.EXPO_PUBLIC_SUPABASE_URL === "string"
          ? extra.EXPO_PUBLIC_SUPABASE_URL
          : undefined,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
        typeof extra.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY === "string"
          ? extra.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          : undefined,
    };
  } catch {
    return {};
  }
}

export function loadProcessSupabaseEnv(): SupabaseEnvSource {
  return {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

function readEnvValue(
  key: keyof SupabaseEnvSource,
  ...sources: SupabaseEnvSource[]
) {
  for (const source of sources) {
    const value = String(source[key] ?? "").trim();
    if (value) {
      return value;
    }
  }

  return "";
}

export function readSupabaseEnv(
  source?: SupabaseEnvSource,
  fallbackSource: SupabaseEnvSource = loadExpoExtraSupabaseEnv(),
): SupabaseEnv {
  // Resolve per key rather than spreading: loadProcessSupabaseEnv always owns
  // both keys, so a spread would overwrite the expo-extra fallback with
  // undefined whenever the value was not inlined into process.env.
  const primarySource = source ?? loadProcessSupabaseEnv();

  const url = readEnvValue(
    "EXPO_PUBLIC_SUPABASE_URL",
    primarySource,
    fallbackSource,
  );
  const publishableKey = readEnvValue(
    "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    primarySource,
    fallbackSource,
  );

  if (!url) {
    throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL");
  }

  if (!publishableKey) {
    throw new Error("Missing EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }

  return { url, publishableKey };
}

export const NETWORK_FAILURE_MESSAGE =
  "Can't reach the Moonrakers server right now. Check your connection, then pull to refresh.";

const NETWORK_FAILURE_PATTERNS = [
  "Failed to fetch",
  "Network request failed",
  "NetworkError when attempting to fetch",
  "Load failed",
  "ERR_INTERNET_DISCONNECTED",
];

function isNetworkFailureMessage(message: string) {
  return NETWORK_FAILURE_PATTERNS.some((pattern) => message.includes(pattern));
}

function looksLikeStackTrace(text: string) {
  return /\n\s+at\s/.test(text) || /\bat .+:\d+:\d+\)?/.test(text);
}

export function formatSupabaseConfigError(error: unknown) {
  let message = "";
  const analyticsRpcNames = [
    "get_analytics_home",
    "get_stats_screen",
    "get_insights_screen",
    "get_chart_setup",
    "get_chart_dataset",
    "refresh_server_authored_analytics",
  ];

  if (error instanceof Error) {
    message = error.message;
  } else if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const objectMessage =
      typeof record.message === "string" ? record.message.trim() : "";
    const details =
      typeof record.details === "string" ? record.details.trim() : "";
    const hint = typeof record.hint === "string" ? record.hint.trim() : "";

    // supabase-js puts a JavaScript stack trace in `details` when the request
    // never reached the server. A stack is for the console, not the screen.
    const readableDetails = looksLikeStackTrace(details) ? "" : details;
    message = [objectMessage, readableDetails, hint].filter(Boolean).join(" ");
  } else {
    message = String(error ?? "").trim();
  }

  if (isNetworkFailureMessage(message)) {
    return NETWORK_FAILURE_MESSAGE;
  }

  if (looksLikeStackTrace(message)) {
    message = message.split("\n")[0]?.trim() ?? "";
  }

  if (
    message.includes("EXPO_PUBLIC_SUPABASE_URL") ||
    message.includes("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
  ) {
    return "Missing local Supabase config. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart Metro with npx expo start -c.";
  }

  if (
    message.includes("player_name") &&
    (message.includes("column") || message.includes("schema cache"))
  ) {
    return "This Supabase project does not match the Moonrakers schema yet. The app expects public.profiles.player_name, but the connected project is missing that column.";
  }

  if (
    message.includes("deleted_at") &&
    (message.includes("column") || message.includes("schema cache"))
  ) {
    return "This Moonrakers Supabase project is missing the latest profile-delete schema update. Restart Metro with a clear cache so the client fallback loads, or apply the deleted_at migration to the Moonrakers database.";
  }

  if (
    analyticsRpcNames.some((name) => message.includes(name)) &&
    (
      message.includes("schema cache") ||
      message.includes("permission denied for function")
    )
  ) {
    return "This Moonrakers analytics view is out of sync with the connected Supabase backend. Apply the latest analytics schema update or refresh the PostgREST schema cache, then restart the app with a cleared cache.";
  }

  if (message.includes("display_name") && message.includes("already exists")) {
    return "Display name already in use. Please choose a unique display name.";
  }

  return message || "Unable to connect to Supabase.";
}

type RedirectUrlParams = {
  type?: "email" | "recovery";
};

type RedirectUrlRuntime = {
  currentOrigin?: string | null;
};

function resolveBrowserOrigin() {
  if (typeof window === "undefined" || typeof window.location?.origin !== "string") {
    return null;
  }

  const origin = window.location.origin.trim().replace(/\/+$/, "");
  if (!origin || !/^https?:\/\//i.test(origin)) {
    return null;
  }

  return origin;
}

export function buildSupabaseRedirectUrl(
  scheme = "moonrakers",
  params: RedirectUrlParams = {},
  runtime: RedirectUrlRuntime = {},
) {
  const explicitOrigin = typeof runtime.currentOrigin === "string"
    ? runtime.currentOrigin.trim().replace(/\/+$/, "")
    : "";
  const browserOrigin = explicitOrigin || resolveBrowserOrigin();
  const baseUrl = browserOrigin
    ? `${browserOrigin}/auth/callback`
    : `${scheme}://auth/callback`;
  const queryParams = new URLSearchParams();
  if (browserOrigin && process.env.EXPO_BASE_URL === "/app" && params.type !== "recovery") {
    queryParams.set("next", "/app/");
  }

  if (params.type) {
    queryParams.set("type", params.type);
  }

  const query = queryParams.toString();
  return query ? `${baseUrl}?${query}` : baseUrl;
}

function loadNativeBindings(): NativeBindings | null {
  if (typeof navigator === "undefined" || navigator.product !== "ReactNative") {
    return null;
  }

  require("react-native-url-polyfill/auto");
  const { AppState, Platform } = require("react-native") as typeof import("react-native");
  const asyncStorageModule = require("@react-native-async-storage/async-storage") as typeof import("@react-native-async-storage/async-storage");

  return {
    AppState,
    AsyncStorage: asyncStorageModule.default,
    platformOs: Platform.OS,
  };
}

let supabaseClient: SupabaseClient | null = null;
let isNativeAutoRefreshBound = false;

export function createSupabaseClient(
  source?: SupabaseEnvSource,
) {
  const env = readSupabaseEnv(source);
  // The dashboard's browser and server clients use the same host-only cookies.
  // Keep standalone web sessions in their original browser storage.
  if (isBrowserRuntime() && process.env.EXPO_BASE_URL === "/app") {
    const { createBrowserClient } = require("@supabase/ssr") as typeof import("@supabase/ssr");
    return createBrowserClient(env.url, env.publishableKey, { auth: { detectSessionInUrl: false } });
  }
  const nativeBindings = loadNativeBindings();

  const client = createClient(env.url, env.publishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      ...(usesBrowserAuthLock() ? {} : { lock: processLock }),
      ...(nativeBindings && nativeBindings.platformOs !== "web"
        ? { storage: nativeBindings.AsyncStorage }
        : {}),
    },
  });

  if (
    nativeBindings &&
    nativeBindings.platformOs !== "web" &&
    !isNativeAutoRefreshBound
  ) {
    nativeBindings.AppState.addEventListener("change", (state) => {
      if (state === "active") {
        client.auth.startAutoRefresh();
        return;
      }

      client.auth.stopAutoRefresh();
    });
    isNativeAutoRefreshBound = true;
  }

  return client;
}

export function getSupabaseClient(
  source?: SupabaseEnvSource,
) {
  if (source) {
    return createSupabaseClient(source);
  }

  if (!supabaseClient) {
    supabaseClient = createSupabaseClient();
  }

  return supabaseClient;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, property) {
    const client = getSupabaseClient();
    const value = Reflect.get(client as object, property);

    return typeof value === "function" ? value.bind(client) : value;
  },
}) as SupabaseClient;
