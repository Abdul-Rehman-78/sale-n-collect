/** Keep parties the user just added when the editor lookup payload arrives. */
export function mergeById<T extends { id: string }>(local: T[], incoming: T[]): T[] {
  const ids = new Set(incoming.map((row) => row.id));
  return [...incoming, ...local.filter((row) => !ids.has(row.id))];
}
