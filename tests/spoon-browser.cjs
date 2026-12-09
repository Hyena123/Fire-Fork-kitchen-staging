'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const production=process.env.TARGET==='production';
const base=production?'https://hyena123.github.io/Fire-Fork-kitchen/':'https://hyena123.github.io/Fire-Fork-kitchen-staging/p1-p2-uat/';
const expectedHtml=fs.readFileSync('p1-p2-uat/index.html','utf8');
const expectedScript=fs.readFileSync('p1-p2-uat/recipe-scaling.js','utf8');
const normalized=s=>s.replace(/\r\n/g,'\n');
const expected=production?expectedHtml.replace('P1 &amp; P2 UAT · STAGING','FIRE-FORK KITCHEN').replace("'fireFork:p1-p2-uat-v1:'","'fireFork:v2:'"):expectedHtml;
const amounts=['¼ tsp cumin','⅛ tsp coriander','1¾ tsp olive oil'];
const source={name:'Synthetic measurement check',category:'Test only',status:'Test',url:'https://example.invalid/fixture',equipment:'Skillet',serve:'4',ingredients:['7 lb beef','½ tsp cumin','¼ tsp coriander','1 Tbls olive oil'],steps:[{text:'Add ½ tsp cumin and ¼ tsp coriander.',number:1},{text:'Heat 1 Tbls olive oil. Cook for 2 minutes to 145°F.',number:1}],cookingBlocks:[{kind:'heading',text:'Prepare'},{kind:'step',index:0},{kind:'heading',text:'Cook'},{kind:'step',index:1}],timing:{cook:2}};
const fixture={active:'synthetic-cook',cooks:[{id:'synthetic-cook',snapshot:source,done:[],notes:'synthetic draft',readings:[],started:1700000000000,stage:'Oven'}]};
(async()=>{
 const htmlResponse=await fetch(base+'?verify=spoon-20261208');assert.equal(htmlResponse.status,200);assert.equal(normalized(await htmlResponse.text()),normalized(expected));
 const scriptResponse=await fetch(base+'recipe-scaling.js?v=spoon-20261208');assert.equal(scriptResponse.status,200);assert.equal(normalized(await scriptResponse.text()),normalized(expectedScript));
 console.log('Served HTML and versioned script match expected candidate');
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,1280]){
   const context=await browser.newContext({viewport:{width,height:900},isMobile:false,hasTouch:width<500});
   const page=await context.newPage(), errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('https://accounts.google.com/**',route=>route.abort());
   await page.goto(base+'?verify=spoon-20261208',{waitUntil:'load'});
   await page.getByText('You’re signed out',{exact:true}).waitFor();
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
   await page.getByText('You’re signed out',{exact:true}).waitFor();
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
   assert.deepEqual(errors,[]);
   console.log(width+'px: signed-out lock, scaling, emphasis, matching ingredients/steps, layout, checkmarks, saved draft/reopen, PDF content, handoff and restore originals PASS');
   await context.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
