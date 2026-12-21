(()=>{'use strict';
const KEY='ilmaya_inventory_v2';let lang='bn',page='dashboard',toastTimer;const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=v=>Math.max(0,Number(v)||0),uid=()=>crypto.randomUUID?crypto.randomUUID():'id-'+Date.now()+'-'+Math.random().toString(36).slice(2),today=()=>new Date().toISOString().slice(0,10),money=n=>'৳'+(Number(n)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}),T=(bn,en)=>lang==='bn'?bn:en;
const ALL_MODULES=['dashboard','products','purchases','suppliers','sales','returns','expenses','reports','users','settings'];
const DEFAULT_ROLE_PERMS={
  Owner:['*'],
  Manager:['dashboard','products','purchases','suppliers','sales','returns','expenses','reports'],
  Seller:['sales']
};
const seed=()=>({products:[],suppliers:[],purchases:[],sales:[],expenses:[],returns:[],supplierPayments:[],movements:[],users:[{id:'u1',name:'Owner',email:'myahyabd20@gmail.com',role:'Owner',active:true,permissions:['*']}],audit:[],settings:{business:'ILMAYA — FASHION',currency:'BDT'}});
let db;try{db=JSON.parse(localStorage.getItem(KEY))||null;if(!db){let old=JSON.parse(localStorage.getItem('ilmaya_inventory_v1')||'null');db=old?{...seed(),...old,returns:[],supplierPayments:[],users:seed().users,audit:[]}:seed()}}catch{db=seed()};if(db){db={...seed(),...db};db.returns=db.returns||[];db.supplierPayments=db.supplierPayments||[];db.users=(db.users&&db.users.length)?db.users:seed().users;db.users=db.users.map(u=>({...u,active:u.active!==false,role:u.role||'Seller',permissions:Array.isArray(u.permissions)?u.permissions:(u.role==='Owner'?['*']:DEFAULT_ROLE_PERMS[u.role]||['sales'])}));db.audit=db.audit||[];db.settings=db.settings||seed().settings;db.purchases=(db.purchases||[]).map(x=>({...x,lines:x.lines||[{variantId:x.variantId,productName:x.productName||'Product',variantName:x.variantName||'',qty:x.qty||0,unitCost:x.unitLanded||0,landed:x.total||0,unitLanded:x.unitLanded||0}]}));db.sales=(db.sales||[]).map(x=>{const lines=Array.isArray(x.lines)&&x.lines.length?x.lines:[{variantId:x.variantId,productName:x.productName||'Product',variantName:x.variantName||'—',qty:num(x.qty),price:num(x.price),discount:num(x.discount),unitCostSnapshot:num(x.unitCostSnapshot??(x.qty?(x.costTotal||x.cogs||0)/x.qty:0)),returned:num(x.returned)}];const totalQty=lines.reduce((a,l)=>a+num(l.qty),0);const totalCogs=lines.reduce((a,l)=>a+num(l.qty)*num(l.unitCostSnapshot),0);return {...x,lines,qty:num(x.qty)||totalQty,net:x.net??x.total??0,cogs:x.cogs??x.costTotal??totalCogs,unitCostSnapshot:x.unitCostSnapshot??(totalQty?totalCogs/totalQty:0)}});db.products=(db.products||[]).map(p=>({...p,active:p.active!==false,stock:num(p.stock),avgCost:num(p.avgCost),minStock:p.minStock??2,variants:(p.variants||[]).map(v=>({...v,minStock:v.minStock??2}))}));if(!db.purchases.length&&!db.sales.length&&!db.expenses.length&&db.products.every(p=>['p1','p2'].includes(p.id))&&db.suppliers.every(s=>s.id==='s1')){db.products=[];db.suppliers=[];}}

let firestoreDb=null;
function getFirestore(){
  if(firestoreDb)return firestoreDb;
  if(window.firebase && typeof firebase.firestore==='function' && window.firebase.apps && window.firebase.apps.length){
    firestoreDb=firebase.firestore();
    return firestoreDb;
  }
  return null;
}

function userDocId(email){
  return String(email||'').trim().toLowerCase().replace(/[^a-z0-9@._-]/g,'_');
}

async function upsertUserCloud(u){
  const fdb=getFirestore();
  if(!fdb||!u||!u.email)return {ok:false,reason:'missing-firestore'};
  const email=u.email.trim().toLowerCase();
  try{
    await fdb.collection('users').doc(userDocId(email)).set({
      id:u.id||uid(),
      name:u.name||email.split('@')[0],
      email,
      role:u.role||'Seller',
      active:u.active!==false,
      permissions:Array.isArray(u.permissions)?u.permissions:['sales'],
      updatedAt:new Date().toISOString()
    },{merge:true});
    return {ok:true};
  }catch(err){
    console.warn('Firestore user sync failed:',err);
    return {ok:false,reason:err?.code||err?.message||'firestore-error'};
  }
}

async function deleteUserCloud(email){
  const fdb=getFirestore();
  if(!fdb||!email)return;
  try{
    await fdb.collection('users').doc(userDocId(email)).delete();
  }catch(_){}
}

async function loadUsersFromCloud(targetEmail=''){
  const fdb=getFirestore();
  if(!fdb)return false;
  let changed=false;
  try{
    if(isOwnerUser()){
      const snap=await fdb.collection('users').get();
      snap.forEach(doc=>{
        const d=doc.data();
        if(!d||!d.email)return;
        const em=String(d.email).trim().toLowerCase();
        const idx=db.users.findIndex(x=>String(x.email||'').trim().toLowerCase()===em);
        const rec={
          id:d.id||(idx>=0?db.users[idx].id:uid()),
          name:d.name||em.split('@')[0],
          email:em,
          role:d.role||'Seller',
          active:d.active!==false,
          permissions:Array.isArray(d.permissions)?d.permissions:['sales']
        };
        if(idx>=0)db.users[idx]=rec;
        else db.users.push(rec);
        changed=true;
      });
    }else if(targetEmail){
      const em=targetEmail.trim().toLowerCase();
      const doc=await fdb.collection('users').doc(userDocId(em)).get();
      if(doc.exists){
        const d=doc.data();
        const idx=db.users.findIndex(x=>String(x.email||'').trim().toLowerCase()===em);
        const rec={
          id:d.id||(idx>=0?db.users[idx].id:uid()),
          name:d.name||em.split('@')[0],
          email:em,
          role:d.role||'Seller',
          active:d.active!==false,
          permissions:Array.isArray(d.permissions)?d.permissions:['sales']
        };
        if(idx>=0)db.users[idx]=rec;
        else db.users.push(rec);
        changed=true;
      }
    }
    if(changed){
      try{localStorage.setItem(KEY,JSON.stringify(db));}catch(_){}
    }
  }catch(_){}
  return changed;
}

function save(){try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){toast(T('স্টোরেজ পূর্ণ। ছবির সাইজ কমান বা ব্যাকআপ নিন।','Storage full. Reduce image size or export backup.'))}}function audit(action,ref,details=''){const actor=currentFirebaseUser?.email||currentFirebaseUser?.displayName||'Owner (Local)';db.audit.unshift({id:uid(),at:new Date().toISOString(),user:actor,action,ref,details});db.audit=db.audit.slice(0,500)}function toast(s){let t=$('#toast');t.textContent=s;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2600)}function dateFmt(d){return d?new Date(d+'T00:00:00').toLocaleDateString(lang==='bn'?'bn-BD':'en-GB'):'—'}
function productStock(p){return (p.variants&&p.variants.length)?p.variants.reduce((a,v)=>a+num(v.stock),0):num(p.stock)}
function productAvgCost(p){if(p.variants&&p.variants.length){let totQty=p.variants.reduce((a,v)=>a+num(v.stock),0);let totVal=p.variants.reduce((a,v)=>a+num(v.stock)*num(v.avgCost),0);return totQty?totVal/totQty:(p.variants.reduce((a,v)=>a+num(v.avgCost),0)/p.variants.length)}return num(p.avgCost)}
function productMinStock(p){return (p.variants&&p.variants.length)?Math.min(...p.variants.map(v=>num(v.minStock??2))):num(p.minStock??2)}
function allVariants(){return db.products.flatMap(p=>p.variants.map(v=>({...v,product:p})))}
function getV(id){if(String(id||'').startsWith('prod:')){let pid=id.slice(5);let p=db.products.find(x=>x.id===pid);if(!p)throw Error('Product not found');return p}for(const p of db.products){const v=p.variants.find(x=>x.id===id);if(v)return v}throw Error('Variant not found')}
function getP(vid){if(String(vid||'').startsWith('prod:'))return db.products.find(x=>x.id===vid.slice(5));return db.products.find(p=>p.variants.some(v=>v.id===vid))}
function stockQty(){return db.products.reduce((s,p)=>s+productStock(p),0)}
function stockValue(){return db.products.reduce((s,p)=>s+(productStock(p)*productAvgCost(p)),0)}
function saleTotal(){return db.sales.reduce((s,x)=>s+x.net,0)-db.returns.filter(x=>x.type==='sale').reduce((s,x)=>s+x.amount,0)}function cogs(){return db.sales.reduce((s,x)=>s+x.cogs,0)-db.returns.filter(x=>x.type==='sale'&&x.restock).reduce((s,x)=>s+x.cost,0)}function gross(){return saleTotal()-cogs()}function expenseTotal(){return db.expenses.reduce((s,x)=>s+x.amount,0)}function supplierDue(sid){let pur=db.purchases.filter(x=>x.supplierId===sid).reduce((a,x)=>a+x.total,0),paid=db.purchases.filter(x=>x.supplierId===sid).reduce((a,x)=>a+x.paid,0)+db.supplierPayments.filter(x=>x.supplierId===sid).reduce((a,x)=>a+x.amount,0),ret=db.returns.filter(x=>x.type==='purchase'&&x.supplierId===sid).reduce((a,x)=>a+x.amount,0);let s=db.suppliers.find(x=>x.id===sid);return num(s?.openingDue)+pur-paid-ret}
function labels(){return {dashboard:['ড্যাশবোর্ড','Dashboard'],products:['পণ্য ব্যবস্থাপনা','Products'],purchases:['ক্রয় ব্যবস্থাপনা','Purchases'],suppliers:['সাপ্লায়ার লেজার','Suppliers'],sales:['বিক্রয় ব্যবস্থাপনা','Sales'],returns:['রিটার্ন ও এক্সচেঞ্জ','Returns & Exchanges'],expenses:['খরচ','Expenses'],reports:['রিপোর্ট','Reports'],users:['ইউজার ও পারমিশন','Users & Permissions'],settings:['সেটিংস ও ব্যাকআপ','Settings & Backup']}}
function moduleLabel(key){const L=labels()[key];return Array.isArray(L)?(L[lang==='bn'?0:1]||L[0]):key}
function pageHead(title,sub,btn='',id='',extraBtns=''){return `<div class="page-head" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;"><div><h1>${title}</h1><div class="sub">${sub||''}</div></div><div class="quick-actions" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex-shrink:0;margin-top:0;">${extraBtns}${btn?`<button class="btn" id="${id}" style="white-space:nowrap;">${btn}</button>`:''}</div></div>`}function stat(label,value,note=''){return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`}function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td class="empty" colspan="${headers.length}">${T('এখনো কোনো তথ্য নেই','No records yet')}</td></tr>`}</tbody></table></div>`}function modal(title,body,saveFn,saveLabel){$('#modalRoot').innerHTML=`<div class="modal-backdrop" id="backdrop"><div class="modal"><div class="modal-head"><h2>${title}</h2><button class="close" type="button" id="closeModal">×</button></div><form id="modalForm">${body}<div class="modal-foot"><button type="button" class="btn secondary" id="cancelModal">${T('বাতিল','Cancel')}</button><button class="btn" type="submit">${saveLabel||T('সংরক্ষণ করুন','Save')}</button></div></form></div></div>`;const close=()=>$('#modalRoot').innerHTML='';$('#closeModal').onclick=$('#cancelModal').onclick=close;$('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')close()});$('#modalForm').addEventListener('click',e=>{let rm=e.target.closest('.remove-line');if(rm)rm.closest('.variant-row,.line-row')?.remove()});$('#modalForm').onsubmit=async e=>{e.preventDefault();try{const msg=await saveFn(new FormData(e.currentTarget));save();audit('Save: '+title);close();render();toast(typeof msg==='string'&&msg?msg:T('সংরক্ষণ হয়েছে','Saved successfully'))}catch(err){toast(err.message||T('তথ্য যাচাই করুন','Please check the information'))}}}function fld(label,name,type='text',value='',required=true,extra=''){return `<div class="field-wrap"><label>${label}${required?' *':''}</label><input class="field" name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}></div>`}function sel(label,name,opts,value=''){return `<div class="field-wrap"><label>${label} *</label><select name="${name}" required>${opts.map(o=>`<option value="${esc(o.value)}" ${o.value===value?'selected':''}>${esc(o.label)}</option>`).join('')}</select></div>`}function full(label,name,value=''){return `<div class="field-wrap full"><label>${label}</label><textarea name="${name}" rows="2">${esc(value)}</textarea></div>`}
function variantOptions(){
 let list=[];
 db.products.filter(p=>p.active).forEach(p=>{
   if(p.variants&&p.variants.length){
     p.variants.forEach(v=>list.push({value:v.id,label:`${p.name} · ${v.color}/${v.size} · ${T('স্টক','Stock')} ${v.stock}`}));
   }else{
     list.push({value:'prod:'+p.id,label:`${p.name} · ${T('স্টক','Stock')} ${productStock(p)}`});
   }
 });
 return list;
}
function dashboard(){
 let lowItems=[];
 db.products.filter(p=>p.active).forEach(p=>{
   if(p.variants&&p.variants.length){
     p.variants.filter(v=>num(v.stock)<=num(v.minStock)).forEach(v=>lowItems.push({label:`${p.name} · ${v.color}/${v.size}`,stock:num(v.stock)}));
   }else if(productStock(p)<=productMinStock(p)){
     lowItems.push({label:p.name,stock:productStock(p)});
   }
 });
 let recent=[...db.sales.map(x=>({...x,kind:'sale',date:x.date,amount:x.net})),...db.purchases.map(x=>({...x,kind:'purchase',amount:x.total})),...db.returns.map(x=>({...x,kind:'return',amount:x.amount}))].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,7);
 return pageHead('<span id="welcomeHeading">Welcome to ILMAYA!</span>',T('আপনার ব্যবসার সার্বিক অবস্থা','Your business overview'))+`<div class="dashboard-quick-actions"><button type="button" class="quick-action purchase" data-open-purchase><span>＋</span><b>${T('ক্রয়','Purchase')}</b></button><button type="button" class="quick-action sale" data-open-sale><span>＋</span><b>${T('বিক্রি','Sale')}</b></button></div><div class="stats">${stat(T('মোট ক্রয়','Total purchases'),money(db.purchases.reduce((a,x)=>a+x.total,0)),T('সকল ক্রয় ইনভয়েস','All purchase invoices'))}${stat(T('মোট বিক্রয়','Net sales'),money(saleTotal()),T('রিটার্ন বাদে','After returns'))}${stat(T('বর্তমান স্টকের মূল্য','Current stock value'),money(stockValue()),T('Weighted average cost','Weighted average cost'))}${stat(T('নেট লাভ','Net profit'),money(gross()-expenseTotal()),T('Gross profit − expenses','Gross profit − expenses'))}</div><div class="stats">${stat(T('মোট স্টক ইউনিট','Stock units'),stockQty(),T('সব পণ্য ও ভ্যারিয়েন্ট','All products & variants'))}${stat(T('গ্রস লাভ','Gross profit'),money(gross()))}${stat(T('পরিচালন খরচ','Operating expenses'),money(expenseTotal()))}${stat(T('সাপ্লায়ার বকেয়া','Supplier due'),money(db.suppliers.reduce((a,s)=>a+supplierDue(s.id),0)))}</div><div class="grid-2"><div class="panel"><h3>${T('স্টকের সারাংশ','Stock summary')}</h3><div class="summary-row"><span>${T('মোট পণ্য ডিজাইন','Product designs')}</span><b>${db.products.length}</b></div><div class="summary-row"><span>${T('বিক্রয়যোগ্য ভ্যারিয়েন্ট','Active variants')}</span><b>${allVariants().filter(v=>v.product.active).length}</b></div><div class="summary-row"><span>${T('কম স্টক / শেষ','Low stock')}</span><b class="${lowItems.length?'danger-text':''}">${lowItems.length}</b></div><div class="summary-row"><span>${T('মোট সাপ্লায়ার','Suppliers')}</span><b>${db.suppliers.length}</b></div><button class="btn secondary" data-go="products">${T('স্টক দেখুন','View stock')}</button></div><div class="panel"><h3>${T('কম স্টকের সতর্কতা','Low stock alerts')}</h3>${lowItems.length?lowItems.slice(0,6).map(item=>`<div class="summary-row"><span>${esc(item.label)}</span><b class="danger-text">${item.stock}</b></div>`).join(''):`<p class="muted">${T('সব পণ্যের স্টক ঠিক আছে।','All stock levels look good.')}</p>`}</div></div><div class="panel"><h3>${T('সাম্প্রতিক কার্যক্রম','Recent activity')}</h3>${table([T('ধরন','Type'),T('তারিখ','Date'),T('রেফারেন্স','Reference'),T('পরিমাণ','Amount')],recent.map(x=>`<tr><td>${x.kind==='sale'?T('বিক্রয়','Sale'):x.kind==='purchase'?T('ক্রয়','Purchase'):T('রিটার্ন','Return')}</td><td>${dateFmt(x.date)}</td><td>${esc(x.invoice||x.ref||'—')}</td><td>${money(x.amount)}</td></tr>`).join(''))}</div>`}
function products(){return pageHead(T('পণ্য ব্যবস্থাপনা','Product management'),T('পণ্যের নাম, স্টক, গড় ক্রয়মূল্য ও প্রয়োজনে ভ্যারিয়েন্ট','Product name, stock, average cost and optional variants'),'+ '+T('নতুন পণ্য','Add product'),'addProduct',`<button type="button" class="btn secondary" id="productsTopSaleBtn" style="white-space:nowrap;">${T('বিক্রি','Sale')}</button>`)+`<div class="toolbar"><input class="field search" id="productSearch" placeholder="${T('পণ্যের নাম / SKU খুঁজুন','Search product / SKU')}"><select class="field" id="productFilter" style="max-width:180px"><option value="all">${T('সব পণ্য','All products')}</option><option value="low">${T('কম স্টক','Low stock')}</option><option value="inactive">${T('নিষ্ক্রিয়','Inactive')}</option></select></div><div id="productTable">${productTable()}</div>`}
function productTable(q='',filter='all'){
 const canDelete=isOwnerUser();
 let cards=[];
 db.products.filter(p=>(filter!=='inactive'||!p.active)&&(filter!=='all'||p.active)).forEach(p=>{
   const search=[p.name,p.code,...(p.variants||[]).flatMap(v=>[v.color,v.size,v.sku])].join(' ').toLowerCase();
   if(q&&!search.includes(q.toLowerCase()))return;
   const variants=p.variants||[];
   const stock=productStock(p);
   const minSt=productMinStock(p);
   if(filter==='low'&&stock>minSt&&!variants.some(v=>num(v.stock)<=num(v.minStock)))return;
   const avg=productAvgCost(p);
   const selling=Math.round(avg*1.25);
   const image=(p.images&&p.images.length?p.images[0]:p.image)||'';
   const imageHtml=image?`<img class="product-card-image" src="${image}" alt="${esc(p.name)}">`:`<div class="product-card-placeholder"><span>ILMAYA</span></div>`;
   const stockLabel=`${stock} ${T('পিস স্টক','pcs in stock')}`;
   const low=stock<=minSt||variants.some(v=>num(v.stock)<=num(v.minStock));
   const adjustTarget=variants.length?variants[0].id:('prod:'+p.id);
   cards.push(`<article class="product-card ${p.active?'':'is-inactive'}"><div class="product-card-media">${imageHtml}${!p.active?`<span class="product-inactive-tag">${T('নিষ্ক্রিয়','Inactive')}</span>`:''}</div><div class="product-card-body"><h3 class="product-card-title">${esc(p.name)}</h3><div class="product-card-prices product-card-selling-only"><div><small>${T('সেলিং প্রাইস','Selling price')}</small><strong class="selling-price">${money(selling)}</strong></div></div><div class="product-card-stock ${low?'low':''}"><span>${T('বর্তমান স্টক','Current stock')}</span><b>${stockLabel}</b></div><div class="product-card-actions"><button type="button" class="btn secondary" data-edit-product="${p.id}">${T('এডিট','Edit')}</button><button type="button" class="icon-btn" data-adjust="${adjustTarget}" title="${T('স্টক সমন্বয়','Adjust stock')}">±</button>${canDelete?`<button type="button" class="icon-btn" data-delete-product="${p.id}" title="${T('মুছুন','Delete')}">🗑</button>`:''}</div></div></article>`);
 });
 return cards.length?`<div class="product-card-grid">${cards.join('')}</div>`:`<div class="empty-state">${T('কোনো পণ্য পাওয়া যায়নি','No products found')}</div>`;
}
function productForm(p){
 let variants=p?.variants||[];
 let images=Array.isArray(p?.images)?[...p.images]:(p?.image?[p.image]:[]);
 let initStock=variants.length?productStock(p):num(p?.stock);
 let initCost=variants.length?productAvgCost(p):num(p?.avgCost);
 let initMin=variants.length?productMinStock(p):(p?.minStock??2);
 const imageTiles=()=>images.map((src,i)=>`<div class="product-image-tile"><img src="${src}" alt="Product image ${i+1}"><button type="button" class="image-remove" data-remove-image="${i}" aria-label="Remove image">×</button></div>`).join('');
 const imageArea=()=>`<div class="product-image-grid" id="productImageGrid">${imageTiles()}<button type="button" class="product-image-add" id="addProductImage" aria-label="Add product image"><span>+</span><small>${T('ছবি যোগ','Add image')}</small></button></div>`;
 modal(T(p?'পণ্য সম্পাদনা':'নতুন পণ্য যোগ','Add product'),`<div class="form-grid">${fld(T('পণ্যের নাম','Product name'),'name','text',p?.name||'')}${fld(T('ডিজাইন কোড (ঐচ্ছিক)','Design code (optional)'),'code','text',p?.code||'',false)}${fld(T('ক্যাটাগরি (ঐচ্ছিক)','Category (optional)'),'category','text',p?.category||'Three Piece',false)}${fld(T('স্টক (ভ্যারিয়েন্ট না থাকলে)','Stock (if no variants)'),'baseStock','number',initStock,false,'min="0" step="1"')}${fld(T('গড় ক্রয়মূল্য (ঐচ্ছিক)','Avg cost (optional)'),'baseCost','number',initCost,false,'min="0" step="0.01"')}${fld(T('লো স্টক সতর্কতা','Low stock alert'),'baseMinStock','number',initMin,false,'min="0" step="1"')}</div><div class="field-wrap" style="margin-top:12px"><label>${T('পণ্যের ছবি (একাধিক যোগ করতে পারবেন)','Product images (you can add multiple)')}</label>${imageArea()}<input type="file" id="productImagePicker" accept="image/*" multiple hidden><div class="mini">${T('একটি ছবি যোগ হলে পাশে নতুন + বক্স আসবে। ছবিতে × চাপলে সেটি বাদ যাবে।','After adding an image, another + tile appears. Tap × to remove an image.')}</div></div><div class="mini">${T('ভ্যারিয়েন্ট না থাকলেও সরাসরি স্টক ও গড় ক্রয়মূল্য দিয়ে সংরক্ষণ করতে পারবেন। ভ্যারিয়েন্ট যোগ করলে ভ্যারিয়েন্টের স্টক হিসাব হবে।','You can save stock and cost directly without variants. When variants are added, variant stock is used.')}</div><div class="panel" style="margin-top:14px"><h3>${T('ভ্যারিয়েন্ট (ঐচ্ছিক)','Variants (optional)')}</h3><div id="variantList">${variants.map((v,i)=>variantRow(v,i)).join('')}</div><button class="btn secondary" type="button" id="addVariant">+ ${T('ভ্যারিয়েন্ট যোগ','Add variant')}</button></div>`,fd=>{
 let name=fd.get('name').trim(),code=fd.get('code').trim();
 if(!name)throw Error(T('পণ্যের নাম আবশ্যক','Product name is required'));
 if(code&&db.products.some(x=>x.id!==p?.id&&(x.code||'').toLowerCase()===code.toLowerCase()))throw Error(T('এই কোড আগে আছে','This code already exists'));
 let lines=[...$('#variantList').querySelectorAll('.variant-row')].map(r=>({id:r.dataset.id||uid(),color:r.querySelector('[name=color]').value.trim(),size:r.querySelector('[name=size]').value.trim(),sku:r.querySelector('[name=sku]').value.trim(),stock:num(r.querySelector('[name=stock]').value),avgCost:num(r.querySelector('[name=cost]').value),minStock:num(r.querySelector('[name=minStock]').value)}));
 if(lines.some(v=>!v.color||!v.size))throw Error(T('ভ্যারিয়েন্ট দিলে রং ও সাইজ দিন','Enter color and size when adding a variant'));
 let keys=lines.map(v=>(v.color+'|'+v.size).toLowerCase());if(new Set(keys).size!==keys.length)throw Error(T('একই রং-সাইজ পুনরাবৃত্তি হয়েছে','Duplicate color-size combination'));
 let baseStock=Math.floor(num(fd.get('baseStock'))),baseCost=num(fd.get('baseCost')),baseMinStock=Math.floor(num(fd.get('baseMinStock')));
 if(p){p.name=name;p.code=code;p.category=fd.get('category');p.variants=lines;p.stock=lines.length?lines.reduce((a,v)=>a+num(v.stock),0):baseStock;p.avgCost=lines.length?productAvgCost({variants:lines}):baseCost;p.minStock=baseMinStock;p.images=[...images];p.image=images[0]||'';}
 else db.products.push({id:uid(),name,code,category:fd.get('category'),variants:lines,stock:lines.length?lines.reduce((a,v)=>a+num(v.stock),0):baseStock,avgCost:lines.length?productAvgCost({variants:lines}):baseCost,minStock:baseMinStock,images:[...images],image:images[0]||'',active:true});
 save();render();
 });
 const grid=$('#productImageGrid'), picker=$('#productImagePicker');
 grid.addEventListener('click',e=>{
   const remove=e.target.closest('[data-remove-image]');
   if(remove){images.splice(Number(remove.dataset.removeImage),1);grid.innerHTML=imageArea().replace(/^.*?<\/label>/s,'');return;}
   if(e.target.closest('#addProductImage'))picker.click();
 });
 picker.addEventListener('change',()=>{
   const files=[...picker.files];let accepted=[];
   for(const file of files){if(!file.type.startsWith('image/'))continue;if(file.size>2500000){toast(T('প্রতি ছবি ২.৫MB-এর কম রাখুন','Keep each image under 2.5MB'));continue;}accepted.push(file);}
   if(!accepted.length)return;
   let pending=accepted.length;
   accepted.forEach(file=>{let rd=new FileReader();rd.onload=()=>{images.push(rd.result);pending--;if(!pending){grid.innerHTML=imageArea().replace(/^.*?<\/label>/s,'');}};rd.onerror=()=>{pending--;if(!pending){grid.innerHTML=imageArea().replace(/^.*?<\/label>/s,'');}};rd.readAsDataURL(file);});
   picker.value='';
 });
 $('#addVariant').onclick=()=>$('#variantList').insertAdjacentHTML('beforeend',variantRow({color:'',size:'',sku:'',stock:0,avgCost:0,minStock:2},$('#variantList').children.length));
}
function variantRow(v,i){return `<div class="variant-row" data-id="${esc(v.id||'')}"><div class="field-wrap"><label>${T('রং (ঐচ্ছিক)','Color (optional)')}</label><input class="field" name="color" value="${esc(v.color||'')}"></div><div class="field-wrap"><label>${T('সাইজ (ঐচ্ছিক)','Size (optional)')}</label><input class="field" name="size" value="${esc(v.size||'')}"></div><div class="field-wrap"><label>SKU</label><input class="field" name="sku" value="${esc(v.sku||'')}"></div><div class="field-wrap"><label>${T('স্টক','Stock')}</label><input class="field" name="stock" type="number" min="0" value="${num(v.stock)}"></div><div class="field-wrap"><label>${T('গড় খরচ','Avg cost')}</label><input class="field" name="cost" type="number" min="0" step="0.01" value="${num(v.avgCost)}"></div><div class="field-wrap"><label>${T('লো স্টক','Low')}</label><input class="field" name="minStock" type="number" min="0" value="${num(v.minStock??2)}"></div><button type="button" class="icon-btn remove-line" title="Remove">×</button></div>`}
function suppliers(){let rows=db.suppliers.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.phone||'—')}</td><td>${esc(s.address||'—')}</td><td>${money(supplierDue(s.id))}</td><td><div class="actions"><button class="icon-btn" data-supplier-edit="${s.id}">✎</button><button class="icon-btn" data-supplier-pay="${s.id}">${T('পেমেন্ট','Pay')}</button><button class="icon-btn" data-supplier-ledger="${s.id}">${T('লেজার','Ledger')}</button></div></td></tr>`).join('');return pageHead(T('সাপ্লায়ার লেজার','Supplier ledger'),T('ক্রয়, পরিশোধ ও বকেয়া হিসাব','Purchases, payments and outstanding dues'),'+ '+T('সাপ্লায়ার যোগ','Add supplier'),'addSupplier')+`<div class="stats">${stat(T('সাপ্লায়ার সংখ্যা','Suppliers'),db.suppliers.length)}${stat(T('মোট বকেয়া','Total due'),money(db.suppliers.reduce((a,s)=>a+supplierDue(s.id),0)))}</div>${table([T('নাম','Name'),T('ফোন','Phone'),T('ঠিকানা','Address'),T('বকেয়া','Due'),T('কাজ','Actions')],rows)}`}
function supplierForm(s){modal(T(s?'সাপ্লায়ার সম্পাদনা':'সাপ্লায়ার যোগ','Add supplier'),`<div class="form-grid">${fld(T('সাপ্লায়ারের নাম','Supplier name'),'name','text',s?.name||'')}${fld(T('ফোন','Phone'),'phone','tel',s?.phone||'',false)}${fld(T('ঠিকানা','Address'),'address','text',s?.address||'',false)}${fld(T('প্রারম্ভিক বকেয়া','Opening due'),'openingDue','number',s?.openingDue||0,false,'min="0" step="0.01"')}</div>`,fd=>{let name=fd.get('name').trim();if(!name)throw Error('Supplier name required');if(s)Object.assign(s,{name,phone:fd.get('phone'),address:fd.get('address'),openingDue:num(fd.get('openingDue'))});else db.suppliers.push({id:uid(),name,phone:fd.get('phone'),address:fd.get('address'),openingDue:num(fd.get('openingDue'))})})}
function supplierPay(s){modal(T('সাপ্লায়ার পেমেন্ট','Supplier payment'),`<p><b>${esc(s.name)}</b> · ${T('বর্তমান বকেয়া','Current due')}: ${money(supplierDue(s.id))}</p><div class="form-grid">${fld(T('তারিখ','Date'),'date','date',today())}${fld(T('পরিশোধের পরিমাণ','Payment amount'),'amount','number','',true,'min="0.01" step="0.01"')}${fld(T('পেমেন্ট মাধ্যম','Payment method'),'method','text','Cash',false)}${fld(T('রেফারেন্স','Reference'),'ref','text','',false)}</div>`,fd=>{let amount=num(fd.get('amount'));if(!amount||amount>supplierDue(s.id))throw Error(T('বকেয়ার চেয়ে বেশি পেমেন্ট দেওয়া যাবে না','Payment cannot exceed due'));db.supplierPayments.push({id:uid(),supplierId:s.id,date:fd.get('date'),amount,method:fd.get('method'),ref:fd.get('ref')})})}
function supplierLedger(s){let rows=[...db.purchases.filter(x=>x.supplierId===s.id).map(x=>({date:x.date,type:T('ক্রয়','Purchase'),ref:x.invoice,debit:x.total,credit:x.paid})),...db.supplierPayments.filter(x=>x.supplierId===s.id).map(x=>({date:x.date,type:T('পেমেন্ট','Payment'),ref:x.ref||'—',debit:0,credit:x.amount})),...db.returns.filter(x=>x.type==='purchase'&&x.supplierId===s.id).map(x=>({date:x.date,type:T('ক্রয় রিটার্ন','Purchase return'),ref:x.ref,debit:0,credit:x.amount}))].sort((a,b)=>a.date.localeCompare(b.date));modal(esc(s.name)+' — '+T('লেজার','Ledger'),`<div class="summary-row"><span>${T('বর্তমান বকেয়া','Current due')}</span><b>${money(supplierDue(s.id))}</b></div>${table([T('তারিখ','Date'),T('ধরন','Type'),T('রেফারেন্স','Reference'),T('ক্রয়/ডেবিট','Debit'),T('পেমেন্ট/ক্রেডিট','Credit')],rows.map(x=>`<tr><td>${dateFmt(x.date)}</td><td>${x.type}</td><td>${esc(x.ref)}</td><td>${money(x.debit)}</td><td>${money(x.credit)}</td></tr>`).join(''))}`,()=>{},T('বন্ধ করুন','Close'))}
function purchases(){let rows=db.purchases.slice().reverse().map(x=>`<tr><td><button type="button" class="text-link" data-purchase-detail="${x.id}">${esc(x.invoice)}</button></td><td>${dateFmt(x.date)}</td><td>${esc(db.suppliers.find(s=>s.id===x.supplierId)?.name||x.supplierName||'—')}</td><td>${x.lines.length} ${T('লাইন','lines')}</td><td>${money(x.total)}</td><td>${money(x.paid)}</td><td>${money(x.total-x.paid)}</td></tr>`).join('');return pageHead(T('ক্রয় ব্যবস্থাপনা','Purchase management'),T('ইনভয়েসে ক্লিক করে সম্পূর্ণ ক্রয় বিবরণ দেখুন','Tap an invoice to view full purchase details'),'+ '+T('নতুন ক্রয় ইনভয়েস','New purchase invoice'),'addPurchase')+`<div class="stats">${stat(T('মোট ক্রয় ইনভয়েস','Purchase invoices'),db.purchases.length)}${stat(T('মোট ক্রয় মূল্য','Purchase value'),money(db.purchases.reduce((a,x)=>a+x.total,0)))}${stat(T('ক্রয় বকেয়া','Purchase due'),money(db.purchases.reduce((a,x)=>a+x.total-x.paid,0)))}</div>${table([T('ইনভয়েস','Invoice'),T('তারিখ','Date'),T('সাপ্লায়ার','Supplier'),T('লাইন','Lines'),T('মোট ল্যান্ডেড কস্ট','Total landed cost'),T('পরিশোধ','Paid'),T('বকেয়া','Due')],rows)}`}
function purchaseDetail(id){let x=db.purchases.find(p=>p.id===id);if(!x)return;let supplier=db.suppliers.find(s=>s.id===x.supplierId);let rows=x.lines.map(l=>`<tr><td>${esc(l.productName)}</td><td>${esc(l.variantName||'—')}</td><td>${l.qty}</td><td>${money(l.unitCost)}</td><td>${money(l.landed)}</td><td>${money(l.unitLanded)}</td></tr>`).join('');modal(`${T('ক্রয় ইনভয়েস','Purchase invoice')} · ${esc(x.invoice)}`,`<div class="summary-row"><span>${T('তারিখ','Date')}</span><b>${dateFmt(x.date)}</b></div><div class="summary-row"><span>${T('সাপ্লায়ার','Supplier')}</span><b>${esc(supplier?.name||x.supplierName||'—')}</b></div><div class="summary-row"><span>${T('সাবটোটাল','Subtotal')}</span><b>${money(x.subtotal??x.total)}</b></div><div class="summary-row"><span>${T('অতিরিক্ত খরচ','Additional costs')}</span><b>${money(x.extra||0)}</b></div><div class="summary-row"><span>${T('ডিসকাউন্ট','Discount')}</span><b>${money(x.discount||0)}</b></div><h3>${T('পণ্যভিত্তিক কস্ট','Item cost details')}</h3>${table([T('পণ্য','Product'),T('ভ্যারিয়েন্ট','Variant'),T('পরিমাণ','Qty'),T('ইউনিট ক্রয়মূল্য','Unit purchase cost'),T('লাইন ল্যান্ডেড কস্ট','Line landed cost'),T('প্রতি ইউনিট ল্যান্ডেড কস্ট','Landed cost / unit')],rows)}<div class="summary-row"><span><b>${T('সর্বমোট ল্যান্ডেড কস্ট','Total landed cost')}</b></span><b>${money(x.total)}</b></div><div class="summary-row"><span>${T('পরিশোধিত','Paid')}</span><b>${money(x.paid)}</b></div><div class="summary-row"><span>${T('বকেয়া','Due')}</span><b>${money(x.total-x.paid)}</b></div><div class="quick-actions" style="margin-top:16px"><button type="button" class="btn" id="editPurchaseBtn">${T('ইনভয়েস এডিট','Edit invoice')}</button><button type="button" class="btn danger" id="deletePurchaseBtn">${T('ইনভয়েস ডিলিট','Delete invoice')}</button></div><p class="mini">${T('পরবর্তী স্টক লেনদেন হয়ে থাকলে ভুল কস্ট/স্টক এড়াতে এডিট বা ডিলিট সাময়িকভাবে বন্ধ থাকবে।','Editing/deleting is blocked if later stock transactions exist, to prevent incorrect stock/cost balances.')}</p>`,()=>{},T('বন্ধ করুন','Close'));$('#editPurchaseBtn').onclick=()=>{let p=db.purchases.find(p=>p.id===id);$('#modalRoot').innerHTML='';purchaseEditForm(p)};$('#deletePurchaseBtn').onclick=()=>deletePurchaseInvoice(id)}
function purchaseCanReverse(pur){let byVariant={};pur.lines.forEach(l=>{byVariant[l.variantId]??={qty:0,landed:0};byVariant[l.variantId].qty+=num(l.qty);byVariant[l.variantId].landed+=num(l.landed??(num(l.qty)*num(l.unitLanded)))});for(const [vid,a] of Object.entries(byVariant)){let v;try{v=getV(vid)}catch{return T('ইনভয়েসের একটি ভ্যারিয়েন্ট আর পাওয়া যাচ্ছে না।','A variant in this invoice no longer exists.')};let curStock=typeof v.stock==='number'?num(v.stock):productStock(v);if(curStock+1e-8<a.qty)return T('এই ইনভয়েসের কিছু পণ্য ইতিমধ্যে বিক্রি/ফেরত হয়েছে; বর্তমান স্টক থেকে ইনভয়েসটি নিরাপদে বাতিল করা যাচ্ছে না।','Some units from this invoice are no longer in stock; it cannot safely be reversed.');let later=(db.movements||[]).some(m=>m.variantId===vid&&m.ref!==pur.invoice&&String(m.date||'')>=String(pur.date||''));if(later)return T('এই ইনভয়েসের পর একই ভ্যারিয়েন্টে অন্য স্টক লেনদেন হয়েছে। আগে সেই পরবর্তী লেনদেন সংশোধন করুন, তারপর এই ইনভয়েস এডিট/ডিলিট করুন।','Later stock movements exist for a variant in this invoice. Correct those later movements first, then edit/delete this invoice.')}return ''}
function reversePurchaseStock(pur){let byVariant={};pur.lines.forEach(l=>{byVariant[l.variantId]??={qty:0,landed:0};byVariant[l.variantId].qty+=num(l.qty);byVariant[l.variantId].landed+=num(l.landed??(num(l.qty)*num(l.unitLanded)))});for(const [vid,a] of Object.entries(byVariant)){let v=getV(vid),previousQty=num(v.stock)-a.qty,previousValue=num(v.stock)*num(v.avgCost)-a.landed;if(previousQty< -1e-8||previousValue < -0.02)throw Error(T('স্টক/গড় কস্ট নিরাপদে রিভার্স করা যাচ্ছে না।','Unable to safely reverse stock/average cost.'));v.stock=Math.max(0,previousQty);v.avgCost=v.stock>1e-8?Math.max(0,previousValue)/v.stock:0}}
function deletePurchaseInvoice(id){let pur=db.purchases.find(p=>p.id===id);if(!pur)return;let reason=purchaseCanReverse(pur);if(reason){toast(reason);return}if(!confirm(T(`ইনভয়েস ${pur.invoice} ডিলিট করবেন? এর স্টক, ক্রয় রিপোর্ট ও সাপ্লায়ার বকেয়া সমন্বয় হবে।`,`Delete invoice ${pur.invoice}? Stock, purchase reports and supplier due will be adjusted.`)))return;try{reversePurchaseStock(pur);db.movements=db.movements.filter(m=>!(m.type==='purchase'&&m.ref===pur.invoice));db.purchases=db.purchases.filter(p=>p.id!==id);audit('Delete purchase invoice',pur.invoice,'Stock and supplier balance reversed');save();$('#modalRoot').innerHTML='';render();toast(T('ইনভয়েস ডিলিট ও স্টক সমন্বয় হয়েছে','Invoice deleted and stock adjusted'))}catch(e){toast(e.message)}}
function purchaseEditForm(pur){if(!pur)return;let reason=purchaseCanReverse(pur);if(reason){toast(reason);return}let supplierOpts=db.suppliers.map(s=>`<option value="${s.id}" ${s.id===pur.supplierId?'selected':''}>${esc(s.name)}</option>`).join('');let variantOptsHtml=variantOptions().map(o=>`<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');let lineHtml=pur.lines.map(l=>`<div class="line-row edit-purchase-line"><div class="field-wrap full"><label>${T('পণ্য / ভ্যারিয়েন্ট','Product / variant')}</label><select class="field" name="variantId">${variantOptsHtml}</select></div><div class="form-grid"><div class="field-wrap"><label>${T('পরিমাণ','Qty')}</label><input class="field" name="qty" type="number" min="1" step="1" value="${num(l.qty)}" required></div><div class="field-wrap"><label>${T('ইউনিট ক্রয়মূল্য','Unit purchase cost')}</label><input class="field" name="unit" type="number" min="0" step="0.01" value="${num(l.unitCost)}" required></div></div><button type="button" class="icon-btn remove-line">×</button></div>`).join('');modal(`${T('ইনভয়েস এডিট','Edit invoice')} · ${esc(pur.invoice)}`,`<div class="form-grid"><div class="field-wrap"><label>${T('সাপ্লায়ার','Supplier')}</label><select class="field" name="supplierId">${supplierOpts}<option value="__new__">+ ${T('নতুন সাপ্লায়ার','New supplier')}</option></select></div><div class="field-wrap" id="editNewSupplierWrap" style="display:none"><label>${T('নতুন সাপ্লায়ারের নাম','New supplier name')}</label><input class="field" name="newSupplierName"></div>${fld(T('তারিখ','Date'),'date','date',pur.date)}</div><h3>${T('পণ্যের লাইন','Product lines')}</h3><div id="editPurchaseLines">${lineHtml}</div><button type="button" class="btn secondary" id="editAddPurchaseLine">+ ${T('আরেকটি পণ্য','Add another item')}</button><div class="form-grid" style="margin-top:12px">${fld(T('অতিরিক্ত খরচ','Additional costs'),'extra','number',pur.extra||0,false,'min="0" step="0.01"')}${fld(T('ডিসকাউন্ট','Discount'),'discount','number',pur.discount||0,false,'min="0" step="0.01"')}${fld(T('পরিশোধিত','Paid'),'paid','number',pur.paid||0,false,'min="0" step="0.01"')}</div><div class="panel" style="margin-top:14px"><div class="summary-row"><span>${T('পণ্যের মোট মূল্য','Items subtotal')}</span><b id="editPurchaseSubtotal">৳0.00</b></div><div class="summary-row"><span>${T('অতিরিক্ত খরচ','Additional costs')}</span><b id="editPurchaseExtra">৳0.00</b></div><div class="summary-row"><span>${T('ডিসকাউন্ট','Discount')}</span><b id="editPurchaseDiscount">৳0.00</b></div><div class="summary-row"><b>${T('সর্বমোট ল্যান্ডেড কস্ট','Total landed cost')}</b><b id="editPurchaseTotal">৳0.00</b></div></div><p class="mini">${T('এডিটের সময় পণ্যের ভ্যারিয়েন্ট তালিকা থেকে নির্বাচন করুন। নতুন ভ্যারিয়েন্ট আগে পণ্য ব্যবস্থাপনায় যোগ করুন।','Choose variants from the list while editing. Add any new variant first in Product Management.')}</p>`,fd=>{let supplierId=fd.get('supplierId'),supplierName='';if(supplierId==='__new__'){supplierName=String(fd.get('newSupplierName')||'').trim();if(!supplierName)throw Error(T('নতুন সাপ্লায়ারের নাম লিখুন','Enter the new supplier name'))}let rows=[...$('#editPurchaseLines').querySelectorAll('.edit-purchase-line')];if(!rows.length)throw Error(T('কমপক্ষে একটি পণ্য থাকতে হবে','At least one product line is required'));let lines=rows.map(r=>({variantId:r.querySelector('[name=variantId]').value,qty:Math.floor(num(r.querySelector('[name=qty]').value)),unit:num(r.querySelector('[name=unit]').value)}));if(lines.some(l=>!l.variantId||!l.qty))throw Error(T('পণ্য, পরিমাণ ও কস্ট যাচাই করুন','Check product, quantity and cost'));let base=lines.reduce((a,l)=>a+l.qty*l.unit,0),extra=num(fd.get('extra')),discount=num(fd.get('discount')),total=base+extra-discount,paid=num(fd.get('paid'));if(discount>base+extra||paid>total)throw Error(T('ডিসকাউন্ট বা পরিশোধের পরিমাণ সঠিক নয়','Discount or paid amount is invalid'));let newSupplierId=supplierId;if(supplierId==='__new__'){let ns={id:uid(),name:supplierName,phone:'',address:'',openingDue:0};db.suppliers.push(ns);newSupplierId=ns.id}reversePurchaseStock(pur);let saved=[];lines.forEach(l=>{let v=getV(l.variantId),p=getP(l.variantId),lineBase=l.qty*l.unit,share=base?(extra-discount)*lineBase/base:0,landedLine=lineBase+share,unitLanded=landedLine/l.qty,oldQty=num(v.stock);v.avgCost=(oldQty*num(v.avgCost)+l.qty*unitLanded)/(oldQty+l.qty||1);v.stock=oldQty+l.qty;saved.push({variantId:l.variantId,productName:p.name,variantName:v.color||v.size?[v.color,v.size].filter(Boolean).join('/'):'—',qty:l.qty,unitCost:l.unit,landed:landedLine,unitLanded})});pur.supplierId=newSupplierId;pur.supplierName=supplierName;pur.date=fd.get('date');pur.lines=saved;pur.subtotal=base;pur.extra=extra;pur.discount=discount;pur.total=total;pur.paid=paid;db.movements=db.movements.filter(m=>!(m.type==='purchase'&&m.ref===pur.invoice));saved.forEach(l=>db.movements.push({id:uid(),type:'purchase',variantId:l.variantId,qty:l.qty,date:pur.date,ref:pur.invoice}));audit('Edit purchase invoice',pur.invoice,'Inventory and supplier balance recalculated')},T('পরিবর্তন সংরক্ষণ','Save changes'));$('#editPurchaseLines').querySelectorAll('.edit-purchase-line').forEach((r,i)=>{r.querySelector('[name=variantId]').value=pur.lines[i].variantId});let supplier=$('#modalForm [name=supplierId]');supplier.onchange=()=>$('#editNewSupplierWrap').style.display=supplier.value==='__new__'?'block':'none';$('#editAddPurchaseLine').onclick=()=>{let wrap=document.createElement('div');wrap.innerHTML=`<div class="line-row edit-purchase-line"><div class="field-wrap full"><label>${T('পণ্য / ভ্যারিয়েন্ট','Product / variant')}</label><select class="field" name="variantId">${variantOptsHtml}</select></div><div class="form-grid"><div class="field-wrap"><label>${T('পরিমাণ','Qty')}</label><input class="field" name="qty" type="number" min="1" step="1" value="1" required></div><div class="field-wrap"><label>${T('ইউনিট ক্রয়মূল্য','Unit purchase cost')}</label><input class="field" name="unit" type="number" min="0" step="0.01" value="0" required></div></div><button type="button" class="icon-btn remove-line">×</button></div>`;$('#editPurchaseLines').append(wrap.firstElementChild)};let refresh=()=>{let rs=[...$('#editPurchaseLines').querySelectorAll('.edit-purchase-line')],base=rs.reduce((a,r)=>a+Math.floor(num(r.querySelector('[name=qty]').value))*num(r.querySelector('[name=unit]').value),0),extra=num($('#modalForm [name=extra]').value),discount=num($('#modalForm [name=discount]').value);$('#editPurchaseSubtotal').textContent=money(base);$('#editPurchaseExtra').textContent=money(extra);$('#editPurchaseDiscount').textContent=money(discount);$('#editPurchaseTotal').textContent=money(base+extra-discount)};$('#modalForm').addEventListener('input',refresh);$('#modalForm').addEventListener('change',refresh);refresh()}

function purchaseForm(){let supplierOpts=db.suppliers.map(s=>({value:s.id,label:s.name}));supplierOpts.push({value:'__new__',label:T('+ নতুন সাপ্লায়ার যোগ','+ Add new supplier')});let opts=variantOptions();modal(T('নতুন ক্রয় ইনভয়েস','New purchase invoice'),`<div class="form-grid"><div class="field-wrap"><label>${T('সাপ্লায়ার','Supplier')}</label><select class="field" name="supplierId" id="purchaseSupplier">${supplierOpts.map(o=>`<option value="${o.value}">${esc(o.label)}</option>`).join('')}</select></div><div class="field-wrap" id="newSupplierWrap" style="display:none"><label>${T('নতুন সাপ্লায়ারের নাম','New supplier name')} *</label><input class="field" name="newSupplierName"></div>${fld(T('তারিখ','Date'),'date','date',today())}</div><h3>${T('পণ্যের লাইন','Product lines')}</h3><div id="purchaseLines">${purchaseLine(opts)}</div><button type="button" class="btn secondary" id="addPurchaseLine">+ ${T('আরেকটি পণ্য','Add another item')}</button><div class="form-grid" style="margin-top:12px">${fld(T('অতিরিক্ত খরচ (যেমন পরিবহন)','Additional costs (e.g. transport)'),'extra','number',0,false,'min="0" step="0.01"')}${fld(T('ডিসকাউন্ট','Discount'),'discount','number',0,false,'min="0" step="0.01"')}${fld(T('পরিশোধিত টাকা','Paid amount'),'paid','number',0,false,'min="0" step="0.01"')}</div><div class="panel" style="margin-top:14px"><div class="summary-row"><span>${T('পণ্যের মোট মূল্য','Items subtotal')}</span><b id="purchaseSubtotal">৳0.00</b></div><div class="summary-row"><span>${T('অতিরিক্ত খরচ','Additional costs')}</span><b id="purchaseExtra">৳0.00</b></div><div class="summary-row"><span>${T('ডিসকাউন্ট','Discount')}</span><b id="purchaseDiscount">৳0.00</b></div><div class="summary-row"><b>${T('সর্বমোট ল্যান্ডেড কস্ট','Total landed cost')}</b><b id="purchaseGrandTotal">৳0.00</b></div><div class="summary-row"><span>${T('পরিশোধিত টাকা','Paid amount')}</span><b id="purchasePaidSummary">৳0.00</b></div><div class="summary-row"><b>${T('বাকি টাকা','Remaining due')}</b><b id="purchaseDueSummary">৳0.00</b></div></div><div class="notice" style="margin-top:12px">${T('অতিরিক্ত খরচ ও ডিসকাউন্ট পণ্যের মূল্যের অনুপাতে ভাগ হবে। নতুন পণ্য বা ভ্যারিয়েন্ট এই ইনভয়েস থেকেই যোগ করা যাবে।','Extra costs and discounts are allocated proportionally. New products and variants can be added directly in this invoice.')}</div>`,fd=>{let supplierId=fd.get('supplierId'),supplierName='';if(supplierId==='__new__'){supplierName=String(fd.get('newSupplierName')||'').trim();if(!supplierName)throw Error(T('নতুন সাপ্লায়ারের নাম লিখুন','Enter the new supplier name'));}let rows=[...$('#purchaseLines').querySelectorAll('.line-row')];let lines=rows.map(r=>{let vid=r.querySelector('[name=variantId]').value,qty=Math.floor(num(r.querySelector('[name=qty]').value)),unit=num(r.querySelector('[name=unit]').value);if(!qty)throw Error(T('প্রতিটি লাইনে পরিমাণ দিন','Enter quantity for each line'));let fresh=null;if(vid==='__new__'){fresh={name:r.querySelector('[name=newProductName]').value.trim(),color:r.querySelector('[name=newColor]').value.trim(),size:r.querySelector('[name=newSize]').value.trim(),code:r.querySelector('[name=newCode]').value.trim(),sku:r.querySelector('[name=newSku]').value.trim()};if(!fresh.name)throw Error(T('নতুন পণ্যের নাম লিখুন','Enter the new product name'));}return {variantId:vid,qty,unit,fresh}});if(!lines.length)throw Error(T('কমপক্ষে একটি পণ্য যোগ করুন','Add at least one item'));let base=lines.reduce((a,l)=>a+l.qty*l.unit,0),extra=num(fd.get('extra')),disc=num(fd.get('discount')),landed=base+extra-disc;if(landed<0)throw Error(T('ডিসকাউন্ট মোটের চেয়ে বেশি হতে পারে না','Discount cannot exceed subtotal plus charges'));let paid=num(fd.get('paid'));if(paid>landed)throw Error(T('পরিশোধ মোটের চেয়ে বেশি','Paid exceeds total'));if(supplierId==='__new__'){let s={id:uid(),name:supplierName,phone:'',address:'',openingDue:0};db.suppliers.push(s);supplierId=s.id;}lines.forEach(l=>{if(l.fresh){let f=l.fresh,product=db.products.find(p=>p.name.toLowerCase()===f.name.toLowerCase()&&(p.code||'')===f.code);if(!product){product={id:uid(),name:f.name,code:f.code,category:'',image:'',stock:0,avgCost:0,minStock:2,active:true,variants:[]};db.products.push(product)}if(!f.color&&!f.size){l.variantId='prod:'+product.id;return;}if(product.variants.some(v=>(v.color||'').toLowerCase()===f.color.toLowerCase()&&(v.size||'').toLowerCase()===f.size.toLowerCase()))throw Error(T('এই পণ্যের একই রং/সাইজ আগে আছে; তালিকা থেকে নির্বাচন করুন','This color/size already exists; select it from the list'));let variant={id:uid(),color:f.color,size:f.size,sku:f.sku,stock:0,avgCost:0,minStock:2};product.variants.push(variant);l.variantId=variant.id;}});let invoice='PUR-'+Date.now().toString().slice(-8),saved=[];lines.forEach(l=>{let v=getV(l.variantId),p=getP(l.variantId),lineBase=l.qty*l.unit;if(!v||!p)throw Error(T('পণ্যটি খুঁজে পাওয়া যায়নি। পণ্য/ভ্যারিয়েন্ট আবার নির্বাচন করুন।','Product not found. Please select the product/variant again.'));let share=base?((extra-disc)*lineBase/base):0,landedLine=lineBase+share,unitLanded=landedLine/l.qty,oldQty=num(v.stock);v.avgCost=(oldQty*num(v.avgCost)+l.qty*unitLanded)/(oldQty+l.qty||1);v.stock=oldQty+l.qty;saved.push({variantId:l.variantId,productName:p.name,variantName:v.color||v.size?[v.color,v.size].filter(Boolean).join('/'):'—',qty:l.qty,unitCost:l.unit,landed:landedLine,unitLanded})});db.purchases.push({id:uid(),invoice,date:fd.get('date'),supplierId,supplierName,lines:saved,subtotal:base,extra,discount:disc,total:landed,paid});saved.forEach(l=>db.movements.push({id:uid(),type:'purchase',variantId:l.variantId,qty:l.qty,date:fd.get('date'),ref:invoice}))});let supplier=$('#purchaseSupplier'),toggle=()=>{$('#newSupplierWrap').style.display=supplier.value==='__new__'?'block':'none'};supplier.onchange=toggle;toggle();$('#addPurchaseLine').onclick=()=>{let node=document.createElement('div');node.innerHTML=purchaseLine(opts);$('#purchaseLines').append(node.firstElementChild);wirePurchaseLine(node.firstElementChild);};let refresh=()=>{let rows=[...$('#purchaseLines').querySelectorAll('.line-row')],base=rows.reduce((a,r)=>a+Math.floor(num(r.querySelector('[name=qty]').value))*num(r.querySelector('[name=unit]').value),0),extra=num($('#modalForm [name=extra]').value),disc=num($('#modalForm [name=discount]').value);$('#purchaseSubtotal').textContent=money(base);$('#purchaseExtra').textContent=money(extra);$('#purchaseDiscount').textContent=money(disc);let total=base+extra-disc,paid=num($('#modalForm [name=paid]').value),due=total-paid;$('#purchaseGrandTotal').textContent=money(total);$('#purchasePaidSummary').textContent=money(paid);$('#purchaseDueSummary').textContent=money(due)};$('#modalForm').addEventListener('input',refresh);$('#modalForm').addEventListener('change',refresh);$('#purchaseLines').querySelectorAll('.line-row').forEach(wirePurchaseLine);refresh()}
function purchaseLine(opts){let all=opts.length?opts.map(o=>`<option value="${o.value}">${esc(o.label)}</option>`).join(''):'';return `<div class="line-row"><div class="field-wrap full"><label>${T('পণ্য / ভ্যারিয়েন্ট','Product / variant')}</label><select class="field" name="variantId"><option value="__new__">${T('+ নতুন পণ্য ও ভ্যারিয়েন্ট লিখুন','+ Enter new product and variant')}</option>${all}</select></div><div class="new-purchase-product form-grid"><div class="field-wrap"><label>${T('নতুন পণ্যের নাম','New product name')}</label><input class="field" name="newProductName"></div><div class="field-wrap"><label>${T('ডিজাইন কোড (ঐচ্ছিক)','Design code (optional)')}</label><input class="field" name="newCode"></div><div class="field-wrap"><label>${T('রং (ঐচ্ছিক)','Color (optional)')}</label><input class="field" name="newColor"></div><div class="field-wrap"><label>${T('সাইজ (ঐচ্ছিক)','Size (optional)')}</label><input class="field" name="newSize"></div><div class="field-wrap"><label>SKU</label><input class="field" name="newSku"></div></div><div class="form-grid"><div class="field-wrap"><label>${T('পরিমাণ','Qty')}</label><input class="field" name="qty" type="number" min="1" value="1" required></div><div class="field-wrap"><label>${T('ইউনিট ক্রয়মূল্য','Unit purchase cost')}</label><input class="field" name="unit" type="number" min="0" step="0.01" required></div></div><button type="button" class="icon-btn remove-line">×</button></div>`}
function wirePurchaseLine(r){let sel=r.querySelector('[name=variantId]'),fields=r.querySelector('.new-purchase-product'),toggle=()=>{fields.style.display=sel.value==='__new__'?'grid':'none'};sel.onchange=toggle;toggle()}

function saleItemLabel(s){
  if(Array.isArray(s.lines)&&s.lines.length>1){
    return `${s.lines.length} ${T('টি পণ্য','items')}: `+s.lines.map(l=>`${esc(l.productName)} (${l.qty})`).join(', ');
  }
  const first=Array.isArray(s.lines)&&s.lines.length?s.lines[0]:s;
  return `${esc(first.productName)}${first.variantName&&first.variantName!=='—'?' · '+esc(first.variantName):''}`;
}

function sales(){
  let rows=db.sales.slice().reverse().map(x=>{
    const totalQty=Array.isArray(x.lines)&&x.lines.length?x.lines.reduce((a,l)=>a+num(l.qty),0):num(x.qty);
    return `<tr><td><button type="button" class="text-link" data-sale-detail="${x.id}">${esc(x.invoice)}</button></td><td>${dateFmt(x.date)}</td><td>${esc(x.customer||'—')}</td><td>${saleItemLabel(x)}</td><td>${totalQty}</td><td>${money(x.net)}</td><td>${money(x.cogs)}</td><td>${money(x.net-x.cogs)}</td><td><button class="icon-btn" data-sale-return="${x.id}">${T('রিটার্ন','Return')}</button></td></tr>`;
  }).join('');
  return pageHead(T('বিক্রয় ব্যবস্থাপনা','Sales management'),T('ইনভয়েসে ক্লিক করে ডিটেইলস দেখুন বা ডিলিট করুন; বিক্রয়ে সঙ্গে সঙ্গে স্টক কমে','Tap an invoice to view details or delete; instant stock deduction on sale'),'+ '+T('নতুন বিক্রয়','New sale'),'addSale')+`<div class="stats">${stat(T('মোট বিক্রয়','Net sales'),money(saleTotal()))}${stat(T('বিক্রিত ইউনিট','Units sold'),db.sales.reduce((a,x)=>a+num(x.qty),0))}${stat(T('COGS','COGS'),money(cogs()))}${stat(T('গ্রস লাভ','Gross profit'),money(gross()))}</div>${table([T('ইনভয়েস','Invoice'),T('তারিখ','Date'),T('ক্রেতা','Customer'),T('পণ্য','Product'),T('পরিমাণ','Qty'),T('বিক্রয়','Sales'),T('COGS','COGS'),T('লাভ','Profit'),T('কাজ','Action')],rows)}`;
}

function saleDetail(id){
  let s=db.sales.find(x=>x.id===id);if(!s)return;
  const lines=Array.isArray(s.lines)&&s.lines.length?s.lines:[{productName:s.productName,variantName:s.variantName,qty:num(s.qty),price:num(s.price),discount:num(s.discount),returned:num(s.returned)}];
  const grossTotal=lines.reduce((a,l)=>a+(num(l.qty)*num(l.price)),0);
  const itemDiscTotal=lines.reduce((a,l)=>a+num(l.discount),0);
  const overallDisc=num(s.overallDiscount);
  const totalDisc=itemDiscTotal+overallDisc;
  const returnedQty=lines.reduce((a,l)=>a+num(l.returned),0)||num(s.returned);
  const profit=num(s.net)-num(s.cogs);
  const lineRows=lines.map(l=>{
    const lGross=num(l.qty)*num(l.price);
    const lDisc=num(l.discount);
    const lNet=Math.max(0,lGross-lDisc);
    return `<tr><td>${esc(l.productName)}</td><td>${esc(l.variantName||'—')}</td><td>${num(l.qty)}</td><td>${money(l.price)}</td><td>${money(lDisc)}</td><td>${money(lNet)}</td></tr>`;
  }).join('');
  modal(`${T('বিক্রয় ইনভয়েস','Sale invoice')} · ${esc(s.invoice)}`,`<div class="summary-row"><span>${T('ইনভয়েস নম্বর','Invoice no.')}</span><b>${esc(s.invoice)}</b></div><div class="summary-row"><span>${T('তারিখ','Date')}</span><b>${dateFmt(s.date)}</b></div><div class="summary-row"><span>${T('ক্রেতা','Customer')}</span><b>${esc(s.customer||'—')}</b></div><div class="summary-row"><span>${T('মোট পরিমাণ','Total quantity')}</span><b>${num(s.qty)}</b></div><div class="summary-row"><span>${T('রিটার্ন হয়েছে','Returned')}</span><b>${returnedQty}</b></div><h3>${T('বিক্রয়কৃত পণ্যের তালিকা','Sold items')}</h3>${table([T('পণ্য','Product'),T('ভ্যারিয়েন্ট','Variant'),T('পিস','Qty'),T('ইউনিট প্রাইস','Unit price'),T('আইটেম ডিসকাউন্ট','Item disc.'),T('লাইন মোট','Line net')],lineRows)}<div class="summary-row" style="margin-top:10px"><span>${T('মোট পণ্য প্রাইজ','Gross sale')}</span><b>${money(grossTotal)}</b></div><div class="summary-row"><span>${T('মোট ডিসকাউন্ট','Total discount')}</span><b>${money(totalDisc||(s.discount||0))}</b></div><div class="summary-row"><span><b>${T('নেট বিক্রয়','Net sale')}</b></span><b>${money(s.net)}</b></div><div class="summary-row"><span>${T('COGS','COGS')}</span><b>${money(s.cogs)}</b></div><div class="summary-row"><span>${T('লাভ','Profit')}</span><b>${money(profit)}</b></div><div class="quick-actions" style="margin-top:16px"><button type="button" class="btn danger" id="deleteSaleBtn">${T('ইনভয়েস ডিলিট','Delete invoice')}</button></div><p class="mini">${T('ইনভয়েস ডিলিট করলে অবিক্রিত/ফেরত না হওয়া স্টক সমন্বয় হবে। রিটার্ন রেকর্ড থাকলে আগে সেগুলো দেখুন।','Deleting adjusts remaining stock; verify any associated return records first.')}</p>`,()=>{},T('বন্ধ করুন','Close'));
  $('#deleteSaleBtn').onclick=()=>deleteSaleInvoice(id);
}

function deleteSaleInvoice(id){
  let s=db.sales.find(x=>x.id===id);if(!s)return;
  const lines=Array.isArray(s.lines)&&s.lines.length?s.lines:[{variantId:s.variantId,qty:num(s.qty),returned:num(s.returned)}];
  let returnedQty=lines.reduce((a,l)=>a+num(l.returned),0)||num(s.returned);
  if(returnedQty>0){toast(T('এই বিক্রয়ের রিটার্ন রেকর্ড আছে, তাই সরাসরি ডিলিট করা যাবে না','Cannot delete directly because returns exist for this sale'));return}
  if(!confirm(T(`বিক্রয় ইনভয়েস ${s.invoice} ডিলিট করবেন? স্টক ও বিক্রয় হিসাব সমন্বয় হবে।`,`Delete sale invoice ${s.invoice}? Stock and sales totals will be adjusted.`)))return;
  try{
    lines.forEach(l=>{
      try{let v=getV(l.variantId);v.stock=num(v.stock)+num(l.qty);}catch(_){}
    });
  }catch(_){}
  db.movements=db.movements.filter(m=>!(m.type==='sale'&&m.ref===s.invoice));
  db.sales=db.sales.filter(x=>x.id!==id);
  audit('Delete sale invoice',s.invoice,'Sale removed and stock restored');
  save();$('#modalRoot').innerHTML='';render();toast(T('বিক্রয় ইনভয়েস ডিলিট হয়েছে','Sale invoice deleted'));
}

function saleForm(productId=''){
  let opts=variantOptions();
  if(!opts.length){toast(T('আগে পণ্য যোগ করুন','Add products first'));return}
  let saleItems=[];
  let overallDiscount=0;

  if(productId){
    let prod=db.products.find(p=>p.id===productId);
    let defaultVid='';
    if(prod?.variants?.length){
      let match=prod.variants.find(v=>opts.some(o=>o.value===v.id));
      if(match)defaultVid=match.id;
    }else if(prod){
      defaultVid='prod:'+prod.id;
    }
    if(defaultVid){
      try{
        const v=getV(defaultVid),p=getP(defaultVid);
        if(num(v.stock)>=1){
          const suggestedPrice=Math.round(num(v.avgCost)*1.25);
          saleItems.push({
            uid:uid(),
            variantId:defaultVid,
            productName:p.name,
            variantName:v.color||v.size?[v.color,v.size].filter(Boolean).join('/'):'—',
            category:p.category||'',
            qty:1,
            price:suggestedPrice,
            discount:0,
            unitCostSnapshot:num(v.avgCost),
            returned:0
          });
        }
      }catch(_){}
    }
  }

  $('#modalRoot').innerHTML=`<div class="modal-backdrop" id="backdrop"><div class="modal" style="width:min(660px,100%);"><div class="modal-head"><h2>${T('নতুন বিক্রয়','New sale')}</h2><button class="close" type="button" id="closeModal">×</button></div><form id="modalForm">
    <div class="form-grid">
      ${fld(T('তারিখ','Date'),'date','date',today())}
      ${fld(T('ক্রেতার নাম','Customer name'),'customer','text','',false)}
    </div>
    <div class="field-wrap" style="margin-top:12px;">
      <label>${T('পণ্য / ভ্যারিয়েন্ট','Product / variant')} *</label>
      <div class="quick-actions" style="margin-top:4px;">
        <button type="button" class="btn" id="openAddSaleItemBtn">+ ${T('পণ্য যোগ করুন','Add Product')}</button>
        <button type="button" class="btn secondary" id="openOverallDiscBtn">% ${T('ডিসকাউন্ট','Discount')} <span id="overallDiscPill" style="margin-left:4px;opacity:.85;">(৳0.00)</span></button>
      </div>
    </div>

    <div id="overallDiscBox" class="panel" style="display:none;margin-top:10px;padding:12px;">
      <div class="form-grid">
        <div class="field-wrap">
          <label>${T('একত্রে ডিসকাউন্ট (৳)','Overall / Combined Discount (৳)')}</label>
          <input class="field" id="overallDiscInput" type="number" min="0" step="0.01" value="${overallDiscount}">
        </div>
        <div class="field-wrap" style="justify-content:flex-end;">
          <small class="muted">${T('সব পণ্যের হিসাবের ওপর একত্রে এই ডিসকাউন্ট বাদ দেওয়া হবে।','This discount is deducted from the combined items total.')}</small>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-top:14px;padding:12px;">
      <h3 style="margin:0 0 10px;">${T('বিক্রয়ের পণ্যের তালিকা','Selected Sale Items')}</h3>
      <div id="saleItemsListWrap"></div>
    </div>

    <div class="panel" style="margin-top:14px;padding:12px;">
      <div class="summary-row"><span>${T('মোট পিস','Total quantity')}</span><b id="saleSumQty">0</b></div>
      <div class="summary-row"><span>${T('পণ্যের মোট প্রাইজ','Gross items total')}</span><b id="saleSumGross">৳0.00</b></div>
      <div class="summary-row"><span>${T('আইটেম ডিসকাউন্ট','Item discounts')}</span><b id="saleSumItemDisc">৳0.00</b></div>
      <div class="summary-row"><span>${T('একত্রে ডিসকাউন্ট','Combined discount')}</span><b id="saleSumOverallDisc">৳0.00</b></div>
      <div class="summary-row"><span>${T('মোট ডিসকাউন্ট','Total discount')}</span><b id="saleSumTotalDisc">৳0.00</b></div>
      <div class="summary-row" style="border-top:1px solid rgba(101,11,44,.14);padding-top:8px;margin-top:6px;"><span><b>${T('নেট বিক্রয় মূল্য','Net payable total')}</b></span><b id="saleSumNet" style="color:#650b2c;font-size:16px;">৳0.00</b></div>
    </div>

    <div id="addSaleItemSubModal" class="modal-backdrop" style="display:none;z-index:60;">
      <div class="modal" style="width:min(440px,100%);" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3 style="margin:0;">${T('পণ্য যোগ করুন','Add Product to Sale')}</h3>
          <button type="button" class="close" id="closeAddSaleItemBtn">×</button>
        </div>
        <div class="form-grid">
          <div class="field-wrap full">
            <label>${T('পণ্য / ভ্যারিয়েন্ট সিলেক্ট করুন','Select product / variant')} *</label>
            <select class="field" id="pickerVariantId">
              ${opts.map(o=>`<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
            </select>
            <small class="muted mini" id="pickerStockInfo" style="margin-top:4px;"></small>
          </div>
          <div class="field-wrap">
            <label>${T('কত পিস','Quantity (pcs)')} *</label>
            <input class="field" id="pickerQty" type="number" min="1" step="1" value="1">
          </div>
          <div class="field-wrap">
            <label>${T('ইউনিট প্রাইজ','Unit price')} *</label>
            <input class="field" id="pickerPrice" type="number" min="0" step="0.01" value="0">
          </div>
          <div class="field-wrap full">
            <label>${T('ডিসকাউন্ট (ঐচ্ছিক)','Discount (optional)')}</label>
            <input class="field" id="pickerDiscount" type="number" min="0" step="0.01" value="0">
          </div>
        </div>
        <div class="panel" style="margin-top:12px;padding:10px;">
          <div class="summary-row"><span>${T('আইটেম মোট','Item subtotal')}</span><b id="pickerLineTotal">৳0.00</b></div>
        </div>
        <div class="modal-foot" style="margin-top:12px;">
          <button type="button" class="btn secondary" id="cancelAddSaleItemBtn">${T('বাতিল','Cancel')}</button>
          <button type="button" class="btn" id="confirmAddSaleItemBtn">${T('অ্যাড','Add')}</button>
        </div>
      </div>
    </div>

    <div class="modal-foot">
      <button type="button" class="btn secondary" id="cancelModal">${T('বাতিল','Cancel')}</button>
      <button class="btn" type="submit">${T('বিক্রয় সংরক্ষণ করুন','Save Sale')}</button>
    </div>
  </form></div></div>`;

  const close=()=>$('#modalRoot').innerHTML='';
  $('#closeModal').onclick=$('#cancelModal').onclick=close;
  $('#backdrop').addEventListener('click',e=>{if(e.target.id==='backdrop')close()});

  const calcSummary=()=>{
    const totalQty=saleItems.reduce((a,it)=>a+num(it.qty),0);
    const grossSum=saleItems.reduce((a,it)=>a+(num(it.qty)*num(it.price)),0);
    const itemDiscSum=saleItems.reduce((a,it)=>a+num(it.discount),0);
    const afterItemDisc=Math.max(0,grossSum-itemDiscSum);
    const effOverallDisc=Math.min(num(overallDiscount),afterItemDisc);
    const totalDisc=itemDiscSum+effOverallDisc;
    const netTotal=Math.max(0,grossSum-totalDisc);

    $('#saleSumQty').textContent=totalQty;
    $('#saleSumGross').textContent=money(grossSum);
    $('#saleSumItemDisc').textContent=money(itemDiscSum);
    $('#saleSumOverallDisc').textContent=money(effOverallDisc);
    $('#saleSumTotalDisc').textContent=money(totalDisc);
    $('#saleSumNet').textContent=money(netTotal);
    const pill=$('#overallDiscPill');
    if(pill)pill.textContent=`(${money(effOverallDisc)})`;
  };

  const renderItemsTable=()=>{
    const wrap=$('#saleItemsListWrap');
    if(!saleItems.length){
      wrap.innerHTML=`<div class="empty" style="padding:14px;text-align:center;">${T('উপরের "পণ্য যোগ করুন" বাটনে ক্লিক করে পণ্য যুক্ত করুন','Click "Add Product" above to add items')}</div>`;
      calcSummary();
      return;
    }
    const rows=saleItems.map((it,idx)=>{
      const lineGross=num(it.qty)*num(it.price);
      const lineDisc=num(it.discount);
      const lineNet=Math.max(0,lineGross-lineDisc);
      return `<tr>
        <td><b>${esc(it.productName)}</b>${it.variantName&&it.variantName!=='—'?`<br><small class="muted">${esc(it.variantName)}</small>`:''}${it.category?`<br><small class="muted">${esc(it.category)}</small>`:''}</td>
        <td>${money(it.price)}</td>
        <td>${num(it.qty)} ${T('পিস','pcs')}</td>
        <td>${money(lineDisc)}</td>
        <td><b>${money(lineNet)}</b></td>
        <td><button type="button" class="icon-btn" data-remove-sale-item="${idx}" title="${T('বাদ দিন','Remove')}">×</button></td>
      </tr>`;
    }).join('');
    wrap.innerHTML=table([T('পণ্য','Product'),T('ইউনিট প্রাইস','Unit Price'),T('কোয়ান্টিটি','Qty'),T('ডিসকাউন্ট','Discount'),T('মোট','Total'),T('কাজ','') ],rows);
    wrap.querySelectorAll('[data-remove-sale-item]').forEach(btn=>{
      btn.onclick=()=>{
        const i=Number(btn.dataset.removeSaleItem);
        saleItems.splice(i,1);
        renderItemsTable();
      };
    });
    calcSummary();
  };

  const subModal=$('#addSaleItemSubModal');
  const pSel=$('#pickerVariantId'), pQty=$('#pickerQty'), pPrice=$('#pickerPrice'), pDisc=$('#pickerDiscount');

  const reservedQtyForVariant=(vid)=>saleItems.filter(it=>it.variantId===vid).reduce((a,it)=>a+num(it.qty),0);

  const syncPickerDefaults=()=>{
    const vid=pSel.value;
    if(!vid)return;
    try{
      const v=getV(vid);
      const avail=Math.max(0,num(v.stock)-reservedQtyForVariant(vid));
      const suggested=Math.round(num(v.avgCost)*1.25);
      $('#pickerStockInfo').textContent=`${T('উপলব্ধ স্টক','Available stock')}: ${avail} ${T('পিস','pcs')}`;
      pPrice.value=suggested>0?suggested:0;
      pQty.value=avail>0?1:0;
      pDisc.value=0;
    }catch(_){}
    calcPickerTotal();
  };

  const calcPickerTotal=()=>{
    const q=Math.floor(num(pQty.value));
    const pr=num(pPrice.value);
    const dc=num(pDisc.value);
    const sub=Math.max(0,(q*pr)-dc);
    $('#pickerLineTotal').textContent=money(sub);
  };

  $('#openAddSaleItemBtn').onclick=()=>{
    syncPickerDefaults();
    subModal.style.display='flex';
  };
  const closeSubModal=()=>{subModal.style.display='none';};
  $('#closeAddSaleItemBtn').onclick=closeSubModal;
  $('#cancelAddSaleItemBtn').onclick=closeSubModal;
  subModal.addEventListener('click',e=>{if(e.target===subModal)closeSubModal();});
  pSel.onchange=syncPickerDefaults;
  pQty.oninput=calcPickerTotal;
  pPrice.oninput=calcPickerTotal;
  pDisc.oninput=calcPickerTotal;

  $('#confirmAddSaleItemBtn').onclick=()=>{
    const vid=pSel.value;
    const q=Math.floor(num(pQty.value));
    const pr=num(pPrice.value);
    const dc=num(pDisc.value);
    if(!vid){toast(T('পণ্য নির্বাচন করুন','Select a product'));return;}
    if(!q||q<1){toast(T('কমপক্ষে ১ পিস পরিমাণ লিখুন','Enter quantity of at least 1'));return;}
    const grossItem=q*pr;
    if(dc>grossItem){toast(T('ডিসকাউন্ট পণ্যের মোট মূল্যের চেয়ে বেশি হতে পারে না','Discount cannot exceed item total'));return;}
    try{
      const v=getV(vid),p=getP(vid);
      const avail=num(v.stock)-reservedQtyForVariant(vid);
      if(q>avail){toast(T('পর্যাপ্ত স্টক নেই','Insufficient stock'));return;}
      const vName=v.color||v.size?[v.color,v.size].filter(Boolean).join('/'):'—';
      saleItems.push({
        uid:uid(),
        variantId:vid,
        productName:p.name,
        variantName:vName,
        category:p.category||'',
        qty:q,
        price:pr,
        discount:dc,
        unitCostSnapshot:num(v.avgCost),
        returned:0
      });
      renderItemsTable();
      closeSubModal();
      toast(T('পণ্য তালিকায় যুক্ত হয়েছে','Product added to sale'));
    }catch(err){
      toast(err.message||T('পণ্য যুক্ত করা যায়নি','Could not add product'));
    }
  };

  $('#openOverallDiscBtn').onclick=()=>{
    const box=$('#overallDiscBox');
    const isOpen=box.style.display!=='none';
    box.style.display=isOpen?'none':'block';
    if(!isOpen)$('#overallDiscInput')?.focus();
  };
  $('#overallDiscInput').oninput=()=>{
    overallDiscount=num($('#overallDiscInput').value);
    calcSummary();
  };

  renderItemsTable();

  $('#modalForm').onsubmit=async e=>{
    e.preventDefault();
    try{
      if(!saleItems.length)throw Error(T('কমপক্ষে একটি পণ্য যোগ করুন','Add at least one product'));
      const fd=new FormData(e.currentTarget);
      const saleDate=fd.get('date')||today();
      const customer=String(fd.get('customer')||'').trim();

      const reqByVid={};
      for(const it of saleItems){
        reqByVid[it.variantId]=(reqByVid[it.variantId]||0)+Math.floor(num(it.qty));
      }
      for(const [vid,reqQty] of Object.entries(reqByVid)){
        const v=getV(vid);
        if(!reqQty||reqQty>num(v.stock))throw Error(T('পর্যাপ্ত স্টক নেই','Insufficient stock'));
      }

      const grossSum=saleItems.reduce((a,it)=>a+(num(it.qty)*num(it.price)),0);
      const itemDiscSum=saleItems.reduce((a,it)=>a+num(it.discount),0);
      const afterItemDisc=Math.max(0,grossSum-itemDiscSum);
      const combDisc=num(overallDiscount);
      if(combDisc>afterItemDisc)throw Error(T('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারে না','Discount cannot exceed total value'));

      let totalQty=0,totalCogs=0;
      const savedLines=[];
      for(const it of saleItems){
        const v=getV(it.variantId);
        const q=Math.floor(num(it.qty));
        const pr=num(it.price);
        const dc=num(it.discount);
        const unitCost=num(v.avgCost);
        v.stock=num(v.stock)-q;
        totalQty+=q;
        totalCogs+=(q*unitCost);
        savedLines.push({
          variantId:it.variantId,
          productName:it.productName,
          variantName:it.variantName,
          category:it.category||'',
          qty:q,
          price:pr,
          discount:dc,
          unitCostSnapshot:unitCost,
          returned:0
        });
      }

      const inv='SAL-'+Date.now().toString().slice(-8);
      const netTotal=Math.max(0,grossSum-itemDiscSum-combDisc);
      const totalDiscount=itemDiscSum+combDisc;
      const first=savedLines[0];

      db.sales.push({
        id:uid(),
        invoice:inv,
        date:saleDate,
        variantId:first.variantId,
        productName:savedLines.length>1?`${first.productName} (+${savedLines.length-1})`:first.productName,
        variantName:savedLines.length>1?'—':first.variantName,
        lines:savedLines,
        qty:totalQty,
        price:savedLines.length===1?first.price:(totalQty?grossSum/totalQty:0),
        discount:totalDiscount,
        itemDiscountTotal:itemDiscSum,
        overallDiscount:combDisc,
        net:netTotal,
        cogs:totalCogs,
        unitCostSnapshot:totalQty?totalCogs/totalQty:0,
        customer
      });

      savedLines.forEach(l=>{
        db.movements.push({id:uid(),type:'sale',variantId:l.variantId,qty:-l.qty,date:saleDate,ref:inv});
      });

      save();
      audit('Save: '+T('নতুন বিক্রয়','New sale'),inv,`${savedLines.length} items, ${money(netTotal)}`);
      close();
      render();
      toast(T('বিক্রয় সংরক্ষণ হয়েছে','Sale saved successfully'));
    }catch(err){
      toast(err.message||T('তথ্য যাচাই করুন','Please check the information'));
    }
  };
}

function returns(){let rows=db.returns.slice().reverse().map(x=>`<tr><td>${esc(x.ref)}</td><td>${dateFmt(x.date)}</td><td>${x.type==='sale'?T('বিক্রয় রিটার্ন','Sales return'):T('ক্রয় রিটার্ন','Purchase return')}</td><td>${esc(x.productName||'—')}</td><td>${x.qty}</td><td>${money(x.amount)}</td><td>${x.restock?T('স্টকে ফিরেছে','Restocked'):T('ড্যামেজ','Damaged')}</td></tr>`).join('');return pageHead(T('রিটার্ন ও এক্সচেঞ্জ','Returns & exchanges'),T('মূল লেনদেনের ইতিহাস অক্ষত রেখে রিটার্ন রেকর্ড করুন','Record returns without deleting original transactions'),'+ '+T('নতুন রিটার্ন','New return'),'addReturn')+`<div class="notice">${T('এক্সচেঞ্জ করতে প্রথমে পুরোনো বিক্রয়ের রিটার্ন নিন, এরপর নতুন বিক্রয় তৈরি করুন। দুই রেকর্ডেই মূল ইতিহাস থাকবে।','For an exchange, return the original sale first, then create a new sale. Both records remain in history.')}</div><div class="panel" style="margin-top:15px"><h3>${T('রিটার্ন হিস্টোরি','Return history')}</h3>${table([T('রেফারেন্স','Reference'),T('তারিখ','Date'),T('ধরন','Type'),T('পণ্য','Product'),T('পরিমাণ','Qty'),T('মূল্য','Amount'),T('স্ট্যাটাস','Status')],rows)}</div>`}
function returnForm(saleId){let sale=db.sales.find(x=>x.id===saleId);let saleOptions=db.sales.filter(x=>x.qty>(x.returned||0)).map(x=>({value:x.id,label:x.invoice+' · '+x.productName+' · '+x.qty}));let purchaseOptions=db.purchases.flatMap(p=>p.lines.map((l,i)=>({value:p.id+'|'+i,label:p.invoice+' · '+l.productName+' · '+l.variantName+' · '+l.qty})));modal(T('নতুন রিটার্ন','New return'),`<div class="form-grid">${sel(T('রিটার্নের ধরন','Return type'),'type',[{value:'sale',label:T('বিক্রয় রিটার্ন','Sales return')},{value:'purchase',label:T('ক্রয় রিটার্ন','Purchase return')}])}<div class="field-wrap full"><label>${T('মূল ইনভয়েস','Original invoice')}</label><select class="field" name="refId" required><optgroup label="${T('বিক্রয়','Sales')}">${saleOptions.map(o=>`<option value="sale|${o.value}" ${sale?.id===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}</optgroup><optgroup label="${T('ক্রয়','Purchases')}">${purchaseOptions.map(o=>`<option value="purchase|${o.value}">${esc(o.label)}</option>`).join('')}</optgroup></select></div>${fld(T('রিটার্ন পরিমাণ','Return quantity'),'qty','number',1,true,'min="1" step="1"')}${sel(T('বিক্রয় রিটার্নে স্টক?','Restock returned sale item?'),'restock',[{value:'yes',label:T('হ্যাঁ, বিক্রয়যোগ্য','Yes, saleable')},{value:'no',label:T('না, ড্যামেজ','No, damaged')}])}${fld(T('তারিখ','Date'),'date','date',today())}${full(T('কারণ','Reason'),'reason')}</div><div class="notice">${T('ক্রয় রিটার্নে ক্রয় ইনভয়েসের landed unit cost অনুযায়ী স্টক ও সাপ্লায়ার বকেয়া সমন্বয় হবে।','Purchase returns reverse stock at the original landed unit cost and reduce supplier due.')}</div>`,fd=>{let parts=fd.get('refId').split('|'),kind=parts[0],ref=parts.slice(1).join('|'),q=Math.floor(num(fd.get('qty')));if(!q)throw Error('Invalid quantity');if(kind==='sale'){let s=db.sales.find(x=>x.id===ref);if(!s||q>s.qty-(s.returned||0))throw Error(T('রিটার্ন পরিমাণ বাকি বিক্রয়ের বেশি','Return exceeds remaining sold quantity'));s.returned=(s.returned||0)+q;let v=getV(s.variantId),cost=q*s.unitCostSnapshot,amount=q*(s.net/s.qty),restock=fd.get('restock')==='yes';if(restock)v.stock=num(v.stock)+q;db.returns.push({id:uid(),ref:'RET-'+Date.now().toString().slice(-7),type:'sale',saleId:s.id,date:fd.get('date'),variantId:v.id,productName:s.productName,qty:q,cost,amount,restock,reason:fd.get('reason')});db.movements.push({id:uid(),type:'sale-return',variantId:v.id,qty:restock?q:0,date:fd.get('date'),ref:s.invoice})}else{let [pid,idx]=ref.split('|'),pur=db.purchases.find(x=>x.id===pid),line=pur?.lines[Number(idx)];if(!line||q>line.qty-(line.returned||0))throw Error(T('রিটার্ন পরিমাণ ক্রয় লাইনের বাকি পরিমাণের বেশি','Return exceeds remaining purchase quantity'));let v=getV(line.variantId);if(q>num(v.stock))throw Error(T('বর্তমান স্টক থেকে এত পরিমাণ ফেরত দেওয়া সম্ভব নয়','Not enough current stock for this purchase return'));line.returned=(line.returned||0)+q;v.stock=num(v.stock)-q;let amount=q*line.unitLanded;db.returns.push({id:uid(),ref:'PRT-'+Date.now().toString().slice(-7),type:'purchase',purchaseId:pur.id,supplierId:pur.supplierId,date:fd.get('date'),variantId:v.id,productName:line.productName,qty:q,cost:amount,amount,restock:false,reason:fd.get('reason')});db.movements.push({id:uid(),type:'purchase-return',variantId:v.id,qty:-q,date:fd.get('date'),ref:pur.invoice})}})}
function expensesPage(){let rows=db.expenses.slice().reverse().map(x=>`<tr><td>${dateFmt(x.date)}</td><td>${esc(x.category)}</td><td>${esc(x.note||'—')}</td><td>${money(x.amount)}</td><td><button class="icon-btn" data-expense-delete="${x.id}">×</button></td></tr>`).join('');return pageHead(T('পরিচালন খরচ','Operating expenses'),T('ক্রয়মূল্যের বাইরে ব্যবসা পরিচালনার খরচ','Business operating costs outside inventory purchases'),'+ '+T('নতুন খরচ','Add expense'),'addExpense')+`<div class="stats">${stat(T('মোট পরিচালন খরচ','Total operating expenses'),money(expenseTotal()))}</div>${table([T('তারিখ','Date'),T('খাত','Category'),T('বিবরণ','Description'),T('পরিমাণ','Amount'),T('কাজ','Action')],rows)}`}
function expenseForm(){modal(T('নতুন খরচ যোগ','Add expense'),`<div class="form-grid">${fld(T('তারিখ','Date'),'date','date',today())}${fld(T('খরচের খাত','Category'),'category','text','')}${fld(T('পরিমাণ','Amount'),'amount','number','',true,'min="0.01" step="0.01"')}${full(T('বিবরণ','Description'),'note')}</div>`,fd=>{let amount=num(fd.get('amount'));if(!amount)throw Error('Amount must be greater than zero');db.expenses.push({id:uid(),date:fd.get('date'),category:fd.get('category'),amount,note:fd.get('note')})})}
function reports(){
 let net=gross()-expenseTotal();
 let rows=[];
 db.products.forEach(p=>{
   if(p.variants&&p.variants.length){
     p.variants.forEach(v=>rows.push(`<tr><td>${esc(p.name)}</td><td>${esc(v.color)} / ${esc(v.size)}</td><td>${num(v.stock)}</td><td>${money(v.avgCost)}</td><td>${money(num(v.stock)*num(v.avgCost))}</td></tr>`));
   }else{
     rows.push(`<tr><td>${esc(p.name)}</td><td>—</td><td>${productStock(p)}</td><td>${money(productAvgCost(p))}</td><td>${money(productStock(p)*productAvgCost(p))}</td></tr>`);
   }
 });
 return pageHead(T('রিপোর্ট','Reports'),T('স্টক, বিক্রয়, ক্রয়, লাভ-ক্ষতি ও CSV এক্সপোর্ট','Stock, sales, purchases, profit & loss and CSV export'))+`<div class="stats">${stat(T('নেট বিক্রয়','Net sales'),money(saleTotal()))}${stat(T('বিক্রিত পণ্যের খরচ','COGS'),money(cogs()))}${stat(T('গ্রস লাভ','Gross profit'),money(gross()))}${stat(T('নেট লাভ','Net profit'),money(net))}</div><div class="grid-2"><div class="panel"><h3>${T('লাভ-ক্ষতির হিসাব','Profit & loss')}</h3><div class="summary-row"><span>${T('নেট বিক্রয়','Net sales')}</span><b>${money(saleTotal())}</b></div><div class="summary-row"><span>${T('বিক্রিত পণ্যের খরচ (COGS)','Cost of goods sold')}</span><b>${money(cogs())}</b></div><div class="summary-row"><span>${T('গ্রস লাভ','Gross profit')}</span><b>${money(gross())}</b></div><div class="summary-row"><span>${T('পরিচালন খরচ','Operating expenses')}</span><b>${money(expenseTotal())}</b></div><div class="summary-row"><b>${T('নেট লাভ','Net profit')}</b><b>${money(net)}</b></div></div><div class="panel"><h3>${T('রিপোর্ট এক্সপোর্ট','Export reports')}</h3><div class="quick-actions"><button class="btn" id="exportSales">${T('বিক্রয় CSV','Sales CSV')}</button><button class="btn secondary" id="exportStock">${T('স্টক CSV','Stock CSV')}</button><button class="btn secondary" id="exportLedger">${T('সাপ্লায়ার CSV','Supplier CSV')}</button></div></div></div><div class="panel"><h3>${T('বর্তমান স্টক মূল্যায়ন','Current stock valuation')}</h3>${table([T('পণ্য','Product'),T('ভ্যারিয়েন্ট','Variant'),T('স্টক','Stock'),T('গড় ক্রয়মূল্য','Avg cost'),T('স্টক মূল্য','Stock value')],rows.join(''))}</div>`}

function formatPermBadges(u){
  if(u.role==='Owner'||(Array.isArray(u.permissions)&&u.permissions.includes('*'))){
    return `<span class="perm-tag">${T('সব মডিউল (Owner)','All Modules (Owner)')}</span>`;
  }
  const perms=Array.isArray(u.permissions)?u.permissions:[];
  if(!perms.length)return `<span class="muted mini">${T('কোনো পারমিশন নেই','No permissions')}</span>`;
  return perms.map(k=>`<span class="perm-tag">${esc(moduleLabel(k))}</span>`).join('');
}

function users(){
  const canManage=isOwnerUser();
  const rows=db.users.map(u=>{
    const isMainOwner=u.id==='u1'||OWNER_EMAILS.includes(String(u.email||'').trim().toLowerCase());
    return `<tr>
      <td><b>${esc(u.name)}</b></td>
      <td>${esc(u.email)}</td>
      <td><span class="role-pill">${esc(u.role||'Seller')}</span></td>
      <td><div class="perm-tags">${formatPermBadges(u)}</div></td>
      <td>${u.active!==false?`<span style="color:#28734b;font-weight:600">${T('সক্রিয়','Active')}</span>`:`<span style="color:#b42318;font-weight:600">${T('বন্ধ','Disabled')}</span>`}</td>
      <td>
        <div class="actions">
          ${canManage?`<button type="button" class="btn secondary" style="min-height:32px;padding:4px 10px;font-size:12px" data-user-edit="${u.id}">${T('পারমিশন এডিট','Permissions')}</button>`:''}
          ${(canManage&&!isMainOwner)?`<button type="button" class="icon-btn" data-user-delete="${u.id}" title="${T('মুছুন','Delete')}">🗑</button>`:(!canManage?'<span class="muted mini">—</span>':'')}
        </div>
      </td>
    </tr>`;
  }).join('');
  return pageHead(T('ইউজার ও পারমিশন','Users & permissions'),T('নতুন অ্যাকাউন্ট খুললে এখানে যুক্ত হয়; এখান থেকেই রোল ও মডিউল পারমিশন দিন','New signups appear here; assign roles and module permissions right here'),canManage?('+ '+T('ইউজার যোগ','Add user')):'',canManage?'addUser':'')+
  `<div class="notice"><b>${T('ম্যানেজার বা সেলার যেভাবে লগিন করবে:','How a Manager or Seller logs in:')}</b> ${T('তারা সাইনআপের সময় যে ইমেইল ও পাসওয়ার্ড দিয়েছে তা দিয়ে লগিন করলে আপনি যে মডিউলগুলোর পারমিশন দিয়েছেন কেবল সেগুলোই দেখতে ও ব্যবহার করতে পারবে।','They log in with their registered email and password and can only access the modules you permit.')}</div>
  <div class="panel" style="margin-top:14px">${table([T('নাম','Name'),T('ইমেইল','Email'),T('রোল','Role'),T('অনুমোদিত মডিউল','Allowed modules'),T('অবস্থা','Status'),T('কাজ','Action')],rows)}</div>`;
}

function permCheckboxesHtml(selectedPerms=[],role='Seller'){
  const isAll=role==='Owner'||selectedPerms.includes('*');
  return `<div class="perm-grid">${ALL_MODULES.map(key=>{
    const checked=isAll||selectedPerms.includes(key);
    return `<label class="perm-chip"><input type="checkbox" name="perms" value="${key}" ${checked?'checked':''} ${role==='Owner'?'disabled':''}><span>${esc(moduleLabel(key))}</span></label>`;
  }).join('')}</div>`;
}

function userForm(existing=null){
  const isEdit=!!existing;
  const curRole=existing?.role||'Seller';
  const curPerms=Array.isArray(existing?.permissions)?existing.permissions:DEFAULT_ROLE_PERMS[curRole]||['sales'];
  const isActive=existing?existing.active!==false:true;
  modal(
    isEdit?T('ইউজার রোল ও পারমিশন সম্পাদনা','Edit user role & permissions'):T('নতুন ইউজার যোগ','Add user'),
    `<div class="form-grid">
      ${fld(T('নাম','Name'),'name','text',existing?.name||'')}
      ${fld('Email','email','email',existing?.email||'',true,isEdit?'readonly':'')}
      ${sel(T('রোল','Role'),'role',[
        {value:'Seller',label:'Seller'},
        {value:'Manager',label:'Manager'},
        {value:'Owner',label:'Owner'}
      ],curRole)}
      ${sel(T('অবস্থা','Status'),'active',[
        {value:'yes',label:T('সক্রিয়','Active')},
        {value:'no',label:T('বন্ধ','Disabled')}
      ],isActive?'yes':'no')}
    </div>
    <div class="field-wrap" style="margin-top:14px">
      <label>${T('কোন কোন পেজ/মডিউলে ঢুকতে পারবে তা ঠিক করুন','Select allowed modules')}</label>
      <div class="quick-actions" style="margin:6px 0 4px">
        <button type="button" class="btn secondary" id="presetSeller" style="min-height:30px;padding:4px 10px;font-size:12px">Seller Preset</button>
        <button type="button" class="btn secondary" id="presetManager" style="min-height:30px;padding:4px 10px;font-size:12px">Manager Preset</button>
        <button type="button" class="btn secondary" id="presetAll" style="min-height:30px;padding:4px 10px;font-size:12px">${T('সব নির্বাচন','Select All')}</button>
        <button type="button" class="btn secondary" id="presetNone" style="min-height:30px;padding:4px 10px;font-size:12px">${T('সব বাদ','Clear All')}</button>
      </div>
      <div id="permBoxWrap">${permCheckboxesHtml(curPerms,curRole)}</div>
    </div>`,
    async fd=>{
      if(!isOwnerUser())throw Error(T('শুধু Owner পারমিশন পরিবর্তন করতে পারবেন','Only Owner can manage users & permissions'));
      const name=String(fd.get('name')||'').trim();
      const email=String(fd.get('email')||'').trim().toLowerCase();
      const role=fd.get('role')||'Seller';
      const active=fd.get('active')==='yes';
      if(!name||!email)throw Error(T('নাম ও ইমেইল আবশ্যক','Name and email are required'));
      if(!isEdit&&db.users.some(u=>String(u.email||'').trim().toLowerCase()===email)){
        throw Error(T('এই ইমেইল আগে থেকেই তালিকায় আছে','This email already exists'));
      }
      const checkedPerms=[...$('#modalForm').querySelectorAll('input[name=perms]:checked')].map(c=>c.value);
      const permissions=role==='Owner'?['*']:checkedPerms;
      let targetRec;
      if(isEdit){
        existing.name=name;
        existing.role=role;
        existing.active=active;
        existing.permissions=permissions;
        targetRec=existing;
      }else{
        targetRec={id:uid(),name,email,role,active,permissions};
        db.users.push(targetRec);
      }
      save();
      const cloudRes=await upsertUserCloud(targetRec);
      if(!cloudRes||!cloudRes.ok){
        return T('এই ব্রাউজারে সেভ হয়েছে, কিন্তু Firebase Firestore সিঙ্ক হয়নি (অন্য ডিভাইসে Seller দেখাতে পারে)।','Saved locally only — Firebase Firestore sync failed (other devices may still see Seller).');
      }
      return T('পারমিশন Firebase ও এই ব্রাউজারে সংরক্ষণ হয়েছে','Permissions saved locally and synced to Firebase');
    },
    isEdit?T('পারমিশন সংরক্ষণ','Save permissions'):T('সংরক্ষণ করুন','Save')
  );

  const applyPreset=(list)=>{
    const roleVal=$('#modalForm [name=role]').value;
    if(roleVal==='Owner')return;
    $('#modalForm').querySelectorAll('input[name=perms]').forEach(cb=>{
      cb.checked=list.includes('*')||list.includes(cb.value);
    });
  };
  const roleSel=$('#modalForm [name=role]');
  roleSel.onchange=()=>{
    const r=roleSel.value;
    const preset=DEFAULT_ROLE_PERMS[r]||['sales'];
    $('#permBoxWrap').innerHTML=permCheckboxesHtml(preset,r);
  };
  $('#presetSeller').onclick=()=>{roleSel.value='Seller';$('#permBoxWrap').innerHTML=permCheckboxesHtml(DEFAULT_ROLE_PERMS.Seller,'Seller');};
  $('#presetManager').onclick=()=>{roleSel.value='Manager';$('#permBoxWrap').innerHTML=permCheckboxesHtml(DEFAULT_ROLE_PERMS.Manager,'Manager');};
  $('#presetAll').onclick=()=>applyPreset(['*']);
  $('#presetNone').onclick=()=>applyPreset([]);
}

function settings(){return pageHead(T('সেটিংস ও ব্যাকআপ','Settings & backup'),T('ব্যবসার নাম, ডেটা ব্যাকআপ ও অ্যাক্টিভিটি লগ','Business settings, data backup and audit trail'))+`<div class="grid-2"><div class="panel"><h3>${T('ব্যবসার তথ্য','Business information')}</h3><div class="summary-row"><span>${T('ব্র্যান্ড','Brand')}</span><b>ILMAYA — FASHION</b></div><div class="summary-row"><span>${T('মুদ্রা','Currency')}</span><b>BDT (৳)</b></div><div class="summary-row"><span>${T('ডেটা সংরক্ষণ','Storage')}</span><b>${T('এই ব্রাউজার','This browser')}</b></div><p class="mini">${T('একই ডিভাইস/ব্রাউজারে ডেটা থাকে। অন্য ডিভাইসে স্বয়ংক্রিয়ভাবে যাবে না।','Data stays in this browser and does not sync to other devices.')}</p><div class="quick-actions"><button class="btn" id="backup">${T('ব্যাকআপ ডাউনলোড','Download backup')}</button><label class="btn secondary" for="restoreFile">${T('ব্যাকআপ রিস্টোর','Restore backup')}</label><input id="restoreFile" type="file" accept="application/json" hidden></div></div><div class="panel"><h3>${T('অ্যাক্টিভিটি লগ','Activity log')}</h3>${table([T('সময়','Time'),T('ইউজার','User'),T('কাজ','Action'),T('বিবরণ','Details')],db.audit.slice(0,12).map(a=>`<tr><td>${new Date(a.at).toLocaleString()}</td><td>${esc(a.user)}</td><td>${esc(a.action)}</td><td>${esc(a.details)}</td></tr>`).join(''))}</div></div><div class="panel"><h3>${T('ডেমো ডেটা','Demo data')}</h3><button class="btn danger" id="resetData">${T('সব ডেটা রিসেট করুন','Reset all data')}</button></div>`}
function adjustStock(vid){let v=getV(vid),p=getP(vid);let label=v.color||v.size?`${esc(p.name)} · ${esc(v.color)}/${esc(v.size)}`:esc(p.name);modal(T('স্টক সমন্বয়','Stock adjustment'),`<p><b>${label}</b> · ${T('বর্তমান স্টক','Current stock')}: ${num(v.stock)}</p><div class="form-grid">${sel(T('ধরন','Type'),'type',[{value:'add',label:T('স্টক যোগ','Add stock')},{value:'remove',label:T('স্টক কমানো','Remove stock')}])}${fld(T('পরিমাণ','Quantity'),'qty','number',1,true,'min="1" step="1"')}${full(T('কারণ','Reason'),'reason')}</div>`,fd=>{let q=Math.floor(num(fd.get('qty'))),delta=fd.get('type')==='add'?q:-q;if(!q||num(v.stock)+delta<0)throw Error('Invalid stock adjustment');v.stock=num(v.stock)+delta;db.movements.push({id:uid(),type:'adjustment',variantId:vid,qty:delta,date:today(),ref:fd.get('reason')})})}
function exportCSV(name,rows){let csv='\ufeff'+rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\n'),a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}function backup(){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));a.href=url;a.download='ilmaya-backup-'+today()+'.json';a.click();URL.revokeObjectURL(url)}

const OWNER_EMAILS=['myahyabd20@gmail.com','owner@ilmaya.local'];
let currentFirebaseUser=null;
let isAuthorizedStaff=false;

function isOwnerUser(user=currentFirebaseUser){
  if(!user||!user.email)return false;
  const email=user.email.trim().toLowerCase();
  if(OWNER_EMAILS.includes(email))return true;
  const rec=(db.users||[]).find(u=>u.active!==false && String(u.email||'').trim().toLowerCase()===email);
  return Boolean(rec && rec.role==='Owner');
}

function getUserRecord(user=currentFirebaseUser){
  if(!user||!user.email)return null;
  const email=user.email.trim().toLowerCase();
  if(OWNER_EMAILS.includes(email)){
    return {name:user.displayName||'Owner',email,role:'Owner',active:true,permissions:['*']};
  }
  return (db.users||[]).find(u=>u.active!==false && String(u.email||'').trim().toLowerCase()===email)||null;
}

function allowedModules(user=currentFirebaseUser){
  const rec=getUserRecord(user);
  if(!rec||rec.active===false)return [];
  if(rec.role==='Owner'||(Array.isArray(rec.permissions)&&rec.permissions.includes('*'))){
    return [...ALL_MODULES];
  }
  return Array.isArray(rec.permissions)?rec.permissions.filter(m=>ALL_MODULES.includes(m)):[];
}

function hasModulePermission(modKey,user=currentFirebaseUser){
  return allowedModules(user).includes(modKey);
}

function ensureSignupUserInDb(user,explicitName=''){
  if(!user||!user.email)return;
  const email=user.email.trim().toLowerCase();
  const isOwner=OWNER_EMAILS.includes(email);
  let rec=(db.users||[]).find(u=>String(u.email||'').trim().toLowerCase()===email);
  const displayName=(explicitName||user.displayName||email.split('@')[0]||'User').trim();
  if(!rec){
    rec={
      id:uid(),
      name:displayName,
      email,
      role:isOwner?'Owner':'Seller',
      active:true,
      permissions:isOwner?['*']:[...DEFAULT_ROLE_PERMS.Seller]
    };
    db.users.push(rec);
    save();
    audit('New user registered',email,`Role: ${isOwner?'Owner':'Seller'}`);
    upsertUserCloud(rec);
  }else if(displayName && (!rec.name || rec.name===email.split('@')[0])){
    rec.name=displayName;
    save();
    upsertUserCloud(rec);
  }
}

function checkUserAuthorized(user){
  return allowedModules(user).length>0;
}

function syncNavByPermissions(){
  const allowed=allowedModules();
  document.querySelectorAll('.nav').forEach(n=>{
    const key=n.dataset.page;
    n.style.display=allowed.includes(key)?'':'none';
  });
  if(allowed.length && !allowed.includes(page)){
    page=allowed[0];
  }
}

function render(){
  if(!isAuthorizedStaff){applyAccessMode();return;}
  syncNavByPermissions();
  const L=labels(),idx=lang==='bn'?0:1;
  const title=L[page];
  $('#pageTitle').textContent=Array.isArray(title)?(title[idx]||title[0]||'ILMAYA'):'ILMAYA';
  $('#today').textContent=dateFmt(today());
  document.querySelectorAll('.nav').forEach(n=>{
    const key=n.dataset.page,items=L[key];
    n.classList.toggle('active',key===page);
    const sp=n.querySelector('span');
    if(sp&&Array.isArray(items))sp.textContent=items[idx]||items[0]||key||''
  });
  const offlineEl=document.querySelector('[data-i=offline]');
  if(offlineEl)offlineEl.textContent=T('অফলাইন-রেডি','Offline-ready');
  const views={dashboard,products,suppliers,purchases,sales,returns,expenses:expensesPage,reports,users,settings};
  if(typeof views[page]!=='function'||!hasModulePermission(page)){
    page=allowedModules()[0]||'sales';
  }
  const content=views[page]();
  $('#pageContent').innerHTML=content;
  wire();
}

function wire(){
  const on=(id,fn)=>{let e=$(id);if(e)e.onclick=fn};
  on('#addProduct',()=>productForm());
  on('#productsTopSaleBtn',()=>saleForm());
  on('#addSupplier',()=>supplierForm());
  on('#addPurchase',()=>purchaseForm());
  on('#addSale',()=>saleForm());
  $('#pageContent').querySelectorAll('[data-open-purchase]').forEach(b=>b.addEventListener('click',()=>purchaseForm()));
  $('#pageContent').querySelectorAll('[data-open-sale]').forEach(b=>b.addEventListener('click',()=>saleForm()));
  on('#addExpense',()=>expenseForm());
  on('#addReturn',()=>returnForm());
  on('#addUser',()=>{
    if(!isOwnerUser()){toast(T('শুধু Owner নতুন ইউজার যোগ করতে পারবেন','Only Owner can add users'));return;}
    userForm();
  });
  $('#pageContent').querySelectorAll('[data-user-edit]').forEach(b=>b.onclick=()=>{
    if(!isOwnerUser()){toast(T('শুধু Owner পারমিশন পরিবর্তন করতে পারবেন','Only Owner can edit permissions'));return;}
    const u=db.users.find(x=>x.id===b.dataset.userEdit);
    if(u)userForm(u);
  });
  on('#exportSales',()=>exportCSV('ilmaya-sales.csv',[['Invoice','Date','Product','Variant','Qty','Sales','COGS','Profit'],...db.sales.map(s=>[s.invoice,s.date,s.productName,s.variantName,s.qty,s.net,s.cogs,s.net-s.cogs])]));
  on('#exportStock',()=>exportCSV('ilmaya-stock.csv',[['Product','Color','Size','SKU','Stock','Average cost','Value'],...allVariants().map(v=>[v.product.name,v.color,v.size,v.sku,v.stock,v.avgCost,v.stock*v.avgCost])]));
  on('#exportLedger',()=>exportCSV('ilmaya-suppliers.csv',[['Supplier','Phone','Due'],...db.suppliers.map(s=>[s.name,s.phone,supplierDue(s.id)])]));
  on('#backup',backup);
  on('#resetData',()=>{if(confirm(T('সব লোকাল ডেটা মুছে ডেমো ডেটা ফিরিয়ে আনবেন?','Delete all local data and restore demo data?'))){db=seed();save();render();toast(T('রিসেট হয়েছে','Reset complete'))}});
  $('#pageContent').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
  $('#pageContent').querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>productForm(db.products.find(p=>p.id===b.dataset.editProduct)));
  $('#pageContent').querySelectorAll('[data-delete-product]').forEach(b=>b.onclick=()=>{if(!isOwnerUser()){toast(T('শুধু Owner পণ্য ডিলিট করতে পারবেন','Only Owner can delete products'));return;}let p=db.products.find(x=>x.id===b.dataset.deleteProduct);if(!p)return;let used=db.purchases.some(x=>x.lines.some(l=>l.variantId&&(l.variantId==='prod:'+p.id||p.variants.some(v=>v.id===l.variantId))))||db.sales.some(x=>x.variantId==='prod:'+p.id||p.variants.some(v=>v.id===x.variantId))||db.movements.some(x=>x.variantId==='prod:'+p.id||p.variants.some(v=>v.id===x.variantId));if(used){p.active=false;toast(T('লেনদেনের ইতিহাস আছে, তাই পণ্যটি নিষ্ক্রিয় করা হয়েছে','Product has transaction history, so it was deactivated'))}else{if(!confirm(T('এই পণ্যটি মুছে ফেলবেন?','Delete this product?')))return;db.products=db.products.filter(x=>x.id!==p.id)}save();render()});
  $('#pageContent').querySelectorAll('[data-purchase-detail]').forEach(b=>b.onclick=()=>purchaseDetail(b.dataset.purchaseDetail));
  $('#pageContent').querySelectorAll('[data-sale-detail]').forEach(b=>b.onclick=()=>saleDetail(b.dataset.saleDetail));
  $('#pageContent').querySelectorAll('[data-adjust]').forEach(b=>b.onclick=()=>adjustStock(b.dataset.adjust));
  $('#pageContent').querySelectorAll('[data-supplier-edit]').forEach(b=>b.onclick=()=>supplierForm(db.suppliers.find(s=>s.id===b.dataset.supplierEdit)));
  $('#pageContent').querySelectorAll('[data-supplier-pay]').forEach(b=>b.onclick=()=>supplierPay(db.suppliers.find(s=>s.id===b.dataset.supplierPay)));
  $('#pageContent').querySelectorAll('[data-supplier-ledger]').forEach(b=>b.onclick=()=>supplierLedger(db.suppliers.find(s=>s.id===b.dataset.supplierLedger)));
  $('#pageContent').querySelectorAll('[data-sale-return]').forEach(b=>b.onclick=()=>returnForm(b.dataset.saleReturn));
  $('#pageContent').querySelectorAll('[data-expense-delete]').forEach(b=>b.onclick=()=>{if(confirm(T('এই খরচ মুছবেন?','Delete this expense?'))){db.expenses=db.expenses.filter(x=>x.id!==b.dataset.expenseDelete);save();render()}});
  $('#pageContent').querySelectorAll('[data-user-delete]').forEach(b=>b.onclick=async()=>{if(!isOwnerUser()){toast(T('শুধু Owner ইউজার ডিলিট করতে পারবেন','Only Owner can delete users'));return;}const id=b.dataset.userDelete;const u=db.users.find(x=>x.id===id);if(!u)return;if(u.id==='u1'||OWNER_EMAILS.includes(String(u.email||'').trim().toLowerCase())){toast(T('Owner অ্যাকাউন্ট ডিলিট করা যাবে না','Owner account cannot be deleted'));return;}if(confirm(T(`"${u.name}" (${u.email}) ইউজারটি মুছে ফেলবেন?`,`Delete user "${u.name}" (${u.email})?`))){db.users=db.users.filter(x=>x.id!==id);save();await deleteUserCloud(u.email);audit('Delete user',u.email,u.name);render();toast(T('ইউজার মুছে ফেলা হয়েছে','User deleted'))}});
  let q=$('#productSearch'),f=$('#productFilter');
  if(q)q.oninput=()=>{ $('#productTable').innerHTML=productTable(q.value,f.value); bindProductActions() };
  if(f)f.onchange=()=>{ $('#productTable').innerHTML=productTable(q.value,f.value); bindProductActions() };
  $('#pageContent').querySelectorAll('.remove-line').forEach(b=>b.onclick=()=>b.closest('.variant-row,.line-row').remove());
  let restore=$('#restoreFile');
  if(restore)restore.onchange=async()=>{let file=restore.files[0];if(!file)return;try{let data=JSON.parse(await file.text());if(!data.products||!data.suppliers)throw Error('Invalid backup');if(confirm(T('বর্তমান ডেটা ব্যাকআপ দিয়ে প্রতিস্থাপন করবেন?','Replace current data with backup?'))){db=data;save();render();toast(T('ব্যাকআপ রিস্টোর হয়েছে','Backup restored'))}}catch(e){toast(T('ব্যাকআপ ফাইলটি সঠিক নয়','Invalid backup file'))}}
}

function bindProductActions(){ $('#productTable')?.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>productForm(db.products.find(p=>p.id===b.dataset.editProduct))); $('#productTable')?.querySelectorAll('[data-adjust]').forEach(b=>b.onclick=()=>adjustStock(b.dataset.adjust)); $('#productTable')?.querySelectorAll('[data-delete-product]').forEach(b=>b.onclick=()=>{if(!isOwnerUser()){toast(T('শুধু Owner পণ্য ডিলিট করতে পারবেন','Only Owner can delete products'));return;}let p=db.products.find(x=>x.id===b.dataset.deleteProduct);if(!p)return;let used=db.purchases.some(x=>x.lines.some(l=>l.variantId&&(l.variantId==='prod:'+p.id||p.variants.some(v=>v.id===l.variantId))))||db.sales.some(x=>x.variantId==='prod:'+p.id||p.variants.some(v=>v.id===x.variantId))||db.movements.some(x=>x.variantId==='prod:'+p.id||p.variants.some(v=>v.id===x.variantId));if(used){p.active=false;toast(T('লেনদেনের ইতিহাস আছে, তাই পণ্যটি নিষ্ক্রিয় করা হয়েছে','Product has transaction history, so it was deactivated'))}else{if(!confirm(T('এই পণ্যটি মুছে ফেলবেন?','Delete this product?')))return;db.products=db.products.filter(x=>x.id!==p.id)}save();render()}); }
function go(p){
  if(!hasModulePermission(p)){toast(T('এই মডিউলের পারমিশন আপনার নেই','You do not have permission for this module'));return;}
  page=p;$('.sidebar').classList.remove('open');render()
}
$('#sideNav').addEventListener('click',e=>{let b=e.target.closest('[data-page]');if(b)go(b.dataset.page)});
$('#langBtn').onclick=()=>{lang=lang==='bn'?'en':'bn';$('#langBtn').textContent=lang==='bn'?'EN':'বাং';render()};
$('#menuBtn').onclick=e=>{
  e.stopPropagation();
  $('.sidebar').classList.toggle('open');
};
document.addEventListener('click',e=>{
  const sb=$('.sidebar');
  if(!sb||!sb.classList.contains('open'))return;
  if(e.target.closest('#sidebar')||e.target.closest('#menuBtn'))return;
  sb.classList.remove('open');
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#modalRoot').innerHTML=''});

function publicCatalogView(){
  const items=db.products.filter(p=>p.active!==false);
  return `<div class="public-hero"><div><h1 id="welcomeHeading">Welcome to ILMAYA!</h1><p>${T('আমাদের সর্বশেষ কালেকশন ও পণ্যসমূহ দেখুন','Explore our latest fashion collection & products')}</p></div><span class="public-badge">${items.length} ${T('টি পণ্য','Products')}</span></div><div class="toolbar"><input class="field search" id="publicProductSearch" placeholder="${T('পণ্যের নাম খুঁজুন...','Search products...')}"></div><div id="publicProductGrid">${publicProductCards('')}</div>`;
}

function publicProductCards(q=''){
  const cards=[];
  db.products.filter(p=>p.active!==false).forEach(p=>{
    const search=[p.name,p.code,p.category,...(p.variants||[]).flatMap(v=>[v.color,v.size])].join(' ').toLowerCase();
    if(q&&!search.includes(q.toLowerCase()))return;
    const variants=p.variants||[];
    const stock=productStock(p);
    const avg=productAvgCost(p);
    const selling=Math.round(avg*1.25);
    const image=(p.images&&p.images.length?p.images[0]:p.image)||'';
    const imageHtml=image?`<img class="product-card-image" src="${image}" alt="${esc(p.name)}">`:`<div class="product-card-placeholder"><span>ILMAYA</span></div>`;
    const colors=[...new Set(variants.map(v=>v.color).filter(Boolean))].join(', ');
    const sizes=[...new Set(variants.map(v=>v.size).filter(Boolean))].join(', ');
    const stockBadge=stock>0?`<b style="color:#28734b">${T('স্টকে আছে','In Stock')}</b>`:`<b style="color:#b42318">${T('স্টক শেষ','Out of Stock')}</b>`;
    cards.push(`<article class="product-card"><div class="product-card-media">${imageHtml}</div><div class="product-card-body"><h3 class="product-card-title">${esc(p.name)}</h3>${colors?`<div class="mini" style="margin-bottom:4px;">${T('রং','Color')}: ${esc(colors)}</div>`:''}${sizes?`<div class="mini" style="margin-bottom:8px;">${T('সাইজ','Size')}: ${esc(sizes)}</div>`:''}<div class="product-card-prices product-card-selling-only"><div><small>${T('মূল্য','Price')}</small><strong class="selling-price">${selling>0?money(selling):T('যোগাযোগ করুন','Contact for price')}</strong></div></div><div class="product-card-stock"><span>${T('অবস্থা','Availability')}</span>${stockBadge}</div></div></article>`);
  });
  return cards.length?`<div class="product-card-grid">${cards.join('')}</div>`:`<div class="empty-state">${T('এখনো কোনো পণ্য প্রকাশিত হয়নি','No products available right now')}</div>`;
}

function applyAccessMode(){
  isAuthorizedStaff=checkUserAuthorized(currentFirebaseUser);
  const openAuthBtn=$('#openAuthBtn'), logoutBtn=$('#logoutBtn'), badge=$('#userStatusBadge');
  const rec=getUserRecord(currentFirebaseUser);
  const welcomeText=currentFirebaseUser
    ?`Welcome to ILMAYA! ${rec?.name||currentFirebaseUser.displayName||currentFirebaseUser.email?.split('@')[0]||'User'}`
    :'Welcome to ILMAYA!';

  if(badge){
    badge.style.display='none';
    badge.textContent='';
  }

  if(currentFirebaseUser){
    if(openAuthBtn)openAuthBtn.style.display='none';
    if(logoutBtn)logoutBtn.style.display='inline-flex';
  }else{
    if(openAuthBtn)openAuthBtn.style.display='inline-flex';
    if(logoutBtn)logoutBtn.style.display='none';
  }

  if(isAuthorizedStaff){
    document.body.classList.remove('public-mode');
    render();
    const wh=$('#welcomeHeading');
    if(wh)wh.textContent=welcomeText;
  }else{
    document.body.classList.add('public-mode');
    $('#pageTitle').textContent=T('পণ্য ক্যাটালগ','Product Catalogue');
    $('#today').textContent=dateFmt(today());
    $('#pageContent').innerHTML=publicCatalogView();
    const wh=$('#welcomeHeading');
    if(wh)wh.textContent=welcomeText;
    const pq=$('#publicProductSearch');
    if(pq)pq.oninput=()=>{$('#publicProductGrid').innerHTML=publicProductCards(pq.value)};
  }
}

function initAuthGate(){
  const authModal=$('#authModal'), openAuthBtn=$('#openAuthBtn'), closeAuthModal=$('#closeAuthModal');
  const tabLogin=$('#tabLogin'), tabSignup=$('#tabSignup');
  const loginForm=$('#loginForm'), signupForm=$('#signupForm');
  const loginError=$('#loginError'), signupError=$('#signupError');
  const logoutBtn=$('#logoutBtn');

  const showAuthModal=(mode='login')=>{
    if(!authModal)return;
    authModal.style.display='flex';
    loginError.textContent='';
    signupError.textContent='';
    if(mode==='signup'){
      tabSignup.classList.add('active'); tabLogin.classList.remove('active');
      signupForm.style.display='block'; loginForm.style.display='none';
      $('#authModalTitle').textContent=T('নতুন অ্যাকাউন্ট তৈরি করুন','Create an Account');
    }else{
      tabLogin.classList.add('active'); tabSignup.classList.remove('active');
      loginForm.style.display='block'; signupForm.style.display='none';
      $('#authModalTitle').textContent=T('অ্যাকাউন্টে লগিন করুন','Login to Account');
    }
  };
  const hideAuthModal=()=>{if(authModal)authModal.style.display='none'};

  if(openAuthBtn)openAuthBtn.onclick=()=>showAuthModal('login');
  if(closeAuthModal)closeAuthModal.onclick=hideAuthModal;
  if(authModal)authModal.addEventListener('click',e=>{if(e.target===authModal)hideAuthModal()});
  if(tabLogin)tabLogin.onclick=()=>showAuthModal('login');
  if(tabSignup)tabSignup.onclick=()=>showAuthModal('signup');

  const hasFirebase=window.firebase && window.ILMAYA_FIREBASE_CONFIG && window.ILMAYA_FIREBASE_CONFIG.apiKey && !String(window.ILMAYA_FIREBASE_CONFIG.apiKey).startsWith('YOUR_');
  if(!hasFirebase){
    applyAccessMode();
    return;
  }

  if(!firebase.apps.length)firebase.initializeApp(window.ILMAYA_FIREBASE_CONFIG);
  const auth=firebase.auth();

  if(logoutBtn)logoutBtn.onclick=async()=>{await auth.signOut();toast(T('লগআউট হয়েছে','Logged out'))};

  if(loginForm){
    loginForm.onsubmit=async e=>{
      e.preventDefault();
      loginError.textContent='';
      const email=$('#loginEmail').value.trim(), pass=$('#loginPassword').value;
      try{
        const cred=await auth.signInWithEmailAndPassword(email,pass);
        currentFirebaseUser=cred.user||null;
        await loadUsersFromCloud(email);
        ensureSignupUserInDb(cred.user);
        hideAuthModal();
        if(!checkUserAuthorized(cred.user)){
          toast(T('লগিন হয়েছে, তবে আপনার পারমিশন নেই বা অ্যাকাউন্ট নিষ্ক্রিয়—শুধু ক্যাটালগ দেখতে পারবেন।','Signed in, but no active module permissions—only catalog is visible.'));
        }else{
          toast(T('স্বাগতম! লগিন সফল হয়েছে।','Welcome back!'));
        }
        applyAccessMode();
      }catch(err){
        loginError.textContent=err.message||T('ইমেইল বা পাসওয়ার্ড ভুল হয়েছে','Login failed');
      }
    };
  }

  if(signupForm){
    signupForm.onsubmit=async e=>{
      e.preventDefault();
      signupError.textContent='';
      const name=$('#signupName').value.trim(), email=$('#signupEmail').value.trim(), pass=$('#signupPassword').value;
      try{
        const cred=await auth.createUserWithEmailAndPassword(email,pass);
        if(name && cred.user)await cred.user.updateProfile({displayName:name});
        currentFirebaseUser=cred.user||null;
        await loadUsersFromCloud(email);
        ensureSignupUserInDb(cred.user,name);
        hideAuthModal();
        if(!checkUserAuthorized(cred.user)){
          toast(T('অ্যাকাউন্ট তৈরি হয়েছে এবং ইউজার তালিকায় যুক্ত হয়েছে! Owner পারমিশন দিলে মডিউল দেখতে পাবেন।','Account created and added to Users! Ask Owner to assign permissions.'));
        }else{
          toast(T('অ্যাকাউন্ট তৈরি ও লগিন সফল হয়েছে!','Account created and signed in!'));
        }
        applyAccessMode();
      }catch(err){
        signupError.textContent=err.message||T('অ্যাকাউন্ট তৈরি ব্যর্থ হয়েছে','Sign up failed');
      }
    };
  }

  auth.onAuthStateChanged(async user=>{
    currentFirebaseUser=user||null;
    if(currentFirebaseUser){
      await loadUsersFromCloud(currentFirebaseUser.email);
      ensureSignupUserInDb(currentFirebaseUser);
    }
    applyAccessMode();
  });
}
initAuthGate();if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();