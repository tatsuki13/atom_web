import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const trendSource = (await readFile(new URL('../admin-web/state-trend.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const topicSource = (await readFile(new URL('../admin-web/topic-genres.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const interestSource = (await readFile(new URL('../admin-web/interest-registry.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const memorySource = (await readFile(new URL('../admin-web/memory-list.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const physicalSource = (await readFile(new URL('../admin-web/physical-history.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const timelineSource = (await readFile(new URL('../admin-web/physical-timeline.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const timelineLoaderSource = (await readFile(new URL('../admin-web/physical-timeline-loader.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const source = trendSource + '\n' + topicSource + '\n' + interestSource + '\n' + memorySource + '\n' + physicalSource + '\n' + timelineSource + '\n' + timelineLoaderSource + '\n' + (await readFile(new URL('../admin-web/app.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'');
class Element {
  hidden = false; disabled = false; value = ''; textContent = ''; children = []; attributes = {}; listeners = {};
  style = {values:{},setProperty(key,value){this.values[key]=value;}}; classList = {toggle(){}};
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children = nodes;}
  setAttribute(key,value){this.attributes[key] = value;}
  getAttribute(key){return this.attributes[key] ?? null;}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.tagName===selector ? [child] : []),...child.querySelectorAll(selector)]);}
  addEventListener(name,fn){this.listeners[name] = fn;}
  setCustomValidity(message){this.validationMessage=message;}
  reportValidity(){}
  focus(){this.focused=true;}
  showPopover(){this.popoverOpen=true;}
  hidePopover(){this.popoverOpen=false;}
  getBoundingClientRect(){return {left:400,top:500,bottom:510,width:100,height:100};}
  querySelector(selector){return this.children.find(child=>child.className===selector.slice(1)) ?? this.children.map(child=>child.querySelector(selector)).find(Boolean);}
}
const tick = () => new Promise(resolve => setImmediate(resolve));
async function setup(admin = true) {
  const nodes = new Map(), requests = [], healthRequests = [];
  const el = id => {if (!nodes.has(id)) nodes.set(id,new Element());return nodes.get(id);};
  el('results').hidden = true; el('viewer').hidden = true;
  el('body-panel').hidden = true;
  let tokenListener;
  const context = {
    innerWidth:1280,innerHeight:900,addEventListener(){},
    document:{getElementById:el,createElement:tag => Object.assign(new Element(), {tagName:tag}),createElementNS:(_ns,tag) => Object.assign(new Element(), {tagName:tag})},Date,Number,String,
    fetch:async () => ({ok:true,json:async () => ({projectId:'test',apiKey:'test'})}),
    initializeApp:() => ({}),getAuth:() => ({}),setPersistence:async () => {},browserSessionPersistence:{},
    getFunctions:() => ({}),httpsCallable:(_functions,name) => {
      assert.equal(name,'adminConversationViewer');
      return data => new Promise((resolve,reject) => requests.push({name,data,resolve,reject}));
    },
    getDocFromServer:async()=>({exists:()=>false}),doc:(_db,...parts)=>({path:parts.join('/')}),
    getFirestore:()=>({}),collection:(_db,...parts)=>({path:parts.join('/')}),
    where:(field,operator,value)=>({kind:'where',field,operator,value}),
    orderBy:(field,direction)=>({kind:'orderBy',field,direction}),limit:value=>({kind:'limit',value}),
    query:(target,...constraints)=>({target,constraints}),
    getDocsFromServer:query=>new Promise((resolve,reject)=>healthRequests.push({query,resolve,reject})),
    signInWithEmailAndPassword:async () => {},signOut:async () => tokenListener(null),
    onIdTokenChanged:(_auth,fn) => {tokenListener=fn;fn({uid:'admin-a',getIdTokenResult:async () => ({claims:{admin}})});},
  };
  vm.runInNewContext(source,context); await tick();
  return {el,requests,healthRequests,context,tokenListener,submit:() => el('search-form').listeners.submit({preventDefault(){}})};
}
const sample = uid => ({uid,loginId:uid,date:'2026-10-13',conversationId:'c1',conversations:[{id:'c1',title:'会話',messageCount:2}],
  memories:[{content:'<img src=x onerror=alert(1)>'}],interestKeywords:[],emotionState:{positive_affect:.7,anxiety:null},physicalSignals:null});
const healthSnapshot = (id,data) => ({docs:id ? [{id,data:()=>data}] : []});
const descendants = node => [node,...node.children.flatMap(descendants)];

test('reply inspection connects literal reply, frozen emotions, exact guidance, prompt and regeneration results',async()=>{
  const {el,requests,submit,tokenListener}=await setup();el('target-login-id').value='target';submit();
  const keys=['positive_affect','interest','anxiety','loneliness','valence','arousal','energy','motivation'];
  const trace={version:'reply-generation-v1',replyToMessageId:'current',path:'text',model:'test-generation-model',generationSource:'openai',historyMessageCount:3,memoryCount:1,
    emotionPrompt:'<script>保存された感情の指示</script>',attempts:[{attempt:1,result:'rejected',reason:'memory_save_notice_invalid'},{attempt:2,result:'accepted',reason:null}],deliveryStatus:'completed',validationReason:null};
  requests[0].resolve({data:{...sample('target'),emotionHistory:[{id:'current',conversationId:'c1',createdAt:'2026-11-19T01:00:00Z',content:'今はもう安心した',emotionState:{anxiety:-1},
    emotionReplyContext:{version:'emotion-reply-v1',replyToMessageId:'current',source:'previous',sourceMessageId:'earlier',observedAt:'2026-11-19T00:59:00Z',generationSource:'openai',
      sourceContent:'明日がとても不安',scores:Object.fromEntries(keys.map(key=>[key,key==='anxiety'?.75:null])),strategies:['organize_concern'],guidance:['本人が望むときに心配を一つずつ整理する。'],explanations:{anxiety:{excerpt:'とても不安',summary:'強い不安の表明。'}}},
    reply:{id:'response',content:'<img src=x onerror=alert(1)>覚えておくね。',createdAt:'2026-11-19T01:00:01Z',trace}}]}});await tick();
  const panel=descendants(el('state-trend')).find(node=>node.className==='emotion-reply-context');
  const nodes=descendants(panel),text=nodes.map(node=>node.textContent).join(' ');
  assert.match(text,/実際の返答/);assert.ok(text.includes('明日がとても不安'));assert.match(text,/不安 \+0.75/);assert.doesNotMatch(text,/不安 −1.00/);
  assert.ok(text.includes('本人が望むときに心配を一つずつ整理する。'));assert.ok(text.includes('強い不安の表明。'));
  assert.match(text,/test-generation-model/);assert.match(text,/1回目：検証で不採用/);assert.match(text,/2回目：検証に合格/);
  assert.ok(nodes.some(node=>node.tagName==='pre' && node.textContent===trace.emotionPrompt));
  assert.equal(nodes.some(node=>node.tagName==='script' || node.tagName==='img'),false);
  assert.equal(descendants(nodes.find(node=>node.className==='reply-emotion-table')).filter(node=>node.tagName==='tr').length,9);
  await tokenListener(null);assert.equal(el('state-trend').children.length,0);
});

test('fallback and safety reply inspection preserves actual recorded outcome without claiming successful generation',async()=>{
  const {el,requests,submit}=await setup();el('target-login-id').value='target';submit();
  const trace={version:'reply-generation-v1',replyToMessageId:'fallback',path:'text',model:'test-model',generationSource:'fallback',historyMessageCount:0,memoryCount:0,
    emotionPrompt:null,attempts:[{attempt:1,result:'error',reason:'generation_error'}],deliveryStatus:'completed',validationReason:null};
  requests[0].resolve({data:{...sample('target'),emotionHistory:[
    {id:'safety',conversationId:'c1',createdAt:'2026-11-19T01:00:00Z',emotionState:null,reply:{content:'安全対応の返答',trace:{...trace,replyToMessageId:'safety',path:'safety',generationSource:'safety',model:null,attempts:[]}}},
    {id:'fallback',conversationId:'c1',createdAt:'2026-11-19T01:01:00Z',emotionState:null,reply:{content:'代替の返答',trace}},
  ]}});await tick();
  const panel=()=>descendants(el('state-trend')).find(node=>node.className==='emotion-reply-context');
  const text=()=>descendants(panel()).map(node=>node.textContent).join(' ');
  assert.match(text(),/生成APIの呼び出しに失敗/);assert.match(text(),/代替文を返しました/);
  descendants(el('state-trend')).find(node=>node.textContent==='前へ').listeners.click();
  assert.match(text(),/安全対応のため、感情ベクトルを参照せず/);assert.match(text(),/安全対応の専用返答/);
  assert.doesNotMatch(text(),/生成APIの呼び出しに失敗/);
});

test('emotion evidence renders stored explanations and literal quotes in all-axis details and held-point popups',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const excerpt='<img src=x onerror=alert(1)>';
  const summary='花を見て楽しいと現在の喜びを述べているため。';
  const original={id:'origin',conversationId:'c1',createdAt:'2026-11-19T01:00:00Z',content:excerpt+'楽しい',
    emotionState:{positive_affect:.5,_analysis:{version:'context-v4',source:'openai',axes:{positive_affect:{status:'estimated',reason:'estimated',previousMessageId:null,explanation:{excerpt,summary}}}}}};
  const pending={id:'held',conversationId:'c1',createdAt:'2026-11-19T01:01:00Z',content:'うん',
    emotionState:{positive_affect:null,_analysis:{version:'context-v4',source:'openai',axes:{positive_affect:{status:'unestimated',reason:'insufficient_evidence',previousMessageId:null}}}}};
  requests[0].resolve({data:{...sample('target'),emotionHistory:[original,pending]}});await tick();
  const nodes=()=>descendants(el('state-trend'));
  const panel=()=>nodes().find(node=>node.className==='emotion-explanations');
  const text=()=>descendants(panel()).map(node=>node.textContent).join(' ');
  assert.match(text(),/感情推定の根拠（8軸）/);assert.match(text(),/今回の発話の推定理由ではありません/);
  assert.ok(text().includes(summary));
  assert.equal(descendants(panel()).filter(node=>node.className==='emotion-explanation-row').length,8);
  assert.equal(descendants(panel()).find(node=>node.className==='emotion-evidence-quote').textContent,excerpt);
  assert.equal(nodes().some(node=>node.tagName==='img'),false);
  nodes().find(node=>node.attributes.points!==undefined && node.attributes.role==='button').listeners.click();
  const popup=el('state-trend').querySelector('.trend-popover');
  assert.ok(descendants(popup).some(node=>node.textContent===summary));
  const slider=nodes().find(node=>node.id==='trend-position');slider.value='0';slider.listeners.input();
  assert.ok(text().includes(summary));assert.doesNotMatch(text(),/今回の発話の推定理由ではありません/);
});

test('old or ungrounded emotion reasons are marked unavailable without breaking the chart',async()=>{
  const {el,requests,submit}=await setup();el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:[{id:'old',conversationId:'c1',createdAt:'2026-11-19T01:00:00Z',content:'こんにちは',
    emotionState:{positive_affect:.5,_analysis:{version:'context-v4',source:'openai',axes:{positive_affect:{status:'estimated',explanation:{excerpt:'存在しない発言',summary:'表示してはいけない理由'}}}}}}]}});await tick();
  const nodes=descendants(el('state-trend'));
  const panel=nodes.find(node=>node.className==='emotion-explanations');
  const text=descendants(panel).map(node=>node.textContent).join(' ');
  assert.match(text,/推定理由が保存されていません/);assert.ok(!text.includes('表示してはいけない理由'));
  assert.ok(nodes.some(node=>node.attributes.cx!==undefined && node.attributes.role==='button'));
});

test('reply panel shows actual generation input independently of later analysis and clears on selection',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const keys=['positive_affect','interest','anxiety','loneliness','valence','arousal','energy','motivation'];
  const audit={version:'emotion-reply-v1',replyToMessageId:'new',source:'previous',sourceMessageId:'old',
    observedAt:'2026-11-19T01:00:00Z',generationSource:'openai',
    scores:Object.fromEntries(keys.map(key=>[key,key==='anxiety'?.75:null])),strategies:['organize_concern']};
  requests[0].resolve({data:{...sample('target'),emotionHistory:[
    {id:'old',conversationId:'c1',createdAt:'2026-11-19T01:00:00Z',emotionState:null},
    {id:'new',conversationId:'c1',createdAt:'2026-11-19T01:01:00Z',emotionState:{anxiety:-1},emotionReplyContext:audit},
  ]}});await tick();
  const panel=()=>descendants(el('state-trend')).find(node=>node.className==='emotion-reply-context');
  const text=()=>descendants(panel()).map(node=>node.textContent).join(' ');
  assert.match(text(),/過去の発話の推定/);assert.match(text(),/不安 \+0.75/);
  assert.match(text(),/心配を整理/);assert.doesNotMatch(text(),/不安 −1.00/);
  const previous=descendants(el('state-trend')).find(node=>node.tagName==='button' && node.textContent==='前へ');
  previous.listeners.click();assert.match(text(),/感情参照記録はありません/);
  assert.doesNotMatch(text(),/不安 \+0.75/);
});

test('selected-day intraday charts switch metrics locally and clear on date reload or logout',async()=>{
  const {el,requests,healthRequests,submit,tokenListener}=await setup();
  el('body-tab').listeners.click();
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  el('physical-date').value='2026-11-09';el('physical-date').listeners.change();
  const timestamp=time=>({toMillis:()=>Date.parse(time)});
  healthRequests[1].resolve(healthSnapshot('2026-11-09',{steps:321,timeline:{version:1,
    steps:[{startAt:timestamp('2026-11-09T00:00:00Z'),endAt:timestamp('2026-11-09T01:00:00Z'),value:321}],
    sleepStages:[{startAt:timestamp('2026-11-08T14:00:00Z'),endAt:timestamp('2026-11-08T15:00:00Z'),stage:'rem'}],
  }}));await tick();
  assert.ok(descendants(el('physical-timeline')).some(node=>/09:00.*321歩/.test(node.attributes['aria-label']??'')));
  el('physical-timeline-field').value='sleepStages';el('physical-timeline-field').listeners.change();
  assert.ok(descendants(el('physical-timeline')).some(node=>/レム睡眠/.test(node.attributes['aria-label']??'')));
  assert.equal(healthRequests.length,2);
  const missing=descendants(el('physical-history')).find(node=>node.tagName==='button' && node.textContent==='2026-11-08');
  missing.listeners.click();
  assert.match(el('physical-timeline-heading').textContent,/2026-11-08/);
  assert.equal(descendants(el('physical-timeline')).some(node=>node.tagName==='svg'),false);
  el('physical-previous').listeners.click();
  assert.equal(el('physical-timeline').children.length,0);
  assert.equal(el('physical-timeline').attributes['aria-busy'],'true');
  await tokenListener(null);
  healthRequests[2].resolve(healthSnapshot('2026-11-08',{timeline:{version:1}}));await tick();
  assert.equal(el('physical-timeline').children.length,0);
  assert.equal(el('physical-timeline').attributes['aria-busy'],'false');
});

test('body tab participates in keyboard navigation and hides the memory sort control',async()=>{
  const {el}=await setup();
  el('memory-tab').listeners.keydown({key:'ArrowRight',preventDefault(){}});
  assert.equal(el('body-tab').attributes['aria-selected'],'true');
  assert.equal(el('body-panel').hidden,false);
  assert.equal(el('state-panel').hidden,true);
  assert.equal(el('memory-panel').hidden,true);
  assert.equal(el('memory-sort-control').hidden,true);
  assert.equal(el('body-tab').focused,true);
  el('body-tab').listeners.keydown({key:'ArrowRight',preventDefault(){}});
  assert.equal(el('state-tab').attributes['aria-selected'],'true');
  el('state-tab').listeners.keydown({key:'End',preventDefault(){}});
  assert.equal(el('body-tab').attributes['aria-selected'],'true');
});

test('body history selects older dates, plots gaps, and changes metrics without network reads',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  el('physical-date').value='2024-03-01';el('physical-date').listeners.change();
  const snapshot={docs:[
    {id:'2024-03-01',data:()=>({steps:0,heartRate:80,sleepMinutes:432})},
    {id:'2024-02-28',data:()=>({steps:1234,heartRate:70})},
  ]};
  healthRequests[1].resolve(snapshot);await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'0歩');
  assert.match(el('physical-range').textContent,/2024-02-24.*2024-03-01/);
  el('physical-field').value='heartRate';el('physical-field').listeners.change();
  assert.equal(healthRequests.length,2,'metric changes use fetched history');
  const path=descendants(el('physical-history')).find(node=>node.tagName==='path');
  assert.equal((path.attributes.d.match(/M/g)??[]).length,2,'missing day breaks the heart rate line');
  assert.equal((path.attributes.d.match(/L/g)??[]).length,0);
  const button=descendants(el('physical-history')).find(node=>node.tagName==='button' && node.textContent==='2024-02-28');
  button.listeners.click();
  assert.equal(el('physical').children[0].children[1].textContent,'1,234歩');
  assert.match(el('physical-note').textContent,/2024-02-28.*過去の保存データ/);
  assert.equal(el('physical-date').value,'2024-03-01','selecting a detail retains the graph range');
  const missing=descendants(el('physical-history')).find(node=>node.tagName==='button' && node.textContent==='2024-02-29');
  missing.listeners.click();
  assert.match(el('physical-note').textContent,/未取得/);
  assert.equal(healthRequests.length,2);
  const chartPoint=descendants(el('physical-history')).find(node=>node.tagName==='circle');
  chartPoint.listeners.keydown({key:'Enter',preventDefault(){}});
  assert.match(el('physical-note').textContent,/最終同期成功/);
});

test('range navigation uses bounded JST queries, rejects future dates, and discards stale successes and errors',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  el('physical-date').value='2024-03-01';el('physical-date').listeners.change();
  el('physical-month').listeners.click();
  const constraints=healthRequests[2].query.constraints;
  assert.equal(constraints[0].value.toISOString(),'2024-01-31T15:00:00.000Z');
  assert.equal(constraints[1].value.toISOString(),'2024-03-01T15:00:00.000Z');
  assert.equal(constraints[3].value,30);
  healthRequests[0].reject({code:'permission-denied'});await tick();
  assert.equal(el('physical').attributes['aria-busy'],'true');
  healthRequests[2].resolve(healthSnapshot('2024-03-01',{steps:99}));await tick();
  healthRequests[1].resolve(healthSnapshot('2024-03-01',{steps:500}));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'99歩');
  assert.equal(el('physical').attributes['aria-busy'],'false');
  assert.equal(descendants(el('physical-history')).filter(node=>node.tagName==='tbody')[0].children.length,30);
  el('physical-previous').listeners.click();assert.equal(el('physical-date').value,'2024-02-29');
  el('physical-next').listeners.click();assert.equal(el('physical-date').value,'2024-03-01');
  const count=healthRequests.length;
  el('physical-date').value='2999-01-01';el('physical-date').listeners.change();
  assert.equal(healthRequests.length,count);
  assert.equal(el('physical-date').value,'2024-03-01');
  el('physical-today').listeners.click();
  assert.equal(healthRequests.at(-1).query.constraints[3].value,1);
  assert.equal(el('physical-next').disabled,true);
});

test('record editing alone allows gear corrections, cancellation and confirmed deletion',async()=>{
  const {el,requests,submit}=await setup();
  const data={...sample('target'),capabilities:{recordEditing:true},memories:[{id:'m',content:'料理が好き'}],interestKeywords:[]};
  el('target-login-id').value='target';submit();requests[0].resolve({data});await tick();
  const find=(tag,text)=>descendants(el('memories')).find(node=>node.tagName===tag && (text===undefined || node.textContent===text));
  assert.equal(find('select'),undefined,'genre changes are not offered when unsupported');
  find('button','訂正').listeners.click();
  const input=find('textarea');assert.equal(input.value,'料理が好き');input.value='園芸が好き';
  const save=find('button','保存');const edited=save.listeners.click();
  assert.equal(requests[1].data.action,'editRecord');assert.equal(requests[1].data.expectedContent,'料理が好き');assert.equal(requests[1].data.content,'園芸が好き');
  requests[1].resolve({data:{saved:true,uid:'target',action:'editRecord',key:'m'}});await tick();
  requests[2].resolve({data:{...data,memories:[{id:'new',content:'園芸が好き'}]}});await edited;
  find('button','削除').listeners.click();assert.equal(requests.length,3,'opening deletion must not write data');
  const cancel=find('button','キャンセル');assert.equal(cancel.focused,true);cancel.listeners.click();assert.equal(requests.length,3);
  find('button','削除').listeners.click();const deleted=find('button','削除する').listeners.click();
  assert.equal(requests[3].data.action,'deleteRecord');assert.equal(requests[3].data.key,'new');
  requests[3].resolve({data:{saved:true,uid:'target',action:'deleteRecord',key:'new'}});await tick();
  requests[4].resolve({data:{...data,memories:[]}});await deleted;
  assert.ok(descendants(el('memories')).some(node=>node.textContent==='記憶がありません。'));
});

test('genre and record capabilities independently control all shared gear menus',async()=>{
  for (const capabilities of [{},{topicGenreEditing:false,recordEditing:true},{topicGenreEditing:true,recordEditing:false},{topicGenreEditing:true,recordEditing:true}]) {
    const {el,requests,submit}=await setup();
    el('target-login-id').value='target';submit();
    requests[0].resolve({data:{...sample('target'),capabilities,memories:[{id:'m',content:'料理が好き'}],interestKeywords:[{keyword:'料理',normalizedKey:'料理',interestScore:.8,activityStatus:'active'}]}});await tick();
    const keyword=descendants(el('interest-chart')).find(node=>node.attributes['data-interest-keyword']==='0');
    keyword.listeners.click();
    for (const target of ['memories','keywords','interest-chart']) {
      const menu=descendants(el(target)).find(node=>node.className==='genre-editor');
      assert.equal(menu.hidden,!(capabilities.topicGenreEditing || capabilities.recordEditing),target);
      assert.equal(descendants(menu).some(node=>node.tagName==='select'),capabilities.topicGenreEditing===true,target);
      assert.equal(descendants(menu).some(node=>node.className==='record-actions'),capabilities.recordEditing===true,target);
    }
    assert.equal(requests.length,1,'rendering capability combinations must not perform writes');
  }
});

test('one sort control orders interests and memories together and works with interests alone',async () => {
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const data={...sample('target'),memories:[
    {id:'food',content:'料理',createdAt:'2026-10-01',confirmationCount:5},
    {id:'garden',content:'園芸',createdAt:'2026-10-02',confirmationCount:2},
  ],interestKeywords:[{keyword:'料理',sourceMemoryIds:['food']},{keyword:'園芸',sourceMemoryIds:['garden']},{keyword:'不明'}]};
  requests[0].resolve({data});await tick();
  el('memory-tab').listeners.click();assert.equal(el('memory-sort-control').hidden,false);
  el('state-tab').listeners.click();assert.equal(el('memory-sort-control').hidden,true);
  const titles=()=>descendants(el('keywords')).filter(node=>node.className==='interest-block').map(node=>node.children[0].textContent);
  assert.deepEqual(titles(),['料理','園芸','不明']);
  el('memory-sort').value='newest';el('memory-sort').listeners.change();
  assert.deepEqual(titles(),['園芸','料理','不明']);
  assert.equal(el('memories').children[0].children[0].textContent,'園芸');
  el('memory-sort').value='oldest';el('memory-sort').listeners.change();
  assert.deepEqual(titles(),['料理','園芸','不明']);
  el('memory-sort').value='frequency';el('memory-sort').listeners.change();
  assert.deepEqual(titles(),['料理','園芸','不明']);
  assert.equal(requests.length,1,'shared sorting is local');
  el('refresh').listeners.click();requests[1].resolve({data:{...data,memories:[]}});await tick();
  assert.equal(el('memory-sort').disabled,false,'interests can be sorted without any memories');
});

test('interest sorting uses observed dates and never fabricates counts from missing linked memories',async () => {
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),memories:[{id:'m',content:'料理',confirmationCount:3,createdAt:'2026-10-01'}],
    interestKeywords:[{keyword:'料理',sourceMemoryIds:['m','m']},{keyword:'園芸',sourceMemoryIds:['m','missing'],lastObservedAt:'2026-10-20'},{keyword:'読書',lastObservedAt:'invalid'}]}});await tick();
  const titles=()=>descendants(el('keywords')).filter(node=>node.className==='interest-block').map(node=>node.children[0].textContent);
  el('memory-sort').value='newest';el('memory-sort').listeners.change();assert.deepEqual(titles(),['園芸','料理','読書']);
  el('memory-sort').value='frequency';el('memory-sort').listeners.change();assert.deepEqual(titles(),['料理','園芸','読書']);
});

test('manual genre saves persist on refresh, regroup interests, and can return to automatic',async () => {
  const {el,requests,submit}=await setup();
  const data={...sample('target'),capabilities:{topicGenreEditing:true},memories:[{id:'m',content:'りんごが好き'}],
    interestKeywords:[{normalizedKey:'apple',keyword:'りんご',confirmationState:'confirmed'}]};
  el('target-login-id').value='target';submit();requests[0].resolve({data});await tick();
  const editor=target=>descendants(el(target)).find(node=>node.className==='genre-editor').children.find(node=>node.tagName==='select');
  const menu=descendants(el('keywords')).find(node=>node.className==='genre-editor');
  assert.equal(menu.tagName,'details');
  assert.ok(!menu.open,'genre selection stays collapsed until the gear is activated');
  assert.match(menu.children[0].attributes['aria-label'],/ジャンルを変更/);
  menu.open=true;menu.listeners.keydown({key:'Escape'});
  assert.equal(menu.open,false);assert.equal(menu.children[0].focused,true);
  const select=editor('keywords');select.value='person';const pending=select.listeners.change();
  assert.equal(select.disabled,true);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[1].data)),{loginId:'target',action:'setTopicGenre',kind:'interest',key:'apple',topicGenre:'person'});
  requests[1].resolve({data:{saved:true,uid:'target',topicGenre:'person'}});await pending;
  assert.ok(descendants(el('keywords')).some(node=>node.className==='interest-genre-heading' && node.textContent==='人名・人物 · 1件'));
  assert.ok(descendants(el('interest-chart')).some(node=>node.className==='interest-genre-heading' && node.textContent==='人名・人物 · 1件'));
  el('refresh').listeners.click();
  requests[2].resolve({data:{...data,interestKeywords:[{...data.interestKeywords[0],topicGenre:'person'}]}});await tick();
  assert.equal(editor('keywords').value,'person');
  editor('keywords').value='';const reset=editor('keywords').listeners.change();
  assert.equal(requests[3].data.topicGenre,null);
  requests[3].resolve({data:{saved:true,uid:'target',topicGenre:null}});await reset;
  assert.ok(descendants(el('keywords')).some(node=>node.className==='interest-genre-heading' && node.textContent==='食べ物・料理 · 1件'));
  const memorySelect=editor('memories');memorySelect.value='person';const memorySave=memorySelect.listeners.change();
  assert.equal(requests[4].data.kind,'memory');assert.equal(requests[4].data.key,'m');
  requests[4].resolve({data:{saved:true,uid:'target',topicGenre:'person'}});await memorySave;
  assert.ok(descendants(el('memories')).some(node=>node.className==='memory-group-heading' && node.textContent==='人名・人物 · 1件'));
});

test('genre save failure retains the old category and delayed saves cannot restore another user',async () => {
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),capabilities:{topicGenreEditing:true},memories:[{id:'m',content:'カレー'}]}});await tick();
  const select=descendants(el('memories')).find(node=>node.tagName==='select');
  select.value='person';const failed=select.listeners.change();requests[1].reject(new Error('offline'));await failed;
  assert.equal(select.value,'');assert.equal(select.disabled,false);
  assert.ok(descendants(el('memories')).some(node=>String(node.textContent).includes('保存できませんでした')));
  select.value='person';const delayed=select.listeners.change();
  el('target-login-id').value='other';el('target-login-id').listeners.input();submit();
  requests[3].resolve({data:{...sample('other'),memories:[{id:'other',content:'園芸'}]}});await tick();
  requests[2].resolve({data:{saved:true,uid:'target',topicGenre:'person'}});await delayed;
  assert.equal(el('target-uid').textContent,'other');
  assert.ok(!descendants(el('memories')).some(node=>node.textContent==='カレー'));
  assert.equal(descendants(el('memories')).filter(node=>node.tagName==='select').length,0,'old API must not expose unsupported writes');
});

test('memory and interest genres are inferred and grouped even when the API has no category fields',async () => {
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),memories:[
    {id:'g',content:'園芸が好きです'}, {id:'c',content:'コーヒーが好きです'}, {id:'u',content:'具体的な話題が不明です'},
  ],interestKeywords:[
    {keyword:'園芸',sourceMemoryIds:['g']}, {keyword:'コーヒー',sourceMemoryIds:['c']},
    {keyword:'いつもの楽しみ',sourceMemoryIds:['g']}, {keyword:'雑談'},
    {keyword:'読書',confirmationState:'inferred'},
  ]}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const headings=walk(el('memories')).filter(node=>node.className==='memory-group-heading').map(node=>node.textContent);
  assert.deepEqual(headings,['食べ物・料理 · 1件','園芸・自然 · 1件','その他 · 1件']);
  assert.equal(el('memory-count').textContent,'3件');
  const interestHeadings=walk(el('keywords')).filter(node=>node.className==='interest-genre-heading').map(node=>node.textContent);
  assert.deepEqual(interestHeadings,['食べ物・料理 · 1件','園芸・自然 · 2件','その他 · 1件']);
  assert.ok(walk(el('interest-chart')).some(node=>node.className==='interest-genre-heading' && node.textContent==='読書・学び · 1件'),'state tab also groups inferred interests without confirming them');
  assert.equal(walk(el('keywords')).filter(node=>node.className==='interest-block').length,4);
  assert.ok(!walk(el('keywords')).some(node=>node.textContent==='読書'));
  assert.equal(requests.length,1,'classification must not require a new API call');
});

test('memory order changes locally, scrolls from the tenth card, and preserves the choice on refresh',async () => {
  const {el,requests,submit} = await setup();
  el('memory-sort').value='newest';
  el('target-login-id').value='target';submit();
  const memories=Array.from({length:12},(_,i)=>({id:`m${i}`,content:i===0?'料理が好き':`記憶${i}`,category:i===0?'preference':'routine',
    confirmationCount:i===3?7:1,createdAt:`2026-10-${String(i+1).padStart(2,'0')}T00:00:00Z`}));
  requests[0].resolve({data:{...sample('target'),memories}});await tick();
  const first=()=>el('memories').children.find(child=>child.className==='memory').children[0].textContent;
  assert.equal(first(),'記憶11');
  assert.equal(el('memories').children.length,12);
  assert.equal(el('memories').tabIndex,0);
  assert.equal(el('memories').style.values['--memory-list-height'],'900px');
  assert.equal(el('memory-scroll-hint').hidden,false);
  el('memories').scrollTop=350;
  el('memory-sort').value='frequency';el('memory-sort').listeners.change();
  assert.equal(first(),'記憶3');
  assert.equal(el('memories').scrollTop,0);
  assert.equal(requests.length,1,'sorting must not fetch again');
  el('memory-sort').value='category';el('memory-sort').listeners.change();assert.equal(first(),'料理が好き');
  el('memory-sort').value='oldest';el('memory-sort').listeners.change();assert.equal(first(),'料理が好き');
  el('memory-sort').value='frequency';el('memory-sort').listeners.change();
  el('refresh').listeners.click();
  assert.equal(el('memory-sort').disabled,true);
  el('memory-sort').listeners.change();
  assert.doesNotMatch(el('memories').children[0].textContent,/記憶3/,'cleared records cannot reappear while loading');
  requests[1].resolve({data:{...sample('target'),memories}});await tick();
  assert.equal(el('memory-sort').value,'frequency');
  assert.equal(first(),'記憶3');
});

test('empty and legacy memory results remain readable without inventing category or frequency',async () => {
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:sample('target')});await tick();
  const text=node=>[node.textContent,...node.children.map(text)].join(' ');
  assert.match(text(el('memories')),/その他.*確認回数未取得/);
  assert.equal(el('memory-scroll-hint').hidden,true);
  el('refresh').listeners.click();
  requests[1].resolve({data:{...sample('target'),memories:[]}});await tick();
  assert.match(text(el('memories')),/記憶がありません/);
  assert.equal(el('memory-sort').disabled,true);
  assert.equal(el('memories').tabIndex,-1);
});

test('non-admin browser session cannot request data',async () => {
  const {el,requests,healthRequests,submit} = await setup(false);
  assert.equal(el('viewer').hidden,true); assert.match(el('status').textContent,/管理者権限がありません/);
  el('target-login-id').value='target';submit();assert.equal(requests.length,0);
  assert.equal(healthRequests.length,0);
});
test('user switch discards a stale response and renders stored text without HTML injection',async () => {
  const {el,requests,submit} = await setup();
  el('target-login-id').value='user-a';submit();
  el('target-login-id').value='user-b';el('target-login-id').listeners.input();submit();
  requests[1].resolve({data:sample('user-b')});await tick();
  assert.equal(el('target-uid').textContent,'user-b');
  requests[0].resolve({data:sample('user-a')});await tick();
  assert.equal(el('target-uid').textContent,'user-b');
  assert.equal(el('memories').children.find(child=>child.className==='memory').children[0].textContent,'<img src=x onerror=alert(1)>');
});
test('logout clears the visible records and invalidates outstanding requests',async () => {
  const {el,requests,submit,tokenListener} = await setup();
  el('target-login-id').value='target';submit();await tokenListener(null);
  requests[0].resolve({data:sample('target')});await tick();
  assert.equal(el('viewer').hidden,true);assert.equal(el('results').hidden,true);
  assert.equal(el('target-uid').textContent,'');assert.equal(el('memories').children.length,0);
});
test('history selection updates values and deltas; switching users clears the charts',async () => {
  const {el,requests,submit} = await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:[
    {id:'a',conversationId:'c1',createdAt:'2026-10-13T00:00:00Z',emotionState:{positive_affect:.2}},
    {id:'b',conversationId:'c1',createdAt:'2026-10-13T00:01:00Z',emotionState:{positive_affect:.7}},
  ]}});await tick();
  const text = node => [node.textContent,...node.children.map(text)].join(' ');
  assert.match(text(el('state-trend')),/発話 2 \/ 2/);
  assert.match(text(el('state-trend')),/前回比 \+1.00/);
  const find = node => node.id === 'trend-position' ? node : node.children.map(find).find(Boolean);
  const slider = find(el('state-trend'));slider.value='0';slider.listeners.input();
  assert.match(text(el('state-trend')),/発話 1 \/ 2/);
  assert.match(text(el('state-trend')),/−0.50/);
  el('conversation').listeners.change({target:{value:'c2'}});
  assert.equal(requests[1].data.loginId,'target');
  assert.equal(requests[1].data.conversationId,'c2');
  assert.equal(el('state-trend').children.length,0,'previous conversation must clear while loading');
  requests[1].resolve({data:{...sample('target'),conversationId:'c2',conversations:[{id:'c2',title:'別の会話'}],emotionHistory:[{id:'new',conversationId:'c2',createdAt:'2026-10-13T01:00:00Z',emotionState:{positive_affect:.9}}]}});await tick();
  assert.match(text(el('state-trend')),/\+0.75/);
  assert.equal(el('conversation').value,'c2');
  el('target-login-id').listeners.input();assert.equal(el('state-trend').children.length,0);
});

test('search sends the login ID and refresh keeps the resolved account identity',async () => {
  const {el,requests,submit} = await setup();
  el('target-login-id').value=' User1 ';submit();
  assert.equal(requests[0].data.loginId,'User1');
  assert.equal(requests[0].data.uid,undefined);
  requests[0].resolve({data:{...sample('resolved-firebase-uid'),loginId:'user1',displayName:'山田 太郎'}});await tick();
  assert.equal(el('target-id').textContent,'user1');
  assert.equal(el('target-name').textContent,'山田 太郎');
  assert.equal(el('target-uid').textContent,'resolved-firebase-uid');
  el('refresh').listeners.click();
  assert.equal(requests[1].data.loginId,'user1');
  assert.equal(requests[1].data.conversationId,'c1');
});

test('V2 history renders seven signed charts and omits unestimated zero markers',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const keys=['positive_affect','interest','anxiety','loneliness','valence','arousal','energy','motivation'];
  requests[0].resolve({data:{...sample('target'),emotionHistory:[{
    id:'signed',conversationId:'c1',createdAt:'2026-10-16T00:00:00Z',emotionState:{
      ...Object.fromEntries(keys.map(key=>[key,.5])),energy:-.75,loneliness:0,
      _analysis:{version:'context-v4',axes:Object.fromEntries(keys.map(key=>[key,{
        status:key==='loneliness' ? 'unestimated' : key==='energy' ? 'held' : 'estimated',reason:'insufficient_evidence',
      }]))},
    },
  }]}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const nodes=walk(el('state-trend'));
  const cards=nodes.filter(node=>node.className==='trend-chart');
  assert.equal(cards.length,7);
  assert.deepEqual(cards.map(card=>card.children[0].children[0].textContent),['肯定的感情','不安','孤独感','快・不快','活性度','元気さ','行動への意欲']);
  assert.equal(cards[0].children[0].children[1].textContent,'+0.50');
  assert.equal(cards[2].children[0].children[1].textContent,'未推定');
  assert.equal(cards[5].children[0].children[1].textContent,'−0.75');
  assert.ok(!walk(cards[2]).some(node=>node.attributes.cx!==undefined || node.attributes.points!==undefined));
  assert.ok(walk(cards[5]).some(node=>node.attributes.points!==undefined),'held values use triangle markers');
  assert.ok(nodes.some(node=>node.textContent==='▲ 前回値を維持'));
  assert.equal(nodes.filter(node=>node.attributes.y1==='90' && node.attributes['stroke-width']==='2').length,7);
});
const loggedIn = (uid = 'admin-a', admin = true) => ({uid,getIdTokenResult:async () => ({claims:{admin}})});

test('insufficient evidence and API errors connect with triangles while retaining reasons and real evidence',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const point=(id,value,reason='insufficient_evidence',source='openai')=>({id,conversationId:'c1',createdAt:'2026-11-10T00:00:00Z',content:id==='origin'?'今日はとても楽しい':'そうなんだ',emotionState:{positive_affect:value,_analysis:{version:'context-v4',source,axes:{positive_affect:{status:value===null?'unestimated':'estimated',reason:value===null?reason:'estimated',previousMessageId:null}}}}});
  const raw=[point('origin',.75),point('gap',null),point('error',null,'api_error','error')];
  requests[0].resolve({data:{...sample('target'),emotionHistory:raw}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const nodes=()=>walk(el('state-trend'));
  assert.ok(nodes().some(node=>node.textContent==='▲ APIエラーのため前回値を維持'));
  const triangles=nodes().filter(node=>node.attributes.points!==undefined && node.attributes.role==='button');
  assert.equal(triangles.length,2);
  const firstCard=nodes().find(node=>node.className==='trend-chart');
  const path=walk(firstCard).find(node=>node.attributes.d!==undefined).attributes.d;
  assert.equal((path.match(/M/g)??[]).length,1);
  assert.equal((path.match(/L/g)??[]).length,2);
  triangles[1].listeners.click();
  const popup=el('state-trend').querySelector('.trend-popover');
  const text=walk(popup).map(node=>node.textContent).join(' ');
  assert.match(text,/保存された値は未推定のまま/);
  assert.match(text,/APIエラー/);
  assert.match(text,/値の元になった発言.*今日はとても楽しい/);
  assert.equal(raw[1].emotionState.positive_affect,null);
  assert.equal(raw[1].emotionState._analysis.axes.positive_affect.status,'unestimated');
  assert.equal(raw[2].emotionState.positive_affect,null);
  assert.equal(raw[2].emotionState._analysis.axes.positive_affect.reason,'api_error');
});

test('health data reads Firestore by resolved UID and preserves zero, missing fields, date and Timestamp',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:sample('target')});await tick();
  assert.equal(healthRequests[0].query.target.path,'users/target/health_daily');
  const constraints=Array.from(healthRequests[0].query.constraints,item=>({...item}));
  const today=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',
  }).format(new Date());
  const tomorrow=new Date(`${today}T00:00:00+09:00`);
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const start = new Date(`${today}T00:00:00+09:00`); start.setUTCDate(start.getUTCDate()-6);
  assert.deepEqual(constraints,[
    {kind:'where',field:'date',operator:'>=',value:start},
    {kind:'where',field:'date',operator:'<',value:tomorrow},
    {kind:'orderBy',field:'date',direction:'desc'}, {kind:'limit',value:7},
  ]);
  assert.equal(el('physical').attributes['aria-busy'],'true');
  healthRequests[0].resolve(healthSnapshot(today,{
    steps:0,sleepMinutes:0,heartRate:80.5,restingHeartRate:null,
    updatedAt:{toDate:()=>new Date('2000-01-01T01:00:00Z')},
  }));await tick();
  const rows=el('physical').children.map(node=>node.children.map(child=>child.textContent));
  assert.deepEqual(rows,[['歩数','0歩'],['睡眠時間','0時間0分'],['通常心拍数（当日平均）','80.5 bpm'],['安静時心拍数（当日平均）','未取得']]);
  assert.ok(el('physical-note').textContent.includes(today));
  assert.match(el('physical-note').textContent,/最終同期成功/);
  assert.ok(el('physical-note').textContent.includes(new Date('2000-01-01T01:00:00Z').toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})));
  assert.match(el('physical-note').textContent,/（今日）/);
  assert.equal(el('physical-refresh').disabled,false);
  el('physical-refresh').listeners.click();
  assert.equal(healthRequests.length,2);
  healthRequests[1].resolve(healthSnapshot(null));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'未取得');
  assert.match(el('physical-note').textContent,/この日の身体データは未取得/);
});

test('health responses cannot leak across user changes or logout',async()=>{
  const {el,requests,healthRequests,submit,tokenListener}=await setup();
  const response=()=>healthSnapshot('2026-10-21',{steps:123});
  el('target-login-id').value='user-a';submit();
  requests[0].resolve({data:sample('user-a')});await tick();
  el('target-login-id').value='user-b';el('target-login-id').listeners.input();submit();
  requests[1].resolve({data:sample('user-b')});await tick();
  healthRequests[0].resolve(response());await tick();
  assert.ok(!el('physical').children.some(row=>row.children[1].textContent==='123歩'));
  await tokenListener(null);
  healthRequests[1].resolve(response());await tick();
  assert.equal(el('physical').children.length,0);
  assert.equal(el('physical-note').textContent,'');
});

test('Firestore read failure leaves conversation data usable and exposes retry',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:sample('target')});await tick();
  healthRequests[0].reject({code:'unavailable'});await tick();
  assert.equal(el('results').hidden,false);
  assert.equal(el('memories').children.filter(child=>child.className==='memory').length,1);
  assert.match(el('physical-note').textContent,/取得できませんでした/);
  assert.equal(el('physical-refresh').disabled,false);
  assert.equal(el('physical').attributes['aria-busy'],'false');
});

test('health reads use the Firebase UID instead of the login ID',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('resolved-uid'),loginId:'target'}});await tick();
  assert.equal(healthRequests[0].query.target.path,'users/resolved-uid/health_daily');
  healthRequests[0].resolve(healthSnapshot(el('physical-date').value,{heartRate:75}));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'未取得');
  assert.equal(el('physical').children[2].children[1].textContent,'75 bpm');
});

test('Firestore permission failures explain rules publishing and retry can recover',async()=>{
  const {el,requests,healthRequests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:sample('target')});await tick();
  healthRequests[0].reject({code:'permission-denied'});await tick();
  assert.match(el('physical-note').textContent,/読み取り権限がありません/);
  assert.match(el('physical-note').textContent,/Firestoreルールの公開状況/);
  el('physical-refresh').listeners.click();
  const today=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',
  }).format(new Date());
  healthRequests[1].resolve(healthSnapshot(today,{steps:1234}));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'1,234歩');
  assert.match(el('physical-note').textContent,/（今日）/);
  assert.ok(!el('physical-note').textContent.includes('読み取り権限がありません'));
});

test('revoking admin rights discards an outstanding Firestore result',async()=>{
  const {el,requests,healthRequests,submit,tokenListener}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:sample('target')});await tick();
  await tokenListener({uid:'admin-a',getIdTokenResult:async()=>({claims:{admin:false}})});
  healthRequests[0].resolve(healthSnapshot('2000-01-01',{steps:999}));await tick();
  assert.equal(el('results').hidden,true);
  assert.equal(el('physical').children.length,0);
});

test('all axes share chronology, selection and window even with missing estimates',async()=>{
  const {el,requests,submit}=await setup();
  const keys=['positive_affect','interest','anxiety','loneliness','valence','arousal','energy','motivation'];
  const history=Array.from({length:35},(_,i)=>({
    id:String(i),conversationId:'c1',createdAt:new Date(Date.UTC(2026,9,16,0,i)).toISOString(),content:`発言本文${i}`,
    emotionState:{...Object.fromEntries(keys.map(key=>[key,i/40])),_analysis:{version:'context-v4',axes:{anxiety:{status:i%2===0?'unestimated':'estimated'},loneliness:{status:'unestimated'}}}},
  }));
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:[...history].reverse()}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const nodes=()=>walk(el('state-trend'));
  const cards=()=>nodes().filter(node=>node.className==='trend-chart');
  const slider=nodes().find(node=>node.id==='trend-position');
  const check=(selected,start,end)=>{
    assert.equal(cards().length,7);
    assert.equal(nodes().find(node=>node.className==='trend-utterance').textContent,`発言本文${selected}`);
    const x=String(46+(selected-start)/(end-start-1)*560);
    cards().forEach(card=>{
      const descendants=walk(card);
      const cursor=descendants.find(node=>node.attributes['stroke-dasharray']==='4 4');
      assert.equal(cursor.attributes.x1,x);
      assert.ok(descendants.some(node=>node.textContent===`発話${start+1}`));
      assert.ok(descendants.some(node=>node.textContent===`発話${end}`));
      assert.ok(descendants.some(node=>node.attributes['aria-label']?.includes(`全グラフで発話${selected+1}を選択中`)));
    });
    const anxietyMarkers=walk(cards()[1]).filter(node=>node.attributes.role==='button');
    anxietyMarkers.forEach(marker=>{
      const utterance=Number(marker.attributes['aria-label'].match(/^発話(\d+)/)[1])-1;
      assert.equal(marker.attributes.cx,String(46+(utterance-start)/(end-start-1)*560));
    });
    assert.ok(!walk(cards()[2]).some(node=>node.attributes.role==='button'));
  };
  check(34,5,35);
  // Selecting a sparse axis updates every graph and the shared utterance.
  walk(cards()[1]).find(node=>node.attributes.role==='button').listeners.click();
  assert.equal(slider.value,'5');check(5,5,35);
  assert.match(walk(el('state-trend').querySelector('.trend-popover')).map(node=>node.textContent).join(' '),/発言本文5/);
  nodes().find(node=>node.textContent==='前へ').listeners.click();check(4,4,34);
  slider.value='0';slider.listeners.input();check(0,0,30);
  nodes().find(node=>node.textContent==='次へ').listeners.click();check(1,0,30);
  slider.value='34';slider.listeners.input();check(34,5,35);
  assert.equal(history[0].id,'0');
});
test('long histories show only thirty equally spaced points and navigation follows selection',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:Array.from({length:100},(_,i)=>({
    id:String(i),conversationId:'c1',createdAt:'2026-10-16T00:00:00Z',emotionState:{positive_affect:i%2 ? .5 : 1},
  }))}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const nodes=()=>walk(el('state-trend'));
  const text=()=>nodes().map(node=>node.textContent).join(' ');
  const slider=nodes().find(node=>node.id==='trend-position');
  const interest=()=>nodes().find(node=>node.className==='trend-chart' && node.children[0].children[0].textContent==='肯定的感情');
  const markers=()=>walk(interest()).filter(node=>node.attributes.cx!==undefined);
  assert.match(text(),/グラフ表示：発話 71〜100 \/ 100/);
  assert.equal(markers().length,30);
  assert.equal(markers()[0].attributes.cx,'46');
  assert.equal(markers()[29].attributes.cx,'606');
  markers()[0].listeners.click();
  assert.equal(slider.value,'70');
  assert.match(text(),/発話 71 \/ 100/);
  nodes().find(node=>node.textContent==='前へ').listeners.click();
  assert.match(text(),/グラフ表示：発話 70〜99 \/ 100/);
  slider.value='0';slider.listeners.input();
  assert.match(text(),/グラフ表示：発話 1〜30 \/ 100/);
  assert.equal(nodes().find(node=>node.textContent==='前へ').disabled,true);
  slider.value='99';slider.listeners.input();
  assert.match(text(),/グラフ表示：発話 71〜100 \/ 100/);
  assert.equal(nodes().find(node=>node.textContent==='次へ').disabled,true);
  assert.equal(markers().length,30);
});

test('point popup shows literal utterances, held origins, and closes on navigation or user changes',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  const point=(id,status,content,previousMessageId=null)=>({id,conversationId:'c1',createdAt:'2026-10-16T00:00:00Z',content,emotionState:{positive_affect:.75,_analysis:{version:'context-v4',axes:{positive_affect:{status,reason:status==='held'?'insufficient_evidence':'estimated',previousMessageId}}}}});
  requests[0].resolve({data:{...sample('target'),emotionHistory:[
    point('origin','estimated','<img src=x onerror=alert(1)>'),point('held','held','相づち','origin'),
  ]}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  const popup=el('state-trend').querySelector('.trend-popover');
  const text=()=>walk(popup).map(node=>node.textContent).join(' ');
  const marker=(tag)=>walk(el('state-trend')).find(node=>node.attributes[tag]!==undefined && node.attributes.role==='button');
  marker('points').listeners.click();
  assert.equal(popup.popoverOpen,true);
  assert.match(text(),/肯定的感情　\+0.75/);
  assert.match(text(),/この時の発言.*相づち/);
  assert.match(text(),/値の元になった発言/);
  assert.equal(walk(popup).filter(node=>node.className==='popover-utterance')[1].textContent,'<img src=x onerror=alert(1)>');
  popup.onkeydown({key:'Escape',preventDefault(){}});
  assert.equal(popup.popoverOpen,false);
  marker('cx').listeners.keydown({key:'Enter',preventDefault(){}});
  assert.equal(popup.popoverOpen,true);
  assert.match(text(),/推定時の発言/);
  assert.ok(!text().includes('値の元になった発言'));
  walk(popup).find(node=>node.attributes['aria-label']==='吹き出しを閉じる').listeners.click();
  assert.equal(popup.popoverOpen,false);
  marker('points').listeners.click();
  el('memory-tab').listeners.click();
  assert.equal(popup.popoverOpen,false);
  marker('points').listeners.click();
  const slider=walk(el('state-trend')).find(node=>node.id==='trend-position');
  slider.value='0';slider.listeners.input();
  assert.equal(popup.popoverOpen,false);
  marker('points').listeners.click();
  el('target-login-id').listeners.input();
  assert.equal(popup.popoverOpen,false);
  assert.equal(el('state-trend').children.length,0);
});

test('older API responses without text still allow opening point details',async()=>{
  const {el,requests,submit}=await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:[{id:'a',conversationId:'c1',createdAt:null,emotionState:{positive_affect:.5}}]}});await tick();
  const walk=node=>[node,...node.children.flatMap(walk)];
  walk(el('state-trend')).find(node=>node.attributes.role==='button').listeners.click();
  const popup=el('state-trend').querySelector('.trend-popover');
  assert.equal(popup.popoverOpen,true);
  assert.match(walk(popup).map(node=>node.textContent).join(' '),/本文は取得できませんでした/);
});
test('same administrator token refresh preserves the selected point, tab, and data',async () => {
  const {el,requests,submit,tokenListener} = await setup();
  el('target-login-id').value='target';submit();
  requests[0].resolve({data:{...sample('target'),emotionHistory:[
    {id:'a',conversationId:'c1',createdAt:null,emotionState:{positive_affect:.2}},
    {id:'b',conversationId:'c1',createdAt:null,emotionState:{positive_affect:.7}},
  ]}});await tick();
  const find = node => node.id === 'trend-position' ? node : node.children.map(find).find(Boolean);
  const slider=find(el('state-trend'));slider.value='0';slider.listeners.input();
  el('memory-tab').listeners.click();
  const graph=el('state-trend').children[0];
  await tokenListener(loggedIn());
  assert.equal(el('results').hidden,false);
  assert.equal(el('state-trend').children[0],graph);
  assert.equal(slider.value,'0');
  assert.equal(el('memory-tab').attributes['aria-selected'],'true');
  assert.equal(el('target-id').textContent,'target');
  assert.equal(requests.length,1);
  el('refresh').listeners.click();assert.equal(requests[1].data.conversationId,'c1');
});
test('same administrator token refresh does not invalidate an in-flight lookup',async () => {
  const {el,requests,submit,tokenListener} = await setup();
  el('target-login-id').value='target';submit();
  await tokenListener(loggedIn());
  assert.equal(el('search-button').disabled,true);
  requests[0].resolve({data:sample('target')});await tick();
  assert.equal(el('results').hidden,false);
  assert.equal(el('target-id').textContent,'target');
  assert.equal(el('search-button').disabled,false);
});
test('revoked admin rights or a changed account clears data and rejects old responses',async () => {
  for(const next of [loggedIn('admin-a',false),loggedIn('admin-b',true)]) {
    const {el,requests,submit,tokenListener} = await setup();
    el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
    el('refresh').listeners.click();
    await tokenListener(next);
    requests[1].resolve({data:sample('target')});await tick();
    assert.equal(el('results').hidden,true);
    assert.equal(el('target-id').textContent,'');
    assert.equal(el('memories').children.length,0);
    assert.equal(el('target-login-id').value,'');
    assert.equal(el('search-button').disabled,false);
  }
});
test('a delayed token verification cannot restore a signed-out session',async () => {
  const {el,tokenListener} = await setup();
  let complete;
  const pending=tokenListener({uid:'admin-a',getIdTokenResult:() => new Promise(resolve => complete=resolve)});
  await tokenListener(null);
  complete({claims:{admin:true}});await pending;
  assert.equal(el('viewer').hidden,true);
  assert.equal(el('login-panel').hidden,false);
});

const walkInterest = node => [node, ...node.children.flatMap(walkInterest)];
const interestText = node => walkInterest(node).map(item => item.textContent).join(' ');
const topicRows = container => walkInterest(container).filter(node => node.className === 'interest-topic');
const interestItem = overrides => ({keyword:'園芸',confirmationState:'inferred',interestScore:.6,interestPercent:60,...overrides});
async function interestSetup(items = [interestItem()]) {
  const state = await setup();state.el('target-login-id').value='target';state.submit();
  state.requests[0].resolve({data:{...sample('target'),interestKeywords:items}});await tick();return state;
}

test('state shows quadrants including zero and candidates, while memory retains confirmed blocks',async()=>{
 const {el}=await interestSetup([
  interestItem({interestScore:0,confidence:.99,activityStatus:'paused'}),
  interestItem({keyword:'未推定話題',interestScore:null,interestPercent:50,activityStatus:'active'}),
  interestItem({keyword:'読書',confirmationState:'confirmed',interestScore:.8,activityStatus:'active'}),
  {keyword:'旧データ'},
  interestItem({keyword:'高い未確定',interestScore:1,confidence:1,activityStatus:'active'}),
  interestItem({keyword:'苦手なもの',confirmationState:'confirmed',explicitPolarity:'negative',activityStatus:'paused'}),
 ]);
 const chart=el('interest-chart');
 const points=walkInterest(chart).filter(node=>node.tagName==='circle');
 assert.equal(points.length,4);
 assert.equal(points[0].attributes.cy,'410');
 assert.match(interestText(chart),/四象限|興味あり/);
 assert.match(interestText(chart),/位置が未判定 2件/);
 assert.match(interestText(chart),/未推定話題.*未推定/);
 const memory=interestText(el('keywords'));
 assert.match(memory,/読書.*旧データ/);
 assert.doesNotMatch(memory,/園芸|高い未確定|苦手なもの|80%/);
});

test('confirmed interests display only their linked stored memories as plain text',async()=>{
  const state=await setup();state.el('target-login-id').value='target';state.submit();
  state.requests[0].resolve({data:{...sample('target'),interestKeywords:[interestItem({confirmationState:'confirmed',sourceMemoryIds:['m1']})],memories:[
    {id:'m1',content:'<img src=x onerror=alert(1)>花の色が好き'},
    {id:'m2',content:'無関係な記憶'},
  ]}});await tick();
  const nodes=walkInterest(state.el('keywords'));
  assert.ok(nodes.some(node=>node.textContent==='<img src=x onerror=alert(1)>花の色が好き'));
  assert.doesNotMatch(interestText(state.el('keywords')),/無関係な記憶/);
  assert.ok(!nodes.some(node=>['input','form','button'].includes(node.tagName)));
});

test('refresh updates both displays and empty views explain automatic collection',async()=>{
  const {el,requests}=await interestSetup([]);
  assert.match(interestText(el('interest-chart')),/会話から見つかった興味・関心はまだありません/);
  assert.equal(walkInterest(el('interest-chart')).filter(node=>node.tagName==='line' && node.attributes['stroke-dasharray']).length,2);
  assert.equal(walkInterest(el('interest-chart')).filter(node=>node.tagName==='circle').length,0);
  assert.match(interestText(el('keywords')),/確定した興味・関心はまだありません/);
  el('refresh').listeners.click();
  requests[1].resolve({data:{...sample('target'),interestKeywords:[interestItem({keyword:'読書',confirmationState:'confirmed',interestScore:.8})]}});await tick();
  assert.match(interestText(el('keywords')),/読書/);
  assert.match(interestText(el('interest-chart')),/読書/);
  assert.ok(requests.every(request=>request.name==='adminConversationViewer'));
});

test('late interest reads cannot overwrite a switched user or restore logged-out data',async()=>{
  for(const transition of ['switch','logout']) {
    const {el,requests,tokenListener,submit}=await setup();
    el('target-login-id').value='first';submit();
    if(transition==='switch') {
      el('target-login-id').value='second';el('target-login-id').listeners.input();submit();
      requests[1].resolve({data:{...sample('second'),interestKeywords:[interestItem({keyword:'読書',confirmationState:'confirmed'})]}});await tick();
    } else await tokenListener(null);
    requests[0].resolve({data:{...sample('first'),interestKeywords:[interestItem()]}});await tick();
    assert.doesNotMatch(interestText(el('keywords')),/園芸/);
    assert.doesNotMatch(interestText(el('interest-chart')),/園芸/);
    if(transition==='switch') assert.match(interestText(el('keywords')),/読書/);
    else assert.equal(el('keywords').children.length,0);
  }
});


test('interest details show grounded excerpts safely, preserve legacy memories and avoid a false empty message',async()=>{
 const content='<img src=x onerror=alert(1)>花の色が好き';
 const state=await setup();state.el('target-login-id').value='target';state.submit();
 state.requests[0].resolve({data:{...sample('target'),interestKeywords:[interestItem({confirmationState:'confirmed',activityStatus:'paused',lastObservedAt:'2026-10-21T00:00:00Z',sourceMemoryIds:['m1','m2'],details:[
  {kind:'appeal',content,conversationId:'private-conversation-id',messageId:'private-message-id'},
  {kind:'origin',content:'祖母と始めました'},
  {kind:'experience',content:'庭で花を育てました'},
  {kind:'appeal',content},
  {kind:'invalid',content:'表示しない不明な項目'},
  {kind:'experience',content:'  '},null,
 ]})],memories:[{id:'m1',content},{id:'m2',content:'昔から花が好きです'},{id:'m3',content:'無関係な記憶'}]}});await tick();
 const registry=state.el('keywords'),text=interestText(registry),nodes=walkInterest(registry);
 assert.match(text,/好きな点.*きっかけ.*経験/);
 assert.match(text,/祖母と始めました.*庭で花を育てました.*昔から花が好きです/);
 assert.match(text,/休止中/);
 assert.match(text,/最後に話題に出た日時/);
 assert.equal(nodes.filter(node=>node.textContent===content).length,1);
 assert.doesNotMatch(text,/詳しいエピソードはまだありません|無関係な記憶|表示しない不明な項目|private-conversation-id|private-message-id/);
 assert.ok(!nodes.some(node=>node.tagName==='img'));
});
test('activity state does not confirm a candidate or hide a paused confirmed interest',async()=>{
 const {el}=await interestSetup([
  interestItem({keyword:'釣り',activityStatus:'paused'}),
  interestItem({keyword:'読書',confirmationState:'confirmed',activityStatus:'paused'}),
  interestItem({keyword:'料理',confirmationState:'confirmed',activityStatus:'active'}),
  interestItem({keyword:'映画',confirmationState:'confirmed',explicitPolarity:'negative',activityStatus:'paused'}),
 ]);
 const chart=interestText(el('interest-chart')),registry=interestText(el('keywords'));
 assert.match(chart,/釣り.*休止中.*推定中/);
 assert.match(chart,/興味なしの明言あり/);
 assert.match(registry,/読書.*休止中/);
 assert.match(registry,/料理.*活動中/);
 assert.doesNotMatch(registry,/釣り|映画/);
});
test('old or malformed interest details keep the honest empty state and never invent activity',async()=>{
 const {el}=await interestSetup([interestItem({confirmationState:'confirmed',activityStatus:'constructor',lastObservedAt:'invalid',details:[{kind:'appeal',content:4},{kind:'invalid',content:'架空の理由'},null]})]);
 const text=interestText(el('keywords'));
 assert.match(text,/詳しいエピソードはまだありません/);
 assert.doesNotMatch(text,/活動中|休止中|最後に話題に出た日時|架空の理由/);
});

test('quadrant axis switch changes coordinates and keeps unknown data outside the plot',async()=>{
 const {el}=await interestSetup([
  interestItem({keyword:'釣り',activityStatus:'paused',spontaneityScore:1,confidence:0}),
  interestItem({keyword:'読書',activityStatus:'active',spontaneityScore:0,confidence:1}),
  interestItem({keyword:'旧データ',activityStatus:'unknown',spontaneityScore:null}),
 ]);
 const points=()=>walkInterest(el('interest-chart')).filter(node=>node.tagName==='circle');
 const tickLabels=()=>walkInterest(el('interest-chart')).filter(node=>node.tagName==='text' && ['−1','0','+1'].includes(node.textContent));
 const expectedTicks=[['−1','110','430'],['−1','100','415'],['0','426','430'],['0','100','244'],['+1','742','430'],['+1','100','73']];
 const checkTicks=()=>assert.deepEqual(tickLabels().map(node=>[node.textContent,node.attributes.x,node.attributes.y]),expectedTicks);
 checkTicks();
 assert.ok(Number(points()[0].attributes.cx)<426);assert.ok(Number(points()[1].attributes.cx)>426);
 assert.equal(points()[0].attributes['fill-opacity'],'0.28');assert.equal(points()[1].attributes['fill-opacity'],'1');
 const switchButton=walkInterest(el('interest-chart')).find(node=>node.tagName==='button' && node.textContent==='本人の自発性');
 switchButton.listeners.click();
 checkTicks();
 assert.equal(points()[0].attributes.cx,'742');assert.equal(points()[1].attributes.cx,'110');
 const pointLabels=walkInterest(el('interest-chart')).filter(node=>node.attributes['data-interest-point']!=null).map(node=>node.attributes['aria-label']);
 assert.match(pointLabels[0],/自分から話した割合 100%/);
 assert.match(pointLabels[1],/自分から話した割合 0%/);
 assert.equal(points().length,2);assert.match(interestText(el('interest-chart')),/旧データ.*自発性が未判定/);
 const keyword=walkInterest(el('interest-chart')).find(node=>node.attributes['data-interest-keyword']==='2');
 keyword.listeners.click();
 assert.match(interestText(el('interest-chart')),/活動状況：未判定.*本人の自発性：未判定/);
});
test('overlapping keywords remain selectable by mouse and keyboard without exposing IDs or HTML',async()=>{
 const content='<img src=x onerror=alert(1)>花が好き';
 const {el}=await interestSetup(Array.from({length:12},(_,index)=>interestItem({keyword:`話題${index}`,activityStatus:'active',details:[{kind:'appeal',content,conversationId:'private-id'}]})));
 let group=walkInterest(el('interest-chart')).find(node=>node.attributes['data-interest-point']==='11');
 let prevented=false;group.listeners.keydown({key:'Enter',preventDefault(){prevented=true;}});
 assert.equal(prevented,true);
 const detail=walkInterest(el('interest-chart')).find(node=>node.attributes['aria-label']==='選択した興味の詳細');
 assert.match(interestText(detail),/話題11/);assert.match(interestText(detail),/花が好き/);
 assert.doesNotMatch(interestText(detail),/private-id/);assert.ok(!walkInterest(detail).some(node=>node.tagName==='img'));
 const buttons=walkInterest(el('interest-chart')).filter(node=>node.attributes['data-interest-keyword']!=null);
 assert.equal(buttons.length,12);
 assert.equal(walkInterest(el('interest-chart')).find(node=>node.attributes['data-interest-point']==='11').focused,true);
});

test('quadrant coordinates honor explicit preferences and leave invalid or missing values unknown',async()=>{
 const {context}=await setup();
 const position=context.interestChartPosition;
 assert.equal(position({interestScore:.95,explicitPolarity:'negative',activityStatus:'paused'}).y,-.5);
 assert.equal(position({interestScore:.1,explicitPolarity:'positive',activityStatus:'active'}).y,.5);
 assert.equal(position({interestScore:0,activityStatus:'paused'}).y,-1);
 assert.equal(position({interestScore:.5,activityStatus:'paused'}).y,0);
 assert.equal(position({interestScore:1,activityStatus:'active'}).y,1);
 assert.equal(position({activityStatus:'paused'}).x,-.7);
 assert.equal(position({activityStatus:'active'}).x,.7);
 assert.equal(position({interestScore:null,activityStatus:'unknown'}).y,null);
 assert.equal(position({interestScore:.6,activityStatus:'unknown'}).x,null);
 assert.equal(position({interestScore:.6,spontaneityScore:0},'spontaneity').x,-1);
 assert.equal(position({interestScore:.6,spontaneityScore:.5},'spontaneity').x,0);
 assert.equal(position({interestScore:.6,spontaneityScore:1},'spontaneity').x,1);
 assert.equal(position({interestScore:.6,spontaneityScore:NaN},'spontaneity').x,null);
 assert.equal(position({interestScore:.6,spontaneityScore:2},'spontaneity').x,null);
});


test('Android chunked timeline renders after daily totals and metric changes reuse the downloaded data',async()=>{
  const {el,requests,healthRequests,submit,context}=await setup();
  el('body-tab').listeners.click();
  const reads=[];
  context.getDocFromServer=ref=>new Promise((resolve,reject)=>reads.push({path:ref.path,resolve,reject}));
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  el('physical-date').value='2026-11-09';el('physical-date').listeners.change();
  healthRequests[1].resolve(healthSnapshot('2026-11-09',{steps:350}));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'350歩');
  assert.equal(el('physical-timeline').attributes['aria-busy'],'true');
  assert.equal(reads[0].path,'users/target/health_timeline/2026-11-09');
  const at=time=>({toMillis:()=>Date.parse(time)});
  const metadata={schemaVersion:2,revision:'published',chunkPrefix:'published_',chunkCount:1,recordCount:4,endAt:at('2026-11-09T15:00:00Z')};
  const snapshot=data=>({exists:()=>true,data:()=>data});
  reads[0].resolve(snapshot(metadata));await tick();
  assert.equal(reads[1].path,'users/target/health_timeline/2026-11-09/chunks/published_0000');
  reads[1].resolve(snapshot({index:0,revision:'published',records:[
    {type:'steps',startAt:at('2026-11-09T00:00:00Z'),endAt:at('2026-11-09T00:15:00Z'),value:100},
    {type:'steps',startAt:at('2026-11-09T00:15:00Z'),endAt:at('2026-11-09T00:30:00Z'),value:250},
    {type:'heartRate',recordId:'same-parent',startAt:at('2026-11-09T00:00:00Z'),endAt:at('2026-11-09T00:00:00Z'),value:60},
    {type:'heartRate',recordId:'same-parent',startAt:at('2026-11-09T00:01:00Z'),endAt:at('2026-11-09T00:01:00Z'),value:100},
  ]}));await tick();
  reads[2].resolve(snapshot(metadata));await tick();
  assert.ok(descendants(el('physical-timeline')).some(node=>/09:00.*350歩/.test(node.attributes['aria-label']??'')));
  el('physical-timeline-field').value='heartRate';el('physical-timeline-field').listeners.change();
  assert.ok(descendants(el('physical-timeline')).some(node=>/平均 80.*最小 60.*最大 100.*2回測定/.test(node.attributes['aria-label']??'')));
  assert.equal(reads.length,3);
  assert.equal(el('physical-timeline').attributes['aria-busy'],'false');
});
test('timeline reads wait for the body tab and reuse cached days until explicit refresh',async()=>{
  const {el,requests,healthRequests,submit,context}=await setup();
  const reads=[];
  const snapshot=data=>({exists:()=>true,data:()=>data});
  context.getDocFromServer=async ref=>{
    reads.push(ref.path);
    await tick();
    const parts=ref.path.split('/'),day=parts[3];
    const at=time=>({toMillis:()=>Date.parse(`${day}T${time}+09:00`)});
    if (parts.length===4) return snapshot({schemaVersion:2,revision:'a',chunkPrefix:'a_',
      chunkCount:2,recordCount:2,endAt:at('23:59:00')});
    const index=Number(parts.at(-1).slice(2));
    return snapshot({index,revision:'a',records:[{type:'heartRate',recordId:String(index),
      startAt:at('09:00:00'),endAt:at('09:00:00'),value:80+index*20}]});
  };
  const settle=async()=>{for(let i=0;i<8;i++) await tick();};
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  const day=el('physical-date').value;
  healthRequests[0].resolve(healthSnapshot(day,{heartRate:90}));await settle();
  assert.equal(el('body-panel').hidden,true);
  assert.equal(reads.length,0,'hidden body tab must not read timeline metadata or chunks');
  el('conversation').listeners.change({target:{value:'c2'}});
  requests[1].resolve({data:{...sample('target'),conversationId:'c2'}});await tick();
  healthRequests[1].resolve(healthSnapshot(day,{heartRate:90}));await settle();
  assert.equal(reads.length,0,'conversation changes must not fetch hidden detail');

  el('body-tab').listeners.click();
  assert.equal(reads.length,1);
  el('physical-field').value='heartRate';el('physical-field').listeners.change();
  el('physical-timeline-field').value='heartRate';el('physical-timeline-field').listeners.change();
  el('body-tab').listeners.click();
  assert.equal(reads.length,1,'redraws must share the in-flight request');
  await settle();
  assert.equal(reads.length,4,'two chunks require metadata, two chunks, and a revision check');
  assert.ok(descendants(el('physical-timeline')).some(node=>/平均 90/.test(node.attributes['aria-label']??'')));
  el('physical-timeline-field').value='steps';el('physical-timeline-field').listeners.change();
  el('physical-field').value='steps';el('physical-field').listeners.change();
  el('state-tab').listeners.click();el('body-tab').listeners.click();await settle();
  assert.equal(reads.length,4,'metric changes and reopening reuse the downloaded day');

  const previous=descendants(el('physical-history')).find(node=>node.tagName==='button' && node.textContent!==day);
  previous.listeners.click();await settle();
  assert.equal(reads.length,8,'selecting an uncached day fetches its detail');
  descendants(el('physical-history')).find(node=>node.tagName==='button' && node.textContent===day).listeners.click();
  await settle();assert.equal(reads.length,8,'returning to a cached day performs no reads');
  el('physical-week').listeners.click();
  healthRequests[2].resolve(healthSnapshot(day,{heartRate:90}));await settle();
  assert.equal(reads.length,8,'reloading the daily range retains the timeline cache');
  el('physical-refresh').listeners.click();
  healthRequests[3].resolve(healthSnapshot(day,{heartRate:90}));await settle();
  assert.equal(reads.length,12,'explicit refresh reloads the selected timeline');
});

test('a fresh daily snapshot invalidates an older timeline even without explicit refresh',async()=>{
  const {el,requests,healthRequests,submit,context}=await setup();
  el('body-tab').listeners.click();
  let revision='old',steps=100;
  const reads=[];
  const snapshot=data=>({exists:()=>true,data:()=>data});
  context.getDocFromServer=async ref=>{
    reads.push(ref.path);
    const day=ref.path.split('/')[3],at=time=>({toMillis:()=>Date.parse(`${day}T${time}+09:00`)});
    if(ref.path.split('/').length===4)return snapshot({schemaVersion:2,revision,chunkPrefix:`${revision}_`,chunkCount:1,recordCount:1,endAt:at('23:59:00')});
    return snapshot({index:0,revision,records:[{type:'steps',value:steps,startAt:at('09:00:00'),endAt:at('09:15:00')}]});
  };
  const settle=async()=>{for(let i=0;i<8;i++)await tick();};
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  const day=el('physical-date').value;
  const daily=()=>healthSnapshot(day,{steps,timeline:{version:2,revision,chunkPrefix:`${revision}_`},
    updatedAt:{toDate:()=>new Date(`${day}T12:00:00+09:00`)}});
  healthRequests[0].resolve(daily());await settle();
  assert.equal(reads.length,3);
  assert.ok(descendants(el('physical-timeline')).some(node=>/09:00.*100歩/.test(node.attributes['aria-label']??'')));
  // The totals may stay unchanged while the published detail revision changes.
  revision='new';
  el('physical-week').listeners.click();healthRequests[1].resolve(daily());await settle();
  assert.equal(reads.length,6,'new detail revision must be revalidated instead of reusing old chunks');
  // Also invalidate older records when the sync time changes without a pointer.
  revision='latest';steps=200;
  el('physical-week').listeners.click();healthRequests[2].resolve(healthSnapshot(day,{steps,
    updatedAt:{toDate:()=>new Date(`${day}T13:00:00+09:00`)}}));await settle();
  assert.equal(reads.length,9);
  assert.equal(el('physical').children[0].children[1].textContent,'200歩');
  assert.ok(descendants(el('physical-timeline')).some(node=>/09:00.*200歩/.test(node.attributes['aria-label']??'')));
  assert.ok(!descendants(el('physical-timeline')).some(node=>/09:00.*100歩/.test(node.attributes['aria-label']??'')));
});

test('updated legacy embedded detail replaces cached data even when daily totals are unchanged',async()=>{
  const {el,requests,healthRequests,submit,context}=await setup();
  el('body-tab').listeners.click();
  let reads=0;
  context.getDocFromServer=async()=>{reads++;return {exists:()=>false};};
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  const day=el('physical-date').value;
  const daily=value=>healthSnapshot(day,{steps:300,timeline:{version:1,steps:[{
    startAt:`${day}T09:00:00+09:00`,endAt:`${day}T10:00:00+09:00`,value,
  }]}});
  healthRequests[0].resolve(daily(100));await tick();
  assert.equal(reads,1);
  el('physical-week').listeners.click();healthRequests[1].resolve(daily(200));await tick();
  assert.equal(reads,2);
  assert.ok(descendants(el('physical-timeline')).some(node=>/09:00.*200歩/.test(node.attributes['aria-label']??'')));
  el('physical-timeline-field').value='heartRate';el('physical-timeline-field').listeners.change();
  el('physical-timeline-field').value='steps';el('physical-timeline-field').listeners.change();
  assert.equal(reads,2,'metric changes still reuse the same embedded source');
});

test('timeline permission error retains daily totals and does not advise reinstalling the Android app',async()=>{
  const {el,requests,healthRequests,submit,context}=await setup();
  el('body-tab').listeners.click();
  context.getDocFromServer=async()=>{throw {code:'permission-denied'};};
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  healthRequests[0].resolve(healthSnapshot(el('physical-date').value,{steps:350}));await tick();
  assert.equal(el('physical').children[0].children[1].textContent,'350歩');
  const text=descendants(el('physical-timeline')).map(node=>node.textContent).join(' ');
  assert.match(text,/時刻別データの読み取り権限/);
  assert.doesNotMatch(text,/Androidアプリを更新/);
  assert.equal(el('physical-timeline').attributes['aria-busy'],'false');
});
test('logout discards a pending timeline response and prevents follow-up chunk reads',async()=>{
  const {el,requests,healthRequests,submit,context,tokenListener}=await setup();
  el('body-tab').listeners.click();
  const reads=[];
  context.getDocFromServer=ref=>new Promise(resolve=>reads.push({path:ref.path,resolve}));
  el('target-login-id').value='target';submit();requests[0].resolve({data:sample('target')});await tick();
  healthRequests[0].resolve(healthSnapshot('2026-11-09',{steps:350}));await tick();
  assert.equal(reads.length,1);
  await tokenListener(null);
  reads[0].resolve({exists:()=>true,data:()=>({schemaVersion:2,chunkCount:1})});await tick();
  assert.equal(reads.length,1);
  assert.equal(el('physical-timeline').children.length,0);
});
