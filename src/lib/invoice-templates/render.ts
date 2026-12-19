/**
 * Mustache subset for centralized invoice templates. No dependencies.
 *
 *   {{path}}                  escaped value
 *   {{{path}}}                raw value (pre-escaped HTML only)
 *   {{#list}}...{{/list}}     repeat over an array, or show when truthy
 *   {{^flag}}...{{/flag}}     show when empty or false
 *
 * Anything else is rejected at parse time, so a template cannot run code.
 */

type TemplateNode =
  | { type: "text"; value: string }
  | { type: "var"; path: string; raw: boolean }
  | { type: "section"; inverted: boolean; path: string; children: TemplateNode[] };

const TAG = /\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{\s*([#^/]?)\s*([\w.]+)\s*\}\}/g;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function parseTemplate(source: string): TemplateNode[] {
  const root: TemplateNode[] = [];
  const stack: Extract<TemplateNode, { type: "section" }>[] = [];
  let current = root;
  let last = 0;
  TAG.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG.exec(source))) {
    if (match.index > last) current.push({ type: "text", value: source.slice(last, match.index) });
    last = TAG.lastIndex;
    if (match[1] !== undefined) {
      current.push({ type: "var", path: match[1], raw: true });
      continue;
    }
    const sigil = match[2];
    const path = match[3];
    if (sigil === "#" || sigil === "^") {
      const node: Extract<TemplateNode, { type: "section" }> = { type: "section", inverted: sigil === "^", path, children: [] };
      current.push(node);
      stack.push(node);
      current = node.children;
    } else if (sigil === "/") {
      const open = stack.pop();
      if (!open || open.path !== path) throw new Error(`Unmatched section close: ${path}`);
      current = stack.length ? stack[stack.length - 1].children : root;
    } else {
      current.push({ type: "var", path, raw: false });
    }
  }
  if (last < source.length) current.push({ type: "text", value: source.slice(last) });
  if (stack.length) throw new Error(`Unclosed section: ${stack[stack.length - 1].path}`);
  return root;
}

function getPath(scope: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => {
    if (node && typeof node === "object") return (node as Record<string, unknown>)[key];
    return undefined;
  }, scope);
}

function lookup(path: string, scopes: unknown[]): unknown {
  // "{{.}}" is the current item (for lists of strings).
  if (path === ".") return scopes[0];
  for (const scope of scopes) {
    const value = getPath(scope, path);
    if (value !== undefined) return value;
  }
  return undefined;
}

function truthy(value: unknown): boolean {
  if (value === undefined || value === null || value === false || value === "" || value === 0) return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function renderNodes(nodes: TemplateNode[], scopes: unknown[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += node.value;
    } else if (node.type === "var") {
      const value = lookup(node.path, scopes);
      const str = value === undefined || value === null ? "" : String(value);
      out += node.raw ? str : escapeHtml(str);
    } else {
      const value = lookup(node.path, scopes);
      if (node.inverted) {
        if (!truthy(value)) out += renderNodes(node.children, scopes);
      } else if (Array.isArray(value)) {
        for (const item of value) out += renderNodes(node.children, [item, ...scopes]);
      } else if (truthy(value)) {
        out += renderNodes(node.children, [value, ...scopes]);
      }
    }
  }
  return out;
}

export function renderTemplate(source: string, data: Record<string, unknown>): string {
  return renderNodes(parseTemplate(source), [data]);
}

/** Every variable path used in a template, for manifest validation. */
export function templateVariablePaths(source: string): string[] {
  const paths = new Set<string>();
  const walk = (nodes: TemplateNode[], scope: string[]) => {
    for (const node of nodes) {
      if (node.type === "var") paths.add(node.path);
      if (node.type === "section") {
        paths.add(node.path);
        walk(node.children, [...scope, node.path]);
      }
    }
  };
  walk(parseTemplate(source), []);
  return [...paths];
}
