export function hasPermission(user, permission) {
  return Array.isArray(user?.permissions) && user.permissions.includes(permission);
}

export function hasAnyPermission(user, permissions = []) {
  return permissions.some((permission) => hasPermission(user, permission));
}

export function scopeAllows(user, scopeType, scopeId) {
  const values = user?.scopes?.[scopeType];
  if (!Array.isArray(values)) return false;
  return values.includes("*") || values.includes(scopeType) || values.includes(String(scopeId));
}
