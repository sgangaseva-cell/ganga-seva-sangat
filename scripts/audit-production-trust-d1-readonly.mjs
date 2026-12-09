const token=process.env.CLOUDFLARE_API_TOKEN;
const zoneId="b4914b66a3fa479a1d9dc4d888392f18";
const api="https://api.cloudflare.com/client/v4";
if(!token)throw new Error("CLOUDFLARE_API_TOKEN is required.");
async function request(path,method="GET",body){
 const response=await fetch(api+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 const raw=await response.text();let data;
 try{data=JSON.parse(raw)}catch{throw new Error("Cloudflare returned non-JSON HTTP "+response.status+" for "+path)}
 if(!response.ok||data.success!==true)throw new Error("Cloudflare API failed "+method+" "+path+" HTTP "+response.status+": "+JSON.stringify(data.errors||data).slice(0,1200));
 return data;
}
const zone=await request("/zones/"+zoneId);
const accountId=zone.result?.account?.id;
if(accountId!=="bbc6849ddd983e1ba61747f0a5984b02")throw new Error("GSS Cloudflare account mismatch; audit stopped.");
const dbPayload=await request("/accounts/"+accountId+"/d1/database?per_page=100");
const databases=Array.isArray(dbPayload.result)?dbPayload.result:[];
async function sql(db,query){
 const statement=String(query||"").trim();
 if(!/^SELECT\b/i.test(statement)||statement.includes(";")){
  throw new Error("Read-only Production D1 audit permits exactly one SELECT statement; rejected query for "+db.name+".");
 }
 const payload=await request("/accounts/"+accountId+"/d1/database/"+db.uuid+"/query","POST",{sql:statement,params:[]});
 const first=Array.isArray(payload.result)?payload.result[0]:payload.result;
 if(!first||first.success===false)throw new Error("D1 SELECT failed for "+db.name+": "+JSON.stringify(payload.errors||first?.error||{}));
 return Array.isArray(first.results)?first.results:[];
}
const relevant=["audit_logs","trust_enquiries","trust_volunteer_applications","trust_seva_requests","trust_messages","trust_updates","trust_trustees","trust_ai_daily_usage","d1_migrations"];
const runtimeRequired=["audit_logs","trust_enquiries","trust_volunteer_applications","trust_seva_requests","trust_messages","trust_updates","trust_trustees","trust_ai_daily_usage"];
const reports=[];
for(const db of databases){
 const tables=await sql(db,"SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
 const names=new Set(tables.map(t=>t.name));
 const present=relevant.filter(name=>names.has(name));
 const migrationRows=names.has("d1_migrations")?await sql(db,"SELECT name FROM d1_migrations ORDER BY name"):[];
 const trustCounts={};
 for(const table of present.filter(name=>name!=="d1_migrations")){
  if(table==="trust_trustees"){
   trustCounts[table]=await sql(db,"SELECT profile_type,status,COUNT(*) AS count FROM trust_trustees GROUP BY profile_type,status ORDER BY profile_type,status");
  }else{
   trustCounts[table]=await sql(db,"SELECT COUNT(*) AS count FROM "+table);
  }
 }
 const schema= tables.filter(t=>relevant.includes(t.name)).map(t=>({name:t.name,definition:t.sql}));
 const runtimeTablesPresent=runtimeRequired.filter(name=>names.has(name));
 reports.push({
  database_name:db.name,
  database_id:db.uuid,
  trust_tables_present:present,
  trust_schema_complete:["trust_enquiries","trust_volunteer_applications","trust_seva_requests","trust_messages","trust_updates","trust_trustees"].every(x=>names.has(x)),
  trust_runtime_tables_present:runtimeTablesPresent,
  trust_runtime_schema_complete:runtimeRequired.every(name=>names.has(name)),
  trust_schema: schema,
  trust_migrations: migrationRows.map(row=>row.name),
  aggregate_counts:trustCounts
 });
}
const bucketPayload=await request("/accounts/"+accountId+"/r2/buckets?per_page=100");
const buckets=(Array.isArray(bucketPayload.result)?bucketPayload.result:[]).map(b=>({name:b.name,created_on:b.creation_date||null}));
const report={
 audit_time_utc:new Date().toISOString(),
 read_only:true,
 statement_scope:"SELECT and sqlite_master metadata only; no record values, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, migration, or D1 writes.",
 zone:zone.result?.name||"gangasevasangat.com",
 account_id:accountId,
 databases:reports,
 r2_buckets:buckets,
 production_trust_db_candidates:reports.filter(x=>{
  const name=String(x.database_name||"").toLowerCase();
  return x.trust_runtime_schema_complete&&!["staging","stage","rc","release-candidate","dev","test"].some(tag=>name.includes(tag));
 }).map(x=>({name:x.database_name,id:x.database_id,aggregate_counts:x.aggregate_counts,trust_migrations:x.trust_migrations,trust_runtime_tables_present:x.trust_runtime_tables_present}))
};
const fs=await import("node:fs/promises");
await fs.writeFile("production-trust-d1-audit.json",JSON.stringify(report,null,2)+"\n","utf8");
await fs.writeFile(process.env.GITHUB_STEP_SUMMARY,[
"## Production Trust D1 candidate audit (read-only)",
"",
"Databases checked: **"+reports.length+"**",
"Production Trust runtime schema candidates (not yet authorized): **"+report.production_trust_db_candidates.length+"**",
"Candidate status requires separate data-ownership, media and rollback review.",
"R2 buckets: **"+buckets.length+"**",
"",
...reports.map(x=>"- **"+x.database_name+"** · "+x.database_id+" · Trust runtime tables "+x.trust_runtime_tables_present.length+"/8 · "+(x.trust_runtime_schema_complete?"complete runtime schema":"incomplete runtime schema")),
"",
"R2: "+buckets.map(x=>x.name).join(", "),
"",
"Only schema metadata, migration names and aggregate row counts were queried. No row contents or personal data were read. No writes were performed."
].join("\n")+"\n",{flag:"a"});
console.log("PASS: read-only D1 audit completed for "+reports.length+" databases.");
for(const x of reports)console.log(x.database_name+": "+x.trust_runtime_tables_present.length+"/8 Trust runtime tables; complete="+x.trust_runtime_schema_complete);
console.log("Production Trust runtime schema candidates: "+report.production_trust_db_candidates.length);
