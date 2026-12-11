/** Staff sign in as `<username>@<shopcode>.pos.local` with their PIN as the password. */
export function staffEmail(shopCode: string, username: string) {
  return `${username.trim().toLowerCase()}@${shopCode.trim().toLowerCase()}.pos.local`;
}
