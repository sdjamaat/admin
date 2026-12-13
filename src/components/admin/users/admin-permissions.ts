// Admin panel modules an admin can be given access to.
// Keys match the "permissions" map on each document in "admins".
export const ADMIN_PERMISSIONS = [
  { key: "manage_user_accounts", label: "Manage User Accounts" },
  { key: "manage_admin_accounts", label: "Manage Admin Accounts" },
  { key: "fmb", label: "Faiz-ul-Mawaid" },
] as const
