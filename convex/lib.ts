import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { customAction, customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { action, mutation, query } from "./_generated/server";

async function requireOwner(ctx: Parameters<typeof getAuthUserId>[0]) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Not signed in");
  return userId;
}

/** Every public function is owner-only. */
export const ownerQuery = customQuery(query, customCtx(async (ctx) => ({ userId: await requireOwner(ctx) })));
export const ownerMutation = customMutation(mutation, customCtx(async (ctx) => ({ userId: await requireOwner(ctx) })));
export const ownerAction = customAction(action, customCtx(async (ctx) => ({ userId: await requireOwner(ctx as never) })));
