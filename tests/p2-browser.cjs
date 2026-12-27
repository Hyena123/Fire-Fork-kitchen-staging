'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {createHash}=require('node:crypto');
const app='https://hyena123.github.io/Fire-Fork-kitchen';
const expected={
  "privacy.html": "29df947caaf028a085945ab059836307b380d49a",
  "index.html": "0cc4c93cb6242bea06a148a3670449e2c838f3c2",
  "assets/rosemary-potatoes.png": "36907f0e513b961fc5521770724ac49e44272947",
  "recipe-scaling.js": "19db3b74fc14bcb5a26535c7b7ce2dd27e68b35c",
  "meat-calculator-core.js": "2e8449620494ce7d983bc74051310bff1342c3bb"
};
async function served(url){
 const response=await fetch(url+(url.includes('?')?'&':'?')+'qa=b37c09ad',{cache:'no-store'});
 assert.equal(response.status,200,url);
 return Buffer.from(await response.arrayBuffer());
}
function gitHash(data){
 return createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
}
const amounts=['¼ tsp cumin','⅛ tsp coriander','1¾ tsp olive oil'];
const source={name:'Synthetic measurement check',category:'Test only',status:'Test',url:'https://example.invalid/fixture',equipment:'Skillet',serve:'4',ingredients:['7 lb beef','½ tsp cumin','¼ tsp coriander','1 Tbls olive oil'],steps:[{text:'Add ½ tsp cumin and ¼ tsp coriander.',number:1},{text:'Heat 1 Tbls olive oil. Cook for 2 minutes to 145°F.',number:1}],cookingBlocks:[{kind:'heading',text:'Prepare'},{kind:'step',index:0},{kind:'heading',text:'Cook'},{kind:'step',index:1}],timing:{cook:2}};
const fixture={active:'synthetic-cook',cooks:[{id:'synthetic-cook',snapshot:source,done:[],notes:'synthetic draft',readings:[],started:1700000000000,stage:'Oven'}]};
async function verify(browser,prefix) {
 const base=app+'-staging/'+prefix;
 const key=prefix?'fireFork:p1-p2-uat-v1:':'fireFork:staging-v2:';
 const html=await served(base);
 assert.ok(html.equals(fs.readFileSync(prefix+'index.html')),prefix+' served HTML');
 assert.ok(html.toString().includes("'"+key+"'")&&!html.toString().includes("'fireFork:v2:'"));
 for(const file of ['privacy.html','recipe-scaling.js','meat-calculator-core.js','assets/rosemary-potatoes.png']){
   const url=file.startsWith('assets/')?app+'-staging/'+file:base+file+(file==='recipe-scaling.js'?'?v=spoon-20261208':'');
   assert.equal(gitHash(await served(url)),expected[file],url);
 }
 console.log((prefix||'root')+' served HTML, policy, scripts, storage key and sample image match');
  for(const width of [320,390,1280]){
   const context=await browser.newContext({viewport:{width,height:900},isMobile:false,hasTouch:width<500});
   const page=await context.newPage(), errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('https://accounts.google.com/**',route=>route.abort());
   await page.goto(base+'?qa=b37c09ad',{waitUntil:'load'});
   await page.locator('.home-login').waitFor();
   assert.ok((await page.locator('.home-brand').innerText()).includes('STAGING'));
   assert.ok(await page.locator('.home-example img').evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.locator('#newCook').isVisible(),false);
   // Isolated synthetic local storage only. No OAuth token, remote data or real user account.
   await page.evaluate(data=>{KEY='synthetic-qa';state=data;storeCooks(KEY,state);render();},fixture);
   const ingredients=page.locator('.layout .panel').filter({has:page.getByRole('heading',{name:'Ingredients',exact:true})});
   const steps=page.locator('#cookingChecklist');
   assert.match(await ingredients.innerText(),/½ tsp cumin/);
   await page.locator('#recipeScaleWeight').fill('4');
   await page.getByRole('button',{name:'Apply to recipe',exact:true}).click();
   await page.locator('.scaled-banner').waitFor();
   for(const amount of amounts){assert.ok((await ingredients.innerText()).includes(amount),amount);assert.ok((await steps.innerText()).includes(amount),amount);}
   assert.match(await steps.innerText(),/2 minutes to 145°F/);
   for(const text of ['¼ tsp','⅛ tsp','1¾ tsp','2 minutes','145°F'])assert.equal(await steps.locator('strong').filter({hasText:new RegExp('^'+text+'$')}).count(),1);
   assert.equal(await steps.locator('input[type=checkbox]').count(),2);
   await steps.locator('input[type=checkbox]').first().check();
   await page.waitForFunction(()=>document.querySelector('#cookingProgress').textContent==='1/2');
   await page.locator('#notes').fill('persisted synthetic draft');
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('synthetic-qa')).cooks[0].notes==='persisted synthetic draft');
   const sizes=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,ingredients:getComputedStyle(document.querySelector('.layout .panel .step')).fontSize,steps:getComputedStyle(document.querySelector('#cookingChecklist .step > span:last-child')).fontSize}));
   assert.ok(sizes.scroll<=sizes.width+1,JSON.stringify(sizes));assert.equal(sizes.ingredients,sizes.steps);
   await page.reload({waitUntil:'load'});
   await page.locator('.home-login').waitFor();
   await page.evaluate(()=>{KEY='synthetic-qa';state=readCooks(KEY);render();});
   assert.equal(await page.locator('#recipeScaleWeight').inputValue(),'4');
   assert.equal(await steps.locator('input[type=checkbox]').first().isChecked(),true);
   assert.equal(await page.locator('#notes').inputValue(),'persisted synthetic draft');
   assert.deepEqual(await page.evaluate(()=>state.cooks[0].snapshot.ingredients),source.ingredients);
   await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>window.syntheticClipboard=s}});window.alert=()=>{};window.open=()=>null;});
   await page.getByRole('button',{name:/Copy handoff/}).click();
   const copied=await page.evaluate(()=>window.syntheticClipboard);for(const amount of amounts)assert.ok(copied.includes(amount));
   await page.locator('#openCookReport').click();
   const report=page.locator('#printReport');for(const amount of amounts)assert.ok((await report.innerText()).includes(amount));
   if(width===1280){await page.pdf({path:'/tmp/spoon-report.pdf',format:'Letter'});const pdf=execFileSync('pdftotext',['/tmp/spoon-report.pdf','-'],{encoding:'utf8'});for(const amount of amounts)assert.ok(pdf.includes(amount),amount);console.log('PDF text extraction verified');}
   await page.evaluate(()=>returnToCook());assert.equal(await steps.locator('input[type=checkbox]').first().isChecked(),true);
   await page.getByRole('button',{name:'Original amounts',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('.scaled-banner'));assert.match(await ingredients.innerText(),/½ tsp cumin/);
   // Synthetic data only. Exercise the served index, document reader, checklist and exports.
   await page.evaluate(async()=>{
     const paragraph=(text,style='NORMAL_TEXT',listId)=>({paragraph:{
       paragraphStyle:{namedStyleType:style},...(listId?{bullet:{listId}}:{}),
       elements:[{textRun:{content:text}}]
     }});
     const content=[
       paragraph('Ingredients','HEADING_2'),paragraph('Mix','HEADING_3'),
       paragraph('2 cups flour','NORMAL_TEXT','items'),paragraph('1 tsp syrup','NORMAL_TEXT','items'),
       paragraph('1 cup water','NORMAL_TEXT','items'),paragraph('Batch planning','HEADING_3'),
       paragraph('Use three trays for the larger batch. Keep space between trays.'),
       paragraph('Equipment','HEADING_3'),paragraph('Spoon'),
       paragraph('Cooking steps','HEADING_2'),paragraph('Mix well.','NORMAL_TEXT','method'),
       paragraph('Cook until done.','NORMAL_TEXT','method')
     ];
     const original=apiRead;
     try{
       apiRead=async url=>url.includes('sheets.googleapis.com')?{values:[
         ['Recipe','Google Doc','Cook Time (minutes)','Timing Basis'],
         ['Synthetic batch','https://docs.google.com/document/d/synthetic/edit','6–9 per batch','Total depends on batch count']
       ]}:{tabs:[{title:'Recipe',documentTab:{body:{content}}}]};
       KEY='synthetic-batch';state=emptyState();storeCooks(KEY,state);
       await loadGoogleIndex();await start(remoteRecipes[0].id);
     }finally{apiRead=original}
   });
   const note='Use three trays for the larger batch. Keep space between trays.';
   const inspect=async()=>{
     assert.match(await page.locator('.timing-metric').innerText(),/6–9 min per batch/);
     assert.equal(await page.locator('.timing-total').innerText(),'Not specified');
     assert.deepEqual(await ingredients.locator('.step').allTextContents(),['2 cups flour','1 tsp syrup','1 cup water']);
     assert.equal(await page.locator('.batch-planning p').innerText(),note);
     assert.equal(await steps.locator('input[type=checkbox]').count(),2);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
       [...document.querySelectorAll('.batch-planning,.timing-metric,.timing-detail,.layout .step')].every(e=>e.scrollWidth<=e.clientWidth+1)));
   };
   await inspect();
   await steps.locator('input[type=checkbox]').first().check();
   await page.waitForFunction(()=>document.querySelector('#cookingProgress').textContent==='1/2');
   await page.reload({waitUntil:'load'});
   await page.evaluate(()=>{KEY='synthetic-batch';state=readCooks(KEY);render();});
   await inspect();
   assert.equal(await steps.locator('input[type=checkbox]').first().isChecked(),true);
   const handoffText=await page.evaluate(async()=>{
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>window.syntheticClipboard=s}});
     window.alert=()=>{};window.open=()=>null;await handoff();return window.syntheticClipboard;
   });
   assert.ok(handoffText.includes('Batch planning: '+note));
   assert.ok(handoffText.includes('Cook: 6–9 min per batch'));
   await page.locator('#openCookReport').click();
   assert.ok((await report.innerText()).includes(note));
   assert.ok((await report.innerText()).includes('6–9 min per batch'));
   if(width===1280){
     await page.pdf({path:'/tmp/batch.pdf',format:'Letter'});
     const text=execFileSync('pdftotext',['/tmp/batch.pdf','-'],{encoding:'utf8'}).replace(/\s+/g,' ');
     assert.ok(text.includes(note)&&text.includes('6–9 min per batch'));
     console.log('Saved batch report PDF text verified');
   }
   await page.evaluate(()=>returnToCook());await inspect();
   console.log(width+'px: batch time, distinct items, note, saved progress, report, handoff PASS');
   assert.deepEqual(errors,[]);
   console.log(width+'px: signed-out lock, scaling, emphasis, matching ingredients/steps, layout, checkmarks, saved draft/reopen, PDF content, handoff and restore originals PASS');
   await context.close();
  }
}
(async()=>{
 for(const [file,sha] of Object.entries(expected)){
   assert.equal(gitHash(await served(app+'/'+file)),sha,file);
 }
 console.log('Production HTML, policy, scripts and image match 235abb7c');
 const browser=await chromium.launch({headless:true});
 try{for(const prefix of ['', 'p1-p2-uat/']) await verify(browser,prefix);}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
