import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const base="https://gss-website-staging.sgangaseva.workers.dev";
const routes=["/","/kashi-seva-assistance.html","/seva-vistar.html","/sangat-seva.html","/sangat-seva.html?type=rojgar","/sangat-seva.html?type=rojgar-need","/sangat-seva.html?type=rojgar-offer","/sangat-seva.html?skill=share","/sahyog-kendra.html","/seva-abhilekh.html","/sahyog.html","/trust-admin.html"];

const viewports=[{name:"mobile",width:390,height:844,deviceScaleFactor:2},{name:"desktop",width:1440,height:960,deviceScaleFactor:1}];
const browser=await chromium.launch({headless:true});const failures=[];

// The site intentionally uses smooth scrolling. Disable it only while these
// geometry-based QA checks position elements, then restore the original CSS.
async function scrollElementInstantly(page,selector,block){
 await page.locator(selector).evaluate(async(element,align)=>{
  const root=document.documentElement;
  const previous=root.style.getPropertyValue("scroll-behavior");
  const priority=root.style.getPropertyPriority("scroll-behavior");
  root.style.setProperty("scroll-behavior","auto","important");
  try{
   element.scrollIntoView({block:align,behavior:"auto"});
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   // Re-run the overlap calculation after the viewport has reached its final position.
   window.dispatchEvent(new Event("scroll"));
   await new Promise(resolve=>requestAnimationFrame(resolve));
  }finally{
   if(previous)root.style.setProperty("scroll-behavior",previous,priority);
   else root.style.removeProperty("scroll-behavior");
  }
 },block);
}
async function testMockedTrustForm(page, type, fields, reference) {
 const endpoint=base+"/api/trust/"+type;
 let received=null;
 await page.route(endpoint,async route=>{
  if(route.request().method()!=="POST") return route.continue();
  received=JSON.parse(route.request().postData()||"{}");
  await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify({success:true,id:reference,status:"NEW",message:"Staging UI test response"})});
 });
 const form=page.locator('form[data-trust-form="'+type+'"]');
 assert.equal(await form.count(),1,type+" form must exist exactly once");
 for(const [name,value] of Object.entries(fields)){
  const field=form.locator('[name="'+name+'"]');
  const tag=await field.evaluate(el=>el.tagName.toLowerCase());
  if(tag==="select") await field.selectOption(value); else await field.fill(value);
 }
 await form.locator('[name="consent"]').check();
 await form.locator('button[type="submit"]').click();
 await page.waitForFunction(({selector,id})=>{
  const status=document.querySelector(selector+" [data-trust-status]");
  return status?.classList.contains("success")&&status.textContent.includes(id);
 },{selector:'form[data-trust-form="'+type+'"]',id:reference},{timeout:10000});
 assert.equal(received?.consent,true,type+" submission must carry explicit consent");
 assert.equal(received?.full_name,fields.full_name,type+" submission must preserve the full name");
 assert.equal(received?.mobile,fields.mobile,type+" submission must preserve the supplied mobile");
 assert.equal(await form.locator('button[type="submit"]').isEnabled(),true,type+" submit button must re-enable after success");
 assert.ok((await form.locator("[data-trust-status]").innerText()).includes(reference),type+" success status must show its reference");
 await page.unroute(endpoint);
}
try{for(const v of viewports){const ctx=await browser.newContext({viewport:{width:v.width,height:v.height},deviceScaleFactor:v.deviceScaleFactor,reducedMotion:"no-preference"});await mkdir("qa-screenshots/"+v.name,{recursive:true});
for(const route of routes){const page=await ctx.newPage();const errors=[];const bad=[];const videoRequests=[];page.on("request",r=>{if(/\/assets\/video\/GSS_Hero_Web_1600x900\.(webm|mp4)(?:[?#]|$)/i.test(r.url()))videoRequests.push(r.url())});page.on("pageerror",e=>errors.push(e.message));page.on("response",r=>{if(new URL(r.url()).origin===new URL(base).origin&&r.status()>=400)bad.push(r.status()+" "+r.url())});
try{if(route==="/kashi-seva-assistance.html")await page.addInitScript(()=>localStorage.setItem("gss-language","hi"));const response=await page.goto(base+route,{waitUntil:"domcontentloaded",timeout:45000});assert.equal(response&&response.status(),200,"HTTP failure");await page.waitForTimeout(500);if(route==="/"||route==="/index.html")assert.equal(videoRequests.length,0,"Homepage must not download the intro video before a visitor presses Play");
if(route.startsWith("/trustees/")){
 await page.waitForFunction(()=>document.querySelector("#profile")&&!document.querySelector("#profile").classList.contains("hide"),null,{timeout:12000});
 assert.equal(await page.locator("#profileHistory,#historyTitle,.history-list,.history-entry").count(),0,"Standalone public Trustee profile must not render edit history.");
 const standaloneText=await page.locator("#profile").innerText();
 assert.doesNotMatch(standaloneText,/Edit history|Profile edit history|Profile published|Before:|After:|परिवर्तन इतिहास|पहले:|अब:|अंतिम बदलाव|Last updated:|प्रकाशित:/i,"Standalone public Trustee profile must not expose audit events or internal update dates.");
 const profileRecord=await page.evaluate(async slug=>{const r=await fetch("/api/trust/trustees",{cache:"no-store"});const d=await r.json();return (d.items||[]).find(x=>x.slug===slug)},route.split("/").filter(Boolean).pop());
 const publishedBio=await page.evaluate(item=>document.documentElement.lang==="en"?(item?.bio_en||item?.bio_hi||""):(item?.bio_hi||item?.bio_en||""),profileRecord);
 assert.equal(await page.locator("#bioPanel").isVisible(),!!publishedBio,"Standalone profile must show one intro card only when an approved bio exists.");
 if(publishedBio)assert.equal(await page.locator("#bioText").innerText(),publishedBio,"Standalone profile must show the published intro in the selected language without duplicate filler.");
}
if(route==="/kashi-seva-assistance.html"){
 assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"),"https://gangasevasangat.com/kashi-seva-assistance.html","Kashi assistance canonical URL must be exact.");
 assert.equal((await page.locator('meta[name="robots"]').getAttribute("content")||"").toLowerCase(),"index,follow","Kashi assistance page must remain indexable.");
 assert.match(await page.title(),/Kashi Seva Assistance/,"SEO title must identify Kashi Seva Assistance.");
 assert.equal(await page.locator("h1").count(),1,"Kashi assistance page must have exactly one H1.");
 assert.equal(await page.locator("h1").innerText(),"Kashi Seva Assistance — काशी यात्रा एवं तीर्थयात्री सहायता","Initial Hindi H1 must render correctly.");
 assert.equal(await page.locator(".ksa-card").count(),6,"All six Assistance request categories must be displayed.");
 const hindiCategories=await page.locator(".ksa-card h3").allInnerTexts();
 assert.deepEqual(hindiCategories,["काशी दर्शन सहायता","पूजा एवं आध्यात्मिक सेवा","पितृ सेवा संबंधी मार्गदर्शन","ठहरने की जानकारी","भोजन एवं प्रसाद","स्थानीय सहायता"],"All six request categories must render in Hindi.");
 const appLink="https://assist.gangasevasangat.com/";
 const primaryCta=page.locator(".ksa-hero .ksa-btn-primary");
 assert.equal(await primaryCta.getAttribute("href"),appLink,"Primary CTA must open the official Assistance app.");
 assert.equal(await primaryCta.getAttribute("target"),"_blank","Assistance app CTA must open in a new tab.");
 assert.match(await primaryCta.getAttribute("rel")||"",/noopener/,"External CTA must use noopener.");
 assert.ok(await page.locator('a[href="'+appLink+'"]').count()>=3,"The header, hero and contact/footer should expose app navigation.");
 const hindiDisclaimer=await page.locator(".ksa-note").innerText();
 assert.ok(hindiDisclaimer.includes("अपने-आप बुकिंग की पुष्टि नहीं"),"Hindi disclaimer must state a request is not a confirmed booking.");
 assert.ok(hindiDisclaimer.includes("विशेष प्रवेश अथवा दर्शन की गारंटी नहीं"),"Hindi disclaimer must not promise special temple access or darshan.");
 const contact=await page.locator(".ksa-contact").innerText();
 assert.match(contact,/Dashashwamedh|दशाश्वमेध/i,"Current primary seva location must be shown in the contact section.");
 assert.ok(contact.includes("+91 85287 22524"),"Official Trust contact number must be visible.");
 const gridLayout=await page.locator(".ksa-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(" ").length);
 assert.equal(gridLayout,v.width<=620?1:3,"Kashi category grid must use one mobile column and three desktop columns.");

 const languageToggle=page.locator("#ksaLanguageToggle");
 assert.equal(await languageToggle.innerText(),"English","Hindi mode must offer the English language toggle.");
 await languageToggle.click();
 await page.waitForFunction(()=>document.documentElement.lang==="en"&&document.querySelector("h1")?.textContent==="Kashi Seva Assistance for Pilgrims & Visitors",null,{timeout:5000});
 assert.equal(await page.title(),"Kashi Seva Assistance | Varanasi Visitor Help","Document title must change with the language selection.");
 assert.equal(await languageToggle.innerText(),"हिन्दी","English mode must offer the Hindi language toggle.");
 assert.deepEqual(await page.locator(".ksa-card h3").allInnerTexts(),["Kashi Darshan Assistance","Puja and Spiritual Seva","Pitra Seva Guidance","Stay Information","Food and Prasad","Local Assistance"],"All six request categories must render in English.");
 const englishDisclaimer=await page.locator(".ksa-note").innerText();
 assert.ok(englishDisclaimer.includes("does not confirm a booking"),"English disclaimer must state that an app request is not a booking confirmation.");
 assert.ok(englishDisclaimer.includes("No special access or darshan is guaranteed"),"English disclaimer must not promise special temple access or darshan.");
 await languageToggle.click();
 await page.waitForFunction(()=>document.documentElement.lang==="hi"&&document.querySelector("h1")?.textContent==="Kashi Seva Assistance — काशी यात्रा एवं तीर्थयात्री सहायता",null,{timeout:5000});
 assert.equal(await languageToggle.innerText(),"English","Returning to Hindi must restore the English language control.");
 assert.equal(await page.locator(".ksa-card h3").first().innerText(),"काशी दर्शन सहायता","Returning to Hindi must restore category copy.");
 console.log("PASS "+v.name+" Kashi assistance SEO, six categories, language toggle, CTA, disclosure and responsive grid.");
}
if(route==="/"){
 await page.route("**/api/trust/assistant/chat",async route=>{
  if(route.request().method()!=="POST")return route.continue();
  const payload=JSON.parse(route.request().postData()||"{}");
  assert.equal(typeof payload.message,"string","AI assistant must send a visitor question");
  assert.ok(["hi","en"].includes(payload.language),"AI assistant must send selected language");
  await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({
   success:true,
   answer:payload.language==="en"?"Mocked answer from published Trust information.":"प्रकाशित ट्रस्ट जानकारी पर आधारित परीक्षण उत्तर।",
   remaining_requests:24
  })});
 });
 assert.equal(await page.locator("#acard").count(),1,"Seva Assistant panel must exist once");
 assert.equal(await page.locator("#gssAiForm").count(),1,"Seva Assistant must expose a chat form");
 const aiToggle=page.locator("[data-ai-toggle]");
 await aiToggle.click();
 assert.equal(await page.locator("#acard").evaluate(node=>node.classList.contains("open")),true,"Seva Assistant must open");
 await page.locator("#gssAiInput").fill("ट्रस्ट की सेवाएँ क्या हैं?");
 await page.locator("#gssAiSend").click();
 await page.waitForFunction(()=>document.querySelector("#gssAiMessages")?.innerText.includes("प्रकाशित ट्रस्ट जानकारी पर आधारित परीक्षण उत्तर।"),null,{timeout:5000});
 assert.equal(await page.locator("#gssAiMessages .gss-ai-message.user").count(),1,"Visitor message must be rendered");
 assert.equal(await page.locator("#gssAiMessages .gss-ai-message.assistant").count(),2,"Welcome and mocked reply must be rendered");
 assert.equal(await aiToggle.getAttribute("aria-expanded"),"true");
 await page.locator("[data-ai-close]").click();
 assert.equal(await page.locator("#acard").evaluate(node=>node.classList.contains("open")),false,"Close control must close the Assistant");
 await page.unroute("**/api/trust/assistant/chat");
 await page.evaluate(()=>document.querySelector("[data-gss-lang='en']")?.click());
 assert.equal(await page.locator("#gssAiTitle").innerText(),"Seva Assistant • Kashi","Assistant title must follow English language selection");
 assert.match(await page.locator("#gssAiInput").getAttribute("placeholder"),/Ask about Trust services/);
 await page.evaluate(()=>document.querySelector("[data-gss-lang='hi']")?.click());
 assert.equal(await page.locator("#gssAiTitle").innerText(),"सेवा सहायक • काशी","Assistant title must restore Hindi");
 await page.waitForTimeout(100);
}
if(route==="/"){
 await page.evaluate(async()=>{
  await Promise.all([
   document.fonts.load('700 15px "Noto Sans Devanagari"',"गंगा सेवा संगत ट्रस्ट"),
   document.fonts.load('700 16px "Noto Sans Devanagari"',"गंगा सेवा संगत ट्रस्ट")
  ]);
  await document.fonts.ready;
 });
 const brandFonts=await page.evaluate(()=>{
  const header=document.querySelector(".brand-txt b"),footer=document.querySelector("footer .footer-identity-copy > b");
  return {
   headerText:header?.textContent?.trim()||"",
   headerFamily:header?getComputedStyle(header).fontFamily:"",
   footerText:footer?.textContent?.trim()||"",
   footerFamily:footer?getComputedStyle(footer).fontFamily:"",
   headerHindiFontLoaded:document.fonts.check('700 15px "Noto Sans Devanagari"',"गंगा सेवा संगत ट्रस्ट"),
   footerHindiFontLoaded:document.fonts.check('700 16px "Noto Sans Devanagari"',"गंगा सेवा संगत ट्रस्ट")
  };
 });
 assert.equal(brandFonts.headerText,"गंगा सेवा संगत ट्रस्ट","Hindi header Trust name must render as Hindi");
 assert.match(brandFonts.headerFamily,/Noto Sans Devanagari/,"Hindi header must have a Devanagari-capable font fallback");
 assert.equal(brandFonts.headerHindiFontLoaded,true,"Noto Sans Devanagari must load for the header");
 assert.equal(brandFonts.footerText,"गंगा सेवा संगत ट्रस्ट","Hindi footer Trust name must render as Hindi");
 assert.match(brandFonts.footerFamily,/Noto Sans Devanagari/,"Hindi footer must have a Devanagari-capable font fallback");
 assert.equal(brandFonts.footerHindiFontLoaded,true,"Noto Sans Devanagari must load for the footer");
 await page.waitForFunction(()=>document.querySelector('#trustees [data-gss-carousel="trustees"]')?.dataset.directoryLoaded==="true",null,{timeout:15000});
 const trusteePresentation=await page.evaluate(()=>({
  cards:[...document.querySelectorAll("#trustees .gss-slide>.trustee")].map(card=>{
   const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2,bottom:r.bottom}};
   const portrait=card.querySelector(".av"),name=card.querySelector(".trustee-name"),role=card.querySelector(".trustee-role"),button=card.querySelector(".trustee-open"),identity=card.querySelector(".trustee-identity-glass");
   const positions=[portrait,name,role,button].map(rect);
   return {
    id:card.dataset.trusteeId,
    classes:[...card.classList],
    background:getComputedStyle(card).backgroundImage,
    backgroundLayer:getComputedStyle(card,"::after").backgroundImage,
    backgroundAnimation:getComputedStyle(card,"::after").animationName,
    backgroundPosition:getComputedStyle(card,"::after").backgroundPosition,
    identityGlass:identity?getComputedStyle(identity).backgroundColor:"",
    identityBlur:identity?getComputedStyle(identity).backdropFilter:"",
    nameGlass:name?getComputedStyle(name).backgroundColor:"",
    roleGlass:role?getComputedStyle(role).backgroundColor:"",
    workGlass:card.querySelector(".trustee-card-meta")?getComputedStyle(card.querySelector(".trustee-card-meta")).backgroundColor:"",
    workBlur:card.querySelector(".trustee-card-meta")?getComputedStyle(card.querySelector(".trustee-card-meta")).backdropFilter:"",
    workHidden:!card.querySelector(".trustee-card-meta")||card.querySelector(".trustee-card-meta").hidden,
    workWidth:card.querySelector(".trustee-card-meta")?card.querySelector(".trustee-card-meta").getBoundingClientRect().width:0,
    cardWidth:card.getBoundingClientRect().width,
    cardHeight:card.getBoundingClientRect().height,
    portraitSrc:portrait?.querySelector("img")?.getAttribute("src")||"",
    identityWraps:!!identity&&identity.contains(name)&&identity.contains(role),
    veil:getComputedStyle(card,"::before").backgroundImage,
    display:getComputedStyle(card).display,
    layout:getComputedStyle(card).flexDirection,
    roleDisplay:getComputedStyle(role).display,
    buttonDisplay:getComputedStyle(button).display,
    alignmentDelta:Math.max(...positions.map(x=>x.cx))-Math.min(...positions.map(x=>x.cx)),
    flowOrder:positions[0].cy<positions[1].cy&&positions[1].cy<positions[2].cy&&positions[2].cy<positions[3].cy,
    visible:positions.every(x=>x.width>0&&x.height>0)
   };
  }),
  admin:[...document.querySelectorAll("#trustees .parivar-actions a.btn")].map(a=>a.textContent.trim()),
  docs:[...document.querySelectorAll("#trustees .trust-documents a.btn")].map(a=>({text:a.textContent.trim(),href:a.getAttribute("href")}))
 }));
 const directoryResponse=await page.request.get(base+"/api/trust/trustees");assert.equal(directoryResponse.status(),200);
 const directoryData=await directoryResponse.json();const expectedTrustees=(directoryData.items||[]).filter(x=>x.profile_type==="TRUSTEE");
 assert.ok(expectedTrustees.length>0,"At least one published Trustee profile must be available.");
 assert.ok(expectedTrustees.every(row=>row.id&&row.slug&&(row.full_name_hi||row.full_name_en)&&(row.role_hi||row.role_en)),
  "Each published Trustee API row must contain an ID, canonical slug, name and role.");
 assert.equal(trusteePresentation.cards.length,expectedTrustees.length,"Every published D1 Trustee must appear once in the homepage carousel.");
 assert.deepEqual(trusteePresentation.cards.map(x=>x.id),expectedTrustees.map(x=>String(x.id)),"Homepage Trustee cards must match every published API record in the exact API display order.");
 assert.ok(trusteePresentation.cards.every(x=>x.classes.includes("trustee-dynamic")&&x.backgroundLayer.includes("url(")&&x.backgroundAnimation==="gssTrusteeBackgroundZoomOut"),"Every Trustee card must have a service-themed image background with slow zoom.");
 const expectedWorkCount=expectedTrustees.filter(item=>String(item.bio_hi||"").trim()||String(item.bio_en||"").trim()).length;
 const cardWorkCount=await page.locator("#trustees .trustee-dynamic .trustee-card-meta:not([hidden])").count();
 assert.equal(cardWorkCount,expectedWorkCount,"Only Trustee profiles with an approved bio should show a work summary; empty profiles must not show filler copy.");
 assert.equal(await page.locator("#trustees .trustee-dynamic .trustee-card-meta").evaluateAll(es=>es.filter(el=>el.hidden).length),expectedTrustees.length-expectedWorkCount,"Trustee cards without approved introduction must hide the empty work slot.");
 assert.doesNotMatch(await page.locator("#trustees .gss-track").innerText(),/Service introduction has not been added yet|सेवा कार्य का परिचय शीघ्र जोड़ा जाएगा/i,"Public Trustee cards must not show placeholder profile copy.");
 const sevaTeamIds=(directoryData.items||[]).filter(x=>x.profile_type==="SEVA_TEAM").map(x=>String(x.id));
 assert.ok(trusteePresentation.cards.every(x=>!sevaTeamIds.includes(String(x.id))),"Seva Team entries must remain in the lower Seva Parivaar ticker, not the Trustee carousel.");
 assert.ok(trusteePresentation.cards.every(x=>x.display==="flex"&&x.layout==="column"&&x.roleDisplay!=="none"&&x.buttonDisplay!=="none"&&x.visible&&x.alignmentDelta<3&&x.flowOrder),"Trustee items must be centered and vertically stacked: "+JSON.stringify(trusteePresentation.cards));
 assert.ok(trusteePresentation.cards.every(card=>card.backgroundLayer.includes("url(")),"Every role-based Trustee background must include a GSS service image.");
 assert.ok(trusteePresentation.cards.every(card=>card.veil.includes("0.04")&&card.veil.includes("0.15")&&card.veil.includes("0.24")),"Trustee work photos must remain visible through translucent overlays.");
 assert.ok(trusteePresentation.cards.every(card=>card.identityWraps&&card.identityGlass.includes("0, 0, 0, 0")&&card.identityBlur==="none"&&card.nameGlass.includes("0.28")&&card.roleGlass.includes("0.34")&&card.workGlass.includes("0.22")&&card.workBlur.includes("blur(5px)")&&(card.workHidden||(card.workWidth>0&&card.workWidth<=card.cardWidth*.90))),"Glass must hug only Trustee name, role and bio words; hidden empty bios are allowed. Measurements: "+JSON.stringify(trusteePresentation.cards));
 assert.ok(trusteePresentation.cards.every(card=>card.backgroundPosition.startsWith("0%")),"Trustee background crop must keep the unwanted right-edge poster outside the visible crop.");
 const totalTrustees=expectedTrustees.length;
 const firstCounter="01 / "+String(totalTrustees).padStart(2,"0");
 assert.equal(await page.locator("#trustees .gss-count").innerText(),firstCounter,"Trustee carousel counter must reflect the full published directory.");
 const trusteeDots=page.locator("#trustees .gss-dots button");
 const cardsPerView=page.viewportSize().width<=600?1:2;
 const expectedDotCount=Math.max(1,totalTrustees-cardsPerView+1);
 assert.equal(await trusteeDots.count(),expectedDotCount,"Arrow-free Trustee carousel must expose pagination for every available published card position.");
 if(expectedDotCount>1){
  await trusteeDots.nth(1).click();
  const secondCounter="02 / "+String(totalTrustees).padStart(2,"0");
  await page.waitForFunction(expected=>document.querySelector("#trustees .gss-count")?.textContent.trim()===expected,secondCounter,{timeout:5000});
  await trusteeDots.nth(0).click();
  await page.waitForFunction(expected=>document.querySelector("#trustees .gss-count")?.textContent.trim()===expected,firstCounter,{timeout:5000});
 }
 assert.ok(trusteePresentation.cards.every(card=>card.cardHeight>=230&&card.cardHeight<=320),"Trustee cards must preserve the screenshot's tall mobile/desktop composition: "+JSON.stringify(trusteePresentation.cards.map(card=>({id:card.id,height:card.cardHeight}))));
 for(const trustee of expectedTrustees){
  assert.ok(trustee.photo_url,"Every published Trustee must have a portrait URL: "+trustee.id);
  const portraitUrl=new URL(trustee.photo_url,base+"/").href;
  const portraitResponse=await page.request.get(portraitUrl);
  assert.equal(portraitResponse.status(),200,"Published Trustee portrait must load for "+trustee.id+": "+portraitUrl);
  assert.match(portraitResponse.headers()["content-type"]||"",/^image\//i,"Published Trustee portrait must return an image MIME type: "+trustee.id);
  if(trustee.background_url){
   const backgroundResponse=await page.request.get(new URL(trustee.background_url,base+"/").href);
   assert.equal(backgroundResponse.status(),200,"Custom Trustee background must load for "+trustee.id);
   assert.match(backgroundResponse.headers()["content-type"]||"",/^image\//i,"Custom Trustee background must return an image MIME type: "+trustee.id);
  }
 }
 for(const imagePath of ["/assets/img/gallery/community-01.jpg","/assets/img/gallery/annadan-04.jpg","/assets/img/gallery/annadan-02.jpg","/assets/img/gallery/jal-01.jpg"]){const photoResponse=await page.request.get(base+imagePath);assert.equal(photoResponse.status(),200,"Trustee service photo must load: "+imagePath);}
 const presidentButton=page.locator("#trustees .trustee-open[data-profile='gajanand-pandey-gaurav']");
 await presidentButton.click();
 await page.waitForFunction(()=>document.querySelector("#trusteeDialog")?.dataset.loaded==="true",{timeout:12000});
 const publicDirectory=await page.evaluate(async()=>{const r=await fetch("/api/trust/trustees",{cache:"no-store"});return r.json()});
 const president=(publicDirectory.items||[]).find(item=>item.slug==="gajanand-pandey-gaurav");
 assert.ok(president,"The published President profile must exist in the D1-backed public directory.");
 const profileView=await page.evaluate(()=>({
  name:document.querySelector("#trusteeDialogTitle")?.textContent||"",
  alternateName:document.querySelector("#trusteeDialogNameHi")?.textContent||"",
  role:document.querySelector("#trusteeDialogRole")?.textContent||"",
  bio:document.querySelector("#trusteeDialogBio")?.textContent||"",
  hasPhoto:document.querySelector("#trusteeDialogPhoto")?.hidden===false,
  placeholderHidden:document.querySelector("#trusteeDialogPlaceholder")?.hidden===true,
  privateNodes:document.querySelectorAll("#trusteeDialogHistory,#trusteeDialogMeta,.trustee-history-entry,.trustee-history-list").length,
  text:document.querySelector("#trusteeDialog")?.innerText||"",
  isEnglish:document.documentElement.lang==="en"
 }));
 assert.equal(profileView.name,profileView.isEnglish?(president.full_name_en||president.full_name_hi):(president.full_name_hi||president.full_name_en),"View Profile primary name must follow the selected Hindi/English language.");
 assert.equal(profileView.alternateName,profileView.isEnglish?(president.full_name_hi||president.full_name_en):(president.full_name_en||president.full_name_hi),"View Profile secondary name must show the alternate language.");
 assert.equal(profileView.role,profileView.isEnglish?(president.role_en||president.role_hi):(president.role_hi||president.role_en),"View Profile role must follow the selected language.");
 assert.equal(profileView.bio,profileView.isEnglish?(president.bio_en||president.bio_hi||"A detailed introduction will be added after Trust approval."):(president.bio_hi||president.bio_en||"ट्रस्ट की स्वीकृति के बाद विस्तृत परिचय जोड़ा जाएगा।"),"View Profile must show only the selected-language approved introduction.");
 assert.equal(profileView.hasPhoto,Boolean(president.photo_url),"View Profile must use the published profile portrait.");
 assert.equal(profileView.placeholderHidden,Boolean(president.photo_url),"One profile portrait must not be followed by a duplicate placeholder avatar.");
 assert.equal(profileView.privateNodes,0,"Public Trustee profile must not render audit history or update metadata.");
 assert.doesNotMatch(profileView.text,/Edit history|Profile published|Before:|After:|परिवर्तन इतिहास|पहले:|अब:|अंतिम बदलाव|प्रकाशित:/i,"Public Trustee profile must not disclose internal history or change timestamps.");
 await page.locator("#trusteeDialog [data-dialog-close]").click();

 assert.deepEqual(trusteePresentation.admin,["नाम जोड़ें / अपडेट करें","नामों का ऑडिट देखें"],"Seva Parivaar Admin links must keep their own Hindi labels, not duplicate PDF labels.");
 assert.deepEqual(trusteePresentation.docs.map(x=>x.href),["/pdf/trust-deed.pdf","/pdf/registration.pdf"],"Only the two real Trust document links must remain in the document row.");
 await page.evaluate(()=>{
  document.querySelector("#mnav [data-gss-lang='en']")?.click();
 });
 const trusteeIdsBeforeLanguage=trusteePresentation.cards.map(card=>card.id);
 const trusteeEnglish=await page.locator("#trustees .trustee-dynamic").evaluateAll(cards=>cards.map(card=>({id:card.dataset.trusteeId,name:card.querySelector(".trustee-name")?.textContent||"",role:card.querySelector(".trustee-role")?.textContent||""})));
 assert.deepEqual(trusteeEnglish.map(card=>card.id),trusteeIdsBeforeLanguage,"English language switch must preserve Trustee identities and order.");
 assert.deepEqual(trusteeEnglish.map(card=>card.name),expectedTrustees.map(item=>item.full_name_en||item.full_name_hi||""),"English Trustee names must match corresponding D1 records.");
 assert.deepEqual(trusteeEnglish.map(card=>card.role),expectedTrustees.map(item=>item.role_en||item.role_hi||""),"English Trustee roles must match corresponding D1 records.");
 const adminEnglish=await page.locator("#trustees .parivar-actions a.btn").allInnerTexts();
 const docsEnglish=await page.locator("#trustees .trust-documents a.btn").allInnerTexts();
 assert.deepEqual(adminEnglish,["Add / Update Names","Review Name Audit"],"Seva Parivaar Admin links must translate independently in English: "+JSON.stringify(adminEnglish));
 assert.deepEqual(docsEnglish,["Public Redacted Trust Deed (PDF)","Registration Certificate (PDF)"],"Trust document labels must translate independently in English.");
 await page.evaluate(()=>{
  document.querySelector("#mnav [data-gss-lang='hi']")?.click();
 });
 const trusteeHindi=await page.locator("#trustees .trustee-dynamic").evaluateAll(cards=>cards.map(card=>({id:card.dataset.trusteeId,name:card.querySelector(".trustee-name")?.textContent||"",role:card.querySelector(".trustee-role")?.textContent||""})));
 assert.deepEqual(trusteeHindi.map(card=>card.id),trusteeIdsBeforeLanguage,"Returning to Hindi must preserve Trustee identities and order.");
 assert.deepEqual(trusteeHindi.map(card=>card.name),expectedTrustees.map(item=>item.full_name_hi||item.full_name_en||""),"Hindi Trustee names must match corresponding D1 records.");
 assert.deepEqual(trusteeHindi.map(card=>card.role),expectedTrustees.map(item=>item.role_hi||item.role_en||""),"Hindi Trustee roles must match corresponding D1 records.");

}

const s=await page.evaluate(()=>({title:document.title,h1:document.querySelectorAll("h1").length,w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth,b:document.body.getBoundingClientRect().width}));assert.ok(s.title);assert.equal(s.h1,1);assert.ok(s.w<=s.v+2,"Horizontal overflow "+s.w+"/"+s.v);assert.ok(Math.abs(s.b-s.v)<=2,"Body width mismatch");
if(route!=="/"&&route!=="/kashi-seva-assistance.html"&&!route.startsWith("/trust-admin.html")&&!route.startsWith("/trustee-profile.html")&&!route.startsWith("/trustees/")){
 const footerText=await page.locator("footer").innerText();
 assert.match(footerText,/Dashashwamedh|दशाश्वमेध/i,"Current public footer must show Dashashwamedh Ghat");
 assert.doesNotMatch(footerText,/Meer Ghat|मीर घाट/i,"Old Meer Ghat must not remain as the current footer location");
}
if(route==="/sahyog.html"){
 assert.equal(new URL(page.url()).pathname,"/sahyog-kendra.html","The legacy Sahyog URL must redirect to the current Sahyog Kendra page");
}
if(route.startsWith("/trustees/")){
 const slug=new URL(page.url()).pathname.split("/").filter(Boolean).pop();
 await page.waitForSelector("#profile:not(.hide)",{timeout:10000});
 await page.waitForFunction(()=>{const img=document.querySelector("#photo");return !img||!img.getAttribute("src")||img.classList.contains("hide")||(img.complete&&img.naturalWidth>0)},null,{timeout:10000});
 const profileDirectoryResponse=await page.request.get(base+"/api/trust/trustees");
 assert.equal(profileDirectoryResponse.status(),200,"Published profile directory must be available on standalone profile pages.");
 const profileDirectory=(await profileDirectoryResponse.json()).items||[];
 const profileRecord=profileDirectory.find(item=>item.slug===slug);
 assert.ok(profileRecord&&["TRUSTEE","SEVA_TEAM"].includes(profileRecord.profile_type),"Standalone profile route must resolve to a currently published API record: "+slug);
 const expectedName=profileRecord.full_name_en||profileRecord.full_name_hi||"";
 assert.ok(expectedName,"Published profile must have a display name: "+slug);
 assert.equal((await page.locator("#nameEn").innerText()).trim(),expectedName,"Profile name must match the published Trust API record");
 assert.ok((await page.locator("#role").innerText()).trim(),"Published profile role must be visible");
 const profileImages=await page.evaluate(()=>[...document.querySelectorAll("img")].map(img=>({src:img.getAttribute("src"),current:img.currentSrc,loaded:img.complete&&img.naturalWidth>0})));
 assert.ok(profileImages.some(image=>image.loaded&&new URL(image.src,base+route).pathname==="/assets/img/logo.jpg"),"Trust profile page must load the Trust logo");
 const portraitState=await page.locator("#photo").evaluate(img=>({hasSource:!!img.getAttribute("src"),visible:!img.classList.contains("hide"),loaded:img.complete&&img.naturalWidth>0,placeholderVisible:!document.querySelector("#placeholder")?.classList.contains("hide")}));
 if(portraitState.visible)assert.ok(portraitState.loaded,"A supplied profile portrait must load");
 else assert.ok(portraitState.placeholderVisible,"When no valid profile portrait is available, show the portrait placeholder");
 assert.ok(profileImages.every(image=>!image.src||!new URL(image.src,base+route).pathname.includes("/trustees/assets/")),"Relative profile assets must not resolve under /trustees/: "+JSON.stringify(profileImages));
 await page.evaluate(async()=>{
  await Promise.all([
   document.fonts.load('16px "Noto Sans Devanagari"',"गंगा सेवा संगत"),
   document.fonts.load('700 24px "Noto Serif Devanagari"',"गंगा सेवा संगत")
  ]);
  await document.fonts.ready;
 });
 const profileSeo=await page.evaluate(()=>({
  title:document.title,
  description:document.querySelector('meta[name="description"]')?.content||"",
  canonical:document.querySelector('link[rel="canonical"]')?.href||"",
  ogTitle:document.querySelector('meta[property="og:title"]')?.content||"",
  ogUrl:document.querySelector('meta[property="og:url"]')?.content||"",
  robots:document.querySelector('meta[name="robots"]')?.content||"",
  bodyFont:getComputedStyle(document.body).fontFamily,
  hindiFontLoaded:document.fonts.check('16px "Noto Sans Devanagari"',"गंगा सेवा संगत"),
  serifFontLoaded:document.fonts.check('700 24px "Noto Serif Devanagari"',"गंगा सेवा संगत")
 }));
 const expectedUrl="https://gangasevasangat.com/trustees/"+slug;
 assert.ok(profileSeo.title.includes(expectedName),"Each profile must have its own title: "+JSON.stringify(profileSeo));
 assert.ok(profileSeo.description.includes(expectedName),"Each profile must have its own description: "+JSON.stringify(profileSeo));
 assert.equal(profileSeo.canonical,expectedUrl,"Profile canonical must use its clean production URL");
 assert.equal(profileSeo.ogUrl,expectedUrl,"Open Graph URL must match the canonical profile URL");
 assert.ok(profileSeo.ogTitle.includes(expectedName),"Open Graph title must be profile-specific");
 assert.equal(profileSeo.robots,"index,follow","Published profiles must be indexable");
 assert.match(profileSeo.bodyFont,/Noto Sans Devanagari/,"Trustee profile body must explicitly use a Devanagari font");
 assert.equal(profileSeo.hindiFontLoaded,true,"Noto Sans Devanagari font must load in Chromium");
 assert.equal(profileSeo.serifFontLoaded,true,"Noto Serif Devanagari font must load in Chromium");

 // Simulate a search/social crawler that does not execute JavaScript.
 const crawlerResponse=await page.request.get(base+route,{headers:{"Cache-Control":"no-cache"}});
 assert.equal(crawlerResponse.status(),200,"Raw no-JS HTTP request must receive HTTP 200 for published profile");
 const crawlerHtml=await crawlerResponse.text();
 const htmlTags=crawlerHtml.match(/<[^>]+>/g)||[];
 const tagById=id=>htmlTags.find(tag=>tag.includes('id="'+id+'"'))||"";
 const tagByName=name=>htmlTags.find(tag=>tag.startsWith("<meta")&&tag.includes('name="'+name+'"'))||"";
 const attr=(tag,name)=>{
  const marker=name+'="',at=tag.indexOf(marker);
  if(at<0)return "";
  const start=at+marker.length,end=tag.indexOf('"',start);
  return end<0?"":tag.slice(start,end);
 };
 const textById=(tagName,id)=>{
  const open='<'+tagName+' id="'+id+'"',start=crawlerHtml.indexOf(open);
  if(start<0)return "";
  const contentStart=crawlerHtml.indexOf(">",start)+1,contentEnd=crawlerHtml.indexOf("</"+tagName+">",contentStart);
  return contentEnd<0?"":crawlerHtml.slice(contentStart,contentEnd);
 };
 const title=textById("title","pageTitle");
 const description=attr(tagById("metaDescription"),"content");
 const canonical=attr(tagById("canonicalUrl"),"href");
 const ogTitle=attr(tagById("ogTitle"),"content");
 const ogImage=attr(tagById("ogImage"),"content");
 const robots=attr(tagByName("robots"),"content");
 const name=textById("h1","nameEn");
 const role=textById("div","role");
 const schemaStart=crawlerHtml.indexOf('<script id="trusteeProfileStructuredData"');
 const schemaOpenEnd=crawlerHtml.indexOf(">",schemaStart)+1;
 const schemaClose=crawlerHtml.indexOf("</script>",schemaOpenEnd);
 const schemaJson=schemaStart<0||schemaClose<0?"":crawlerHtml.slice(schemaOpenEnd,schemaClose);
 assert.ok(title.includes(expectedName),"No-JS response must include the profile title");
 assert.ok(description.includes(expectedName),"No-JS response must include the profile description");
 assert.equal(canonical,expectedUrl,"No-JS response must include production canonical URL");
 assert.ok(ogTitle.includes(expectedName),"No-JS response must include profile-specific OG title");
 assert.ok(ogImage.startsWith("https://gangasevasangat.com/"),"No-JS response must include absolute production profile image");
 assert.equal(robots,"index,follow","No-JS response must remain indexable");
 assert.equal(name,expectedName,"Profile name must be server-rendered without JavaScript");
 assert.ok(role.trim(),"Profile role must be server-rendered without JavaScript");
 assert.ok(schemaJson,"Server HTML must include ProfilePage structured data");
 const schema=JSON.parse(schemaJson);
 assert.equal(schema["@type"],"ProfilePage","Server HTML must include ProfilePage structured data");
 assert.equal(schema.mainEntity.name,expectedName,"Structured data must describe the matching profile");
}if(route.startsWith("/sangat-seva.html?")){
 const params=new URL(page.url()).searchParams;
 const expected=params.get("type")==="rojgar-offer"?"OPPORTUNITY_PROVIDER":(params.get("type")==="rojgar"||params.get("type")==="rojgar-need")?"JOB_SEEKER":params.get("skill")==="share"?"SKILL_SHARE":"";
 assert.equal(await page.locator("#sevaInterest").inputValue(),expected,"Legacy query parameters must preselect the matching Trust request type");
}if(route==="/sangat-seva.html"){
 assert.equal(await page.locator('form[data-trust-form="volunteers"]').count(),1,"Volunteer form missing");
 await testMockedTrustForm(page,"volunteers",{
  full_name:"GSS Staging QA Volunteer",mobile:"0000000000",email:"qa@example.invalid",
  city:"Kashi (QA only)",seva_interest:"VOLUNTEER",availability:"Not a real application",
  message:"Automated browser test only. No real volunteer request."
 },"QA-VOL-UI");
}if(route==="/seva-vistar.html"){
 assert.equal(await page.locator('form[data-trust-form="seva-requests"]').count(),1,"Seva request form missing");
 assert.equal(await page.locator('input[name="location"]').getAttribute("placeholder"),"दशाश्वमेध घाट, वाराणसी","Seva request form must use the current primary Trust location as its suggested location");
 await testMockedTrustForm(page,"seva-requests",{
  full_name:"GSS Staging QA Seva",mobile:"0000000000",email:"qa@example.invalid",
  seva_type:"Automated staging UI check",event_date:"QA only",location:"Dashashwamedh Ghat (QA only)",
  message:"Automated browser test only. No real booking or seva request."
 },"QA-SEVA-UI");
}if(route==="/trust-admin.html"){
 await page.evaluate(async()=>{
  await document.fonts.load('14px "Noto Sans Devanagari"',"ट्रस्ट सेवा");
  await document.fonts.ready;
 });
 const adminFont=await page.evaluate(()=>({
  family:getComputedStyle(document.body).fontFamily,
  loaded:document.fonts.check('14px "Noto Sans Devanagari"',"ट्रस्ट सेवा")
 }));
 assert.match(adminFont.family,/Noto Sans Devanagari/,"Trust Admin must explicitly declare a Devanagari font fallback");
 assert.equal(adminFont.loaded,true,"Noto Sans Devanagari must load on the Admin Desk");
 assert.equal(await page.locator("#loginForm").count(),1,"Trust Admin login missing");assert.equal(await page.locator("#loginView").isVisible(),true,"Trust Admin login should be visible before authentication");assert.equal(await page.locator("#appView").isVisible(),false,"Trust Admin data should remain hidden before authentication");assert.equal(await page.locator("#page-trustees").count(),1,"Seva Parivar / Trustee Directory admin page missing");assert.equal(await page.locator("#trusteeForm").count(),1,"Trustee edit form missing");assert.equal(await page.locator("#trusteePhotoFile").getAttribute("type"),"file");assert.equal(await page.locator("#trusteePhotoFile").getAttribute("accept"),"image/jpeg,image/png,image/webp");
assert.equal(await page.locator("#trusteeBackgroundFile").count(),1,"Trustee form must include a separate background-image picker");
assert.equal(await page.locator("#trusteeBackgroundFile").getAttribute("accept"),"image/jpeg,image/png,image/webp","Trustee background uploader must accept supported image types only");
assert.equal(await page.locator("#updateForm").count(),1,"Trust Updates form must be present in Admin Desk");
const mediaInput=page.locator("#updateMediaFile");
assert.equal(await mediaInput.getAttribute("type"),"file","Trust Updates must provide a native media file picker");
assert.equal(await mediaInput.getAttribute("accept"),"image/jpeg,image/png,image/webp,video/mp4,video/webm","Trust Updates media picker must allow only supported photo/video formats");
assert.equal(await page.locator("#updateMediaPreview").count(),1,"Trust Updates media preview host missing");
assert.equal(await page.locator("#removeUpdateMediaButton").count(),1,"Existing media removal control missing");
const adminKey=process.env.TRUST_ADMIN_KEY;
assert.ok(adminKey&&adminKey.length>0,"Trust Admin secret must be injected securely from the staging GitHub Environment");
const authProbe=await page.request.post(base+"/api/trust/auth",{
 data:{key:adminKey},
 headers:{"Content-Type":"application/json","Accept":"application/json"}
});
const authPayload=await authProbe.json();
assert.equal(authProbe.status(),200,"Trust Admin auth endpoint must accept the configured staging key; status="+authProbe.status()+" error="+(authPayload.error||"none"));
assert.ok(authPayload.token,"Trust Admin auth must return a session token");
const protectedEndpoints=[
 "/api/trust/admin/enquiries?limit=1",
 "/api/trust/admin/volunteers?limit=1",
 "/api/trust/admin/seva-requests?limit=1",
 "/api/trust/admin/updates?limit=1"
];
for(const endpoint of protectedEndpoints){
 const probe=await page.request.get(base+endpoint,{
  headers:{Authorization:"Bearer "+authPayload.token,Accept:"application/json"}
 });
 const payload=await probe.json();
 assert.equal(probe.status(),200,"Trust Admin protected endpoint failed: "+endpoint+" status="+probe.status());
 assert.equal(payload.success,true,"Trust Admin endpoint returned unsuccessful payload: "+endpoint+" error="+(payload.error||"none"));
}
const trusteeAdminProbe=await page.request.get(base+"/api/trust/admin/trustees?limit=300",{headers:{Authorization:"Bearer "+authPayload.token,Accept:"application/json"}});
const trusteeAdminPayload=await trusteeAdminProbe.json();
assert.equal(trusteeAdminProbe.status(),200,"Authenticated Trustee Admin directory endpoint must load; error="+(trusteeAdminPayload.error||"none"));
assert.equal(trusteeAdminPayload.success,true,"Authenticated Trustee Admin directory must return a successful response.");
assert.ok(Array.isArray(trusteeAdminPayload.items)&&trusteeAdminPayload.items.length>0,"Authenticated Trustee Admin directory must return the saved profiles.");
await page.locator("#adminKey").fill(adminKey);
await page.locator("#loginButton").click();
await page.waitForFunction(()=>!document.querySelector("#appView")?.classList.contains("hidden"),null,{timeout:15000});
await page.waitForFunction(()=>{
 const tag=document.querySelector("#connectionTag")?.textContent||"";
 const values=["countEnquiries","countVolunteers","countSeva","countUpdates"].map(id=>document.getElementById(id)?.textContent?.trim()||"");
 const countsLoaded=values.length===4&&values.every(value=>value!==""&&value!=="—"&&Number.isFinite(Number(value)));
 return countsLoaded||tag==="Connection issue"||tag==="API issue";
},null,{timeout:15000});
const adminConnection=await page.locator("#connectionTag").innerText();
const adminCounts=await page.locator(".stat-value").allInnerTexts();
assert.equal(adminConnection,"D1 Connected","Trust Admin UI must finish the D1 dashboard load; status="+adminConnection+"; counters="+JSON.stringify(adminCounts));
assert.equal(adminCounts.length,4,"Trust Admin dashboard must show four operational counters");
assert.ok(adminCounts.every(value=>value.trim()!==""&&value.trim()!=="—"&&Number.isFinite(Number(value))),"Trust Admin dashboard counters must be numeric: "+JSON.stringify(adminCounts));
const adminTables={enquiries:"enquiryRows",volunteers:"volunteerRows",seva:"sevaRows",trustees:"trusteeRows",updates:"updateRows",messages:"messageRows",audit:"auditRows"};
if(v.width<900){
 const menuButton=page.locator("#menuButton");
 assert.equal(await menuButton.count(),1,"Mobile Trust Admin must provide its sidebar menu button");
 await menuButton.click({timeout:7000}).catch(async error=>{
  const state=await menuButton.evaluate(el=>({visible:!!(el.offsetWidth||el.offsetHeight),rect:el.getBoundingClientRect().toJSON(),display:getComputedStyle(el).display,sidebar:document.querySelector("#sidebar")?.className}));
  throw new Error("Mobile menu button could not open the Admin sidebar: "+JSON.stringify(state)+"; "+error.message);
 });
 await page.waitForFunction(()=>document.querySelector("#sidebar")?.classList.contains("open"),null,{timeout:3000});
 assert.ok(await page.locator("#sidebar").evaluate(el=>el.classList.contains("open")),"Mobile hamburger must open the Admin sidebar");
 await page.locator("#sidebar").evaluate(el=>el.classList.remove("open"));
}
for(const [adminPage,tableId] of Object.entries(adminTables)){
 if(v.width<900) await page.locator("#sidebar").evaluate(el=>el.classList.add("open"));
 await page.locator('#nav [data-page="'+adminPage+'"]').click({timeout:7000}).catch(async error=>{
  const state=await page.locator('#nav [data-page="'+adminPage+'"]').evaluate(el=>({visible:!!(el.offsetWidth||el.offsetHeight),rect:el.getBoundingClientRect().toJSON(),sidebar:document.querySelector("#sidebar")?.className}));
  throw new Error("Admin navigation click failed for "+adminPage+": "+JSON.stringify(state)+"; "+error.message);
 });
 await page.locator("#page-"+adminPage).waitFor({state:"visible",timeout:5000});
 await page.waitForFunction((id)=>{const table=document.getElementById(id);return !!table&&!!table.querySelector("tr")},tableId,{timeout:12000}).catch(async error=>{
 const state=await page.evaluate(id=>({table:id,rowCount:document.getElementById(id)?.querySelectorAll("tr").length||0,connection:document.querySelector("#connectionTag")?.textContent||"",trusteeForm:!!document.querySelector("#trusteeForm")}),tableId);
 throw new Error("Admin directory/table did not populate for "+adminPage+": "+JSON.stringify(state)+"; "+error.message);
});
 if(adminPage==="trustees"){
  const trusteeButtons=await page.locator("#trusteeRows .trustee-actions button").allTextContents();
  assert.ok(trusteeButtons.some(label=>/^(Upload|Replace) background$/i.test(label.trim())),"Trustee Directory must render an Upload or Replace background button: "+JSON.stringify(trusteeButtons));
 }
 assert.equal(await page.locator("#connectionTag").innerText(),"D1 Connected","Admin read-only page failed: "+adminPage);
}
if(v.width<900) await page.locator("#sidebar").evaluate(el=>el.classList.add("open"));
await page.locator('#nav [data-page="updates"]').click({timeout:7000});
await page.locator("#page-updates").waitFor({state:"visible",timeout:5000});
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z5cAAAAASUVORK5CYII=","base64");
await mediaInput.setInputFiles({name:"qa-preview.png",mimeType:"image/png",buffer:png});
assert.equal(await page.locator("#updateMediaPreview img").count(),1,"Selecting a photo must show an image preview");
assert.equal(await page.locator("#updateMediaPreview").isVisible(),true,"Photo preview host must become visible");
const fakeMp4=Buffer.from([0,0,0,24,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d]);
await mediaInput.setInputFiles({name:"qa-preview.mp4",mimeType:"video/mp4",buffer:fakeMp4});
assert.equal(await page.locator("#updateMediaPreview video[controls]").count(),1,"Selecting a video must show a controllable video preview");
const invalidGif=Buffer.from([0x47,0x49,0x46,0x38,0x39,0x61]);
await mediaInput.setInputFiles({name:"unsupported.gif",mimeType:"image/gif",buffer:invalidGif});
assert.ok((await page.locator("#updateStatus").getAttribute("class")).includes("error"),"Unsupported media formats must be rejected with a visible error");
await page.locator("#resetUpdateButton").click();
assert.equal(await page.locator("#updateMediaPreview").isVisible(),false,"Reset must clear the media preview");
await page.locator("#page-updates").evaluate(el=>el.classList.add("hidden"));
await page.locator("#appView").evaluate(el=>el.classList.add("hidden"));
await page.locator("#loginView").evaluate(el=>el.classList.remove("hidden"));
}if(route==="/"){
 const homeSeo=await page.evaluate(()=>({
  title:document.title,
  description:document.querySelector('meta[name="description"]')?.content||"",
  canonical:document.querySelector('link[rel="canonical"]')?.href||"",
  robots:document.querySelector('meta[name="robots"]')?.content||""
 }));
 assert.ok(homeSeo.title.includes("गंगा सेवा संगत ट्रस्ट"),"Homepage title should contain the official Trust name");
 assert.ok(homeSeo.description.length>=70,"Homepage meta description should be substantive");
 assert.equal(homeSeo.canonical,"https://gangasevasangat.com/","Homepage canonical must use the production HTTPS root");
 assert.equal(homeSeo.robots,"index,follow","Public homepage must remain indexable");
 const sitemapResponse=await page.request.get(base+"/sitemap.xml");
 assert.equal(sitemapResponse.status(),200,"Trust sitemap must return HTTP 200");
 const sitemapText=await sitemapResponse.text();
 const sitemapDirectoryResponse=await page.request.get(base+"/api/trust/trustees");assert.equal(sitemapDirectoryResponse.status(),200,"Published profile directory must be reachable for sitemap count");
 const sitemapDirectory=(await sitemapDirectoryResponse.json()).items||[];
 const publishedProfiles=sitemapDirectory.filter(row=>row.slug);
 assert.equal((sitemapText.match(/<loc>/g)||[]).length,6+publishedProfiles.length,"Dynamic sitemap must list six stable Trust pages plus every currently published profile.");
 assert.ok(sitemapText.includes("<loc>https://gangasevasangat.com/kashi-seva-assistance.html</loc>"),"Kashi assistance canonical URL must appear in the dynamic sitemap.");
 for(const row of publishedProfiles){
  const profileUrl="https://gangasevasangat.com/trustees/"+row.slug;
  assert.ok(sitemapText.includes("<loc>"+profileUrl+"</loc>"),"Every published profile must appear in the dynamic sitemap: "+row.slug);
  assert.ok(!sitemapText.includes("trustee-profile.html?slug="+row.slug),"Legacy query-form profile URL must not remain in the sitemap: "+row.slug);
  const profileResponse=await page.request.get(base+"/trustees/"+encodeURIComponent(row.slug));
  assert.equal(profileResponse.status(),200,"Every published profile must resolve through the canonical route: "+row.slug);
  const profileHtml=await profileResponse.text();
  assert.ok(profileHtml.includes(row.full_name_en||row.full_name_hi),"Profile HTML must render the matching published API identity: "+row.slug);
 }
 const legacyAliases=[
  {slug:"babu-yadav",target:"/trustees/babu-yadav-d49ed"},
  {slug:"aman-rai",target:"/#trustees"},
  {slug:"aman-rai-gaurav-keshri",target:"/#trustees"}
 ];
 for(const item of legacyAliases){
  const isPublished=publishedProfiles.some(row=>row.slug===item.slug);
  const response=await page.request.get(base+"/trustees/"+item.slug,{maxRedirects:0});
  if(isPublished){
   assert.equal(response.status(),200,"A currently published profile must take precedence over its legacy alias: "+item.slug);
   const html=await response.text();
   const profile=publishedProfiles.find(row=>row.slug===item.slug);
   assert.ok(html.includes(profile.full_name_en||profile.full_name_hi),"Published legacy-slug profile must render its current identity: "+item.slug);
  }else{
   assert.equal(response.status(),301,"An unpublished legacy alias must retain its compatibility redirect: "+item.slug);
   const location=new URL(response.headers().location,base);
   assert.equal(location.pathname+location.hash,item.target,"Unpublished legacy alias must preserve its compatibility destination: "+item.slug);
  }
  const queryResponse=await page.request.get(base+"/trustee-profile.html?slug="+item.slug,{maxRedirects:0});
  assert.equal(queryResponse.status(),301,"Legacy query URL must canonicalize with a permanent redirect: "+item.slug);
  const queryLocation=new URL(queryResponse.headers().location,base);
  const expectedTarget=isPublished?"/trustees/"+item.slug:item.target;
  assert.equal(queryLocation.pathname+queryLocation.hash,expectedTarget,"Legacy query URL must route to a currently published profile before applying a legacy alias: "+item.slug);
 }
 const legacyProfile=await page.request.get(base+"/trustee-profile.html?slug=gajanand-pandey-gaurav",{maxRedirects:0});
 assert.equal(legacyProfile.status(),301,"Legacy profile URL must redirect permanently");
 assert.equal(new URL(legacyProfile.headers().location,base).pathname,"/trustees/gajanand-pandey-gaurav","Legacy redirect must preserve the published slug");
 const unpublishedProfile=await page.request.get(base+"/trustees/unpublished-qa-profile",{maxRedirects:0});
 assert.equal(unpublishedProfile.status(),404,"Unpublished Trustee profile must return 404");
 assert.equal(unpublishedProfile.headers()["x-robots-tag"],"noindex, follow","Unpublished profile must be excluded from indexing");
 const publicUpdates=await page.request.get(base+"/api/trust/updates?limit=8");
assert.equal(publicUpdates.status(),200,"Public Trust Updates API must return 200");
const updatePayload=await publicUpdates.json();
assert.equal(updatePayload.success,true,"Public Trust Updates payload must be successful");
assert.ok(Array.isArray(updatePayload.items),"Public Trust Updates must return an items array");
for(const item of updatePayload.items){
 if(item.media_url){
  assert.equal(item.media_url,"/api/trust/updates/"+encodeURIComponent(item.id)+"/media","Published media must use its update-scoped Worker media route");
  assert.ok(["IMAGE","VIDEO"].includes(item.media_type),"Published media type must be IMAGE or VIDEO");
 }
}
const publicTrustees=await page.request.get(base+"/api/trust/trustees");assert.equal(publicTrustees.status(),200,"Public Trustee API must return 200");const publicTrusteeData=await publicTrustees.json();assert.equal(publicTrusteeData.success,true,"Public Trustee API response must be successful");assert.ok(Array.isArray(publicTrusteeData.items),"Public Trustee API must return an items array");assert.ok(publicTrusteeData.items.length>=1,"Public directory must contain published profiles");assert.ok(publicTrusteeData.items.every(item=>item.slug&&["TRUSTEE","SEVA_TEAM"].includes(item.profile_type)),"Every public profile must have a valid type and slug");
const apiTrustees=publicTrusteeData.items.filter(item=>item.profile_type==="TRUSTEE");
 assert.ok(apiTrustees.length>0,"Public Trustee API must expose at least one published Trustee.");
 assert.equal(new Set(apiTrustees.map(item=>String(item.id))).size,apiTrustees.length,"Published Trustee IDs must be unique.");
 assert.equal(new Set(apiTrustees.map(item=>item.slug)).size,apiTrustees.length,"Published Trustee slugs must be unique.");
 assert.ok(apiTrustees.every(item=>(item.full_name_hi||item.full_name_en)&&(item.role_hi||item.role_en)),
  "Every currently published Trustee must have a display name and role; the directory is managed dynamically through Admin.");
 const publicSevaParivarResponse=await page.request.get(base+"/api/trust/seva-parivar");assert.equal(publicSevaParivarResponse.status(),200,"Public Seva Parivar API must return 200");const publicSevaParivarData=await publicSevaParivarResponse.json();assert.equal(publicSevaParivarData.success,true,"Public Seva Parivar API response must be successful");assert.ok(Array.isArray(publicSevaParivarData.items),"Public Seva Parivar API must return an items array");assert.ok(publicSevaParivarData.items.every(item=>item.id&&(item.full_name_hi||item.full_name_en)),"Seva Parivar API must return named published entries");
 assert.ok(publicSevaParivarData.items.every(item=>!apiTrustees.some(trustee=>String(trustee.id)===String(item.id))),"Seva Parivar records must remain category-separated from the Trustee carousel.");
 
const trustVerify=page.locator("#trust-verification"),trustSeal=trustVerify.locator(":scope > summary");
 assert.equal(await page.locator(".marquee .ticker-verify, .marquee .ticker-trust-logo").count(),0,"The glass ticker must remain free of the registration dropdown and logo");
assert.equal(await page.locator(".hero .hero-reg-pill .hero-pill-verify").count(),1,"Registration dropdown must replace the green dot inside the hero registration badge");
assert.equal(await page.locator(".hero-in > .verify").count(),0,"The old separate lower registration card must stay removed");
assert.equal(await page.locator(".marquee .marquee-viewport").count(),1,"The scrolling ticker text must remain inside its clipped viewport");
assert.equal(await page.locator(".hero .hero-pill-logo").count(),1,"Exactly one Trust logo must sit inside the hero registration badge");
await page.waitForFunction(() => {
 const image=document.querySelector(".hero img.bg");
 return !!image&&image.complete&&image.naturalWidth>0&&!image.classList.contains("is-photo-fading")&&Number(getComputedStyle(image).opacity)>=0.55;
 }, null, {timeout:7000,polling:100});
assert.equal(await page.locator(".hero img.bg").evaluate(el=>Number(getComputedStyle(el).opacity))>=0.55,true,"Hero background photo must use the clearer opacity setting after its slideshow fade completes");
assert.equal(await page.locator(".hero img.bg").evaluate(el=>el.complete&&el.naturalWidth>0),true,"Hero background photo must load behind the translucent registration glass");
assert.equal(await trustSeal.count(),1,"The logo beside the green-dot position must be the single registration dropdown trigger");
assert.equal(await trustSeal.getAttribute("aria-label"),"ट्रस्ट का पंजीकरण विवरण खोलें","Trust seal must expose an accessible Hindi label in Hindi mode");
assert.equal(await trustVerify.evaluate(el=>el.open),false,"Registration details must start closed");
assert.equal(await page.locator(".hero h1 .hero-word").filter({hasText:/^प्रेरणा,$/}).count(),1,"Comma must stay attached to the single animated प्रेरणा word");
assert.ok(await page.locator(".hero h1 .hero-word").count()>=5,"Hero headline must animate individual words, not a whole sentence as one span");
assert.equal(await page.locator(".hero-cta .btn").count(),2,"Both hero action buttons must remain present");
assert.ok((await page.locator(".hero-cta .btn").first().evaluate(el=>getComputedStyle(el).animationName))==="heroWordRise","Hero CTA must use the word-entry animation");
const beforeFlow=await page.evaluate(()=>{
 const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}};
 return {hero:rect(".hero"),heading:rect(".hero h1"),cta:rect(".hero-cta"),updates:rect("#trust-updates"),scrollY:window.scrollY};
});
await trustSeal.click();
assert.equal(await trustVerify.evaluate(el=>el.open),true,"Tapping the Trust logo beside the green-dot position in the hero badge must open registration details");
await page.waitForTimeout(560);
const glassMetrics=await trustVerify.locator(".verify-paper").evaluate(el=>{
 const s=getComputedStyle(el),r=el.getBoundingClientRect(),shell=document.querySelector(".hero-reg-pill"),shellStyle=getComputedStyle(shell),shellRect=shell.getBoundingClientRect(),trigger=document.querySelector(".hero-pill-trigger"),triggerStyle=getComputedStyle(trigger),logo=document.querySelector(".hero-pill-logo").getBoundingClientRect(),triggerRect=trigger.getBoundingClientRect(),hero=document.querySelector(".hero").getBoundingClientRect(),bg=document.querySelector(".hero img.bg").getBoundingClientRect(),heading=document.querySelector(".hero h1").getBoundingClientRect(),cta=document.querySelector(".hero-cta").getBoundingClientRect(),updates=document.querySelector("#trust-updates").getBoundingClientRect();
 const alphaOf=color=>{const m=color.match(/rgba?\(([^)]+)\)/);if(!m)return 1;const a=m[1].split(",").map(x=>Number.parseFloat(x.trim()));return a.length===4?a[3]:1};
 return {shellAlpha:alphaOf(shellStyle.backgroundColor),shellBackground:shellStyle.backgroundColor,shellBlur:shellStyle.backdropFilter,shellRadius:shellStyle.borderRadius,shellWidth:shellRect.width,shellHeight:shellRect.height,paperAlpha:alphaOf(s.backgroundColor),paperBackground:s.backgroundColor,paperBlur:s.backdropFilter,paperShadow:s.boxShadow,paperBefore:getComputedStyle(el,":before").content,paperAfter:getComputedStyle(el,":after").content,position:s.position,overflowY:s.overflowY,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,width:r.width,height:r.height,left:r.left,right:r.right,bottom:r.bottom,heroLeft:hero.left,heroRight:hero.right,heroHeight:hero.height,headingTop:heading.top,ctaTop:cta.top,updatesTop:updates.top,logoWidth:logo.width,logoHeight:logo.height,triggerWidth:triggerRect.width,triggerHeight:triggerRect.height,triggerBackground:triggerStyle.backgroundColor,triggerShadow:triggerStyle.boxShadow,bgWidth:bg.width,bgHeight:bg.height};
});
assert.ok(glassMetrics.shellAlpha>=0.10&&glassMetrics.shellAlpha<=0.18,"Exactly one lightly translucent outer glass shell must carry the background: "+JSON.stringify(glassMetrics));
assert.match(glassMetrics.shellBlur,/blur\(/,"The single outer glass shell must use backdrop blur");
assert.ok(glassMetrics.shellRadius!=="0px","The one outer glass shell must retain its rounded edge");
assert.ok(glassMetrics.paperAlpha<=0.01&&glassMetrics.paperBlur==="none"&&glassMetrics.paperShadow==="none","The inner registration details must not create a second glass/card surface: "+JSON.stringify(glassMetrics));
assert.equal(glassMetrics.paperBefore,"none","Old oval/arc pseudo-background before the records must be removed");
assert.equal(glassMetrics.paperAfter,"none","Old oval/arc pseudo-background after the records must be removed");
assert.ok(glassMetrics.triggerBackground==="rgba(0, 0, 0, 0)"&&glassMetrics.triggerShadow==="none","Logo row must stay transparent inside the single glass shell: "+JSON.stringify(glassMetrics));
assert.equal(glassMetrics.position,"relative","Open registration details must participate in normal document flow, not float over the hero");
assert.ok(glassMetrics.logoWidth>=27&&glassMetrics.logoHeight>=27,"Trust logo must be large enough to read and correctly aligned: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.triggerWidth>=37&&glassMetrics.triggerHeight>=37,"Logo dropdown trigger must have a properly aligned touch target: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.width<=560&&glassMetrics.left>=0&&glassMetrics.right<=v.width,"Single glass shell must stay compact and inside the viewport: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.height<=Math.min(v.height*.43,370)+2,"Glass details must use a compact max-height with internal scrolling: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.height>=180&&glassMetrics.scrollHeight>=glassMetrics.clientHeight,"Registration records must remain readable inside the expanding glass shell: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.shellWidth<=v.width&&glassMetrics.left>=glassMetrics.heroLeft-1&&glassMetrics.right<=glassMetrics.heroRight+1,"Single glass shell must remain inside the hero photo card: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.heroHeight>beforeFlow.hero.height+150,"Opening registration must expand the hero photo card: before="+JSON.stringify(beforeFlow)+" after="+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.headingTop>beforeFlow.heading.top+120,"Hero heading must move down below the registration details, not remain behind them: "+JSON.stringify({before:beforeFlow,after:glassMetrics}));
assert.ok(glassMetrics.ctaTop>beforeFlow.cta.top+120,"Hero buttons must move down with the expanded details: "+JSON.stringify({before:beforeFlow,after:glassMetrics}));
assert.ok(glassMetrics.updatesTop>beforeFlow.updates.top+150,"All sections below the hero must shift down when the dropdown opens: "+JSON.stringify({before:beforeFlow,after:glassMetrics}));
assert.ok(glassMetrics.bottom+4<glassMetrics.headingTop,"Registration panel must finish before the hero heading begins: "+JSON.stringify(glassMetrics));
assert.ok(glassMetrics.bgHeight>=glassMetrics.heroHeight-2&&glassMetrics.bgWidth>=glassMetrics.heroRight-glassMetrics.heroLeft-2,"Hero background photograph must cover the full expanded card: "+JSON.stringify(glassMetrics));
assert.ok(await trustVerify.locator(".verify-paper").isVisible(),"Registration details must be visible inside the single expanded glass shell");
const publicTrustDetails = await trustVerify.innerText();
assert.ok(publicTrustDetails.includes("44") && publicTrustDetails.includes("UP/2026/1112939") && publicTrustDetails.includes("80G") && /(अभी प्राप्त नहीं|Not obtained yet)/i.test(publicTrustDetails) && publicTrustDetails.includes("12A") && /(स्थिति की पुष्टि आवश्यक|Status to be confirmed)/i.test(publicTrustDetails),"Expanded hero details must show registration number, NGO Darpan ID, accurate 80G status and unconfirmed 12A status");
assert.doesNotMatch(publicTrustDetails,/AAFTG3662H|PAN/i,"Private Trust PAN details must not be displayed in the public registration details");
assert.ok(publicTrustDetails.includes("Dashashwamedh Ghat")||publicTrustDetails.includes("दशाश्वमेध घाट"),"Homepage registration details must identify Dashashwamedh as the current primary seva location in the selected language");

await page.screenshot({path:"qa-screenshots/"+v.name+"/home-registration-glass-open.png",fullPage:false});
await trustSeal.click();
assert.equal(await trustVerify.evaluate(el=>el.open),false,"Tapping the hero registration logo again must close registration details");
await page.waitForFunction(()=>{
 const details=document.querySelector("#trust-verification"),panel=details?.querySelector(".verify-paper");
 if(!details||!panel||details.open)return false;
 const s=getComputedStyle(panel),r=panel.getBoundingClientRect();
 return r.height<1&&parseFloat(s.marginTop)===0&&parseFloat(s.marginBottom)===0&&parseFloat(s.paddingTop)===0&&parseFloat(s.paddingBottom)===0;
},null,{timeout:3000});
const closedFlow=await page.evaluate(()=>({hero:document.querySelector(".hero").getBoundingClientRect().height,updates:document.querySelector("#trust-updates").getBoundingClientRect().top,scrollY:window.scrollY,panel:document.querySelector("#trust-verification .verify-paper").getBoundingClientRect().height}));
// Permit up to 5 CSS px of browser layout rounding after the animated disclosure closes; the panel itself must still be fully collapsed at 0 px.\nassert.ok(Math.abs(closedFlow.hero-beforeFlow.hero.height)<=5,"Closing registration must restore compact hero height within 5 CSS px: "+JSON.stringify({before:beforeFlow.hero.height,after:closedFlow.hero,panel:closedFlow.panel}));
// Compare document-space coordinates so browser scroll anchoring cannot create a false layout regression.
assert.ok(Math.abs((closedFlow.updates+closedFlow.scrollY)-(beforeFlow.updates.top+beforeFlow.scrollY))<=5,"Closing registration must restore the following section's document position within 5 CSS px, independent of browser scroll anchoring: "+JSON.stringify({beforeDocumentTop:beforeFlow.updates.top+beforeFlow.scrollY,afterDocumentTop:closedFlow.updates+closedFlow.scrollY,scrollBefore:beforeFlow.scrollY,scrollAfter:closedFlow.scrollY}));

assert.equal(await trustVerify.evaluate(el=>el.open),false,"Tapping the hero registration logo again must close registration details");await page.waitForFunction(()=>document.querySelector('#trustees [data-gss-carousel="trustees"]')?.dataset.directoryLoaded==="true"&&document.querySelectorAll('#trustees [data-gss-carousel="trustees"] .gss-track > .gss-slide').length>0,null,{timeout:15000});
const carouselRoots=page.locator("[data-gss-carousel]");assert.equal(await carouselRoots.count(),4,"All four homepage carousels must initialize");
assert.equal(await page.locator(".gss-arrow:visible, .carousel-btn:visible").count(),0,"Carousel arrows must be hidden everywhere");
for(const carouselName of ["seva","stories","festivals","trustees"]){
 const selector='[data-gss-carousel="'+carouselName+'"]';
 const root=page.locator(selector),dots=root.locator(".gss-dots button");
 const dotCount=await dots.count();
 assert.ok(dotCount>1,"Manual dot navigation missing: "+carouselName);
 const activeIndex=await dots.evaluateAll(es=>es.findIndex(dot=>dot.classList.contains("active")));
 const targetIndex=activeIndex===0?1:0;
 await dots.nth(targetIndex).click();
 await page.waitForFunction(({selector,index})=>{
  const buttons=[...(document.querySelector(selector)?.querySelectorAll(".gss-dots button")||[])];
  return buttons[index]?.classList.contains("active")===true;
 },{selector,index:targetIndex},{timeout:5000});
 assert.equal(await dots.nth(targetIndex).evaluate(dot=>dot.classList.contains("active")),true,
  "Manual dot navigation must activate the selected page even while autoplay is running: "+carouselName);
}
const trusteeCards=await page.locator("#trustees .gss-track > .gss-slide .trustee").evaluateAll(es=>es.map(e=>({id:e.dataset.trusteeId,name:e.querySelector("b")?.textContent||"",portrait:!!e.querySelector(".av img")})));
const trusteeApiCheck=await page.request.get(base+"/api/trust/trustees");const trusteeApiRows=(await trusteeApiCheck.json()).items.filter(x=>x.profile_type==="TRUSTEE");
for(const row of trusteeApiRows){
 assert.equal("created_at" in row,false,"Public Trustee API must not expose creation timestamps");
 assert.equal("updated_at" in row,false,"Public Trustee API must not expose edit timestamps");
 assert.equal("published_at" in row,false,"Public Trustee API must not expose publication timestamps");
 assert.equal("background_action" in row,false,"Public Trustee API must not expose internal background audit actions");
 assert.equal("background_details" in row,false,"Public Trustee API must not expose raw background audit details");
 assert.equal("background_ordering_value" in row,false,"Public Trustee API must not expose internal background ordering values");
}
assert.equal(trusteeCards.length,trusteeApiRows.length,"Homepage must display every published Trustee in D1");
assert.deepEqual(trusteeCards.map(x=>x.id).sort(),trusteeApiRows.map(x=>String(x.id)).sort(),"Homepage Trustee IDs must exactly match published D1 Trustee IDs");
const aartiPhoto=page.locator("#aarti .aarti-photo img");
assert.equal(await aartiPhoto.count(),1,"A real Ganga Aarti photograph must be present");
assert.match(await aartiPhoto.getAttribute("src"),/upload\.wikimedia\.org/,"Aarti should use the selected real Dashashwamedh Ghat photograph");
assert.match(await page.locator("#aarti .aarti-photo figcaption").innerText(),/Sujay25.*Wikimedia Commons.*CC BY-SA 4\.0/,"Aarti photographer and reuse licence credit missing");
await aartiPhoto.scrollIntoViewIfNeeded();
await page.waitForFunction(()=>{const i=document.querySelector("#aarti .aarti-photo img");return !!i&&i.complete&&i.naturalWidth>0},null,{timeout:20000});
const parivarTicker=page.locator("#trustees .parivar-marquee-track");
assert.equal(await parivarTicker.count(),1,"Premium Seva Parivar marquee missing");
await page.waitForFunction(()=>document.querySelector("#trustees .parivar-marquee-track")?.dataset.sevaParivarLoaded==="true",null,{timeout:10000});
const renderedParivarIds=await page.locator("#trustees .parivar-marquee-group:first-child .parivar-chip[data-member-id]").evaluateAll(es=>es.map(e=>e.dataset.memberId));
const expectedParivarIds=(publicSevaParivarData.items||[]).map(item=>String(item.id));
assert.ok(expectedParivarIds.every(Boolean),"Every published Seva Parivar API record must have an ID.");
assert.equal(new Set(expectedParivarIds).size,expectedParivarIds.length,"Published Seva Parivar API IDs must be unique.");
assert.equal(new Set(renderedParivarIds).size,renderedParivarIds.length,"Seva Parivar ticker must not duplicate profile records in its source group.");
assert.deepEqual([...renderedParivarIds].sort(),[...expectedParivarIds].sort(),"Seva Parivar ticker must render every published API profile, without requiring a fixed roster or person name.");
assert.equal(await parivarTicker.evaluate(e=>getComputedStyle(e).animationName),"parivarContinuous","Seva family names must continuously scroll");
 assert.equal(await page.locator('.parivar-actions a[href="/trust-admin.html?page=trustees"]').count(),1,"Seva Parivar add/update shortcut missing");
 assert.equal(await page.locator('.parivar-actions a[href="/trust-admin.html?page=audit&filter=names"]').count(),1,"Seva Parivar names audit shortcut missing");
const festivalHeading=page.locator("#festivals .fest-row h3").first();
assert.equal(await festivalHeading.evaluate(e=>getComputedStyle(e).whiteSpace),"normal","Festival titles must wrap instead of clipping");
const sevaCarousel=page.locator('[data-gss-carousel="seva"]');
const sevaTrack=sevaCarousel.locator(".gss-track");
await sevaCarousel.locator(".gss-dots button").nth(0).click();
await page.evaluate(()=>document.activeElement?.blur());
await page.mouse.move(1,1);
await sevaCarousel.scrollIntoViewIfNeeded();
const beforeAuto=await sevaTrack.evaluate(e=>e.style.transform);
await page.waitForTimeout(4600);
const afterAuto=await sevaTrack.evaluate(e=>e.style.transform);
assert.notEqual(afterAuto,beforeAuto,"Seva carousel autoplay did not advance");
const galleryWrap=page.locator("#gallery .carousel-wrap"),galleryTrack=page.locator("#gallery #carousel");
assert.equal(await galleryTrack.locator(".slide").count(),4,"Gallery must keep four photo slides");
assert.equal(await page.locator("#gallery .carousel-btn:visible").count(),0,"Gallery arrows must remain hidden");
const galleryDots=page.locator("#gallery #dots button");
assert.equal(await galleryDots.count(),4,"Gallery must expose four manual navigation dots");
assert.equal(await page.locator("#gallery #dots [data-gallery-index]").count(),4,"All gallery dots must have explicit click targets");
await galleryWrap.scrollIntoViewIfNeeded();
// Stabilise manual-navigation QA: scrolling from the later Aarti section can start Gallery autoplay.
// Reset to dot one, then immediately select dot four so autoplay cannot make the target ambiguous.
await galleryDots.nth(0).click();
await page.waitForFunction(()=>document.querySelector("#gallery #dots button.active")===document.querySelector("#gallery #dots button:first-child"),null,{timeout:3000});
await galleryDots.nth(3).click();
await page.waitForFunction(()=>document.querySelector("#gallery #dots button.active")===document.querySelector("#gallery #dots button:nth-child(4)"),null,{timeout:3000});
const galleryAfter=await galleryTrack.evaluate(e=>e.style.transform);
assert.equal(galleryAfter,"translateX(-300%)","Gallery manual dot navigation did not advance to the fourth photo");
await galleryWrap.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
await page.waitForFunction(()=>{const e=document.querySelector("#gallery .carousel-wrap");if(!e)return false;const r=e.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1;},null,{timeout:3000});
await page.waitForTimeout(250); // Allow IntersectionObserver to mark the gallery in view and start its timer.
const galleryAutoBefore=await galleryTrack.evaluate(e=>e.style.transform);
await page.waitForFunction(before=>document.querySelector("#gallery #carousel")?.style.transform!==before,galleryAutoBefore,{timeout:7000});
assert.notEqual(await galleryTrack.evaluate(e=>e.style.transform),galleryAutoBefore,"Gallery photo autoplay did not advance");
const sevaImageMap=await page.locator("#seva .cute-card").evaluateAll(es=>es.map(e=>e.style.getPropertyValue("--card-image").trim()));
assert.equal(sevaImageMap.length,4,"All four service cards must remain present");
assert.ok(sevaImageMap.slice(0,3).every(Boolean),"Food, water and Kashi Ghat cards need matching photos");
assert.equal(sevaImageMap[3],"","Education and Welfare must not borrow an unrelated photo until a matching photo is available");
const imageGroups=await page.evaluate(()=>{
 const urls=[];
 document.querySelectorAll("#seva .cute-card").forEach(e=>urls.push(e.style.getPropertyValue("--card-image")));
 document.querySelectorAll("#stories .story-row").forEach(e=>urls.push(e.style.getPropertyValue("--card-image")));
 document.querySelectorAll("#gallery .slide img").forEach(e=>urls.push(e.getAttribute("src")));
 
 return urls;
});
assert.equal(imageGroups.length,new Set(imageGroups).size,"The homepage sections must not reuse the same carousel photograph across unrelated sections");
const protectedTrustees=await page.request.get(base+"/api/trust/admin/trustees");assert.equal(protectedTrustees.status(),401,"Trustee Admin API must reject unauthenticated requests");assert.equal(await page.locator("#trustContactForm").count(),1,"Trust contact form missing");assert.equal(await page.locator("#trustContactForm [name=consent]").count(),1,"Contact consent missing");await page.waitForSelector("#trust-updates",{timeout:10000});const menu=page.locator("#mnav"),toggle=page.locator(".ham");if(v.name==="mobile"){
assert.equal(await menu.isVisible(),false);await toggle.click();assert.equal(await menu.isVisible(),true);
await page.locator('[data-gss-lang="en"]').click();assert.equal(await menu.isVisible(),false,"Language selection should close the mobile menu");
assert.equal(await page.locator('html').getAttribute("lang"),"en");assert.equal(await page.locator('body').evaluate(e=>e.classList.contains("lang-en")),true);
assert.equal(await page.locator(".hero .hero-reg-pill .hero-pill-verify").count(),1,"English language switch must preserve the hero registration dropdown");
assert.equal(await page.locator(".hero .hero-pill-logo").count(),1,"English language switch must preserve the Trust logo");
assert.equal(await page.locator(".hero-reg-text").innerText(),"Registered Trust • Kashi, Varanasi • Reg. No. 44","English language switch must update only the registration text");
assert.equal(await trustSeal.getAttribute("aria-label"),"Open Trust registration details","English language switch must update the logo's accessible label");
await trustSeal.click();assert.equal(await trustVerify.evaluate(el=>el.open),true,"Registration dropdown must still open after switching to English");await trustSeal.click();assert.equal(await parivarTicker.count(),1,"English language switch must preserve the Seva Parivar marquee");assert.ok(await page.locator("#trustees .parivar-marquee-group:first-child .parivar-chip").count()>=9,"English language switch must preserve the existing Seva Parivar chips");
assert.equal(await page.locator('[data-gss-lang="en"]').getAttribute("aria-pressed"),"true");
for(const selector of ["#seva","#gallery","#stories","#festivals","#trustees","#aarti","#contact",".hero",".verify"]){
const text=await page.locator(selector).innerText();const leaked=text.match(/[\u0900-\u097F]+/g)||[];assert.equal(leaked.length,0,"Hindi text leaked into English view: "+selector+" | Visible text: "+text.slice(0,650));
}
const updatesChromeText=await page.locator("#trust-updates > .wrap").evaluate(el=>Array.from(el.children).slice(0,3).map(node=>node.textContent||"").join(" "));
const updatesChromeHindi=updatesChromeText.match(/[\u0900-\u097F]+/g)||[];
assert.equal(updatesChromeHindi.length,0,"Trust Updates interface labels must follow English; editor-authored D1 update text remains in its authored language");
assert.match(await page.locator("#seva h2").innerText(),/Four service areas/);
const assistancePromo=page.locator("#kashi-assistance-promo");
assert.equal(await assistancePromo.count(),1,"Homepage Kashi Assistance promo must appear exactly once.");
assert.equal(await assistancePromo.locator(".assist-cta").getAttribute("href"),"./kashi-seva-assistance.html","Kashi Assistance promo CTA must retain its canonical internal page destination.");
assert.match(await assistancePromo.locator("h3").innerText(),/Need local assistance during your visit to Kashi\?/,"English promo heading must be correct.");
assert.match(await assistancePromo.locator("p").innerText(),/does not confirm a booking/i,"English promo must preserve the no-booking-confirmation disclosure.");
assert.equal(await assistancePromo.locator(".assist-proof-item").count(),3,"Promo must show all three trust indicators.");
const assistanceGridColumns=await assistancePromo.evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(" ").length);
assert.equal(assistanceGridColumns,v.width<=760?1:3,"Assistance promo must stack on mobile and use the three-part desktop layout.");
assert.equal(await page.locator("#contact h2").innerText(),"Be Part of Seva");
const englishTrusteeText=await page.locator("#trustees .gss-track").innerText();const liveTrusteeRows=(await page.request.get(base+"/api/trust/trustees").then(response=>response.json())).items.filter(item=>item.profile_type==="TRUSTEE");const englishTrusteeIds=await page.locator("#trustees .trustee-dynamic").evaluateAll(es=>es.map(e=>e.dataset.trusteeId));assert.deepEqual(englishTrusteeIds,liveTrusteeRows.map(item=>String(item.id)),"English Trustee UI must exactly match the published API roster and display order");assert.ok(liveTrusteeRows.length>0&&liveTrusteeRows.every(item=>englishTrusteeText.includes(item.full_name_en||item.full_name_hi)),"English Trustee list must show every currently published D1 Trustee name");
await toggle.click();assert.equal(await menu.isVisible(),true);await page.locator('[data-gss-lang="hi"]').click();assert.equal(await menu.isVisible(),false);
assert.equal(await page.locator('html').getAttribute("lang"),"hi");assert.equal(await page.locator('body').evaluate(e=>e.classList.contains("lang-hi")),true);
assert.match(await page.locator("#kashi-assistance-promo .assist-cta").innerText(),/काशी सेवा सहायता देखें/,"Hindi Assistance CTA must remain fully in Hindi.");
assert.equal(await page.locator(".hero .hero-reg-pill .hero-pill-verify").count(),1,"Hindi language switch must preserve the hero registration dropdown");
assert.equal(await page.locator(".hero .hero-pill-logo").count(),1,"Hindi language switch must preserve the Trust logo");
assert.equal(await page.locator(".hero-reg-text").innerText(),"पंजीकृत ट्रस्ट • काशी, वाराणसी • पंजीकरण संख्या 44","Hindi language switch must update only the registration text");
assert.equal(await trustSeal.getAttribute("aria-label"),"ट्रस्ट का पंजीकरण विवरण खोलें","Hindi language switch must restore the Hindi accessible label");
await trustSeal.click();assert.equal(await trustVerify.evaluate(el=>el.open),true,"Registration dropdown must still open after switching to Hindi");await trustSeal.click();assert.equal(await parivarTicker.count(),1,"Hindi language switch must preserve the Seva Parivar marquee");assert.ok(await page.locator("#trustees .parivar-marquee-group:first-child .parivar-chip").count()>=9,"Hindi language switch must preserve the existing Seva Parivar chips");
assert.equal(await page.locator('[data-gss-lang="hi"]').getAttribute("aria-pressed"),"true");
const hindiTrusteeIds=await page.locator("#trustees .trustee-dynamic").evaluateAll(es=>es.map(e=>e.dataset.trusteeId));assert.deepEqual(hindiTrusteeIds,englishTrusteeIds,"Switching Hindi/English must never change the underlying published Trustee identities or order");
const hindiTrusteeText=await page.locator("#trustees .gss-track").innerText();assert.ok(liveTrusteeRows.every(item=>hindiTrusteeText.includes(item.full_name_hi||item.full_name_en)),"Hindi Trustee list must show the current D1 Hindi names for the same published records");
assert.match(await page.locator("#seva h2").innerText(),/चार सेवा-क्षेत्र/);
assert.equal(await page.locator("#contact h2").innerText(),"सेवा से जुड़ें");
await page.reload({waitUntil:"domcontentloaded"});await page.waitForSelector("#trust-updates",{timeout:10000});
assert.equal(await page.locator('html').getAttribute("lang"),"hi","Selected language should persist after reload");
assert.equal(await page.locator('[data-gss-lang="hi"]').getAttribute("aria-pressed"),"true");
}

// Card destinations and profile/photo interactions must be real, not decorative.
// Confirm root-level archive images are published by the staging bundle.
for(const filename of ["1000220813.jpg","1000220844.jpg","1000220854.jpg","1000220880.jpg","1000220882.jpg","1000220922.jpg","1000220924.jpg","1000220926.jpg","1000220944.jpg","1000220946.jpg","1000220974.jpg","1000220980.jpg","1000220982.jpg","1000220986.jpg","1000221006.jpg","1000221010.jpg"]){const response=await page.request.get(base+"/"+filename);assert.equal(response.status(),200,"Archive image missing from staging: "+filename)}
// Open a real album before measuring: collapsed [hidden] grids report unresolved repeat() CSS and zero width.
const firstAlbumButton=page.locator('[data-gss-album="gss-media-annadan"]');
await firstAlbumButton.click();
assert.equal(await page.locator("#gss-media-annadan").isVisible(),true,"First photo album must open before grid measurement");
const gridMetrics=await page.locator("#gss-media-annadan .gss-media-grid").evaluate(el=>{
 const cards=[...el.querySelectorAll(":scope > .gss-media-item")].filter(item=>item.getBoundingClientRect().width>0);
 const columns=new Set(cards.map(item=>Math.round(item.getBoundingClientRect().left)));
 return {columns:getComputedStyle(el).gridTemplateColumns,tracks:columns.size,cardCount:cards.length,viewport:innerWidth,client:document.documentElement.clientWidth,min1080:matchMedia("(min-width:1080px)").matches,coarse:matchMedia("(pointer:coarse)").matches,gridWidth:Math.round(el.getBoundingClientRect().width)};
});
const gridColumns=gridMetrics.tracks;
if(v.name==="mobile")assert.equal(gridColumns,2,"Gallery must use two visible columns on mobile: "+JSON.stringify(gridMetrics));
if(v.name==="desktop")assert.equal(gridColumns,4,"Gallery must use four visible columns on desktop: "+JSON.stringify(gridMetrics));
await firstAlbumButton.click();
assert.equal(await page.locator("#gss-media-annadan").isVisible(),false,"First photo album must collapse when selected again");
// Force lazy Gallery images to load and decode before the broken-image assertion.
// Photo albums start collapsed; category buttons open exactly one section. Video stays open.
assert.equal(await page.locator("#gss-media-archive .gss-media-item").count(),46,"All 46 published Seva photos must remain in the Gallery archive");
assert.equal(await page.locator("#gss-media-annadan .gss-media-item").count(),9,"gss-media-annadan must contain 9 published photos");
assert.equal(await page.locator("#gss-media-ganga-jal .gss-media-item").count(),12,"gss-media-ganga-jal must contain 12 published photos");
assert.equal(await page.locator("#gss-media-events .gss-media-item").count(),6,"gss-media-events must contain 6 published photos");
assert.equal(await page.locator("#gss-media-collaboration .gss-media-item").count(),3,"gss-media-collaboration must contain 3 published photos");
assert.equal(await page.locator("#gss-media-memories .gss-media-item").count(),16,"gss-media-memories must contain 16 published photos");
assert.equal(await page.locator("#gss-media-archive .gss-media-album").count(),6,"Five photo albums and one video album must remain present");
assert.equal(await page.locator("#gss-media-archive .gss-media-nav button[data-gss-album]").count(),5,"Five photo category buttons are required");
assert.equal(await page.locator("#gss-media-video").isVisible(),true,"Video section must stay open");
for(const id of ["gss-media-annadan","gss-media-ganga-jal","gss-media-events","gss-media-collaboration","gss-media-memories"]){
 assert.equal(await page.locator("#"+id).isVisible(),false,"Photo album should start closed: "+id);
 const button=page.locator('[data-gss-album="'+id+'"]');
 await button.click();
 assert.equal(await page.locator("#"+id).isVisible(),true,"Selected photo album did not open: "+id);
 assert.equal(await button.getAttribute("aria-expanded"),"true","Selected album button state not updated: "+id);
 for(const other of ["gss-media-annadan","gss-media-ganga-jal","gss-media-events","gss-media-collaboration","gss-media-memories"]){
  if(other!==id)assert.equal(await page.locator("#"+other).isVisible(),false,"More than one photo album is open");
 }
 assert.equal(await page.locator("#gss-media-video").isVisible(),true,"Video must remain open while photo album changes");
 await page.locator("#"+id+" img").evaluateAll(es=>es.forEach(img=>img.loading="eager"));
 await page.waitForFunction(id=>{const es=[...document.querySelectorAll("#"+id+" .gss-media-item img")];return es.length>0&&es.every(img=>img.complete&&img.naturalWidth>0)},id,{timeout:30000});
}
const lastAlbumButton=page.locator('[data-gss-album="gss-media-memories"]');
await lastAlbumButton.click();
assert.equal(await page.locator("#gss-media-memories").isVisible(),false,"Clicking the active category should collapse it");
assert.equal(await page.locator("#gss-media-video").isVisible(),true,"Video must remain visible when all photo albums are closed");
const gangaAlbumButton=page.locator('[data-gss-album="gss-media-ganga-jal"]');
await gangaAlbumButton.click();
assert.equal(await page.locator("#gss-media-ganga-jal").isVisible(),true,"Ganga and Water album must open before its layout is measured");
const albumGridColumns=await page.locator("#gss-media-ganga-jal .gss-media-grid").evaluate(el=>new Set([...el.querySelectorAll(":scope > .gss-media-item")].filter(item=>item.getBoundingClientRect().width>0).map(item=>Math.round(item.getBoundingClientRect().left))).size);
if(v.name==="mobile")assert.equal(albumGridColumns,2,"Gallery must use two visible columns on mobile");
if(v.name==="desktop")assert.equal(albumGridColumns,4,"Gallery must use four visible columns on desktop");
await gangaAlbumButton.click();
assert.equal(await page.locator("#gss-media-ganga-jal").isVisible(),false,"Ganga and Water album must collapse after layout verification");
assert.equal(await page.locator("#gss-media-video video[controls]").count(),1,"Gallery must have one playable video card");
assert.equal(await page.locator("#gss-media-video video source").count(),2,"Video must offer WebM and MP4 fallbacks");
await page.locator("#gss-media-annadan").evaluate(el=>{el.hidden=false;el.setAttribute("aria-hidden","false")});
await page.locator("#gss-media-archive .gss-media-item img").first().scrollIntoViewIfNeeded();
await page.locator("#gss-media-archive .gss-media-item img").first().click();
assert.equal(await page.locator("#galleryDialog").evaluate(d=>d.open),true,"Archive photo lightbox did not open");
assert.ok((await page.locator("#galleryDialogCaption").innerText()).trim(),"Archive photo lightbox caption missing");
await page.locator("#galleryDialog [data-dialog-close]").click();
const galleryVideo=page.locator("#gss-media-video video");\nassert.equal(await galleryVideo.getAttribute("preload"),"none","Gallery video must not preload media before a visitor chooses Play");\nassert.equal(await galleryVideo.getAttribute("autoplay"),null,"Gallery video must remain user-controlled");\nconst mediaSources=await galleryVideo.locator("source").evaluateAll(es=>es.map(e=>e.getAttribute("src")));
assert.deepEqual(mediaSources,["./assets/video/GSS_Hero_Web_1600x900.webm","./assets/video/GSS_Hero_Web_1600x900.mp4"],"Video source fallbacks changed");
assert.equal(await page.locator("#seva .card-open").count(),4,"All four Seva cards need a visible destination");
assert.equal(await page.locator("#stories .story-open").count(),7,"All seven Seva story cards need an archive action");
assert.equal(await page.locator("#festivals .fest-open").count(),12,"All twelve festival cards need a details action");
assert.equal(await page.locator("#trustees .trustee-open").count(),trusteeApiRows.length,"Every published Trustee must have a View Profile action");
assert.equal(await page.locator("#trustees .av img").count(),trusteeApiRows.filter(x=>x.photo_url).length,"Every D1-published Trustee photo must have a carousel image");
await page.waitForFunction(()=>[...document.querySelectorAll("#trustees .av img")].every(i=>i.complete&&i.naturalWidth>0),null,{timeout:15000});const portraits=await page.locator("#trustees .av img").evaluateAll(es=>es.map(i=>({src:i.getAttribute("src"),loaded:i.complete&&i.naturalWidth>0})));
assert.ok(portraits.every(p=>p.loaded),"Every published Trustee image must load: "+JSON.stringify(portraits));
const destinations=await page.locator("#seva .card-open").evaluateAll(es=>es.map(a=>a.getAttribute("href")));
for(const destination of destinations){const response=await page.request.get(new URL(destination,base).href);assert.equal(response.status(),200,"Seva card destination failed: "+destination)}
const dynamicTrusteeButton=page.locator("#trustees .trustee-open").first();
await dynamicTrusteeButton.click();assert.equal(await page.locator("#trusteeDialog").evaluate(dialog=>dialog.open),true,"Published D1 Trustee profile dialog must open");
assert.ok((await page.locator("#trusteeDialogTitle").innerText()).trim(),"Dynamic Trustee name must render in its profile dialog");
assert.equal(await page.locator("#trusteeDialogBio").count(),1,"Public Trustee profile must show the current-language introduction");
assert.equal(await page.locator("#trusteeDialogHistory,.trustee-history-entry,#trusteeDialogMeta").count(),0,"Public Trustee profile must not render private history, audit changes or update timestamps");
assert.doesNotMatch(await page.locator("#trusteeDialog").innerText(),/Edit history|Profile published|Before:|After:|अद्यतन इतिहास|पहले:|अब:/i,"Private Trustee audit information must never appear in the public profile");
const profileSlug=await dynamicTrusteeButton.getAttribute("data-profile");
const publicHistory=await page.request.get(base+"/api/trust/trustees/"+encodeURIComponent(profileSlug)+"/history");
assert.equal(publicHistory.status(),404,"Trustee edit history API must be private to authenticated Admin");
assert.equal(await page.locator("#trustees .trustee-dynamic").first().evaluate(el=>getComputedStyle(el,"::after").animationName),"gssTrusteeBackgroundZoomOut","Trustee work background must use the slow zoom-out animation");
const backgroundAdminLock=await page.request.get(base+"/api/trust/admin/trustees/TRT-GAJANAND/background");
assert.equal(backgroundAdminLock.status(),401,"Trustee background preview and upload endpoint must require Admin authentication");
await page.locator("#trusteeDialog [data-dialog-close]").click();
const festivalCarousel=page.locator("#festivals .gss-carousel");
await festivalCarousel.scrollIntoViewIfNeeded();
await festivalCarousel.locator(".gss-dots button").first().click();
await page.waitForFunction(()=>{const dots=document.querySelectorAll("#festivals .gss-dots button");return dots.length>0&&dots[0].classList.contains("active")&&document.querySelectorAll("#festivals .gss-dots button.active").length===1;},null,{timeout:3000});
const firstVisibleFestivalButton=page.locator("#festivals .gss-slide").first().locator(".fest-open");
await firstVisibleFestivalButton.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
await page.waitForFunction(()=>{const b=document.querySelector("#festivals .gss-slide .fest-open");if(!b)return false;const r=b.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const hit=document.elementFromPoint(x,y);return r.width>0&&r.height>0&&y>=0&&y<=innerHeight&&(hit===b||b.contains(hit));},null,{timeout:3000});
await firstVisibleFestivalButton.click({timeout:7000});
assert.equal(await page.locator("#festivalDialog").evaluate(d=>d.open),true,"Festival details did not open");
assert.ok(await page.locator("#festivalDialogTitle").innerText());await page.locator("#festivalDialog [data-dialog-close]").click();
await page.locator("#gallery .slide img").first().click();assert.equal(await page.locator("#galleryDialog").evaluate(d=>d.open),true,"Gallery lightbox did not open");
await page.waitForFunction(()=>{const i=document.getElementById("galleryDialogImage");return i.complete&&i.naturalWidth>0;},null,{timeout:10000});assert.ok(await page.locator("#galleryDialogImage").evaluate(i=>i.complete&&i.naturalWidth>0),"Gallery lightbox image failed");await page.locator("#galleryDialog [data-dialog-close]").click();
assert.equal(await page.locator("#stories .story-open").first().getAttribute("href"),"./seva-abhilekh.html");
const car=page.locator("#carousel");
// Legacy Gallery arrows are intentionally hidden in the premium arrow-free design.
// Use the visible dot navigation for this interaction check instead.
await page.locator("#gallery #dots button").nth(1).click();
await page.waitForFunction(()=>document.querySelector("#gallery #dots button.active")===document.querySelector("#gallery #dots button:nth-child(2)"),null,{timeout:3000});
assert.equal(await car.evaluate(e=>e.style.transform),"translateX(-100%)","Visible Gallery dot navigation did not advance to photo two");
const card=page.locator("#acard");assert.equal(await card.isVisible(),false);
// The compact Verification panel is near the top of the page and cannot
// overlap the fixed bottom-right Assistant. Confirm it remains visible there.
const verificationState=await page.evaluate(()=>{
 const f=document.querySelector(".fab").getBoundingClientRect(),r=document.querySelector(".verify").getBoundingClientRect();
 return {overlaps:f.left<r.right&&f.right>r.left&&f.top<r.bottom&&f.bottom>r.top,
  scrollY:window.scrollY,fab:{left:f.left,right:f.right,top:f.top,bottom:f.bottom},verify:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
});
assert.equal(verificationState.overlaps,false,"Verification panel should not overlap the Assistant at the top of the page: "+JSON.stringify(verificationState));
assert.equal(await page.locator(".fab").evaluate(e=>e.classList.contains("gss-fab-hidden")),false,"Assistant should remain visible when the Verification panel does not overlap it");

// The contact form is a real protected region near the page bottom.
// Scroll it into the fixed Assistant's area and require a measured overlap.
await scrollElementInstantly(page,"#contact .contact form","end");
const contactOverlapState=await page.evaluate(()=>{
 const f=document.querySelector(".fab").getBoundingClientRect(),r=document.querySelector("#contact .contact form").getBoundingClientRect();
 return {overlaps:f.width>0&&f.height>0&&r.width>0&&r.height>0&&f.left<r.right&&f.right>r.left&&f.top<r.bottom&&f.bottom>r.top,
  scrollY:window.scrollY,fab:{left:f.left,right:f.right,top:f.top,bottom:f.bottom},contactForm:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
});
if(contactOverlapState.overlaps){
 await page.waitForFunction(()=>document.querySelector(".fab")?.classList.contains("gss-fab-hidden"),null,{timeout:5000});
 assert.equal(await page.locator(".fab").evaluate(e=>e.classList.contains("gss-fab-hidden")),true,"Assistant should hide when measured geometry shows a real contact-form overlap");
}else{
 await page.waitForFunction(()=>!document.querySelector(".fab")?.classList.contains("gss-fab-hidden"),null,{timeout:5000});
 assert.equal(await page.locator(".fab").evaluate(e=>e.classList.contains("gss-fab-hidden")),false,"Assistant must stay visible when measured geometry shows no contact-form overlap: "+JSON.stringify(contactOverlapState));
}
await scrollElementInstantly(page,"#seva","start");
await page.waitForFunction(()=>!document.querySelector(".fab")?.classList.contains("gss-fab-hidden"),null,{timeout:5000});
assert.equal(await page.locator(".fab").evaluate(e=>e.classList.contains("gss-fab-hidden")),false,"Assistant should return outside protected contact details");
const fabBoxBefore=await page.locator(".fab").boundingBox();await page.waitForTimeout(400);const fabBoxAfter=await page.locator(".fab").boundingBox();
assert.ok(fabBoxBefore&&fabBoxAfter&&Math.abs(fabBoxAfter.x-fabBoxBefore.x)<0.5&&Math.abs(fabBoxAfter.y-fabBoxBefore.y)<0.5,"Assistant launcher must remain position-stable for touch/click");
await page.locator(".fab button").click({timeout:5000});assert.equal(await card.isVisible(),true);
await page.locator(".fab button").click({timeout:5000});assert.equal(await card.isVisible(),false);
assert.equal(await page.locator("#contact form").count(),1);
await page.locator("#contact form[data-trust-form='enquiries']").scrollIntoViewIfNeeded();
await testMockedTrustForm(page,"enquiries",{
 full_name:"GSS Staging QA Enquiry",mobile:"0000000000",email:"qa@example.invalid",
 topic:"GENERAL",message:"Automated browser test only. No real customer enquiry."
},"QA-ENQ-UI")}
await page.evaluate(async()=>{const root=document.documentElement;root.style.scrollBehavior="auto";const step=Math.max(240,Math.floor(innerHeight*.7));for(let y=0;y<=root.scrollHeight;y+=step){scrollTo(0,y);await new Promise(r=>setTimeout(r,90))}scrollTo(0,0);await new Promise(r=>setTimeout(r,200))});
const pending=await page.locator(".reveal:not(.visible)").evaluateAll(es=>es.filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility!=="hidden"}).length);assert.equal(pending,0,"Reveal elements stayed hidden");
const broken=await page.evaluate(()=>[...document.images].filter(i=>i.hasAttribute("src")&&i.complete&&i.naturalWidth===0).map(i=>i.currentSrc||i.src));assert.deepEqual(broken,[],"Broken images");assert.deepEqual(bad,[],"Failed same-origin assets");assert.deepEqual(errors,[],"Runtime JS errors");
const routeUrl=new URL(base+route),slug=routeUrl.searchParams.get("slug");const name=routeUrl.pathname==="/"?"home":routeUrl.pathname.slice(1).replace(/\.html$/,"")+(slug?"-"+slug:"");const safeName=name.replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"");await page.screenshot({path:"qa-screenshots/"+v.name+"/"+safeName+".png",fullPage:true,animations:"disabled"});console.log("PASS "+v.name+" "+route)
}catch(e){failures.push(v.name+" "+route+": "+e.message);console.error("FAIL "+v.name+" "+route+": "+e.message)}finally{await page.close()}}await ctx.close()}}finally{await browser.close()}
if(failures.length){console.error(failures.join("\n"));process.exitCode=1}else console.log("PASS: Trust public pages including Kashi Seva Assistance, six-category content, Hindi/English toggle, app CTA, dynamic sitemap, D1-backed form presence, Admin Desk protection, mobile/desktop layout, assets and JS.")
