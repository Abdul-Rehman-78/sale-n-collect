import { createServer } from '../../../../node_modules/vite/dist/node/index.js';
import tailwind from '../../../../node_modules/@tailwindcss/postcss/dist/index.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(root, '../../../..');
const mock = '\0showcase:';
const server = await createServer({
  root,
  publicDir: path.join(repo, 'public'),
  configFile: false,
  resolve: { alias: { '@': path.join(repo, 'src') }, dedupe: ['react', 'react-dom'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  esbuild: { jsx: 'automatic' },
  optimizeDeps: { entries: ['index.html'], esbuildOptions: { target: 'esnext' } },
  css: { postcss: { plugins: [tailwind({ base: repo })] } },
  plugins: [{
    name: 'showcase-read-only-fixtures', enforce: 'pre',
    resolveId(id) {
      if (id.startsWith('@/actions/')) return mock + id;
      if (id.startsWith(path.join(repo,'src/actions/'))) return mock + '@/actions/' + path.basename(id).replace(/\.ts$/, '');
      if (['next/link', 'next/image', 'next/navigation', 'next/script', 'server-only'].includes(id)) return mock + id;
      if (id === '@/components/dicebear-avatar' || id === path.join(repo,'src/components/dicebear-avatar')) return mock + 'avatar';
    },
    // Showcase-only localization for legacy English entries in the Urdu dictionary.
    transform(source,id) {
      if(id.endsWith('/src/lib/i18n/static-ur-ar.ts')) return source.replace('"role.admin": "Admin"','"role.admin": "منتظم"');
      if(id.endsWith('/src/components/document-list/document-list-table.tsx')) return source.replace('d.toLocaleDateString("en-PK", { day: "numeric", month: "short" })','d.toLocaleDateString("en-PK", { day: "numeric", month: "short" }).replace("Oct", new URLSearchParams(location.search).get("locale")==="ur-ar"?"اکتوبر":"Oct")').replace('{status || "—"}','{status === "pending" && new URLSearchParams(location.search).get("locale")==="ur-ar" ? t("common.pending") : status || "—"}');
      if(id.endsWith('/src/components/invoice-fbr-block.tsx')) return source.replace('(Demo)</p>', '{new URLSearchParams(location.search).get("locale")==="ur-ar"?"(نمونہ)":"(Demo)"}</p>');
      if(!id.endsWith('/src/lib/i18n/nav-ur-ar.ts')) return;
      const labels={'Receipts':'وصولیاں','Payments':'ادائیگیاں','Journal':'روزنامچہ','Salary':'تنخواہ','Fixed Assets':'مستقل اثاثے','Reports':'رپورٹس'};
      for(const [en,ur] of Object.entries(labels)) source=source.replaceAll(JSON.stringify(en),JSON.stringify(ur));
      return source;
    },
    async load(id) {
      if (id === mock + 'next/link') return `import React from 'react'; export default React.forwardRef(function Link({href,children,prefetch,replace,scroll,...p},ref){return React.createElement('a',{...p,ref,href:typeof href==='string'?href:'#'},children)})`;
      if (id === mock + 'next/image') return `import React from 'react'; export default function Image({fill,unoptimized,priority,sizes,quality,...p}){return React.createElement('img',{...p,style:{...p.style,...(fill?{position:'absolute',height:'100%',width:'100%',inset:0}:{})}})}`;
      if (id === mock + 'next/navigation') return `export const usePathname=()=>new URLSearchParams(location.search).get('view')==='import'?'/purchases/import/demo':new URLSearchParams(location.search).get('view')==='assistant'?'/ai':new URLSearchParams(location.search).get('view')==='sales'?'/docs/sale_invoice':'/'; export const useRouter=()=>({push(){},replace(){},refresh(){},back(){},prefetch(){}}); export const useSearchParams=()=>new URLSearchParams(location.search); export const useServerInsertedHTML=()=>{}; export const useParams=()=>({}); export const redirect=()=>{}; export const notFound=()=>{};`;
      if (id === mock + 'next/script') return `export default function Script(){return null}`;
      if (id === mock + 'server-only') return 'export {}';
      if (id === mock + 'avatar') return `import React from 'react'; export function DicebearAvatar({className}){return React.createElement('div',{className,style:{background:'#dcd2fb',display:'grid',placeItems:'center',borderRadius:'50%',fontSize:13}},'AK')}`;
      if (id.startsWith(mock + '@/actions/')) {
        const source = await fs.readFile(path.join(repo, 'src', id.slice((mock + '@/').length) + '.ts'), 'utf8');
        const names = [...source.matchAll(/export\s+(?:(?:async|declare)\s+)?(?:function|const|let|class)\s+(\w+)/g)].map(m=>m[1]);
        return names.map(name => name==='askInsightsAssistant' ? `export async function ${name}(){return {ok:true,data:{answer:'3 posted invoices are pending FBR submission. Review the queue to see what needs attention.',source:'agent',outcome:'answer',queryPlan:[{tool:'get_fbr_queue',label:'Check FBR queue'}],table:{columns:[{key:'invoice',label:'Invoice'},{key:'customer',label:'Customer'},{key:'amount',label:'PKR'}],rows:[{invoice:'SI-0126',customer:'Crescent Retail',amount:'118,000'},{invoice:'SI-0127',customer:'Unity Stores',amount:'59,000'},{invoice:'SI-0128',customer:'Harbor Supplies',amount:'35,400'}]},suggestions:['Which purchase orders are still open?']}}}` : `export async function ${name}(){return ${name==='getAskAiAllowedForSession'?'true':'{ok:true}'}}`).join('\n');
      }
    },
    configureServer(s) {
      s.middlewares.use(async (req,res,next)=>{
        if (req.url?.startsWith('/showcase-assets/')) {
          const rel=req.url.slice('/showcase-assets/'.length).split('?')[0];
          if(rel.includes('..')){res.statusCode=400;res.end();return;}
          try{const file=await fs.readFile(path.join(root,'../../assets',rel));res.setHeader('Content-Type',rel.endsWith('.ttf')?'font/ttf':rel.endsWith('.svg')?'image/svg+xml':'image/png');res.end(file);return;}catch{}
        }
        if (req.url?.startsWith('/api/purchase-imports/')) {
          res.setHeader('Content-Type','image/svg+xml');
          res.end(await fs.readFile(path.join(root,'source-invoice.svg')));return;
        }
        next();
      });
    },
  }],
  server: { host: '127.0.0.1', port: 4175, strictPort: true, fs: { allow: [repo] } },
});
await server.listen();
console.log('Read-only capture harness: http://127.0.0.1:4175');
