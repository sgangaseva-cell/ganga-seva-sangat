(()=>{"use strict";
const tokenKey="gss.trust.admin.token";let token=sessionStorage.getItem(tokenKey)||"";const $=id=>document.getElementById(id);
const names={dashboard:"Trust Dashboard",enquiries:"Contact Enquiries",volunteers:"Volunteer Applications",seva:"Seva Requests",trustees:"Trustee Directory",updates:"Trust Updates",messages:"Message Logs",audit:"Audit Trail"};
const headers={"Content-Type":"application/json","Accept":"application/json"};
function node(tag,value,cls){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=value==null?"":String(value);return n}
function loginView(msg=""){ $("appView").classList.add("hidden");$("loginView").classList.remove("hidden");$("loginStatus").textContent=msg;$("loginStatus").className="status error"}
function appView(){ $("loginView").classList.add("hidden");$("appView").classList.remove("hidden");$("connectionTag").textContent="Trust D1 API"}
async function api(path,method="GET",body){const h={...headers};if(token)h.Authorization="Bearer "+token;const r=await fetch(path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",credentials:"same-origin"});let d={};try{d=await r.json()}catch{}if(r.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}if(!r.ok||d.success===false)throw Error(d.error||("API "+r.status));return d}
function showPage(p){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("hidden",x.id!=="page-"+p));document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===p));$("pageTitle").textContent=names[p]||"Trust Admin";$("sidebar").classList.remove("open");if(p!=="dashboard")loadPage(p)}
function empty(tbodyId,cols){const tb=$(tbodyId);tb.replaceChildren();const tr=document.createElement("tr"),td=node("td","अभी कोई रिकॉर्ड नहीं है।","empty");td.colSpan=cols;tr.append(td);tb.append(tr)}
function date(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString("hi-IN")}
function statusCell(tr,record,type){const td=document.createElement("td"),wrap=node("div","","row-actions"),select=document.createElement("select");const opts={enquiries:["NEW","IN_REVIEW","RESPONDED","CLOSED"],volunteers:["NEW","CONTACTED","APPROVED","DECLINED"],seva:["NEW","IN_PROGRESS","COMPLETED","CLOSED"]}[type];opts.forEach(v=>{const o=document.createElement("option");o.value=v;o.textContent=v;select.append(o)});select.value=record.status||opts[0];const btn=node("button","Save","btn mini");btn.type="button";btn.addEventListener("click",async()=>{btn.disabled=true;try{const route=type==="seva"?"seva-requests":type;await api("/api/trust/admin/"+route+"/"+encodeURIComponent(record.id),"PUT",{status:select.value});btn.textContent="Saved"}catch(e){btn.textContent="Retry";alert("स्थिति सुरक्षित नहीं हुई: "+e.message)}finally{btn.disabled=false}});wrap.append(select,btn);td.append(wrap);tr.append(td)}
function table(tbId,records,cols,type){const tb=$(tbId);tb.replaceChildren();if(!records.length)return empty(tbId,cols.length+(type?1:0));records.forEach(r=>{const tr=document.createElement("tr");cols.forEach(c=>tr.append(node("td",typeof c==="function"?c(r):r[c]||"—")));if(type)statusCell(tr,r,type);tb.append(tr)})}
async function dashboard(){const [e,v,s,u]=await Promise.all([api("/api/trust/admin/enquiries?limit=300"),api("/api/trust/admin/volunteers?limit=300"),api("/api/trust/admin/seva-requests?limit=300"),api("/api/trust/admin/updates?limit=300")]);$("countEnquiries").textContent=(e.items||[]).length;$("countVolunteers").textContent=(v.items||[]).length;$("countSeva").textContent=(s.items||[]).length;$("countUpdates").textContent=(u.items||[]).length}
async function loadPage(p){try{if(p==="enquiries"){const d=await api("/api/trust/admin/enquiries?limit=300");table("enquiryRows",d.items||[],["full_name","mobile","topic",r=>r.message,dateField("created_at")],"enquiries")}else if(p==="volunteers"){const d=await api("/api/trust/admin/volunteers?limit=300");table("volunteerRows",d.items||[],["full_name","mobile","city","seva_interest","availability"],"volunteers")}else if(p==="seva"){const d=await api("/api/trust/admin/seva-requests?limit=300");table("sevaRows",d.items||[],["full_name","mobile","seva_type","event_date","location"],"seva")}else if(p==="trustees"){const d=await api("/api/trust/admin/trustees?limit=300");renderTrustees(d.items||[])}else if(p==="updates"){const d=await api("/api/trust/admin/updates?limit=300");renderUpdates(d.items||[])}else if(p==="messages"){const d=await api("/api/trust/admin/messages?limit=500");table("messageRows",d.items||[],[r=>date(r.created_at),"record_type","subject","body","record_id"])}else if(p==="audit"){const d=await api("/api/trust/admin/audit?limit=500");table("auditRows",d.items||[],[r=>date(r.created_at),"actor","action","entity_type","entity_id","details_json"])}}catch(e){$("connectionTag").textContent="API issue";alert("डेटा लोड नहीं हुआ: "+e.message)}}
function renderTrustees(items){
 const tb=$("trusteeRows");tb.replaceChildren();
 if(!items.length)return empty("trusteeRows",6);
 items.forEach(r=>{
  const tr=document.createElement("tr"),photo=document.createElement("td");
  if(r.photo_url){const img=document.createElement("img");img.className="trustee-thumb";img.src=r.photo_url;img.alt=r.full_name_en||r.full_name_hi||"Trustee";img.loading="lazy";photo.append(img)}else photo.append(node("span","—","muted"));
  tr.append(photo,node("td",[r.full_name_hi,r.full_name_en].filter(Boolean).join(" / ")||"—"),node("td",[r.role_hi,r.role_en].filter(Boolean).join(" / ")||"—"),node("td",r.sort_order),node("td",r.status));
  const actions=document.createElement("td"),wrap=node("div","","trustee-actions");
  const edit=node("button","Edit","btn mini");edit.type="button";edit.addEventListener("click",()=>{
   const form=$("trusteeForm");
   ["id","full_name_hi","full_name_en","role_hi","role_en","bio_hi","bio_en","photo_url","sort_order"].forEach(k=>{if(form.elements[k])form.elements[k].value=r[k]??(k==="sort_order"?100:"")});
   $("saveTrusteeButton").textContent="परिवर्तन Draft में सुरक्षित करें";
   $("trusteeStatus").textContent="Editing "+r.id+" · Save returns the profile to Draft.";
   updateTrusteePreview(r.photo_url||"");
   form.scrollIntoView({behavior:"smooth",block:"center"});
  });wrap.append(edit);
  const actionButton=(label,endpoint,cls)=>{
   const b=node("button",label,"btn mini "+(cls||""));b.type="button";
   b.addEventListener("click",async()=>{b.disabled=true;try{await api(endpoint,"POST",{});await loadPage("trustees");await loadPage("audit")}catch(e){alert("Trustee action failed: "+e.message)}finally{b.disabled=false}});
   wrap.append(b);
  };
  if(r.status==="DRAFT")actionButton("Approve","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/approve","success-action");
  if(r.status==="APPROVED")actionButton("Publish","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/publish","success-action");
  if(r.status!=="ARCHIVED")actionButton("Archive","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/archive","warn-action");
  actions.append(wrap);tr.append(actions);tb.append(tr);
 });
}
function updateTrusteePreview(value){
 const img=$("trusteePhotoPreview");if(!img)return;
 const v=String(value||"").trim();
 const safe=/^(https:\/\/[^\s]+|\/?assets\/[A-Za-z0-9._/-]+|\.\/assets\/[A-Za-z0-9._/-]+)$/.test(v)&&!v.includes("..");
 if(!safe){img.removeAttribute("src");img.classList.add("hidden");return}
 img.src=v;img.classList.remove("hidden");img.onerror=()=>{img.removeAttribute("src");img.classList.add("hidden")};
}
function dateField(key){return r=>date(r[key])}
function renderUpdates(items){const tb=$("updateRows");tb.replaceChildren();if(!items.length)return empty("updateRows",5);items.forEach(r=>{const tr=document.createElement("tr");[r.title,r.event_date,r.location,r.status].forEach(v=>tr.append(node("td",v)));const td=document.createElement("td"),b=node("button","Edit","btn mini");b.type="button";b.addEventListener("click",()=>{const f=$("updateForm");["id","title","body","event_date","event_time","location","poster_url","external_url","status"].forEach(k=>{if(f.elements[k])f.elements[k].value=r[k]||""});$("saveUpdateButton").textContent="परिवर्तन सुरक्षित करें";$("updateStatus").textContent="Editing "+r.id;f.scrollIntoView({behavior:"smooth",block:"center"})});td.append(b);tr.append(td);tb.append(tr)})}
async function refresh(){ $("connectionTag").textContent="Loading…";try{const h=await api("/api/trust/health");if(!h.success)throw Error(h.error||"D1 unavailable");$("connectionTag").textContent="D1 Connected";await dashboard();const p=document.querySelector(".page:not(.hidden)")?.id.replace("page-","");if(p&&p!=="dashboard")await loadPage(p)}catch(e){$("connectionTag").textContent="Connection issue";alert("Trust D1/API उपलब्ध नहीं: "+e.message)}}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginButton").disabled=true;$("loginStatus").textContent="सत्यापन हो रहा है…";try{const r=await fetch("/api/trust/auth",{method:"POST",headers,body:JSON.stringify({key:$("adminKey").value}),cache:"no-store"});const d=await r.json();if(!r.ok||!d.token)throw Error(d.error||"Login failed");token=d.token;sessionStorage.setItem(tokenKey,token);$("adminKey").value="";appView();await refresh();showPage("dashboard")}catch(err){$("loginStatus").textContent="प्रवेश असफल: "+err.message;$("loginStatus").className="status error"}finally{$("loginButton").disabled=false}});
$("nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)showPage(b.dataset.page)});$("menuButton").addEventListener("click",()=>$("sidebar").classList.toggle("open"));$("refreshButton").addEventListener("click",refresh);$("logoutButton").addEventListener("click",()=>{token="";sessionStorage.removeItem(tokenKey);loginView("आप सुरक्षित रूप से लॉग आउट हो गए हैं।")});
$("resetUpdateButton").addEventListener("click",()=>{$("updateForm").reset();$("saveUpdateButton").textContent="सूचना सुरक्षित करें";$("updateStatus").textContent=""});
$("updateForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f).entries()),id=d.id;delete d.id;$("saveUpdateButton").disabled=true;$("updateStatus").textContent="सुरक्षित किया जा रहा है…";try{await api(id?"/api/trust/admin/updates/"+encodeURIComponent(id):"/api/trust/admin/updates",id?"PUT":"POST",d);f.reset();$("saveUpdateButton").textContent="सूचना सुरक्षित करें";$("updateStatus").textContent="सूचना सुरक्षित हो गई।";await loadPage("updates");await dashboard()}catch(e){$("updateStatus").textContent="सुरक्षित नहीं हुआ: "+e.message;$("updateStatus").className="status error"}finally{$("saveUpdateButton").disabled=false}});
$("resetTrusteeButton").addEventListener("click",()=>{
 $("trusteeForm").reset();$("trusteeForm").elements.id.value="";$("trusteeForm").elements.sort_order.value="100";
 $("saveTrusteeButton").textContent="न्यासी सुरक्षित करें • Save draft";$("trusteeStatus").textContent="";$("trusteeStatus").className="status";updateTrusteePreview("");
});
$("trusteeForm").elements.photo_url.addEventListener("input",e=>updateTrusteePreview(e.target.value));
$("trusteeForm").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,data=Object.fromEntries(new FormData(f).entries()),id=data.id;delete data.id;
 data.sort_order=Number(data.sort_order||100);$("saveTrusteeButton").disabled=true;$("trusteeStatus").textContent="Draft सुरक्षित किया जा रहा है…";$("trusteeStatus").className="status";
 try{
  await api(id?"/api/trust/admin/trustees/"+encodeURIComponent(id):"/api/trust/admin/trustees",id?"PUT":"POST",data);
  f.reset();f.elements.id.value="";f.elements.sort_order.value="100";$("saveTrusteeButton").textContent="न्यासी सुरक्षित करें • Save draft";
  $("trusteeStatus").textContent="Draft सुरक्षित हो गया। Approval के बाद ही सार्वजनिक होगा।";$("trusteeStatus").className="status success";
  updateTrusteePreview("");await loadPage("trustees");await loadPage("audit");
 }catch(err){$("trusteeStatus").textContent="सुरक्षित नहीं हुआ: "+err.message;$("trusteeStatus").className="status error"}
 finally{$("saveTrusteeButton").disabled=false}
});
if(token){appView();refresh()}else loginView();
})();