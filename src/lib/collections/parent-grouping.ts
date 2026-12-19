export type GroupingPartyType = "company" | "employee" | "individual";

export type GroupingReceivable = {
  id: string;
  partyName: string;
  partyType: GroupingPartyType;
  taxId: string;
  parentId?: string | null;
  referenceNo?: string;
  contactPhone?: string | null;
  deletedAt?: string | null;
};

export type GroupingParent = {
  id: string;
  name: string;
  entityType: "company" | "organization" | "family";
  memberTaxIds: string[];
};

export type ParentGroupMemberSuggestion = {
  id: string;
  partyName: string;
  referenceNo: string;
  contactPhone?: string;
  checked: boolean;
};

export type ParentGroupSuggestion = {
  key: string;
  mode: "create" | "existing";
  parentId: string | null;
  name: string;
  entityType: "company" | "family";
  members: ParentGroupMemberSuggestion[];
};

const LEGAL_TOKENS = new Set([
  "pvt", "private", "ltd", "limited", "smc", "co", "company", "corporation",
  "inc", "llc", "plc", "and", "the", "sons", "brothers",
]);

type Lane = "company" | "person";
type Rank = "high" | "medium" | "none";

type Prepared = GroupingReceivable & {
  taxKey: string | null;
  lane: Lane;
  tokens: string[];
};

type Cluster = {
  rows: Prepared[];
  taxKey: string | null;
  lane: Lane | "mixed";
};

export function suggestParentGroups(input: {
  receivables: GroupingReceivable[];
  parents: GroupingParent[];
  onlyIds?: string[];
}): ParentGroupSuggestion[] {
  const only = input.onlyIds ? new Set(input.onlyIds) : null;
  const candidates = input.receivables
    .filter((row) => !row.parentId && !row.deletedAt && row.partyName.trim())
    .filter((row) => !only || only.has(row.id))
    .map(prepare)
    .filter((row) => row.tokens.length > 0);

  const byTax = new Map<string, Prepared[]>();
  const loose: Prepared[] = [];
  for (const row of candidates) {
    if (!row.taxKey) {
      loose.push(row);
      continue;
    }
    const list = byTax.get(row.taxKey) ?? [];
    list.push(row);
    byTax.set(row.taxKey, list);
  }

  const clusters: Cluster[] = [];
  for (const [taxKey, rows] of byTax) {
    if (rows.length < 2) {
      loose.push(rows[0]!);
      continue;
    }
    clusters.push({ rows, taxKey, lane: laneOf(rows) });
  }

  const stillLoose: Prepared[] = [];
  for (const row of loose) {
    const match = bestCluster(row, clusters);
    if (!match) {
      stillLoose.push(row);
      continue;
    }
    admit(match, row);
  }

  for (const row of stillLoose) {
    const match = bestCluster(row, clusters);
    if (match) {
      admit(match, row);
      continue;
    }
    clusters.push({ rows: [row], taxKey: row.taxKey, lane: row.lane });
  }

  const suggestions: ParentGroupSuggestion[] = [];
  for (const cluster of clusters) {
    const parent = matchExistingParent(cluster, input.parents);
    if (cluster.rows.length < 2 && !parent) continue;
    const anchor = [...cluster.rows].sort((left, right) => right.partyName.length - left.partyName.length)[0]!;
    const hasCompany = cluster.rows.some((row) => row.lane === "company");
    suggestions.push({
      key: parent ? `existing:${parent.id}` : `create:${cluster.rows.map((row) => row.id).sort().join(",")}`,
      mode: parent ? "existing" : "create",
      parentId: parent?.id ?? null,
      name: parent?.name ?? anchor.partyName.trim(),
      entityType: parent ? (parent.entityType === "family" ? "family" : "company") : hasCompany ? "company" : "family",
      members: [...cluster.rows]
        .sort((left, right) => left.partyName.localeCompare(right.partyName))
        .map((row) => ({
          id: row.id,
          partyName: row.partyName,
          referenceNo: row.referenceNo || row.id,
          contactPhone: row.contactPhone ?? "",
          checked: memberIsHigh(row, cluster, anchor),
        })),
    });
  }

  return suggestions.sort((left, right) => left.name.localeCompare(right.name));
}

export function receivableIdsToLink(
  requestedIds: string[],
  rows: { id: string; parentId: string | null; deletedAt?: string | null }[],
): string[] {
  const wanted = new Set(requestedIds);
  return rows.filter((row) => wanted.has(row.id) && !row.parentId && !row.deletedAt).map((row) => row.id);
}

function prepare(row: GroupingReceivable): Prepared {
  return {
    ...row,
    taxKey: taxKey(row.taxId),
    lane: row.partyType === "company" ? "company" : "person",
    tokens: nameTokens(row.partyName),
  };
}

function taxKey(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 13) return `cnic:${digits}`;
  if (digits.length === 7) return `ntn:${digits}`;
  if (digits.length === 8) return `ntn:${digits.slice(0, 7)}`;
  return null;
}

function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((token) => token && !LEGAL_TOKENS.has(token));
}

function relation(left: string[], right: string[]): Rank {
  if (!left.length || !right.length) return "none";
  if (left.join("") === right.join("")) return "high";
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length >= 2 && orderedSubset(shorter, longer)) return "high";
  const shared = left.filter((token) => right.includes(token));
  const uniqueShared = new Set(shared).size;
  if (uniqueShared >= 2) {
    const union = new Set([...left, ...right]).size;
    if (uniqueShared / union >= 0.5) return "medium";
  }
  return "none";
}

function orderedSubset(shorter: string[], longer: string[]): boolean {
  let index = 0;
  for (const token of longer) {
    if (token === shorter[index]) index += 1;
    if (index === shorter.length) return true;
  }
  return false;
}

function laneOf(rows: Prepared[]): Lane | "mixed" {
  const lanes = new Set(rows.map((row) => row.lane));
  if (lanes.size > 1) return "mixed";
  return rows[0]?.lane ?? "company";
}

function lanesAllow(row: Prepared, cluster: Cluster): boolean {
  if (cluster.lane === "mixed" || cluster.lane === row.lane) return true;
  return Boolean(row.taxKey && row.taxKey === cluster.taxKey);
}

function bestCluster(row: Prepared, clusters: Cluster[]): Cluster | null {
  let winner: Cluster | null = null;
  let winnerRank: Rank = "none";
  for (const cluster of clusters) {
    if (row.taxKey && cluster.taxKey && row.taxKey !== cluster.taxKey) continue;
    if (!lanesAllow(row, cluster)) continue;
    const rank = cluster.rows.reduce<Rank>((best, member) => stronger(best, relation(row.tokens, member.tokens)), "none");
    if (rank === "none") continue;
    if (!winner || (rank === "high" && winnerRank !== "high")) {
      winner = cluster;
      winnerRank = rank;
    }
  }
  return winner;
}

function stronger(left: Rank, right: Rank): Rank {
  if (left === "high" || right === "high") return "high";
  if (left === "medium" || right === "medium") return "medium";
  return "none";
}

function admit(cluster: Cluster, row: Prepared) {
  cluster.rows.push(row);
  if (!cluster.taxKey && row.taxKey) cluster.taxKey = row.taxKey;
  if (cluster.lane !== row.lane && row.taxKey && row.taxKey === cluster.taxKey) cluster.lane = "mixed";
}

function memberIsHigh(row: Prepared, cluster: Cluster, anchor: Prepared): boolean {
  const sameTax = cluster.rows.filter((member) => member.taxKey && member.taxKey === cluster.taxKey).length;
  if (row.taxKey && row.taxKey === cluster.taxKey && sameTax >= 2) return true;
  return relation(row.tokens, anchor.tokens) === "high";
}

function matchExistingParent(cluster: Cluster, parents: GroupingParent[]): GroupingParent | null {
  const hits = parents.filter((parent) => {
    const parentKey = taxKey(parent.memberTaxIds.find((value) => taxKey(value)) ?? "");
    const parentKeys = new Set(parent.memberTaxIds.map((value) => taxKey(value)).filter((value): value is string => Boolean(value)));
    if (cluster.taxKey && [...parentKeys].some((key) => key !== cluster.taxKey)) return false;
    if (!cluster.taxKey && parentKey && cluster.lane === "person" && parent.entityType !== "family") return false;
    return cluster.rows.some((row) => relation(row.tokens, nameTokens(parent.name)) === "high" && lanesAllow(row, {
      rows: [],
      taxKey: cluster.taxKey,
      lane: parent.entityType === "family" ? "person" : "company",
    }));
  });
  return hits.length === 1 ? hits[0]! : null;
}
