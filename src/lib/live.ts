/**
 * The app's two data hooks. Use these instead of `convex/react`'s:
 *
 * - `useQuery` answers from this device's snapshot until the live result is in, so a screen that has been seen
 *   before never waits for the network. It also holds off asking until the session is confirmed, which is what
 *   lets the shell render before sign-in has been checked.
 * - `useMutation` applies the mutation's optimistic update (see optimistic.ts), so a change shows as it is made.
 */
import { useEffect, useMemo } from "react";
import { useConvexAuth, useMutation as useConvexMutation, useQuery as useConvexQuery, type OptionalRestArgsOrSkip, type ReactMutation } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { recall, remember } from "./cache";
import { optimisticUpdateFor } from "./optimistic";

export function useQuery<Q extends FunctionReference<"query">>(query: Q, ...args: OptionalRestArgsOrSkip<Q>): Q["_returnType"] | undefined {
  const { isAuthenticated } = useConvexAuth();
  const skip = args[0] === "skip";
  const live = useConvexQuery(query, ...((isAuthenticated ? args : ["skip"]) as OptionalRestArgsOrSkip<Q>));
  const key = skip ? null : `${getFunctionName(query)}:${JSON.stringify(args[0] ?? {})}`;
  useEffect(() => {
    if (key !== null && live !== undefined) remember(key, live);
  }, [key, live]);
  if (live !== undefined || key === null) return live;
  return recall<Q["_returnType"]>(key);
}

export function useMutation<M extends FunctionReference<"mutation">>(mutation: M): ReactMutation<M> {
  const mutate = useConvexMutation(mutation);
  return useMemo(() => {
    const update = optimisticUpdateFor(mutation);
    return update ? mutate.withOptimisticUpdate(update) : mutate;
  }, [mutate, mutation]);
}
