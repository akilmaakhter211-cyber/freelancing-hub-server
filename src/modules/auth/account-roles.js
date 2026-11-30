export const ACCOUNT_ROLES = ["freelancer", "client"];

export function accountRoleQuery(role, userPath = "") {
  const prefix = userPath ? `${userPath}.` : "";
  const rolesPath = `${prefix}roles`;
  const rolePath = `${prefix}role`;

  return {
    $or: [
      { [rolesPath]: role },
      {
        $and: [
          { [rolesPath]: { $exists: false } },
          { [rolePath]: role },
        ],
      },
    ],
  };
}

export function normalizeAccountRoles(user, additionalRoles = []) {
  return [
    ...new Set(
      [
        ...(Array.isArray(user.roles) ? user.roles : []),
        user.role,
        user.preferredRole,
        ...additionalRoles,
      ].filter((role) => ACCOUNT_ROLES.includes(role))
    ),
  ];
}
