/** Minimal HTML for collections invoice print failures (iframe-safe; not the app not-found page). */
export function collectionPrintErrorHtml(title: string, detail: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 2rem; color: #1a1a1a; background: #fff; }
    h1 { font-size: 1.125rem; margin: 0 0 0.5rem; }
    p { margin: 0; font-size: 0.875rem; color: #525252; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p>${detail}</p>
</body>
</html>`;
}
