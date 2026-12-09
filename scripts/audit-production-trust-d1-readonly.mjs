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
 const allProviderTables=await sql(db,"SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
 const providerInternalTables=allProviderTables.filter(t=>t.name==="_cf_KV").map(t=>t.name);
 const tables=allProviderTables.filter(t=>t.name!=="_cf_KV");
 const names=new Set(tables.map(t=>t.name));
 const present=relevant.filter(name=>names.has(name));
 const migrationRows=names.has("d1_migrations")?await sql(db,"SELECT name FROM d1_migrations ORDER BY name"):[];
 const tableDetails=[];
 for(const table of tables){
  const tableName=String(table.name||"");
  const escapedIdentifier='"'+tableName.replace(/"/g,'""')+'"';
  const escapedLiteral=tableName.replace(/'/g,"''");
  let rowCount=null,countError=null,columns=[],columnsError=null,foreignKeys=[],foreignKeysError=null;
  try{
   const rows=await sql(db,"SELECT COUNT(*) AS count FROM "+escapedIdentifier);
   rowCount=Number(rows[0]?.count??0);
  }catch(error){countError=String(error?.message||error).slice(0,500);}
  try{
   columns=await sql(db,"SELECT cid,name,type,\"notnull\" AS not_null,dflt_value,pk FROM pragma_table_info('"+escapedLiteral+"') ORDER BY cid");
  }catch(error){columnsError=String(error?.message||error).slice(0,500);}
  try{
   foreignKeys=await sql(db,"SELECT id,seq,\"table\" AS referenced_table,\"from\" AS from_column,\"to\" AS to_column,on_update,on_delete,match FROM pragma_foreign_key_list('"+escapedLiteral+"') ORDER BY id,seq");
  }catch(error){foreignKeysError=String(error?.message||error).slice(0,500);}
  tableDetails.push({
   table_name:tableName,
   create_sql:table.sql||"",
   row_count:rowCount,
   row_count_error:countError,
   columns,
   columns_error:columnsError,
   foreign_keys:foreignKeys,
   foreign_keys_error:foreignKeysError
  });
 }
 const schemaObjects=await sql(db,"SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> '_cf_KV' AND type IN ('index','view','trigger') ORDER BY type,name");
 const trustCounts={};
 for(const table of present.filter(name=>name!=="d1_migrations")){
  if(table==="trust_trustees"){
   trustCounts[table]=await sql(db,"SELECT profile_type,status,COUNT(*) AS count FROM trust_trustees GROUP BY profile_type,status ORDER BY profile_type,status");
  }else{
   const detail=tableDetails.find(item=>item.table_name===table);
   trustCounts[table]=[{count:detail?.row_count}];
  }
 }
 const schema=tableDetails.filter(t=>relevant.includes(t.table_name)).map(t=>({name:t.table_name,definition:t.create_sql}));
 const runtimeTablesPresent=runtimeRequired.filter(name=>names.has(name));
 reports.push({
  database_name:db.name,
  database_id:db.uuid,
  database_version:db.version||null,
  provider_reported_table_count:db.num_tables??null,
  actual_table_count:tableDetails.length,
  provider_internal_tables_excluded:providerInternalTables,
  trust_tables_present:present,
  trust_schema_complete:["trust_enquiries","trust_volunteer_applications","trust_seva_requests","trust_messages","trust_updates","trust_trustees"].every(x=>names.has(x)),
  trust_runtime_tables_present:runtimeTablesPresent,
  trust_runtime_schema_complete:runtimeRequired.every(x=>names.has(x)),
  all_table_details:tableDetails,
  schema_objects:schemaObjects,
  trust_schema:schema,
  trust_migrations:migrationRows.map(row=>row.name),
  aggregate_counts:trustCounts
 });
}
const bucketPayload=await request("/accounts/"+accountId+"/r2/buckets?per_page=100");
const bucketRows=Array.isArray(bucketPayload.result)?bucketPayload.result:(Array.isArray(bucketPayload.result?.buckets)?bucketPayload.result.buckets:[]);
const buckets=bucketRows.map(b=>({name:b.name,created_on:b.creation_date||null}));
const report={
 audit_time_utc:new Date().toISOString(),
 read_only:true,
 statement_scope:"Cloudflare GET requests, sqlite_master metadata and SELECT-only row counts/table-valued schema metadata. No record values, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, migration, D1 writes, R2 objects or secret values were accessed. Provider-managed _cf_KV tables are identified and excluded from user-table SQL.",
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
const totalTables=reports.reduce((sum,item)=>sum+item.actual_table_count,0);
const totalCountErrors=reports.reduce((sum,item)=>sum+item.all_table_details.filter(t=>t.row_count_error).length,0);
const totalColumnErrors=reports.reduce((sum,item)=>sum+item.all_table_details.filter(t=>t.columns_error).length,0);
await fs.writeFile(process.env.GITHUB_STEP_SUMMARY,[
"## Full read-only D1 inventory",
"",
"Databases checked: **"+reports.length+"** · User tables enumerated: **"+totalTables+"** · Provider internal tables excluded: **"+reports.reduce((sum,item)=>sum+item.provider_internal_tables_excluded.length,0)+"**",
"Row-count query errors: **"+totalCountErrors+"** · Column metadata errors: **"+totalColumnErrors+"**",
"Production Trust runtime schema candidates (not yet authorized): **"+report.production_trust_db_candidates.length+"**",
"Candidate status requires separate ownership, media, backup and rollback review.",
"R2 buckets: **"+buckets.length+"**",
"",
...reports.map(x=>"- **"+x.database_name+"** · "+x.database_id+" · "+x.actual_table_count+" user tables · Trust runtime "+x.trust_runtime_tables_present.length+"/8"),
"",
"R2: "+buckets.map(x=>x.name).join(", "),
"",
"Only schema metadata, aggregate row counts and migration names were collected. No table row values or personal data were read. No writes were performed."
].join("\\n")+"\\n",{flag:"a"});
console.log("PASS: full read-only D1 audit completed for "+reports.length+" databases and "+totalTables+" user tables.");
for(const x of reports)console.log(x.database_name+": "+x.actual_table_count+" tables; Trust runtime "+x.trust_runtime_tables_present.length+"/8");
console.log("Row-count errors: "+totalCountErrors+"; column metadata errors: "+totalColumnErrors);
console.log("Production Trust runtime schema candidates: "+report.production_trust_db_candidates.length);
