import { db } from "@/lib/db";
import { DEFAULT_AVATAR_STYLE } from "@/lib/avatar-styles";
import { FISCALIZE_AUDIT_ENTITY, buildApprovalThread, type ApprovalThreadEvent, type ApprovalThreadSource, type AuditEventRow } from "@/lib/fiscalize-thread";
import { getAvatarStylesForUsers } from "@/lib/user-profile";

/**
 * Loads the message threads for many approvals at once: one audit query, then one lookup for
 * every actor's name and avatar. Keys are approval ids; approvals with no events map to [].
 */
export async function loadFiscalizeThreads(rows: ApprovalThreadSource[]): Promise<Map<string, ApprovalThreadEvent[]>> {
  const result = new Map<string, ApprovalThreadEvent[]>();
  if (!rows.length) return result;

  const ids = rows.map((row) => row.id);
  const audits = await db.auditEvent.findMany({
    where: { entity: FISCALIZE_AUDIT_ENTITY, entityId: { in: ids } },
    orderBy: { createdAt: "asc" },
  });
  const auditsById = new Map<string, AuditEventRow[]>();
  for (const audit of audits) {
    const list = auditsById.get(audit.entityId) ?? [];
    list.push(audit);
    auditsById.set(audit.entityId, list);
  }

  const raw = rows.map((row) => ({ row, events: buildApprovalThread(row, auditsById.get(row.id) ?? []) }));
  const actorIds = [...new Set(raw.flatMap(({ events }) => events.map((event) => event.actorId).filter((id): id is string => Boolean(id))))];
  const [users, styles] = await Promise.all([
    actorIds.length ? db.appUser.findMany({ where: { id: { in: actorIds } }, select: "id,name" }) : [],
    getAvatarStylesForUsers(actorIds),
  ]);
  const nameById = new Map(users.map((user) => [user.id, user.name]));

  for (const { row, events } of raw) {
    result.set(
      row.id,
      events.map((event) => ({
        ...event,
        actorName: (event.actorId && nameById.get(event.actorId)) || "A team member",
        actorAvatarStyle: (event.actorId && styles.get(event.actorId)) || DEFAULT_AVATAR_STYLE,
      })),
    );
  }
  return result;
}

/** Loads one approval's message thread with each actor's name and avatar. */
export async function loadFiscalizeThread(row: ApprovalThreadSource): Promise<ApprovalThreadEvent[]> {
  const threads = await loadFiscalizeThreads([row]);
  return threads.get(row.id) ?? [];
}
