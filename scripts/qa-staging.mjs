import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const base="https://gss-website-staging.sgangaseva.workers.dev";
const routes=["/","/seva-vistar.html","/sangat-seva.html","/sahyog-kendra.html","/seva-abhilekh.html","/sahyog.html","/trust-admin.html"];
const viewports=[{name:"mobile",width:390,height:844,deviceScaleFactor:2},{name:"desktop",width:1440,height:960,deviceScaleFactor:1}];
const browser=await chromium.launch({headless:true});const failures=[];
try{for(const v of viewports){const ctx=await browser.newContext({viewport:{width:v.width,height:v.height},deviceScaleFactor:v.deviceScaleFactor});await mkdir("qa-screenshots/"+v.name,{recursive:true});
for(const route of routes){const page=await ctx.newPage();const errors=[];const bad=[];page.on("pageerror",e=>errors.push(e.message));page.on("response",r=>{if(new URL(r.url()).origin===new URL(base).origin&&r.status()>=400)bad.push(r.status()+" "+r.url())});
try{const response=await page.goto(base+route,{waitUntil:"domcontentloaded",timeout:45000});assert.equal(response&&response.status(),200,"HTTP failure");await page.waitForTimeout(500);
const s=await page.evaluate(()=>({title:document.title,h1:document.querySelectorAll("h1").length,w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth,b:document.body.getBoundingClientRect().width}));assert.ok(s.title);assert.equal(s.h1,1);assert.ok(s.w<=s.v+2,"Horizontal overflow "+s.w+"/"+s.v);assert.ok(Math.abs(s.b-s.v)<=2,"Body width mismatch");
if(route==="/sangat-seva.html"){assert.equal(await page.locator('form[data-trust-form="volunteers"]').count(),1,"Volunteer form missing")}if(route==="/seva-vistar.html"){assert.equal(await page.locator('form[data-trust-form="seva-requests"]').count(),1,"Seva request form missing")}if(route==="/trust-admin.html"){assert.equal(await page.locator("#loginForm").count(),1,"Trust Admin login missing");assert.equal(await page.locator("#loginView").isVisible(),true,"Trust Admin login should be visible before authentication");assert.equal(await page.locator("#appView").isVisible(),false,"Trust Admin data should remain hidden before authentication")}if(route==="/"){assert.equal(await page.locator("#trustContactForm").count(),1,"Trust contact form missing");assert.equal(await page.locator("#trustContactForm [name=consent]").count(),1,"Contact consent missing");await page.waitForSelector("#trust-updates",{timeout:10000});const menu=page.locator("#mnav"),toggle=page.locator(".ham");if(v.name==="mobile"){
assert.equal(await menu.isVisible(),false);await toggle.click();assert.equal(await menu.isVisible(),true);
await page.locator('[data-gss-lang="en"]').click();assert.equal(await menu.isVisible(),false,"Language selection should close the mobile menu");
assert.equal(await page.locator('html').getAttribute("lang"),"en");assert.equal(await page.locator('body').evaluate(e=>e.classList.contains("lang-en")),true);
assert.equal(await page.locator('[data-gss-lang="en"]').getAttribute("aria-pressed"),"true");
for(const selector of ["#seva","#gallery","#stories","#festivals","#trustees","#aarti","#contact","#trust-updates",".hero",".verify"]){
const text=await page.locator(selector).innerText();const leaked=text.match(/[\u0900-\u097F]+/g)||[];assert.equal(leaked.length,0,"Hindi text leaked into English view: "+selector+" | Visible text: "+text.slice(0,650));
}
assert.match(await page.locator("#seva h2").innerText(),/Four service areas/);
assert.equal(await page.locator("#contact h2").innerText(),"Be Part of Seva");
await toggle.click();assert.equal(await menu.isVisible(),true);await page.locator('[data-gss-lang="hi"]').click();assert.equal(await menu.isVisible(),false);
assert.equal(await page.locator('html').getAttribute("lang"),"hi");assert.equal(await page.locator('body').evaluate(e=>e.classList.contains("lang-hi")),true);
assert.equal(await page.locator('[data-gss-lang="hi"]').getAttribute("aria-pressed"),"true");
assert.match(await page.locator("#seva h2").innerText(),/चार सेवा-क्षेत्र/);
assert.equal(await page.locator("#contact h2").innerText(),"सेवा से जुड़ें");
await page.reload({waitUntil:"domcontentloaded"});await page.waitForSelector("#trust-updates",{timeout:10000});
assert.equal(await page.locator('html').getAttribute("lang"),"hi","Selected language should persist after reload");
assert.equal(await page.locator('[data-gss-lang="hi"]').getAttribute("aria-pressed"),"true");
}
const car=page.locator("#carousel"),before=await car.evaluate(e=>e.style.transform);await page.locator(".carousel-btn.next").click();assert.notEqual(await car.evaluate(e=>e.style.transform),before,"Carousel did not advance");const card=page.locator("#acard");assert.equal(await card.isVisible(),false);await page.locator(".fab button").evaluate(el=>el.click());assert.equal(await card.isVisible(),true);await page.locator(".fab button").evaluate(el=>el.click());assert.equal(await card.isVisible(),false);assert.ok(await page.locator("#contact form").count())}
await page.evaluate(async()=>{const root=document.documentElement;root.style.scrollBehavior="auto";const step=Math.max(240,Math.floor(innerHeight*.7));for(let y=0;y<=root.scrollHeight;y+=step){scrollTo(0,y);await new Promise(r=>setTimeout(r,90))}scrollTo(0,0);await new Promise(r=>setTimeout(r,200))});
const pending=await page.locator(".reveal:not(.visible)").evaluateAll(es=>es.filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=="none"&&s.visibility!=="hidden"}).length);assert.equal(pending,0,"Reveal elements stayed hidden");
const broken=await page.evaluate(()=>[...document.images].filter(i=>i.hasAttribute("src")&&i.complete&&i.naturalWidth===0).map(i=>i.currentSrc||i.src));assert.deepEqual(broken,[],"Broken images");assert.deepEqual(bad,[],"Failed same-origin assets");assert.deepEqual(errors,[],"Runtime JS errors");
const name=route==="/"?"home":route.slice(1).replace(".html","");await page.screenshot({path:"qa-screenshots/"+v.name+"/"+name+".png",fullPage:true,animations:"disabled"});console.log("PASS "+v.name+" "+route)
}catch(e){failures.push(v.name+" "+route+": "+e.message);console.error("FAIL "+v.name+" "+route+": "+e.message)}finally{await page.close()}}await ctx.close()}}finally{await browser.close()}
if(failures.length){console.error(failures.join("\n"));process.exitCode=1}else console.log("PASS: seven Trust pages, D1-backed form presence, public updates feed, unauthenticated Admin Desk lock, mobile/desktop layout, assets and JS.")
