import { defineGame } from "@backline/server-sdk";

/**
 * Forks replace this module with their game schemas, event handlers, and
 * initial state. Backline deliberately supplies no game rules here.
 */
export const game = defineGame({
  createInitialState: () => ({})
});
