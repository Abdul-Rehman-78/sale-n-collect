export function isLaunchingSoonPath(path: string) {
  if (path.startsWith("/hr/")) return false;
  if (path.startsWith("/cash/")) return true;
  if (path === "/journal" || path.startsWith("/journal/")) return true;
  if (path.startsWith("/assets/")) return true;
  if (path.startsWith("/reports/")) return true;
  if (path === "/maintain/asset-categories" || path.startsWith("/maintain/asset-categories/")) {
    return true;
  }
  return false;
}
