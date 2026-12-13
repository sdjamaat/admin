// Admin panel modules an admin can be given access to.
// Keys match the "permissions" map on each document in "admins".
export const ADMIN_PERMISSIONS = [
  {
    key: "manage_user_accounts",
    label: "Manage User Accounts",
    description: "View, edit and delete member accounts",
  },
  {
    key: "manage_admin_accounts",
    label: "Manage Admin Accounts",
    description: "Add admins and change what they can access",
  },
  {
    key: "fmb",
    label: "Faiz-ul-Mawaid",
    description: "Menus, enrollments, submissions and labels",
  },
  {
    key: "manage_links",
    label: "Manage Links (RSVP)",
    description: "Choose where sandiegojamaat.net/rsvp sends people",
  },
] as const
