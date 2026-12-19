import { describe, expect, it } from "vitest";
import {
  applySidebarLayout,
  moveId,
  orderByLayout,
  parseSidebarLayout,
  sanitizeSidebarLayout,
} from "@/lib/sidebar-layout";
import type { NavGroupData } from "@/lib/nav-types";

const icon = () => null;
const leaf = (id: string) => ({ id, title: id, icon: icon, href: id });

describe("sanitizeSidebarLayout", () => {
  it("drops malformed input and duplicate ids", () => {
    expect(sanitizeSidebarLayout(null)).toEqual({});
    expect(sanitizeSidebarLayout(["a"])).toEqual({});
    expect(sanitizeSidebarLayout({ order: ["a", "a", 3, "", "b"] })).toEqual({ order: ["a", "b"] });
    expect(sanitizeSidebarLayout({ children: { g: ["x", null, "y"] } })).toEqual({ children: { g: ["x", "y"] } });
  });
});

describe("parseSidebarLayout", () => {
  it("returns an empty layout for missing or broken JSON", () => {
    expect(parseSidebarLayout(null)).toEqual({});
    expect(parseSidebarLayout("{not json")).toEqual({});
  });

  it("reads a stored layout", () => {
    expect(parseSidebarLayout(JSON.stringify({ order: ["b", "a"] }))).toEqual({ order: ["b", "a"] });
  });
});

describe("orderByLayout", () => {
  const items = [leaf("a"), leaf("b"), leaf("c")];

  it("keeps default order when nothing is saved", () => {
    expect(orderByLayout(items, undefined)).toBe(items);
  });

  it("puts unlisted items after listed ones in their default order", () => {
    expect(orderByLayout(items, ["c", "a"]).map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("ignores ids that no longer exist", () => {
    expect(orderByLayout(items, ["zzz", "b"]).map((i) => i.id)).toEqual(["b", "a", "c"]);
  });
});

describe("applySidebarLayout", () => {
  const groups: NavGroupData[] = [
    {
      items: [
        leaf("/"),
        { id: "sales", title: "Sales", icon: icon, children: [leaf("/s1"), leaf("/s2")] },
        { id: "purchases", title: "Purchases", icon: icon, children: [leaf("/p1")] },
      ],
    },
  ];

  it("returns the same groups when there is no layout", () => {
    expect(applySidebarLayout(groups, null)).toBe(groups);
    expect(applySidebarLayout(groups, {})).toBe(groups);
  });

  it("reorders modules and their features", () => {
    const [group] = applySidebarLayout(groups, {
      order: ["purchases", "sales"],
      children: { sales: ["/s2", "/s1"] },
    });
    expect(group.items.map((i) => i.id)).toEqual(["purchases", "sales", "/"]);
    expect(group.items[1].children?.map((c) => c.id)).toEqual(["/s2", "/s1"]);
  });
});

describe("moveId", () => {
  it("moves an id before or after the target", () => {
    expect(moveId(["a", "b", "c"], "a", "c", true)).toEqual(["b", "c", "a"]);
    expect(moveId(["a", "b", "c"], "c", "a", false)).toEqual(["c", "a", "b"]);
  });

  it("returns the same order for unknown ids or a self drop", () => {
    const ids = ["a", "b"];
    expect(moveId(ids, "a", "a", true)).toBe(ids);
    expect(moveId(ids, "x", "a", true)).toBe(ids);
  });
});
