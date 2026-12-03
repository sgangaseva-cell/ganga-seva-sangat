(()=>{"use strict";
const tokenKey="gss.trust.admin.token";let token=sessionStorage.getItem(tokenKey)||"";const $=id=>document.getElementById(id);
const names={dashboard:"Trust Dashboard",enquiries:"Contact Enquiries",volunteers:"Volunteer Applications",seva:"Seva Requests",trustees:"Seva Parivar & Trustee Directory",updates:"Trust Updates",messages:"Message Logs",audit:"Audit Trail"};
function requestedPage(){const page=new URLSearchParams(window.location.search).get("page");return Object.prototype.hasOwnProperty.call(names,page)?page:"dashboard"}
const headers={"Content-Type":"application/json","Accept":"application/json"};
function node(tag,value,cls){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=value==null?"":String(value);return n}
function loginView(msg=""){ $("appView").classList.add("hidden");$("loginView").classList.remove("hidden");$("loginStatus").textContent=msg;$("loginStatus").className="status error"}
function appView(){ $("loginView").classList.add("hidden");$("appView").classList.remove("hidden");$("connectionTag").textContent="Trust D1 API"}
async function api(path,method="GET",body){const h={...headers};if(token)h.Authorization="Bearer "+token;const r=await fetch(path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",credentials:"same-origin"});let d={};try{d=await r.json()}catch{}if(r.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}if(!r.ok||d.success===false)throw Error(d.error||("API "+r.status));return d}
function showPage(p){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("hidden",x.id!=="page-"+p));document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===p));const namesOnly=p==="audit"&&new URLSearchParams(window.location.search).get("filter")==="names";$("pageTitle").textContent=namesOnly?"Names Audit Trail":(names[p]||"Trust Admin");$("sidebar").classList.remove("open");if(p!=="dashboard")loadPage(p)}
function empty(tbodyId,cols){const tb=$(tbodyId);tb.replaceChildren();const tr=document.createElement("tr"),td=node("td","अभी कोई रिकॉर्ड नहीं है।","empty");td.colSpan=cols;tr.append(td);tb.append(tr)}
function date(v){if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString("hi-IN")}
function syncProfileCategory(){
 const form=$("trusteeForm");if(!form)return;
 const team=form.elements.profile_type.value==="SEVA_TEAM";
 const roleHi=form.elements.role_hi,roleEn=form.elements.role_en;
 roleHi.required=!team;
 roleHi.placeholder=team?"सेवा परिवार सदस्य":"अध्यक्ष";
 roleEn.placeholder=team?"Seva Parivar Member":"President";
 if(team){
  if(!roleHi.value.trim())roleHi.value="सेवा परिवार सदस्य";
  if(!roleEn.value.trim())roleEn.value="Seva Parivar Member";
 }else{
  if(roleHi.value.trim()==="सेवा परिवार सदस्य")roleHi.value="";
  if(roleEn.value.trim()==="Seva Parivar Member")roleEn.value="";
 }
}
function statusCell(tr,record,type){const td=document.createElement("td"),wrap=node("div","","row-actions"),select=document.createElement("select");const opts={enquiries:["NEW","IN_REVIEW","RESPONDED","CLOSED"],volunteers:["NEW","CONTACTED","APPROVED","DECLINED"],seva:["NEW","IN_PROGRESS","COMPLETED","CLOSED"]}[type];opts.forEach(v=>{const o=document.createElement("option");o.value=v;o.textContent=v;select.append(o)});select.value=record.status||opts[0];const btn=node("button","Save","btn mini");btn.type="button";btn.addEventListener("click",async()=>{btn.disabled=true;try{const route=type==="seva"?"seva-requests":type;await api("/api/trust/admin/"+route+"/"+encodeURIComponent(record.id),"PUT",{status:select.value});btn.textContent="Saved"}catch(e){btn.textContent="Retry";alert("स्थिति सुरक्षित नहीं हुई: "+e.message)}finally{btn.disabled=false}});wrap.append(select,btn);td.append(wrap);tr.append(td)}
function table(tbId,records,cols,type){const tb=$(tbId);tb.replaceChildren();if(!records.length)return empty(tbId,cols.length+(type?1:0));records.forEach(r=>{const tr=document.createElement("tr");cols.forEach(c=>tr.append(node("td",typeof c==="function"?c(r):r[c]||"—")));if(type)statusCell(tr,r,type);tb.append(tr)})}
async function dashboard(){const [e,v,s,u]=await Promise.all([api("/api/trust/admin/enquiries?limit=300"),api("/api/trust/admin/volunteers?limit=300"),api("/api/trust/admin/seva-requests?limit=300"),api("/api/trust/admin/updates?limit=300")]);$("countEnquiries").textContent=(e.items||[]).length;$("countVolunteers").textContent=(v.items||[]).length;$("countSeva").textContent=(s.items||[]).length;$("countUpdates").textContent=(u.items||[]).length}
async function loadPage(p){try{if(p==="enquiries"){const d=await api("/api/trust/admin/enquiries?limit=300");table("enquiryRows",d.items||[],["full_name","mobile","topic",r=>r.message,dateField("created_at")],"enquiries")}else if(p==="volunteers"){const d=await api("/api/trust/admin/volunteers?limit=300");table("volunteerRows",d.items||[],["full_name","mobile","city","seva_interest","availability"],"volunteers")}else if(p==="seva"){const d=await api("/api/trust/admin/seva-requests?limit=300");table("sevaRows",d.items||[],["full_name","mobile","seva_type","event_date","location"],"seva")}else if(p==="trustees"){const d=await api("/api/trust/admin/trustees?limit=300");renderTrustees(d.items||[])}else if(p==="updates"){const d=await api("/api/trust/admin/updates?limit=300");renderUpdates(d.items||[])}else if(p==="messages"){const d=await api("/api/trust/admin/messages?limit=500");table("messageRows",d.items||[],[r=>date(r.created_at),"record_type","subject","body","record_id"])}else if(p==="audit"){const d=await api("/api/trust/admin/audit?limit=500");const namesOnly=new URLSearchParams(window.location.search).get("filter")==="names";const records=namesOnly?(d.items||[]).filter(r=>r.entity_type==="trust_trustee"):(d.items||[]);table("auditRows",records,[r=>date(r.created_at),"actor","action","entity_type","entity_id","details_json"])}}catch(e){$("connectionTag").textContent="API issue";alert("डेटा लोड नहीं हुआ: "+e.message)}}
function renderTrustees(items){
 const tb=$("trusteeRows");tb.querySelectorAll("img[data-gss-object-url]").forEach(img=>URL.revokeObjectURL(img.dataset.gssObjectUrl));tb.replaceChildren();if(!items.length)return empty("trusteeRows",7);
 const labels=["Photo","Name","Role","Type","Order","Status","Actions"];
 items.forEach(r=>{
  const tr=document.createElement("tr"),photo=document.createElement("td");photo.dataset.label=labels[0];
  if(r.photo_url){const img=document.createElement("img");img.className="trustee-thumb";img.alt=r.full_name_en||r.full_name_hi||"Trustee";img.loading="lazy";loadTrusteeAdminImage(img,r.photo_url);photo.append(img)}else photo.append(node("span","—","muted"));
  const cells=[node("td",[r.full_name_hi,r.full_name_en].filter(Boolean).join(" / ")||"—"),node("td",[r.role_hi,r.role_en].filter(Boolean).join(" / ")||"—"),node("td",r.profile_type==="SEVA_TEAM"?"Seva Team":"Trustee"),node("td",r.sort_order),node("td",r.status)];
  cells.forEach((cell,i)=>cell.dataset.label=labels[i+1]);tr.append(photo,...cells);
  const actions=document.createElement("td"),wrap=node("div","","trustee-actions");actions.dataset.label=labels[6];
  const edit=node("button","Edit","btn mini");edit.type="button";edit.addEventListener("click",()=>{const form=$("trusteeForm");["id","full_name_hi","full_name_en","role_hi","role_en","bio_hi","bio_en","profile_type","sort_order"].forEach(k=>{if(form.elements[k])form.elements[k].value=r[k]??(k==="sort_order"?100:"")});form.elements.photo_file.value="";syncProfileCategory();$("saveTrusteeButton").textContent="प्रोफ़ाइल परिवर्तन Draft में सुरक्षित करें";$("trusteeStatus").textContent="Editing "+r.id+" · Save returns to Draft.";updateTrusteePreview(r.photo_url||"");updateTrusteeBackgroundPreview(r.background_url||"");form.scrollIntoView({behavior:"smooth",block:"center"})});wrap.append(edit);
  const upload=node("button","Upload photo","btn mini");upload.type="button";upload.addEventListener("click",()=>{const form=$("trusteeForm");form.elements.id.value=r.id;["full_name_hi","full_name_en","role_hi","role_en","bio_hi","bio_en","profile_type","sort_order"].forEach(k=>{if(form.elements[k])form.elements[k].value=r[k]??(k==="sort_order"?100:"")});syncProfileCategory();form.elements.photo_file.click();form.scrollIntoView({behavior:"smooth",block:"center"})});wrap.append(upload);
  const uploadBackground=node("button",r.background_url?"Replace background":"Upload background","btn mini");uploadBackground.type="button";uploadBackground.addEventListener("click",()=>{const form=$("trusteeForm");form.elements.id.value=r.id;["full_name_hi","full_name_en","role_hi","role_en","bio_hi","bio_en","profile_type","sort_order"].forEach(k=>{if(form.elements[k])form.elements[k].value=r[k]??(k==="sort_order"?100:"")});syncProfileCategory();updateTrusteeBackgroundPreview(r.background_url||"");form.elements.background_file.click();form.scrollIntoView({behavior:"smooth",block:"center"})});wrap.append(uploadBackground);
  if(r.background_url){const removeBackground=node("button","Remove background","btn mini warn-action");removeBackground.type="button";removeBackground.addEventListener("click",async()=>{if(!confirm("इस Trustee का card background हटाएँ? यह बदलाव Draft होगा और फिर Approve / Publish करना होगा।"))return;removeBackground.disabled=true;try{await api("/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/background","DELETE");await loadPage("trustees");await loadPage("audit")}catch(error){alert("Background हट नहीं पाया: "+error.message)}finally{removeBackground.disabled=false}});wrap.append(removeBackground);}
  const actionButton=(label,endpoint,cls)=>{const btn=node("button",label,"btn mini "+(cls||""));btn.type="button";btn.addEventListener("click",async()=>{btn.disabled=true;try{await api(endpoint,"POST",{});await loadPage("trustees");await loadPage("audit")}catch(e){alert("Trustee action failed: "+e.message)}finally{btn.disabled=false}});wrap.append(btn)};
  if(r.status==="DRAFT")actionButton("Approve","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/approve","success-action");
  if(r.status==="APPROVED")actionButton("Publish","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/publish","success-action");
  if(r.status!=="ARCHIVED")actionButton("Archive","/api/trust/admin/trustees/"+encodeURIComponent(r.id)+"/archive","warn-action");
  actions.append(wrap);tr.append(actions);tb.append(tr);
 });
}
let trusteePreviewObjectUrl="";
let trusteeBackgroundPreviewObjectUrl="";
function loadTrusteeAdminImage(img,url){
 const value=String(url||"");
 if(!value)return;
 if(!value.startsWith("/api/trust/admin/trustees/")){img.src=value;img.classList.remove("hidden");return}
 const headers={Accept:"image/*"};if(token)headers.Authorization="Bearer "+token;
 fetch(value,{headers,cache:"no-store",credentials:"same-origin"}).then(response=>{if(!response.ok)throw Error("Photo preview "+response.status);return response.blob()}).then(blob=>{
  const objectUrl=URL.createObjectURL(blob);
  if(img.dataset.gssObjectUrl)URL.revokeObjectURL(img.dataset.gssObjectUrl);
  img.dataset.gssObjectUrl=objectUrl;img.src=objectUrl;img.classList.remove("hidden");
  if(img.id==="trusteePhotoPreview")trusteePreviewObjectUrl=objectUrl;
  if(img.id==="trusteeBackgroundPreview"){if(trusteeBackgroundPreviewObjectUrl)URL.revokeObjectURL(trusteeBackgroundPreviewObjectUrl);trusteeBackgroundPreviewObjectUrl=objectUrl;}
 }).catch(()=>{img.removeAttribute("src");img.classList.add("hidden")});
}

function updateTrusteePreview(value){
 const img=$("trusteePhotoPreview");if(!img)return;
 if(trusteePreviewObjectUrl){URL.revokeObjectURL(trusteePreviewObjectUrl);trusteePreviewObjectUrl=""}
 const v=String(value||"").trim(),safe=(v.startsWith("/")&&!v.startsWith("//")&&!v.includes(".."))||(/^\.\/?assets\/[A-Za-z0-9._/-]+$/.test(v)&&!v.includes(".."));
 if(!safe){img.removeAttribute("src");img.classList.add("hidden");return}
 if(v.startsWith("/api/trust/admin/trustees/")){loadTrusteeAdminImage(img,v);return}img.src=v;img.classList.remove("hidden");img.onerror=()=>{img.removeAttribute("src");img.classList.add("hidden")};
}
function updateTrusteeBackgroundPreview(value){
 const img=$("trusteeBackgroundPreview");if(!img)return;
 if(trusteeBackgroundPreviewObjectUrl){URL.revokeObjectURL(trusteeBackgroundPreviewObjectUrl);trusteeBackgroundPreviewObjectUrl="";}
 img.removeAttribute("src");img.classList.add("hidden");
 const v=String(value||"").trim();if(v)loadTrusteeAdminImage(img,v);
}
async function compressTrusteePhoto(file){
 const MAX_INPUT=2*1024*1024,MAX_STORED=1850000;
 if(!file||!file.size)throw Error("पहले फोटो चुनें।");
 if(file.size>MAX_INPUT)throw Error("मूल फोटो 2 MB से बड़ी है। छोटी फोटो चुनें।");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("केवल JPG, PNG या WebP फोटो स्वीकार हैं।");
 let bitmap;try{bitmap=await createImageBitmap(file)}catch{if(file.size<=MAX_STORED)return file;throw Error("यह फोटो optimize नहीं हो सकी। JPG या WebP चुनें।")}
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx){bitmap.close?.();if(file.size<=MAX_STORED)return file;throw Error("इस browser में image optimization उपलब्ध नहीं है।")}
 let scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height)),best=null;
 try{for(let resize=0;resize<6;resize++){canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const quality of [0.9,0.84,0.78,0.7,0.62]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",quality));if(blob&&blob.size<=MAX_STORED){best=blob;break}}if(best)break;scale*=0.82}}finally{bitmap.close?.()}
 if(!best)throw Error("फोटो 2 MB के अंदर optimize नहीं हुई। छोटी फोटो चुनें।");
 const outputType=best.type==="image/webp"?"image/webp":best.type==="image/jpeg"?"image/jpeg":"image/png";const extension=outputType==="image/webp"?".webp":outputType==="image/jpeg"?".jpg":".png";return new File([best],(file.name||"trustee-photo").replace(/\.[^.]+$/,"")+extension,{type:outputType,lastModified:Date.now()});
}
async function uploadTrusteePhoto(trusteeId,file){
 const fd=new FormData();fd.append("photo",file,file.name||"trustee-photo.webp");
 const headers={Accept:"application/json"};if(token)headers.Authorization="Bearer "+token;
 const response=await fetch("/api/trust/admin/trustees/"+encodeURIComponent(trusteeId)+"/photo",{method:"POST",headers,body:fd,cache:"no-store",credentials:"same-origin"});
 let data={};try{data=await response.json()}catch{}
 if(response.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}
 if(!response.ok||data.success===false)throw Error(data.error||("Upload "+response.status));
 return data;
}
async function uploadTrusteeBackground(trusteeId,file){
 const fd=new FormData();fd.append("background",file,file.name||"trustee-background.webp");
 const headers={Accept:"application/json"};if(token)headers.Authorization="Bearer "+token;
 const response=await fetch("/api/trust/admin/trustees/"+encodeURIComponent(trusteeId)+"/background",{method:"POST",headers,body:fd,cache:"no-store",credentials:"same-origin"});
 let data={};try{data=await response.json()}catch{}
 if(response.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}
 if(!response.ok||data.success===false)throw Error(data.error||("Background upload "+response.status));
 return data;
}
function dateField(key){return r=>date(r[key])}
let updateMediaObjectUrl="";
let currentUpdateMediaId="";
let currentUpdateMediaHasSaved=false;
function formatBytes(value){
 const n=Number(value||0);if(n<1024)return n+" B";if(n<1024*1024)return (n/1024).toFixed(0)+" KB";return (n/(1024*1024)).toFixed(1)+" MB";
}
function clearUpdateMediaPreview(){
 if(updateMediaObjectUrl){URL.revokeObjectURL(updateMediaObjectUrl);updateMediaObjectUrl=""}
 const host=$("updateMediaPreview");if(host){host.replaceChildren();host.classList.add("hidden")}
 $("updateMediaMeta").textContent="";
 $("removeUpdateMediaButton").classList.add("hidden");
 currentUpdateMediaHasSaved=false;
}
function showUpdateMediaPreview(url,type,alt){
 const host=$("updateMediaPreview");host.replaceChildren();
 const mediaType=String(type||"IMAGE").toUpperCase();
 const element=document.createElement(mediaType==="VIDEO"?"video":"img");
 if(mediaType==="VIDEO"){element.controls=true;element.playsInline=true;element.preload="metadata";element.setAttribute("aria-label",alt||"Trust update video")}
 else{element.alt=alt||"Trust update photo";element.loading="lazy";element.decoding="async"}
 element.src=url;host.append(element);host.classList.remove("hidden");
}
async function loadSavedUpdateMedia(url,type,size){
 if(updateMediaObjectUrl){URL.revokeObjectURL(updateMediaObjectUrl);updateMediaObjectUrl=""}
 const headers={Accept:"image/*,video/*"};if(token)headers.Authorization="Bearer "+token;
 const response=await fetch(url,{headers,cache:"no-store",credentials:"same-origin"});
 if(response.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}
 if(!response.ok)throw Error("MEDIA_PREVIEW_"+response.status);
 const blob=await response.blob();updateMediaObjectUrl=URL.createObjectURL(blob);
 showUpdateMediaPreview(updateMediaObjectUrl,type,"Saved Trust update media");
 $("updateMediaMeta").textContent=(type==="VIDEO"?"मौजूदा वीडियो":"मौजूदा फोटो")+" · "+formatBytes(size||blob.size);
 $("removeUpdateMediaButton").classList.remove("hidden");
}
async function uploadUpdateMedia(updateId,file){
 const body=new FormData();body.append("media",file,file.name||"trust-update-media");
 const requestHeaders={Accept:"application/json"};if(token)requestHeaders.Authorization="Bearer "+token;
 const response=await fetch("/api/trust/admin/updates/"+encodeURIComponent(updateId)+"/media",{
  method:"POST",headers:requestHeaders,body,cache:"no-store",credentials:"same-origin"
 });
 let data={};try{data=await response.json()}catch{}
 if(response.status===401){token="";sessionStorage.removeItem(tokenKey);loginView("Session समाप्त हुई। फिर से प्रवेश करें।")}
 if(!response.ok||data.success===false)throw Error(data.error||("MEDIA_UPLOAD_"+response.status));
 return data;
}
function renderUpdates(items){
 const tb=$("updateRows");tb.replaceChildren();if(!items.length)return empty("updateRows",6);
 items.forEach(r=>{
  const tr=document.createElement("tr");
  [r.title,r.event_date,r.location].forEach(v=>tr.append(node("td",v)));
  const mediaCell=document.createElement("td");
  if(r.media_type){const type=node("span",r.media_type==="VIDEO"?"VIDEO":"PHOTO","update-media-type");mediaCell.append(type)}
  else if(r.poster_url){mediaCell.append(node("span","Poster URL","muted"))}
  else mediaCell.append(node("span","—","muted"));
  tr.append(mediaCell,node("td",r.status||"—"));
  const td=document.createElement("td"),b=node("button","Edit","btn mini");b.type="button";
  b.addEventListener("click",async()=>{
   const form=$("updateForm");
   ["id","title","body","event_date","event_time","location","poster_url","external_url","status"].forEach(k=>{if(form.elements[k])form.elements[k].value=r[k]||""});
   form.elements.media_file.value="";
   currentUpdateMediaId=r.id;
   currentUpdateMediaHasSaved=Boolean(r.media_url);
   $("saveUpdateButton").textContent="परिवर्तन सुरक्षित करें";
   $("updateStatus").textContent="Editing "+r.id;
   $("updateStatus").className="status";
   if(r.media_url){
    $("updateMediaMeta").textContent=(r.media_type==="VIDEO"?"Saved video":"Saved photo")+" · "+formatBytes(r.media_size||0);
    $("removeUpdateMediaButton").classList.remove("hidden");
    try{await loadSavedUpdateMedia(r.media_url,r.media_type,r.media_size)}
    catch(error){
     $("updateMediaMeta").textContent="Saved media preview unavailable: "+error.message;
     $("updateStatus").textContent="मौजूदा media preview नहीं खुला; आप नया media चुनकर replace कर सकते हैं।";
     $("updateStatus").className="status error";
    }
   }else clearUpdateMediaPreview();
   form.scrollIntoView({behavior:"smooth",block:"center"});
  });
  td.append(b);tr.append(td);tb.append(tr);
 });
}
async function refresh(){ $("connectionTag").textContent="Loading…";try{const h=await api("/api/trust/health");if(!h.success)throw Error(h.error||"D1 unavailable");$("connectionTag").textContent="D1 Connected";await dashboard();const p=document.querySelector(".page:not(.hidden)")?.id.replace("page-","");if(p&&p!=="dashboard")await loadPage(p)}catch(e){$("connectionTag").textContent="Connection issue";alert("Trust D1/API उपलब्ध नहीं: "+e.message)}}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginButton").disabled=true;$("loginStatus").textContent="सत्यापन हो रहा है…";try{const r=await fetch("/api/trust/auth",{method:"POST",headers,body:JSON.stringify({key:$("adminKey").value}),cache:"no-store"});const d=await r.json();if(!r.ok||!d.token)throw Error(d.error||"Login failed");token=d.token;sessionStorage.setItem(tokenKey,token);$("adminKey").value="";appView();await refresh();showPage(requestedPage())}catch(err){$("loginStatus").textContent="प्रवेश असफल: "+err.message;$("loginStatus").className="status error"}finally{$("loginButton").disabled=false}});
$("nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)showPage(b.dataset.page)});$("menuButton").addEventListener("click",()=>$("sidebar").classList.toggle("open"));$("refreshButton").addEventListener("click",refresh);$("logoutButton").addEventListener("click",()=>{token="";sessionStorage.removeItem(tokenKey);loginView("आप सुरक्षित रूप से लॉग आउट हो गए हैं।")});
$("resetUpdateButton").addEventListener("click",()=>{$("updateForm").reset();$("updateForm").elements.id.value="";$("saveUpdateButton").textContent="सूचना सुरक्षित करें";$("updateStatus").textContent="";$("updateStatus").className="status";currentUpdateMediaId="";clearUpdateMediaPreview()});
$("updateMediaFile").addEventListener("change",e=>{
 const file=e.target.files?.[0];if(!file)return;
 const images=["image/jpeg","image/png","image/webp"],videos=["video/mp4","video/webm"];
 const isImage=images.includes(file.type),isVideo=videos.includes(file.type);
 const limit=isImage?12*1024*1024:35*1024*1024;
 if((!isImage&&!isVideo)||file.size>limit){
  e.target.value="";
  $("updateStatus").textContent=!isImage&&!isVideo?"केवल JPG, PNG, WebP, MP4 या WebM स्वीकार हैं।":(isImage?"फोटो 12 MB से बड़ी है।":"वीडियो 35 MB से बड़ा है।");
  $("updateStatus").className="status error";return;
 }
 if(updateMediaObjectUrl){URL.revokeObjectURL(updateMediaObjectUrl);updateMediaObjectUrl=""}
 updateMediaObjectUrl=URL.createObjectURL(file);
 showUpdateMediaPreview(updateMediaObjectUrl,isVideo?"VIDEO":"IMAGE",file.name);
 $("updateMediaMeta").textContent="नया "+(isVideo?"वीडियो":"फोटो")+" · "+formatBytes(file.size)+" · Save करने पर upload होगा";
 $("updateStatus").textContent="Preview तैयार है। Save करने पर नया media upload होगा और पुराना replace होगा।";
 $("updateStatus").className="status";
});
$("removeUpdateMediaButton").addEventListener("click",async()=>{
 if(!currentUpdateMediaId||!currentUpdateMediaHasSaved){$("updateStatus").textContent="पहले से सुरक्षित media नहीं है।";return}
 const button=$("removeUpdateMediaButton");button.disabled=true;
 try{
  await api("/api/trust/admin/updates/"+encodeURIComponent(currentUpdateMediaId)+"/media","DELETE");
  currentUpdateMediaHasSaved=false;
  $("updateMediaFile").value="";
  clearUpdateMediaPreview();
  $("updateStatus").textContent="मौजूदा फोटो / वीडियो हटा दिया गया।";
  $("updateStatus").className="status success";
  await loadPage("updates");
 }catch(error){$("updateStatus").textContent="Media नहीं हट पाया: "+error.message;$("updateStatus").className="status error"}
 finally{button.disabled=false}
});
$("updateForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const form=e.currentTarget,entries=new FormData(form),file=entries.get("media_file");
 const data=Object.fromEntries(entries.entries()),originalId=data.id;delete data.id;delete data.media_file;
 let savedId=originalId;
 $("saveUpdateButton").disabled=true;$("updateStatus").textContent="सूचना सुरक्षित की जा रही है…";$("updateStatus").className="status";
 try{
  const saved=await api(savedId?"/api/trust/admin/updates/"+encodeURIComponent(savedId):"/api/trust/admin/updates",savedId?"PUT":"POST",data);
  savedId=saved.id||savedId;
  if(savedId)form.elements.id.value=savedId;
  if(file&&file.size){
   $("updateStatus").textContent="सूचना सुरक्षित। फोटो / वीडियो upload हो रहा है…";
   await uploadUpdateMedia(savedId,file);
  }
  form.reset();form.elements.id.value="";currentUpdateMediaId="";clearUpdateMediaPreview();
  $("saveUpdateButton").textContent="सूचना सुरक्षित करें";$("updateStatus").textContent="सूचना और media सुरक्षित हो गए।";$("updateStatus").className="status success";
  await loadPage("updates");await dashboard();
 }catch(error){
  if(savedId)form.elements.id.value=savedId;
  $("updateStatus").textContent=savedId?"Text सुरक्षित हो गया; media upload पूरा नहीं हुआ। उसी सूचना को फिर Save करके upload दोहराएँ। कारण: "+error.message:"सुरक्षित नहीं हुआ: "+error.message;
  $("updateStatus").className="status error";
 }finally{$("saveUpdateButton").disabled=false}
});
$("trusteeForm").elements.profile_type.addEventListener("change",syncProfileCategory);syncProfileCategory();
$("resetTrusteeButton").addEventListener("click",()=>{const f=$("trusteeForm");f.reset();f.elements.id.value="";f.elements.sort_order.value="100";f.elements.profile_type.value="TRUSTEE";syncProfileCategory();$("saveTrusteeButton").textContent="प्रोफ़ाइल Draft में सुरक्षित करें • Save draft";$("trusteeStatus").textContent="";$("trusteeStatus").className="status";updateTrusteePreview("");updateTrusteeBackgroundPreview("");f.elements.background_file.value=""});
$("chooseTrusteeBackgroundButton").addEventListener("click",()=>{const form=$("trusteeForm");if(!form.elements.id.value){$("trusteeStatus").textContent="पहले Trustee profile को Save करें, फिर card background upload करें।";$("trusteeStatus").className="status error";return}form.elements.background_file.click()});
$("trusteeBackgroundFile").addEventListener("change",async e=>{
 const form=$("trusteeForm"),file=e.target.files?.[0],trusteeId=String(form.elements.id.value||"").trim();if(!file)return;
 if(!trusteeId){e.target.value="";$("trusteeStatus").textContent="पहले Trustee profile को Save करें।";$("trusteeStatus").className="status error";return}
 if(file.size>2*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){e.target.value="";$("trusteeStatus").textContent=file.size>2*1024*1024?"Background image 2 MB से बड़ी है।":"केवल JPG, PNG या WebP चुनें।";$("trusteeStatus").className="status error";return}
 if(trusteeBackgroundPreviewObjectUrl){URL.revokeObjectURL(trusteeBackgroundPreviewObjectUrl);trusteeBackgroundPreviewObjectUrl="";}
 trusteeBackgroundPreviewObjectUrl=URL.createObjectURL(file);const preview=$("trusteeBackgroundPreview");preview.src=trusteeBackgroundPreviewObjectUrl;preview.classList.remove("hidden");
 const button=$("chooseTrusteeBackgroundButton");button.disabled=true;$("trusteeStatus").textContent="Background image optimize और upload हो रही है…";$("trusteeStatus").className="status";
 try{
  const optimized=await compressTrusteePhoto(file);const result=await uploadTrusteeBackground(trusteeId,optimized);e.target.value="";
  updateTrusteeBackgroundPreview(result.background_url+"?v="+Date.now());
  $("trusteeStatus").textContent="Background सुरक्षित। Public card पर दिखाने के लिए Approve करके Publish करें।";$("trusteeStatus").className="status success";
  await loadPage("trustees");await loadPage("audit");
 }catch(error){$("trusteeStatus").textContent="Background सुरक्षित नहीं हुआ: "+error.message;$("trusteeStatus").className="status error"}
 finally{button.disabled=false}
});
$("trusteePhotoFile").addEventListener("change",e=>{const file=e.target.files?.[0];if(!file){updateTrusteePreview("");return}if(file.size>2*1024*1024){e.target.value="";$("trusteeStatus").textContent="फोटो 2 MB से बड़ी है।";$("trusteeStatus").className="status error";return}if(!["image/jpeg","image/png","image/webp"].includes(file.type)){e.target.value="";$("trusteeStatus").textContent="केवल JPG, PNG या WebP चुनें।";$("trusteeStatus").className="status error";return}if(trusteePreviewObjectUrl)URL.revokeObjectURL(trusteePreviewObjectUrl);trusteePreviewObjectUrl=URL.createObjectURL(file);const img=$("trusteePhotoPreview");img.src=trusteePreviewObjectUrl;img.classList.remove("hidden")});
$("trusteeForm").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,fd=new FormData(f),id=fd.get("id"),photo=fd.get("photo_file"),data=Object.fromEntries(fd.entries());delete data.id;delete data.photo_file;delete data.background_file;data.sort_order=Number(data.sort_order||100);if(data.profile_type==="SEVA_TEAM"){data.role_hi=String(data.role_hi||"").trim()||"सेवा परिवार सदस्य";data.role_en=String(data.role_en||"").trim()||"Seva Parivar Member";}
 $("saveTrusteeButton").disabled=true;$("trusteeStatus").textContent="Draft सुरक्षित किया जा रहा है…";$("trusteeStatus").className="status";
 try{const optimized=photo&&photo.size?await compressTrusteePhoto(photo):null;const saved=await api(id?"/api/trust/admin/trustees/"+encodeURIComponent(id):"/api/trust/admin/trustees",id?"PUT":"POST",data);const trusteeId=saved.id||id;if(optimized){$("trusteeStatus").textContent="फोटो optimize और upload हो रही है…";await uploadTrusteePhoto(trusteeId,optimized)}f.reset();f.elements.id.value="";f.elements.sort_order.value="100";f.elements.profile_type.value="TRUSTEE";$("saveTrusteeButton").textContent="प्रोफ़ाइल Draft में सुरक्षित करें • Save draft";$("trusteeStatus").textContent=optimized?"प्रोफ़ाइल और फोटो सुरक्षित। Approve करके Publish करें।":"प्रोफ़ाइल Draft में सुरक्षित।";$("trusteeStatus").className="status success";updateTrusteePreview("");await loadPage("trustees");await loadPage("audit")}
 catch(err){$("trusteeStatus").textContent="सुरक्षित नहीं हुआ: "+err.message;$("trusteeStatus").className="status error"}finally{$("saveTrusteeButton").disabled=false}
});
if(token){appView();refresh().then(()=>{const page=requestedPage();if(page!=="dashboard")showPage(page)})}else loginView();
})();