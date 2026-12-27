// Local-only, synthetic preview. Never uses production credentials or data.
import {createServer} from 'vite';
import {randomUUID} from 'node:crypto';
const host='127.0.0.1',port=4291,origin='http://'+host+':'+port;
const family=randomUUID(),id=randomUUID(),encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const expiry=Math.floor(Date.now()/1000)+86400;
const fixture={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp:expiry})+'.local-fixture',refresh_token:'local-fixture',expires_at:expiry,token_type:'bearer',user:{id,email:'atelier@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Atelier Démo'}}};
process.env.VITE_SUPABASE_URL='https://fixture.invalid';process.env.VITE_SUPABASE_ANON_KEY='local-fixture';
const rows=[];let mural=null;
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
async function parse(req){let body='';for await(const chunk of req){body+=chunk;if(body.length>1600000)throw new Error('Large request');}return JSON.parse(body||'{}')}
const plugin={name:'local-artwork-preview',enforce:'pre',
 transform(code,path){
  if(path.endsWith('/src/lib/supabase.ts'))return code.replace('https://preview.invalid',origin);
  if(path.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,').replace("useState<TabName>('humanity')","useState<TabName>('mural')").replaceAll("setTab('humanity')","setTab('mural')");
 },
 transformIndexHtml(html){
  const seed=`localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');if(!localStorage.getItem('legacychain-language'))localStorage.setItem('legacychain-language','fr');localStorage.setItem('sb-127-auth-token',JSON.stringify(${JSON.stringify(fixture)}));`;
  return html.replace('</head>','<script>'+seed+'</script></head>');
 },
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const u=new URL(req.url||'/',origin),path=u.pathname,method=req.method;
  if(!(path.startsWith('/api/')||path.startsWith('/auth/')||path.startsWith('/rest/')))return next();
  try{
   if(path==='/auth/v1/user')return json(res,200,fixture.user);
   if(path==='/rest/v1/premium_entitlements')return json(res,200,[{status:'active',product_code:'legacychain_lifetime'}]);
   if(path==='/api/families')return json(res,200,{families:[{family:{id:family,name:'Famille de démonstration'},role:'owner'}]});
   if(path==='/api/family-books'&&u.searchParams.get('resource')==='mural'){
    if(method==='GET')return json(res,200,{mural});
    const b=await parse(req);mural={png:b.png,revision:randomUUID(),updatedAt:new Date().toISOString()};return json(res,200,{mural});
   }
   if(path==='/api/family-books'&&u.searchParams.get('resource')==='artworks'){
    const b=method==='GET'?null:await parse(req),aid=b?.artworkId??u.searchParams.get('artworkId'),row=rows.find(x=>x.id===aid);
    if(method==='GET'&&!aid)return json(res,200,{artworks:rows.map(({png,...x})=>x).reverse(),hasMore:false});
    if(method==='GET')return row?json(res,200,{png:row.png}):json(res,404,{error:'Not found'});
    if(method==='POST'){const a={id:randomUUID(),title:String(b.title||'').slice(0,100),authorName:'Atelier Démo',createdAt:new Date().toISOString(),own:true,likes:0,liked:false,png:b.png};rows.push(a);return json(res,201,{id:a.id});}
    if(!row)return json(res,404,{error:'Not found'});
    if(method==='PUT'){row.liked=!!b.liked;row.likes=row.liked?1:0;return json(res,200,{likes:row.likes,liked:row.liked})}
    if(method==='DELETE'){rows.splice(rows.indexOf(row),1);return json(res,200,{ok:true})}
   }
   return json(res,200,{messages:[],countries:[],years:[],total:0});
  }catch{return json(res,400,{error:'Preview fixture'});}
 });}
};
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-mural-preview-local',server:{host,port,strictPort:true},plugins:[plugin]});
await server.listen();
console.log('Local synthetic mural preview: '+origin+' — no production access.');
