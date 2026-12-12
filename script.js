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
const drop=$('#drop');
drop.onclick=()=>$('#file').click();
drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#file').click()}};
$('#file').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''};
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
drop.ondragleave=()=>drop.classList.remove('over');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');loadFile(e.dataTransfer.files[0])};
function colourStats(img){
  const c=document.createElement('canvas');c.width=c.height=120;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,120,120);
  const d=x.getImageData(0,0,120,120).data;let n=0,dark=0,brown=0,vivid=0;
  for(let i=0;i<d.length;i+=4){
    const r=d[i],g=d[i+1],b=d[i+2],max=Math.max(r,g,b),min=Math.min(r,g,b),sat=max?(max-min)/max:0;
    if(d[i+3]<200||(min>225))continue;
    n++;
    if(max<60)dark++;else if(r>g&&g>b&&max<150&&sat>.3)brown++;
    if(sat>.45&&max>110)vivid++;
  }
  return n?{dark:dark/n*100,brown:brown/n*100,vivid:vivid/n*100}:null;
}
$('#scanBtn').onclick=async()=>{
  if(!photo){$('#scanErr').textContent='Upload a photo first.';return}
  const type=$('#scanType').value,run=++scanRun,btn=$('#scanBtn');
  btn.disabled=true;drop.classList.add('scanning');$('#scanErr').textContent='';$('#scanOut').innerHTML='<h3>Scanning…</h3><div class="spin"></div>';
  try{
    let res;
    if(CONFIG.scanEndpoint)res=await api(CONFIG.scanEndpoint,{image:photo,foodType:type});
    else{
      await new Promise(r=>setTimeout(r,1600));
      const s=colourStats($('#preview'));if(!s)throw new Error('The photo is mostly blank. Try a closer picture.');
      const marks=s.dark+s.brown;
      res={status:marks>40?'Potentially Spoiled':marks>15?'Needs Attention':'Fresh',bars:[['Vivid colour',s.vivid],['Brown areas',s.brown],['Very dark areas',s.dark]]};
    }
    if(run!==scanRun)return;
    const level={'Fresh':'ok','Needs Attention':'warn','Potentially Spoiled':'bad'}[res.status];
    if(!level)throw new Error('The server returned an unknown result.');
    const demo=!CONFIG.scanEndpoint;
    $('#scanOut').innerHTML=`<h3>${demo?'Demo colour estimate':'AI result'}</h3><p><span class="badge ${level}" style="font-size:1rem">${demo?'Looks: ':''}${esc(res.status)}</span></p>
    ${demo?'<p><small>This only measures pixel colours. It cannot recognise food, mould or bacteria, and lighting, background and naturally dark or brown foods will skew it.</small></p>':''}
    ${(res.bars||[]).map(([l,v])=>`<small>${l}: ${v.toFixed(0)}%</small><div class="meter"><i data-w="${Math.min(v,100)}"></i></div>`).join('')}
    ${(res.observations||[]).map(o=>`<p>• ${esc(o)}</p>`).join('')}
    <h4>Storage advice</h4><p>${esc(res.storage||storageTips[type])}</p>
    <div class="note">⚠️ <b>This is not a safety check.</b> Do not eat food with mould, sour or off smells, slime, or unsafe storage history, whatever this result says.${type==='protein'||type==='cooked'||type==='dairy'?' This food type is high-risk: spoilage and bacteria are often invisible.':''}</div>`;
    setTimeout(()=>$$('#scanOut .meter i').forEach(i=>i.style.width=i.dataset.w+'%'),50);
  }catch(e){$('#scanOut').innerHTML=`<h3>Analysis failed</h3><p class="err">${esc(e.message)}</p>`}
  finally{btn.disabled=false;drop.classList.remove('scanning')}
};

/* ---------- RECIPES ---------- */
/* flags: m=meat, d=dairy, e=egg, g=gluten */
const R=(name,icon,meals,keys,flags,time,level,ing,steps,tip)=>({name,icon,meals,keys,flags,time,difficulty:level,ingredients:ing,steps,tip});
const BOOK=[
 R('Potato Tomato Curry','🍛','LD','potato,tomato,onion','',35,'Easy',['2 potatoes','2 tomatoes','1 onion','Oil, cumin, turmeric, chilli, salt'],['Fry cumin and chopped onion until golden.','Add tomatoes and spices; cook until soft.','Add cubed potatoes and 1 cup water.','Cover and simmer until tender.'],'Soft tomatoes (no mould) are ideal for gravy.'),
 R('Leftover Vegetable Fried Rice','🍚','LD','rice,carrot,peas,capsicum,onion,egg','',20,'Easy',['2 cups cooked rice','Chopped mixed vegetables','1 onion','Oil, salt, pepper, soy sauce (gluten-free if needed)'],['Stir-fry onion and vegetables on high heat.','Add cold rice and break up lumps.','Season and fry until steaming hot.'],'Chill cooked rice quickly and use it within a day.'),
 R('Vegetable Omelette','🍳','BS','egg,onion,tomato,capsicum,spinach','e',12,'Easy',['2 eggs','Chopped onion, tomato or greens','Oil, salt, pepper'],['Beat eggs with seasoning.','Soften vegetables in a pan.','Pour in eggs and cook until fully set.'],'Great for small amounts of leftover vegetables.'),
 R('Banana Oat Pancakes','🥞','BS','banana,oats,egg,milk','ed',20,'Easy',['1 ripe banana','1/2 cup oats','1 egg','Splash of milk'],['Blend everything.','Cook small rounds on a greased pan.','Flip when bubbles appear and cook through.'],'Spotty bananas are sweetest. Peel and freeze extras.'),
 R('Vegan Banana Oat Cookies','🍪','BS','banana,oats,dates','',25,'Easy',['2 ripe bananas','1 cup oats (certified gluten-free if needed)','Chopped dates or nuts'],['Mash bananas and mix in oats.','Spoon onto a lined tray.','Bake at 180°C for 15 minutes.'],'Two ingredients rescue two soft bananas.'),
 R('Vegetable Soup','🥣','LDS','carrot,potato,cabbage,spinach,tomato,onion,peas','',35,'Easy',['Any leftover vegetables','1 onion','Water, salt, pepper, herbs'],['Sauté onion.','Add chopped vegetables and water.','Simmer until soft; blend if you like.'],'Freeze soup in portions.'),
 R('Bread Upma','🍞','BS','bread,onion,tomato','g',15,'Easy',['4 slices stale (not mouldy) bread','1 onion, 1 tomato','Oil, mustard seeds, turmeric, chilli'],['Cube the bread.','Fry seeds, onion and tomato with spices.','Toss in bread with a splash of water.'],'Stale is fine to cook; mouldy is not.'),
 R('Yogurt Fruit Bowl','🍨','BS','yogurt,banana,apple,mango,fruit','d',5,'Easy',['1 cup yogurt','Chopped fruit','Honey or nuts (optional)'],['Chop fruit, trimming small bruises.','Layer with yogurt and serve chilled.'],'Use fruit that is soft but has no mould.'),
 R('Daal with Spinach','🥘','LD','lentils,daal,spinach,tomato,onion','',40,'Medium',['1 cup lentils','Spinach','1 onion, 1 tomato','Spices, oil'],['Boil lentils with turmeric until soft.','Make a tempering of onion, tomato and spices.','Add spinach and combine; simmer 5 minutes.'],'Wilted (not slimy) spinach works well.'),
 R('Chicken & Vegetable Wrap','🌯','LD','chicken,roti,bread,cabbage,capsicum,yogurt','mdg',20,'Easy',['Leftover cooked chicken','Roti or wrap','Vegetables','Yogurt sauce'],['Reheat chicken until steaming hot (75°C).','Add vegetables and sauce to the roti.','Roll and toast lightly.'],'Use refrigerated cooked chicken within 3–4 days and reheat once.'),
 R('Crispy Potato Cutlets','🥔','BS','potato,peas,carrot,onion','',30,'Medium',['Boiled potatoes','Peas or carrot','Spices, salt','Oil'],['Mash potatoes with vegetables and spices.','Shape into patties.','Shallow-fry until crisp on both sides.'],'A tasty use for leftover mash.')
];
let chips=[];
const stem=w=>w.toLowerCase().trim().replace(/(oes)$/,'o').replace(/([^s])s$/,'$1');
const match=(have,key)=>(' '+have.toLowerCase().split(/\s+/).map(stem).join(' ')+' ').includes(' '+stem(key)+' ');
const ALIAS={aloo:'potato',alu:'potato',tamatar:'tomato',pyaz:'onion',piaz:'onion',anda:'egg',anday:'egg',chawal:'rice',gajar:'carrot',matar:'peas',palak:'spinach',dahi:'yogurt',doodh:'milk',kela:'banana',kelay:'banana',seb:'apple',aam:'mango',murghi:'chicken',chikan:'chicken',daal:'lentils',dal:'lentils',gobi:'cabbage'};
const english=s=>s.toLowerCase().split(/\s+/).map(w=>ALIAS[w]||w).join(' ');
function customRecipe(list,meal,diet){
  const ban={veg:/chicken|meat|beef|mutton|fish|prawn|keema|gosht/,vegan:/chicken|meat|beef|mutton|fish|prawn|keema|gosht|egg|milk|cheese|yogurt|butter|ghee|cream|paneer|honey/,nodairy:/milk|cheese|yogurt|butter|ghee|cream|paneer/,nogluten:/bread|roti|wheat|flour|pasta|noodle|naan|maida/}[diet];
  const use=list.map(english).filter(x=>!ban||!ban.test(x));
  if(!use.length)return[];
  const names=use.join(', '),meaty=/chicken|meat|beef|mutton|fish|prawn|keema|gosht|egg/.test(names);
  return[{name:meal+' Skillet with '+use.slice(0,3).join(', '),icon:'🍳',time:meaty?35:20,difficulty:'Easy',hits:use,
    ingredients:[...use,diet==='vegan'||diet==='nodairy'?'Cooking oil':'Oil or butter','Salt, pepper and spices to taste'],
    steps:['Check every ingredient and discard anything mouldy, slimy or bad-smelling.','Wash produce and cut everything into small, even pieces.','Heat oil and cook the ingredients that take longest first.',meaty?'Cook meat, fish or eggs thoroughly until no part is raw.':'Add softer ingredients and stir until tender.','Season, taste and serve hot.'],
    tip:'A basic template for any leftovers. Adjust it to suit your ingredients.'}];
}
function addIngredient(v){
  v=(v??$('#ing').value).trim();
  if(!v){$('#rErr').textContent='Type an ingredient first.';return}
  v.split(',').map(s=>s.trim()).filter(Boolean).forEach(s=>{if(!chips.some(c=>stem(c)===stem(s)))chips.push(s)});
  $('#ing').value='';$('#rErr').textContent='';renderChips();
}
function renderChips(){$('#chips').innerHTML=chips.map((c,i)=>`<span class="chip">${esc(c)}<button type="button" data-i="${i}" aria-label="Remove ${esc(c)}">✕</button></span>`).join('')}
$('#addIng').onclick=()=>addIngredient();
$('#ing').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addIngredient()}};
$('#chips').onclick=e=>{const i=e.target.dataset.i;if(i!==undefined){chips.splice(+i,1);renderChips()}};
function localRecipes(list,meal,diet){
  const allowed=r=>!(diet==='veg'&&r.flags.includes('m'))&&!(diet==='vegan'&&/[mde]/.test(r.flags))&&!(diet==='nodairy'&&r.flags.includes('d'))&&!(diet==='nogluten'&&r.flags.includes('g'));
  return BOOK.filter(r=>allowed(r)&&r.meals.includes(meal[0])).map(r=>({...r,hits:r.keys.split(',').filter(k=>list.some(h=>match(english(h),k)))})).filter(r=>r.hits.length).sort((a,b)=>b.hits.length-a.hits.length).slice(0,3);
}
if(CONFIG.recipeEndpoint)$('#recipeMode').textContent='AI recipes (connected server)';
$('#rForm').onsubmit=async e=>{e.preventDefault();
  if($('#ing').value.trim())addIngredient();
  if(!chips.length){$('#rErr').textContent='Add at least one ingredient.';return}
  $('#rErr').textContent='';$('#rOut').innerHTML='<div class="empty"><div class="spin"></div>Cooking up ideas…</div>';
  const meal=$('#meal').value,diet=$('#diet').value;
  try{
    let list;
    if(CONFIG.recipeEndpoint)list=(await api(CONFIG.recipeEndpoint,{ingredients:chips,meal,diet})).recipes;
    else{await new Promise(r=>setTimeout(r,700));list=localRecipes(chips,meal,diet);if(!list.length)list=customRecipe(chips,meal,diet)}
    if(!list.length){$('#rOut').innerHTML='<div class="empty">Those ingredients do not fit this dietary preference. Change the preference or add other ingredients.</div>';return}
    $('#rOut').innerHTML=list.map(r=>`<article class="card hov"><div class="art">${esc(r.icon||'🍽️')}</div><h3>${esc(r.name)}</h3>
      <p><span class="badge ok">⏱ ${esc(r.time)} min</span> <span class="badge warn">${esc(r.difficulty)}</span></p>
      ${r.hits?`<p><small>Uses your: ${esc(r.hits.join(', '))}</small></p>`:''}
      <h4>Ingredients</h4><ul style="padding-left:18px">${r.ingredients.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
      <h4>Steps</h4><ol style="padding-left:18px">${r.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>
      <div class="note">🌱 ${esc(r.tip)}</div></article>`).join('');
    db.recipes+=list.length;refresh();
  }catch(err){$('#rOut').innerHTML=`<div class="empty err">Could not get recipes: ${esc(err.message)}</div>`}
};

/* ---------- CHARTS (inline SVG) ---------- */
function chart(labels,series,type){
  const W=360,H=200,max=Math.max(1,...series.flatMap(s=>s.data)),bw=(W-40)/labels.length;
  const x=i=>35+bw*i+bw/2,y=v=>165-v/max*140;
  let s=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  [0,.5,1].forEach(f=>s+=`<line x1="35" x2="${W}" y1="${y(max*f)}" y2="${y(max*f)}" stroke="#13A66B" opacity=".2"/><text x="0" y="${y(max*f)+4}">${+(max*f).toFixed(1)}</text>`);
  series.forEach((se,k)=>{
    if(type==='bar'){const w=bw*.7/series.length;se.data.forEach((v,i)=>s+=`<rect x="${x(i)-bw*.35+k*w}" y="${y(v)}" width="${w-1}" height="${165-y(v)}" rx="3" fill="${se.color}"><title>${se.name}: ${+v.toFixed(2)}</title></rect>`)}
    else{s+=`<polyline fill="none" stroke="${se.color}" stroke-width="3" points="${se.data.map((v,i)=>x(i)+','+y(v)).join(' ')}"/>`;se.data.forEach((v,i)=>s+=`<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${se.color}"><title>${se.name}: ${+v.toFixed(2)}</title></circle>`)}
    s+=`<rect x="${40+k*90}" y="188" width="10" height="10" fill="${se.color}"/><text x="${55+k*90}" y="197">${se.name}</text>`;
  });
  labels.forEach((l,i)=>s+=`<text text-anchor="middle" x="${x(i)}" y="180">${l}</text>`);
  return s+'</svg>';
}
function pie(parts){
  const total=sum(parts.map(p=>p[1]));if(!total)return'<p class="empty">No items yet.</p>';
  const colors=['#13A66B','#B8F34A','#FFA34D','#103B2D','#e5483a','#2b93c9','#9b7bd4'];let off=0,s='<svg class="chart" viewBox="0 0 360 200" role="img"><g transform="rotate(-90 90 100)">';
  parts.forEach(([n,v],i)=>{const p=v/total*100;s+=`<circle cx="90" cy="100" r="60" fill="none" stroke="${colors[i%7]}" stroke-width="42" pathLength="100" stroke-dasharray="${p} ${100-p}" stroke-dashoffset="${-off}"/>`;off+=p});
  s+='</g>';parts.forEach(([n,v],i)=>s+=`<rect x="190" y="${30+i*22}" width="12" height="12" rx="3" fill="${colors[i%7]}"/><text x="208" y="${40+i*22}">${esc(n)} (${v})</text>`);
  return s+'</svg>';
}

/* ---------- WASTE PREDICTION ---------- */
const wasteTips={'Vegetables':'Buy smaller amounts twice a week; turn odds and ends into soup.','Fruits':'Buy at mixed ripeness and freeze soft fruit for smoothies.','Dairy':'Put older packs in front and check your fridge is at 4°C or below.','Meat & Fish':'Portion and freeze on the day you buy it.','Grains & Bakery':'Freeze sliced bread; measure rice and flour before cooking.','Cooked Food':'Cook to portion size and plan a leftovers meal.'};
function predict(){
  const rec=[...db.waste].sort((a,b)=>a.date.localeCompare(b.date)).slice(-4);
  if(!rec.length)return null;
  const wt=rec.map((_,i)=>i+1),ratio=sum(rec.map((r,i)=>r.waste/r.buy*wt[i]))/sum(wt),buy=sum(rec.map(r=>r.buy))/rec.length,last=rec[rec.length-1];
  const week=Math.min(buy,buy*ratio*last.freq);
  return{week,month:week*4.33,rate:week/buy*100,person:week/last.home,last,n:rec.length};
}
function renderWaste(){
  const p=predict();
  $('#wOut').innerHTML=!p?'<h3>Prediction</h3><p>Add a record to see an estimate.</p>':
  `<h3>Estimated waste</h3><div class="big">${p.week.toFixed(2)} kg <small style="font-size:.9rem">next week</small></div><div class="big">${p.month.toFixed(1)} kg <small style="font-size:.9rem">next month</small></div>
  <small>Waste rate ${p.rate.toFixed(0)}% · ${p.person.toFixed(2)} kg per person per week · based on ${p.n} record(s)</small><div class="meter"><i style="width:${Math.min(100,p.rate)}%;background:var(--orange)"></i></div>
  <h4>Prevention suggestions (rule-based)</h4><p>• ${wasteTips[p.last.food]}</p><p>• ${p.rate>20?`Try buying about ${(p.week/2).toFixed(1)} kg less next week and plan meals first.`:p.rate>8?'Check the fridge before shopping and use a list.':'Excellent. Keep using your current routine.'}</p>`;
  const rec=[...db.waste].sort((a,b)=>a.date.localeCompare(b.date));
  const w=rec.slice(-7);
  $('#cWeek').innerHTML=w.length?chart(w.map(r=>r.date.slice(5)),[{name:'Purchased',color:'#13A66B',data:w.map(r=>r.buy)},{name:'Wasted',color:'#FFA34D',data:w.map(r=>r.waste)}],'line'):'<p class="empty">No records.</p>';
  const m={};rec.forEach(r=>{const k=r.date.slice(0,7);m[k]=m[k]||[0,0];m[k][0]+=r.buy;m[k][1]+=r.waste});
  const keys=Object.keys(m).slice(-6);
  $('#cMonth').innerHTML=keys.length?chart(keys,[{name:'Purchased',color:'#13A66B',data:keys.map(k=>m[k][0])},{name:'Wasted',color:'#FFA34D',data:keys.map(k=>m[k][1])}],'bar'):'<p class="empty">No records.</p>';
}
$('#wForm').onsubmit=e=>{e.preventDefault();
  const r={date:$('#wDate').value,food:$('#wFood').value,buy:+$('#wBuy').value,waste:+$('#wWaste').value,home:+$('#wHome').value,freq:+$('#wFreq').value};
  const bad=!r.date?'Choose the week.':r.date>day(0)?'The week cannot start in the future.':!(r.buy>0)?'Purchased must be above zero.':$('#wWaste').value===''||r.waste<0?'Enter wasted kg (0 or more).':r.waste>r.buy?'Wasted cannot exceed purchased.':!(Number.isInteger(r.home)&&r.home>=1&&r.home<=30)?'Household size must be 1–30.':'';
  if(bad){$('#wErr').textContent=bad;return}
  $('#wErr').textContent='';db.waste.push(r);toast('Record added');$('#wBuy').value=$('#wWaste').value='';refresh();
};

/* ---------- DONATIONS ---------- */
let tab=false;
function setTab(m){tab=m;$('#tabMine').className='btn'+(m?'':' ghost');$('#tabAll').className='btn'+(m?' ghost':'');renderDons()}
$('#tabAll').onclick=()=>setTab(false);$('#tabMine').onclick=()=>setTab(true);
function renderDons(){
  const list=db.dons.filter(d=>tab?d.mine:d.status!=='Completed');
  $('#dons').innerHTML=list.map(d=>{
    const b=(a,t,c='')=>`<button class="btn sm ${c}" data-don="${a}" data-id="${d.id}">${t}</button>`;
    let act='';
    if(tab){
      if(d.status==='Requested')act=b('accept','Accept request')+b('decline','Decline','orange');
      if(d.status==='Accepted')act=b('done','Mark collected');
      if(d.status==='Available')act=b('demoreq','Simulate a request','lime');
      act+=b('remove','Remove','red');
    }else if(d.mine)act='<small>Your listing. Manage it under My Donation Listings.</small>';
    else act=d.status==='Available'?b('request','Request donation'):d.status==='Requested'?b('cancel','Cancel request','ghost'):'';
    return `<div class="card hov"><div class="row" style="justify-content:space-between"><span style="font-size:2rem">🎁</span><span class="badge ${d.status==='Available'?'ok':'warn'}">${d.status}</span></div>
    <h3>${esc(d.name)}${d.demo?' <span class="badge warn">demo</span>':''}</h3><p>📦 ${esc(d.qty)}<br>📍 ${esc(d.loc)}<br>🕒 ${esc(d.time.replace('T',' '))}<br>📞 ${esc(d.contact)}</p><div class="row" style="margin-top:12px">${act}</div></div>`}).join('')||'<div class="empty">Nothing here yet.</div>';
}
$('#dons').onclick=e=>{const b=e.target.closest('[data-don]');if(!b)return;
  const d=db.dons.find(x=>x.id===b.dataset.id),a=b.dataset.don;if(!d)return;
  if(a==='remove'){if(!sure(b))return;db.dons=db.dons.filter(x=>x!==d)}
  else d.status={request:'Requested',demoreq:'Requested',cancel:'Available',decline:'Available',accept:'Accepted',done:'Completed'}[a];
  if(a==='done')db.log.push({date:day(0),type:'donated',demo:d.demo});
  toast('Donation updated');refresh();
};
$('#dForm').onsubmit=e=>{e.preventDefault();
  const d={name:$('#dName').value.trim(),qty:$('#dQty').value.trim(),loc:$('#dLoc').value.trim(),time:$('#dTime').value,contact:$('#dContact').value.trim()};
  const okContact=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contact)||(/^\+?[\d\s-]+$/.test(d.contact)&&d.contact.replace(/\D/g,'').length>=7);
  const bad=!d.name?'Enter the food name.':!d.qty?'Enter the quantity.':!d.loc?'Enter the pickup location.':!d.time||new Date(d.time)<=new Date()?'Choose a future pickup time.':!okContact?'Enter a valid phone number or email.':!$('#dSafe').checked?'Please confirm the food is fit to share.':'';
  if(bad){$('#dErr').textContent=bad;return}
  $('#dErr').textContent='';db.dons.unshift({id:uid(),...d,mine:true,status:'Available'});e.target.reset();toast('Food listed 🎉');setTab(true);refresh();
};

/* ---------- DASHBOARD & IMPACT ---------- */
function count(el,to){const from=+el.textContent||0,t0=performance.now();(function step(t){const p=Math.min(1,(t-t0)/800);el.textContent=Math.round(from+(to-from)*p);if(p<1)requestAnimationFrame(step)})(t0)}
function renderDash(){
  const n=t=>db.log.filter(l=>l.type===t).length,used=n('used'),gave=n('donated'),waste=n('wasted'),saved=used+gave;
  const soon=db.items.filter(i=>statusOf(i)==='Expiring Soon').length,mine=db.dons.filter(d=>d.mine).length,done=n('donated');
  const rec=[...db.waste].sort((a,b)=>a.date.localeCompare(b.date));
  const reduced=rec.length>1?Math.max(0,(rec[0].waste/rec[0].buy-rec[rec.length-1].waste/rec[rec.length-1].buy)*rec[rec.length-1].buy):0;
  const hasDemo=[db.items,db.log,db.waste,db.dons].some(a=>a.some(x=>x.demo));
  $('#demoFlag').innerHTML=hasDemo?'<span class="badge warn">Includes DEMO sample data — clear it below to see only yours</span>':'<span class="badge ok">Showing your data only</span>';
  $('#impactNote').textContent=hasDemo?'Illustrative figures: they include demo sample data.':'Live figures from your activity in this browser.';
  $('#kpis').innerHTML=[['🧺','Total Food Items',db.items.length],['💚','Food Saved (items)',saved],['⏰','Items Expiring Soon',soon],['📉','Est. weekly waste reduced (kg)',reduced.toFixed(1)],['🍲','Recipes Generated',db.recipes],['🤝','Donations Listed',mine]]
    .map(([i,l,v])=>`<div class="card hov"><span style="font-size:1.8rem">${i}</span><div class="big">${v}</div>${l}</div>`).join('');
  const days=[-6,-5,-4,-3,-2,-1,0];
  $('#cUse').innerHTML=chart(days.map(d=>new Date(day(d)+'T00:00').toLocaleDateString('en',{weekday:'short'})),[{name:'Saved',color:'#13A66B',data:days.map(d=>db.log.filter(l=>l.date===day(d)&&l.type!=='wasted').length)}],'bar');
  const ends=[-21,-14,-7,0],cum=f=>ends.map(e=>db.log.filter(l=>l.date<=day(e)&&l.date>day(-28)&&f(l.type)).length);
  $('#cLine').innerHTML=chart(['Wk 1','Wk 2','Wk 3','Wk 4'],[{name:'Saved',color:'#13A66B',data:cum(t=>t!=='wasted')},{name:'Wasted',color:'#FFA34D',data:cum(t=>t==='wasted')}],'line');
  const cats={};db.items.forEach(i=>cats[i.cat]=(cats[i.cat]||0)+1);$('#cPie').innerHTML=pie(Object.entries(cats));
  const month=db.log.filter(l=>l.date>day(-30)),ms=month.filter(l=>l.type!=='wasted').length,mw=month.length-ms,score=month.length?Math.round(ms/month.length*100):0;
  const fresh=db.items.length?Math.round(db.items.filter(i=>statusOf(i)==='Fresh').length/db.items.length*100):0;
  $('#report').innerHTML=`<h3>Monthly sustainability report (last 30 days)</h3><p>${ms} item(s) saved, ${mw} wasted.</p><small>Food-saving score: ${score}%</small><div class="meter"><i style="width:${score}%"></i></div><small>Inventory still fresh: ${fresh}%</small><div class="meter"><i style="width:${fresh}%"></i></div>`;
  count($('#hsItems'),db.items.length);count($('#hsSaved'),saved);
  const vals=[['Food Saved (items)',saved],['Waste Prevented (est. kg/week)',Math.round(reduced)],['Meals Shared (collected donations)',done],['Donations Made (listed)',mine]];
  if(!$('#counters').children.length)$('#counters').innerHTML=vals.map(v=>`<div class="card"><div class="big">0</div><small>${v[0]}</small></div>`).join('');
  $$('#counters .big').forEach((el,i)=>count(el,vals[i][1]));
  $('#report').dataset.text=`FoodSave AI - Monthly Report (${day(0)})\n${hasDemo?'NOTE: includes demo sample data\n':''}Items saved: ${ms}\nItems wasted: ${mw}\nFood-saving score: ${score}%\nItems in inventory: ${db.items.length}\nRecipes generated: ${db.recipes}\nDonations listed: ${mine}\n`;
}
$('#dl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([$('#report').dataset.text],{type:'text/plain'}));a.download='foodsave-report.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);let p=$('#repText');if(!p){p=document.createElement('pre');p.id='repText';p.className='card';p.style.whiteSpace='pre-wrap';$('#report').after(p)}p.textContent=$('#report').dataset.text;toast('Report ready')};
$('#clearDemo').onclick=()=>{['items','log','waste','dons'].forEach(k=>db[k]=db[k].filter(x=>!x.demo));resetForm();refresh();toast('Demo data cleared')};
$('#resetAll').onclick=()=>{if(!sure($('#resetAll')))return;db=seed();chips=[];renderChips();$('#rOut').innerHTML='';resetForm();renderChat();refresh();toast('Data reset')};

function refresh(){save();renderInv();renderWaste();renderDons();renderDash()}

/* ---------- CHATBOT ---------- */
const HELLO="Hey there! I'm Foodie AI 🌱 Your smart food-saving assistant. Ask me anything about food storage, recipes, expiry dates, and reducing food waste!";
const RULES=[
 [/poison|vomit|diarrh|sick after|ate .*(spoil|mould|mold|expired|bad)/,"If you feel unwell after eating, sip fluids and contact a doctor. Get urgent care for trouble breathing, blurred vision, confusion, blood in stool, high fever or signs of dehydration, and take extra care with children, older people and pregnancy."],
 [/spoil|rotten|mou?ld|gone bad|smell|safe to eat/,"Warning signs: mould, sour or unusual smell, slime, swelling or leaking packs.\nBut harmful bacteria can be invisible and odourless, so never taste food to test it. If it was left out over 2 hours or you are unsure, throw it away."],
 [/donat|give away|extra food|surplus/,"To donate:\n1. Share only food that was stored safely and is within its use-by date.\n2. Pack, label and keep it cold or hot.\n3. Contact a verified food bank or charity.\nYou can try a demo listing in the Food Donation section."],
 [/expiry|expire|use.?by|best.?before|label|sell.?by/,"• Use by: a safety date. Do not eat after it.\n• Best before: quality date. Food may still be fine if stored correctly and undamaged.\n• Sell by: for shops, to manage stock.\nTrack your dates in the Expiry Tracker."],
 [/reduce|less waste|food waste|waste less/,"1. Check the fridge before shopping.\n2. Plan meals and buy from a list.\n3. Put older items in front.\n4. Freeze extras early.\n5. Cook a weekly leftovers meal.\n6. Log waste in the Prediction section to spot patterns."],
 [/freez/,"Freeze food while it is still fresh, in sealed, dated portions at −18°C. Bread, cooked rice (chill quickly first), curry, chopped herbs and ripe bananas freeze well. Thaw in the fridge."],
 [/(store|storage|keep).*(potato|onion)|(potato|onion).*(store|storage)/,"Keep potatoes and onions in cool, dark, airy places, apart from each other. Do not eat green or badly sprouted potatoes."],
 [/store|storage|fridge|keep.*fresh/,"• Fridge at 4°C or below.\n• Greens: dry, wrapped in a towel, in a bag.\n• Carrots: trim tops and refrigerate.\n• Tomatoes: room temperature until ripe.\n• Potatoes and onions: cool, dark, separate.\n• Raw meat: bottom shelf, sealed."],
 [/scan|photo|upload|website|feature|how (do|can) i use|track|dashboard/,"Features: AI Scanner (upload a photo), Recipes (add ingredients), Expiry Tracker (manage your food), Waste Prediction, Dashboard and Food Donation. Use the menu at the top to jump to each."],
 [/^(hi|hello|hey|salam|assalam)/,"Hello! 👋 What food can I help you save today?"],
 [/thank/,"You're welcome! Every meal saved counts. 🌍"]
];
function localReply(t){
  const q=english(t.replace(/[?!.,]/g,' '));
  const hit=RULES.slice(0,2).find(r=>r[0].test(q));if(hit)return hit[1];
  if(/cook|recipe|make with|meal|leftover/.test(q)){
    const found=BOOK.map(r=>({r,n:r.keys.split(',').filter(k=>match(q.replace(/[^a-z ]/g,' '),k)).length})).filter(x=>x.n).sort((a,b)=>b.n-a.n).slice(0,2);
    return found.length?found.map(({r})=>`${r.icon} ${r.name} (${r.time} min)\n${r.steps.join(' ')}`).join('\n\n'):"Tell me your ingredients, for example: \"What can I cook with rice and eggs?\" You can also use the Recipe Generator.";
  }
  const rule=RULES.find(r=>r[0].test(q));
  return rule?rule[1]:"I'm a rule-based demo, so I only know food topics. Ask me about storage, recipes, expiry labels, spoilage, freezing, donating or reducing waste.";
}
if(CONFIG.chatEndpoint)$('#chatMode').textContent='AI mode (connected server)';
const bubble=m=>`<div class="msg ${m.role==='user'?'me':''}">${esc(m.content)}<time>${esc(m.time)}</time></div>`;
const now=()=>new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
let busy=false,chatGen=0;
function renderChat(){
  if(!db.chat.length)db.chat.push({role:'assistant',content:HELLO,time:now()});
  $('#msgs').innerHTML=db.chat.map(bubble).join('');$('#msgs').scrollTop=1e9;
}
async function send(text){
  text=text.trim();if(!text||busy)return;busy=true;const gen=chatGen;
  db.chat.push({role:'user',content:text,time:now()});db.chat=db.chat.slice(-60);save();renderChat();$('#cin').value='';
  $('#msgs').insertAdjacentHTML('beforeend','<div class="msg" id="typing">Foodie AI is typing…</div>');$('#msgs').scrollTop=1e9;
  let reply;
  try{
    if(CONFIG.chatEndpoint)reply=(await api(CONFIG.chatEndpoint,{messages:db.chat.map(({role,content})=>({role,content}))})).reply;
    else{await new Promise(r=>setTimeout(r,650));reply=localReply(text)}
    if(!reply)throw new Error('empty');
  }catch(e){reply='(AI server unavailable, using offline answer)\n'+localReply(text)}
  busy=false;if(gen!==chatGen)return;
  db.chat.push({role:'assistant',content:reply,time:now()});save();renderChat();
}
['How can I reduce food waste?','What can I cook with potatoes and tomatoes?','How should I store fresh vegetables?','How can I identify spoiled food?','How can I donate extra food?'].forEach(q=>{const b=document.createElement('button');b.type='button';b.textContent=q;b.onclick=()=>send(q);$('#sugs').append(b)});
$('#cform').onsubmit=e=>{e.preventDefault();send($('#cin').value)};
$('#clearChat').onclick=()=>{chatGen++;busy=false;db.chat=[];renderChat();save()};
$('#closeChat').onclick=()=>$('#chat').classList.remove('open');
$$('[data-chat]').forEach(b=>b.onclick=e=>{e.preventDefault();const c=$('#chat');b.id==='fab'?c.classList.toggle('open'):c.classList.add('open');$('#msgs').scrollTop=1e9;if(c.classList.contains('open'))$('#cin').focus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#chat').classList.remove('open')});

/* ---------- TEAM, NAV, EFFECTS ---------- */
$('#people').innerHTML=[['Muskan','Group Leader','BSM-23-42 (Mor)','#FFA34D'],['Aiman Iqbal','Team Member','BSM-23-38 (Mor)','#B8F34A'],['Zunaira','Team Member','BSM-23-28 (Mor)','#7fd8ff']]
 .map(([n,r,id,c])=>`<div class="card hov"><svg class="avatar" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${c}"/><circle cx="50" cy="38" r="18" fill="#103B2D"/><path d="M16 88c4-42 64-42 68 0a50 50 0 01-68 0z" fill="#103B2D"/><path d="M70 18q20-6 18 14-18 6-18-14" fill="#13A66B"/></svg><h3>${n}</h3><p><span class="badge ok">${r}</span></p><p>${id}</p></div>`).join('');
$('#menu').onclick=()=>$('#links').classList.toggle('open');
$('#links').onclick=e=>{if(e.target.closest('a,button'))$('#links').classList.remove('open')};
if('IntersectionObserver'in window){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.08});$$('.reveal').forEach(e=>io.observe(e))}else $$('.reveal').forEach(e=>e.classList.add('in'));
(()=>{const c=$('#particles'),x=c.getContext('2d');if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const dots=Array.from({length:55},()=>({x:Math.random(),y:Math.random(),r:Math.random()*2.4+.6,s:Math.random()*.0009+.0002}));
  (function draw(){if(scrollY<innerHeight*1.5){const w=c.width=c.clientWidth,h=c.height=c.clientHeight;x.fillStyle='rgba(184,243,74,.5)';dots.forEach(d=>{d.y=(d.y-d.s+1)%1;x.beginPath();x.arc(d.x*w,d.y*h,d.r,0,7);x.fill()})}requestAnimationFrame(draw)})();
})();

$$('form').forEach(f=>{const handler=f.onsubmit,run=()=>handler({preventDefault(){},target:f});
  f.onsubmit=e=>e.preventDefault();
  f.querySelectorAll('button:not([type=button])').forEach(b=>{b.type='button';b.addEventListener('click',run)});
  f.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.id!=='ing'){e.preventDefault();run()}});
});
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a||e.defaultPrevented)return;const t=$(a.getAttribute('href'));if(t){e.preventDefault();t.scrollIntoView({behavior:'smooth'})}});
$('#jsWarn').remove();
$('#iBuy').value=day(0);$('#wDate').value=day(-7);
renderChat();refresh();