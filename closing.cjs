// Public exchange feeds only. Run from the repository root with Node 22+.
const fs=require('node:fs')
const fileName='closing.json'
const m=fs.existsSync(fileName)?JSON.parse(fs.readFileSync(fileName,'utf8')):{daily:{},stocks:{},news:[]}
const latest=()=>Object.keys(m.daily).sort().at(-1)
const old=latest(),inputs=new Map()
const tw='https://www.twse.com.tw/rwd/zh/',ot='https://www.tpex.org.tw/www/zh-tw/'
const ap='https://openapi.twse.com.tw/v1/',op='https://www.tpex.org.tw/openapi/v1/'
async function get(k,url,date){
 for(let i=0;i<2;i++){
  try{
   const res=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{accept:'application/json'}})
   if(!res.ok)throw Error('HTTP '+res.status)
   const a=await res.json()
   if(date?a.date!==date:!Array.isArray(a))return
   inputs.set(k+(date||''),a)
   return a
  }catch(e){console.warn(k,date||'',e.message,e.cause?.code||'');if(!i)await new Promise(r=>setTimeout(r,1800))}
 }
}
async function run(){
 const now=Date.now()+28800000
 let found=false
 for(let i=0;i<12;i++){
  const day=new Date(now-i*86400000)
  if([0,6].includes(day.getUTCDay()))continue
  const s=day.toISOString().slice(0,10).replaceAll('-','/'),d=s.replaceAll('/','')
  if(old&&d<old)break
  const [h,a]=await Promise.all([get('h',tw+'afterTrading/MI_INDEX?date='+d+'&type=ALLBUT0999&response=json',d),get('a',ot+'afterTrading/dailyQuotes?date='+s+'&id=&response=json',d)])
  const listed=h?.tables?.find(t=>t.fields?.[8]==='收盤價')?.data
  const otc=a?.tables?.[0]?.data
  const count=(rows,j)=>rows?.filter(r=>/^\d{4}$/.test(r[0].trim())&&num(r[j])>0).length||0
  if(count(listed,8)<850||count(otc,2)<650||!h.tables[0].data.some(r=>r[0]==='發行量加權股價指數')){
   inputs.delete('h'+d);inputs.delete('a'+d)
   if(h||a)throw Error('Incomplete exchange data '+d)
   continue
  }
  found=true
  console.log('Validated both exchanges',d)
  await Promise.all([get('i',tw+'fund/T86?date='+d+'&selectType=ALLBUT0999&response=json',d),get('c',ot+'insti/dailyTrade?date='+s+'&type=Daily&sect=AL&response=json',d)])
  await get('b',ot+'afterTrading/peQryDate?date='+s+'&id=&response=json',d)
  if(!old||d===old)break
 }
 if(!found)throw Error('No verified closing prices. Previous data retained.')
 const urls={p:ap+'exchangeReport/BWIBBU_ALL',u:op+'tpex_mainboard_peratio_analysis',n:ap+'opendata/t187ap04_L',w:op+'mopsfin_t187ap04_O',r:ap+'opendata/t187ap05_L',v:op+'mopsfin_t187ap05_O',f:ap+'opendata/t187ap06_L_ci',x:op+'mopsfin_t187ap06_O_ci',g:ap+'opendata/t187ap06_L_fh'}
 for(const [k,url] of Object.entries(urls))await get(k,url)
 merge()
}
const num=x=>x!=null&&String(x).trim()&&isFinite(String(x).replaceAll(',',''))?Number(String(x).replaceAll(',','')):null
function stock(id){return m.stocks[id]??={}}
function roc(d){return String(+d.slice(0,3)+1911)+d.slice(3)}
function merge(){
for(const [file,a] of [...inputs].sort(([x],[y])=>x.localeCompare(y))){
 let k=file[0],date=a.date
 if('ahicb'.includes(k)&&/^\d{8}$/.test(date)){
 let day=m.daily[date]??={q:{},flow:{},pe:{}}
 if(k==='h')day.index=a.tables[0].data.find(r=>r[0]==='發行量加權股價指數')?.filter((_,i)=>[1,4].includes(i))
 let rows=k==='h'?a.tables.find(t=>t.fields?.includes('收盤價'))?.data:k==='i'?a.data:a.tables[0].data
 for(let r of rows||[]){
 let id=r[0].trim()
 if(!/^\d{4}$/.test(id))continue
 if(k==='b'){if(num(r[2])>0)day.pe[id]=num(r[2]);continue}
 if('ah'.includes(k)){
 let p=num(r[k==='a'?2:8]);if(p>0){day.q[id]=p;stock(id).name=r[1].trim()}
 if(k==='h'&&num(r[15])>0)day.pe[id]=num(r[15])
 }else day.flow[id]=[num(r[4]),num(r[k==='i'?10:13])]
 }
 }else if(Array.isArray(a)&&'rnvwfxgpu'.includes(k))for(let r of a){
 const id=(r.公司代號||r.SecuritiesCompanyCode||r.Code||'').trim()
 if(!/^\d{4}$/.test(id))continue
 const s=stock(id)
 if('rv'.includes(k))s.rev=[roc(r.資料年月),num(r['營業收入-當月營收']),num(r['營業收入-上月比較增減(%)']),num(r['營業收入-去年同月增減(%)'])]
 if('fgx'.includes(k))s.fin=[(+ (r.年度||r.Year)+1911)+'Q'+(r.季別||r.Season),num(r['基本每股盈餘（元）']),num(r['營業利益（損失）'])]
 if('nw'.includes(k))m.news.push([roc(r.發言日期),id,(r.主旨||r['主旨 ']||'').trim()])
 if('pu'.includes(k)){
 let d=roc(r.Date),pe=num(r.PEratio||r.PriceEarningRatio)
 if(m.daily[d]&&pe>0)m.daily[d].pe[id]=pe
 s.ratio=[d,num(r.DividendYield||r.YieldRatio),num(r.PBratio||r.PriceBookRatio)]
 }
 }
}
m.news=[...new Map(m.news.map(r=>[JSON.stringify(r),r])).values()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,2000)
for(let d of Object.keys(m.daily))if(Object.keys(m.daily[d].q).length<1500||!m.daily[d].index)delete m.daily[d]
for(let d of Object.keys(m.daily).sort().reverse().slice(12))delete m.daily[d]

if(!latest()||old&&latest()<old)throw Error('No valid update')
m.sources=['TWSE https://data.gov.tw/dataset/11549','TPEx https://data.gov.tw/dataset/11371','https://openapi.twse.com.tw/','https://www.tpex.org.tw/openapi/']
console.log('Latest close',latest(),Object.keys(m.daily[latest()].q).length)
fs.writeFileSync(fileName,JSON.stringify(m))
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1})

