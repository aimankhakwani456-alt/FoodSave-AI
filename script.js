/* ---------- OPTIONAL AI BACKEND ----------
   Put YOUR OWN server URLs here (never an API key: keys stay on the server).
   scanEndpoint   POST {image, foodType}       -> {status:"Fresh"|"Needs Attention"|"Potentially Spoiled", observations:[..], storage:".."}
   chatEndpoint   POST {messages:[{role,content}]} -> {reply:".."}
   recipeEndpoint POST {ingredients,meal,diet}  -> {recipes:[{name,ingredients:[..],steps:[..],time,difficulty,tip}]}
*/
const CONFIG={scanEndpoint:'',chatEndpoint:'',recipeEndpoint:''};

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return iso(d)};
const daysTo=s=>Math.round((new Date(s+'T00:00')-new Date(day(0)+'T00:00'))/864e5);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const sum=a=>a.reduce((x,y)=>x+y,0);
async function api(url,body){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw new Error('Server error '+r.status);
  return r.json();
}
function sure(b){if(b.dataset.sure)return true;const old=b.textContent;b.dataset.sure=1;b.textContent='Tap again to confirm';setTimeout(()=>{delete b.dataset.sure;b.textContent=old},3000);return false}
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),2800)}

/* ---------- STORE ---------- */
const KEY='foodsave-v1';
function seed(){
  const it=(name,cat,q,unit,exp)=>({id:uid(),name,cat,qty:q,unit,buy:day(-4),exp:day(exp),demo:true});
  return{
    items:[it('Tomatoes','Vegetables',1,'kg',2),it('Milk','Dairy',1,'L',1),it('Bananas','Fruits',6,'pcs',4),it('Rice','Grains & Bakery',5,'kg',120),it('Yogurt','Dairy',2,'packs',-1)],
    log:[[-1,'used',2],[-2,'used',1],[-3,'wasted',1],[-5,'used',3],[-9,'used',2],[-12,'wasted',1],[-16,'used',2],[-23,'used',1]].flatMap(([d,type,n])=>Array.from({length:n},()=>({date:day(d),type,demo:true}))),
    waste:[[-28,10,2.4],[-21,9,1.9],[-14,11,1.8],[-7,10,1.5]].map(([d,b,w])=>({date:day(d),food:'Vegetables',buy:b,waste:w,home:4,freq:1,demo:true})),
    dons:[{id:uid(),name:'Fresh bread loaves',qty:'6 loaves',loc:'Sample Community Centre',time:day(1)+'T17:00',contact:'demo@example.com',mine:false,status:'Available',demo:true},
          {id:uid(),name:'Vegetable biryani',qty:'10 portions',loc:'Sample Campus Gate',time:day(1)+'T14:00',contact:'demo@example.com',mine:false,status:'Available',demo:true}],
    recipes:0,chat:[]
  };
}
let db;
try{const s=JSON.parse(localStorage.getItem(KEY));db=s&&Array.isArray(s.items)?s:seed()}catch(e){db=seed()}
function save(){try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){if(!save.warned){save.warned=1;setTimeout(()=>toast('Preview mode: data will not be saved after closing'),3200)}}}

/* ---------- INVENTORY ---------- */
const statusOf=i=>{const d=daysTo(i.exp);return d<0?'Expired':d<=3?'Expiring Soon':'Fresh'};
const cls={'Fresh':'ok','Expiring Soon':'warn','Expired':'bad'};
const catIcon={'Vegetables':'🥦','Fruits':'🍎','Dairy':'🥛','Meat & Fish':'🍗','Grains & Bakery':'🍞','Cooked Food':'🍲','Other':'🧺'};
let editing=null;
$$('#iCat option').forEach(o=>$('#fCat').add(new Option(o.text)));
function renderInv(){
  const q=$('#search').value.trim().toLowerCase(),c=$('#fCat').value,s=$('#fStat').value;
  const list=db.items.filter(i=>i.name.toLowerCase().includes(q)&&(!c||i.cat===c)&&(!s||statusOf(i)===s)).sort((a,b)=>a.exp.localeCompare(b.exp));
  $('#inv').innerHTML=list.map(i=>{const d=daysTo(i.exp),st=statusOf(i);
    const left=d<0?`${-d} day(s) past date`:d===0?'Expires today':`${d} day(s) left`;
    const tip=st==='Expired'?'Check the label type. Do not eat past a "use by" date.':st==='Expiring Soon'?'Cook, freeze or share it soon.':'Use older items first.';
    return `<div class="card hov"><div class="row" style="justify-content:space-between"><span style="font-size:2rem">${catIcon[i.cat]||'🧺'}</span><span class="badge ${cls[st]}">${st}</span></div>
    <h3>${esc(i.name)}${i.demo?' <span class="badge warn">demo</span>':''}</h3><p>${i.qty} ${esc(i.unit)} · ${esc(i.cat)}<br><small>Bought ${i.buy} · Expires ${i.exp}</small></p>
    <b>${left}</b><p><small>${tip}</small></p>
    <div class="row" style="margin-top:10px">${st!=='Expired'?`<button class="btn sm" data-act="used" data-id="${i.id}">✓ Used</button><button class="btn sm lime" data-act="cook" data-id="${i.id}">Recipe</button>`:''}<button class="btn sm orange" data-act="wasted" data-id="${i.id}">Wasted</button><button class="btn sm ghost" data-act="edit" data-id="${i.id}">Edit</button><button class="btn sm red" data-act="del" data-id="${i.id}">Delete</button></div></div>`}).join('')||'<div class="empty">No matching items.</div>';
  const soon=db.items.filter(i=>statusOf(i)==='Expiring Soon'),old=db.items.filter(i=>statusOf(i)==='Expired');
  $('#alerts').innerHTML=(soon.length?`<div class="note">🔔 <b>Use soon:</b> ${soon.map(i=>esc(i.name)).join(', ')}. Try the Recipe button or freeze what suits freezing.</div>`:'')+(old.length?`<div class="note">⚠️ <b>Past date:</b> ${old.map(i=>esc(i.name)).join(', ')}. Check carefully and discard if unsafe.</div>`:'');
}
function resetForm(){editing=null;$('#iForm').reset();$('#iBuy').value=day(0);$('#iSave').textContent='Add item';$('#iCancel').hidden=true;$('#iErr').textContent=''}
$('#iForm').onsubmit=e=>{e.preventDefault();
  const o={name:$('#iName').value.trim(),buy:$('#iBuy').value,exp:$('#iExp').value,qty:+$('#iQty').value,unit:$('#iUnit').value,cat:$('#iCat').value};
  const bad=!o.name?'Enter a food name.':!o.buy?'Choose the purchase date.':!o.exp?'Choose the expiry date.':o.buy>day(0)?'Purchase date cannot be in the future.':o.exp<o.buy?'Expiry date cannot be before purchase date.':!(o.qty>0)?'Quantity must be above zero.':'';
  if(bad){$('#iErr').textContent=bad;return}
  const old=db.items.find(i=>i.id===editing);
  if(old)Object.assign(old,o,{demo:false});else db.items.push({id:uid(),...o});
  toast(old?'Item updated':'Item added');resetForm();refresh();
};
$('#iCancel').onclick=resetForm;
['#search','#fCat','#fStat'].forEach(s=>$(s).oninput=renderInv);
$('#inv').onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;
  const i=db.items.find(x=>x.id===b.dataset.id),a=b.dataset.act;if(!i)return;
  if(a==='edit'){editing=i.id;for(const[k,f]of Object.entries({iName:'name',iBuy:'buy',iExp:'exp',iQty:'qty',iUnit:'unit',iCat:'cat'}))$('#'+k).value=i[f];$('#iSave').textContent='Save changes';$('#iCancel').hidden=false;$('#iForm').scrollIntoView({block:'center'});return}
  if(a==='cook'){addIngredient(i.name);$('#recipes').scrollIntoView();return}
  if(a==='del'&&!sure(b))return;
  if(a==='used'||a==='wasted')db.log.push({date:day(0),type:a,demo:i.demo});
  db.items=db.items.filter(x=>x!==i);if(editing===i.id)resetForm();
  toast(a==='used'?'Great, food saved! 🌱':a==='wasted'?'Recorded as wasted':'Item deleted');refresh();
};

/* ---------- SCANNER ---------- */
let photo=null,scanRun=0;
const storageTips={fruit:'Keep bananas at room temperature; refrigerate berries and cut fruit. Wash just before eating.',veg:'Refrigerate most greens and vegetables, dry, in a breathable bag. Keep potatoes and onions cool, dark and apart.',bread:'Keep sealed at room temperature for a day or two, or slice and freeze. Discard the whole soft loaf if you see mould.',cooked:'Refrigerate within 2 hours (1 hour in very hot weather). Eat within 3–4 days and reheat until steaming hot.',protein:'Keep raw meat and fish refrigerated at 4°C or below on the bottom shelf, or freeze. Do not rely on appearance.',dairy:'Keep at 4°C or below, sealed. Return to the fridge right after use.'};
if(CONFIG.scanEndpoint)$('#scanMode').textContent='AI image analysis (connected server)';
function loadFile(f){
  $('#scanErr').textContent='';
  if(!f)return;
  if(!/^image\/(jpeg|png|webp)$/.test(f.type)){$('#scanErr').textContent='Please choose a JPG, PNG or WEBP image.';return}
  if(f.size>8e6){$('#scanErr').textContent='Image is larger than 8 MB.';return}
  const r=new FileReader();
  r.onload=()=>{const img=$('#preview');img.onload=()=>{photo=img.src;scanRun++};img.onerror=()=>{photo=null;img.hidden=true;$('#dropText').hidden=false;$('#scanErr').textContent='That image could not be read.'};img.src=r.result;img.hidden=false;$('#dropText').hidden=true;$('#scanOut').innerHTML='<h3>Photo ready</h3><p>Choose the food type, then press <b>Analyze photo</b>.</p>'};
  r.readAsDataURL(f);
}