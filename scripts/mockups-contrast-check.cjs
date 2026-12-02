const path=require('path'); const fs=require('fs');
const puppeteer=require(path.join(__dirname, 'node_modules', 'puppeteer'));
function lum(rgb){const [r,g,b]=rgb.map(v=>{const s=v/255;return s<=0.03928?s/12.92:Math.pow((s+0.055)/1.055,2.4);});return 0.2126*r+0.7152*g+0.0722*b;}
function parse(s){const m=s&&s.match(/rgba?\(([^)]+)\)/);if(!m)return null;const p=m[1].split(',').map(parseFloat);return {rgb:p.slice(0,3),a:p.length>3?p[3]:1};}
const files=[];
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);
 if(e.isDirectory()){ if(/assets|node_modules/.test(p))continue; walk(p);} else if(e.name.endsWith('.html')) files.push(p);}})('mockups');
(async()=>{
 const b=await puppeteer.launch({args:['--no-sandbox']});
 let total=0, badFiles=0;
 for(const f of files){
  const p=await b.newPage(); await p.setViewport({width:1280,height:900});
  await p.goto('file://'+path.resolve(f),{waitUntil:'load'});
  await new Promise(r=>setTimeout(r,120));
  const nodes=await p.evaluate(()=>{const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n,i=0;
   while((n=w.nextNode())){const t=n.nodeValue.trim();if(!t)continue;const el=n.parentElement;if(!el)continue;
    const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||parseFloat(cs.opacity)<0.05)continue;
    const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
    let cur=el,bg='rgba(0,0,0,0)';
    while(cur&&cur!==document.documentElement){const bb=getComputedStyle(cur).backgroundColor;const m=bb.match(/^rgba?\(([^)]+)\)/);
     const a=m?(m[1].split(',')[3]!==undefined?parseFloat(m[1].split(',')[3]):1):1;
     if(a===1&&bb!=='rgba(0, 0, 0, 0)'){bg=bb;break;} cur=cur.parentElement;}
    out.push({text:t.slice(0,24),cls:String(el.className||el.tagName).slice(0,30),color:cs.color,bg});
    if(++i>250)break;}
   return out;});
  const probs=[];
  for(const nd of nodes){const fg=parse(nd.color),bg=parse(nd.bg);if(!fg||!bg)continue;
   if(Math.abs(lum(fg.rgb)-lum(bg.rgb))<0.10) probs.push(`«${nd.text}» ${nd.cls} ${nd.color} на ${nd.bg}`);}
  if(probs.length){badFiles++;total+=probs.length;console.log(`\n${f} (${probs.length}):`);probs.slice(0,4).forEach(x=>console.log('   '+x));}
  await p.close();
 }
 console.log(`\n=== макетов проверено: ${files.length}, с невидимым текстом: ${badFiles}, всего случаев: ${total} ===`);
 await b.close();
})();
