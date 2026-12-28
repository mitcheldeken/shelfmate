/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as boards from "../boards.js";
import type * as books from "../books.js";
import type * as council from "../council.js";
import type * as exporter from "../exporter.js";
import type * as feedback from "../feedback.js";
import type * as http from "../http.js";
import type * as lib from "../lib.js";
import type * as library from "../library.js";
import type * as lists from "../lists.js";
import type * as mcp from "../mcp.js";
import type * as profile from "../profile.js";
import type * as restore from "../restore.js";
import type * as sources from "../sources.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  boards: typeof boards;
  books: typeof books;
  council: typeof council;
  exporter: typeof exporter;
  feedback: typeof feedback;
  http: typeof http;
  lib: typeof lib;
  library: typeof library;
  lists: typeof lists;
  mcp: typeof mcp;
  profile: typeof profile;
  restore: typeof restore;
  sources: typeof sources;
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

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
