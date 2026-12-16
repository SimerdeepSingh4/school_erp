export const RESULTS_REVIEW_PERMISSION = "results.review";
export const RESULTS_PUBLISH_PERMISSION = "results.publish";

/** Future assessment actions must check their exact permission on the actor. */
export function hasAssessmentPermission(actor, permission) {
  return Array.isArray(actor?.permissions) && actor.permissions.includes(permission);
}
