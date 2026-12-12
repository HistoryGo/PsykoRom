const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const read=p=>JSON.parse(fs.readFileSync("data/psychology/"+p,"utf8"));
const source=read("psykoakademiet.json").modules;
const metadata=new Set(["id","chapter","theory","phenomenon","tool","level","correct","best","editorial_state","source_urls","target_theory","source_module_id"]);
function validate(a,b,path=[]){
 if(Array.isArray(a)){
  assert.ok(Array.isArray(b),path.join("."));
  assert.equal(b.length,a.length,path.join("."));
  a.forEach((item,i)=>validate(item,b[i],[...path,i]));
 }else if(a!==null&&typeof a==="object"){
  assert.ok(b&&typeof b==="object",path.join("."));
  assert.deepEqual(Object.keys(b).sort(),Object.keys(a).sort(),path.join("."));
  for(const k of Object.keys(a))validate(a[k],b[k],[...path,k]);
 }else if(typeof a==="string"&&!path.some(k=>metadata.has(k))){
  assert.ok(typeof b==="string"&&b.trim(),path.join("."));
  assert.notEqual(b,a,"Untranslated field: "+path.join("."));
 }else assert.equal(b,a,"Metadata mismatch: "+path.join("."));
}
test("English academy modules preserve complete current source structure and assessment keys",()=>{
 const data=read("locales/en/academy-modules.json");
 const catalog=read("locales/en/academy-catalog.json");
 assert.equal(data.locale,"en");
 assert.equal(data.editorial_state,"draft_not_independently_reviewed");
 assert.equal(data.modules.length,source.length);
 assert.equal(new Set(data.modules.map(m=>m.id)).size,data.modules.length);
 for(const original of source.slice(0,6))assert.ok(data.modules.some(m=>m.id===original.id),original.id);
 for(const m of data.modules){
  const original=source.find(t=>t.id===m.id);
  assert.ok(original,m.id);
  validate(original,m,[m.id]);
  const listing=catalog.modules.find(t=>t.id===m.id);
  assert.equal(m.title,listing.title);
  assert.equal(m.goal,listing.goal);
 }
});

const api=require("../js/psykoTheoryLocale.js");
test("runtime integrates all English academy modules in canonical order without mutation",()=>{
 const data=read("locales/en/academy-modules.json"),before=JSON.stringify(source);
 const reversed={...data,modules:[...data.modules].reverse()};
 const bundle=api.combineAcademy("en",source,reversed);
 assert.equal(bundle.byId.size,35);
 assert.deepEqual(bundle.modules.map(m=>m.id),source.map(m=>m.id));
 assert.equal(bundle.byId.get("metode").title,"Psychology as a science");
 assert.equal(JSON.stringify(source),before);
});
test("runtime rejects incomplete, unsafe, changed and untranslated academy records",()=>{
 const data=read("locales/en/academy-modules.json");
 assert.throws(()=>api.combineAcademy("en",source,{...data,modules:data.modules.slice(1)}));
 assert.throws(()=>api.combineAcademy("fr",source,data));
 assert.throws(()=>api.combineAcademy("en",source,{...data,editorial_state:"approved"}));
 const clone=()=>JSON.parse(JSON.stringify(data));
 let x=clone();x.modules[0].questions[0].correct=(x.modules[0].questions[0].correct+1)%3;
 assert.throws(()=>api.combineAcademy("en",source,x));
 x=clone();x.modules[0].lesson.source_urls[0]="https://example.test/";
 assert.throws(()=>api.combineAcademy("en",source,x));
 x=clone();x.modules[0].title=source.find(m=>m.id===x.modules[0].id).title;
 assert.throws(()=>api.combineAcademy("en",source,x));
 x=clone();x.modules[0].goal="";
 assert.throws(()=>api.combineAcademy("en",source,x));
 x=clone();x.modules[1]=x.modules[0];
 assert.throws(()=>api.combineAcademy("en",source,x));
 assert.deepEqual(api.academyPaths("../en"),[]);
 assert.deepEqual(api.academyPaths("nb"),[]);
});
test("academy locale loading is local, cached, and retryable",async()=>{
 const data=read("locales/en/academy-modules.json"),seen=[];
 const root="https://example.test/Psyko/";
 await assert.rejects(api.loadAcademy("en",source,async()=>({ok:false,status:404}),root));
 const fetcher=async url=>{seen.push(url);return {ok:true,json:async()=>data};};
 const first=await api.loadAcademy("en",source,fetcher,root);
 const second=await api.loadAcademy("en",source,fetcher,root);
 assert.equal(first,second);
 assert.equal(first.byId.size,35);
 assert.deepEqual(seen,[root+"data/psychology/locales/en/academy-modules.json"]);
 assert.equal(await api.loadAcademy("fr",source,fetcher,root),null);
 assert.equal(seen.length,1);
});

test("English program preserves all six chapters, 35 modules and canonical exam answer indices",()=>{
 const original=read("psykoakademiet.json"),file=read("locales/en/academy-program.json");
 const before=JSON.stringify(original);
 const bundle=api.combineAcademyProgram("en",original.study_program,original.chapter_exams,file);
 assert.equal(bundle.program.chapters.length,6);
 assert.equal(bundle.exams.length,6);
 assert.equal(bundle.exams.reduce((n,e)=>n+e.questions.length,0),35);
 assert.deepEqual(bundle.program.chapters.flatMap(c=>c.module_ids),original.study_program.chapters.flatMap(c=>c.module_ids));
 for(const [i,e] of bundle.exams.entries()){
  assert.equal(e.id,original.chapter_exams[i].id);
  assert.deepEqual(e.questions.map(q=>[q.correct,q.module_id]),original.chapter_exams[i].questions.map(q=>[q.correct,q.module_id]));
 }
 assert.equal(JSON.stringify(original),before);
});
test("Reject modified program routes, exam answers, review links and incomplete translations",()=>{
 const original=read("psykoakademiet.json"),file=read("locales/en/academy-program.json");
 const validate=x=>api.combineAcademyProgram("en",original.study_program,original.chapter_exams,x);
 const clone=()=>JSON.parse(JSON.stringify(file));
 for(const mutate of [
  x=>x.study_program.chapters[0].module_ids.reverse(),
  x=>x.study_program.chapters[0].reflection_choice.correct=2,
  x=>x.chapter_exams[0].questions[0].correct=2,
  x=>x.chapter_exams[0].questions[0].module_id="other",
  x=>x.chapter_exams.pop(),
  x=>x.study_program.chapters[0].introduction="",
  x=>x.chapter_exams[0].questions[0].prompt=original.chapter_exams[0].questions[0].prompt
 ]){const x=clone();mutate(x);assert.throws(()=>validate(x));}
 assert.throws(()=>api.combineAcademyProgram("fr",original.study_program,original.chapter_exams,file));
});
test("English program loading uses local public data, retries and caches",async()=>{
 const original=read("psykoakademiet.json"),file=read("locales/en/academy-program.json"),seen=[];
 const {study_program:p,chapter_exams:e}=original,root="https://example.test/Psyko/";
 await assert.rejects(api.loadAcademyProgram("en",p,e,async()=>({ok:false,status:404}),root));
 const fetcher=async url=>{seen.push(url);return {ok:true,json:async()=>file};};
 const a=await api.loadAcademyProgram("en",p,e,fetcher,root);
 const b=await api.loadAcademyProgram("en",p,e,fetcher,root);
 assert.equal(a,b);assert.equal(a.exams.length,6);
 assert.deepEqual(seen,[root+"data/psychology/locales/en/academy-program.json"]);
 assert.equal(await api.loadAcademyProgram("fr",p,e,fetcher,root),null);
 assert.equal(seen.length,1);
});
