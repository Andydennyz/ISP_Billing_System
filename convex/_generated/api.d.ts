/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as audit_logs from "../audit_logs.js";
import type * as authorization from "../authorization.js";
import type * as credential_crypto from "../credential_crypto.js";
import type * as dashboard from "../dashboard.js";
import type * as financials from "../financials.js";
import type * as http from "../http.js";
import type * as http_utils from "../http_utils.js";
import type * as network from "../network.js";
import type * as notifications from "../notifications.js";
import type * as onboarding from "../onboarding.js";
import type * as packages from "../packages.js";
import type * as payment_helpers from "../payment_helpers.js";
import type * as payment_utils from "../payment_utils.js";
import type * as payments from "../payments.js";
import type * as portal from "../portal.js";
import type * as radius from "../radius.js";
import type * as radius_helpers from "../radius_helpers.js";
import type * as reports from "../reports.js";
import type * as router_health from "../router_health.js";
import type * as router_network from "../router_network.js";
import type * as router_onboarding from "../router_onboarding.js";
import type * as router_routes from "../router_routes.js";
import type * as routers from "../routers.js";
import type * as server_routes from "../server_routes.js";
import type * as servers from "../servers.js";
import type * as sessions from "../sessions.js";
import type * as settings from "../settings.js";
import type * as sms from "../sms.js";
import type * as subscribers from "../subscribers.js";
import type * as tickets from "../tickets.js";
import type * as transactions from "../transactions.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  audit_logs: typeof audit_logs;
  authorization: typeof authorization;
  credential_crypto: typeof credential_crypto;
  dashboard: typeof dashboard;
  financials: typeof financials;
  http: typeof http;
  http_utils: typeof http_utils;
  network: typeof network;
  notifications: typeof notifications;
  onboarding: typeof onboarding;
  packages: typeof packages;
  payment_helpers: typeof payment_helpers;
  payment_utils: typeof payment_utils;
  payments: typeof payments;
  portal: typeof portal;
  radius: typeof radius;
  radius_helpers: typeof radius_helpers;
  reports: typeof reports;
  router_health: typeof router_health;
  router_network: typeof router_network;
  router_onboarding: typeof router_onboarding;
  router_routes: typeof router_routes;
  routers: typeof routers;
  server_routes: typeof server_routes;
  servers: typeof servers;
  sessions: typeof sessions;
  settings: typeof settings;
  sms: typeof sms;
  subscribers: typeof subscribers;
  tickets: typeof tickets;
  transactions: typeof transactions;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
