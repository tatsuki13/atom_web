import test from 'node:test';
import assert from 'node:assert/strict';
import {chronologicalPoints,trendGeometry,trendWindow,score,axisLabel,estimateOrigin,withHeldScores,replyContext,estimateExplanation,generationTrace,buildReplyComparison} from '../admin-web/src/state-trend.ts';
const point = (id,value,conversationId='c') => ({id,conversationId,createdAt:`2026-10-13T00:0${id}:00Z`,emotionState:{interest:value}});

test('comparison exports observed records and explicitly unverified manual baseline without inventing ratings',()=>{
 const entry={...point('a',.5),content:'庭の花が咲いた',reply:{content:'花が咲いたんだね。'},emotionReplyContext:replyAudit('a')};
 const draft={comparison:'どんな花ですか？',conditions:'感情指示なし・手動生成',notes:'質問より共有が自然だった',ratings:{'recorded:answers_request':'yes','comparison:answers_request':'no','recorded:acceptable_wait':'garbage'}};
 const result=buildReplyComparison(entry,draft);
 assert.equal(result.userMessageId,'a');assert.equal(result.recorded.emotionContext.scores.interest,.75);
 assert.equal(result.comparison.provenance,'manual_unverified');
 assert.deepEqual(result.ratings.answers_request,{recorded:'yes',comparison:'no'});
 assert.deepEqual(result.ratings.acceptable_wait,{recorded:'unrated',comparison:'unrated'});
 assert.equal(result.recorded.trace,null);
 assert.equal(buildReplyComparison(entry,{...draft,comparison:' '}),null);
 assert.equal(buildReplyComparison(entry,{...draft,comparison:'長'.repeat(6001)}),null);
 assert.equal(buildReplyComparison({...entry,reply:null},draft),null);
});

test('new strategy selection metadata remains optional and never reinterprets historical snapshots',()=>{
 const entry={...point('a',.5),emotionReplyContext:{...replyAudit('a'),selectionPolicy:'prioritized-v2',selectionReason:'関心と負担を両立する'}};
 assert.equal(replyContext(entry).selectionReason,'関心と負担を両立する');
 assert.equal(replyContext({...entry,emotionReplyContext:{...replyAudit('a'),selectionReason:'後付け'}}).selectionReason,undefined);
});

test('generation trace validates linkage and recorded outcomes without coercing malformed data',()=>{
  const trace={version:'reply-generation-v1',replyToMessageId:'a',path:'text',generationSource:'openai',model:'test-model',historyMessageCount:2,memoryCount:0,
    emotionPrompt:'保存された指示',attempts:[{attempt:1,result:'accepted',reason:null}],deliveryStatus:'completed',validationReason:null};
  const entry={...point('a',.5),reply:{content:'返答',trace}};
  assert.equal(generationTrace(entry).attempts.length,1);
  for(const change of [{version:'future'},{replyToMessageId:'other'},{path:{toString:null}},{historyMessageCount:-1},
    {emotionPrompt:123},{model:[]},{attempts:[{attempt:0,result:'accepted',reason:null}]},{attempts:null},{deliveryStatus:'unknown'}]) {
    assert.equal(generationTrace({...entry,reply:{trace:{...trace,...change}}}),null);
  }
  assert.equal(generationTrace(point('a',.5)),null);
});

test('reply source explanations use the frozen source text and never borrow a later analysis',()=>{
  const audit={...replyAudit('a'),sourceContent:'もっと聞きたい',guidance:['その話題を広げる'],explanations:{interest:{excerpt:'聞きたい',summary:'関心を表明しているため。'}}};
  const entry={...point('a',-1),content:'今は聞きたくない',emotionReplyContext:audit};
  assert.equal(replyContext(entry).explanations.interest.excerpt,'聞きたい');
  assert.equal(replyContext(entry).scores.interest,.75);
  const invalid={...audit,explanations:{interest:{excerpt:'存在しない発言',summary:'不正な根拠'}}};
  assert.deepEqual(replyContext({...entry,emotionReplyContext:invalid}).explanations,{});
});

const explainedPoint = (id='origin') => ({...point(id,.5),content:'その話を詳しく聞きたい',emotionState:{interest:.5,
  _analysis:{version:'context-v4',source:'openai',axes:{interest:{status:'estimated',reason:'estimated',previousMessageId:null,
    explanation:{excerpt:'詳しく聞きたい',summary:'話題への強い関心を表明しているため。'}}}}}});

test('emotion explanations follow the original estimate through held values without assigning a new reason',()=>{
  const original=explainedPoint();
  const pending={...point('next',null),createdAt:'2026-11-19T01:00:00Z',content:'うん',emotionState:{interest:null,
    _analysis:{version:'context-v4',source:'openai',axes:{interest:{status:'unestimated',reason:'insufficient_evidence',previousMessageId:null}}}}};
  original.createdAt='2026-11-19T00:59:00Z';
  const points=withHeldScores([original,pending]);
  assert.equal(estimateExplanation(points,1,'interest').origin.id,'origin');
  assert.equal(estimateExplanation(points,1,'interest').excerpt,'詳しく聞きたい');
  assert.equal(pending.emotionState._analysis.axes.interest.explanation,undefined);
  assert.equal(estimateExplanation(points.slice(1),0,'interest'),null);
});

test('missing, mismatched or malformed explanations never turn into invented reasons',()=>{
  for(const explanation of [null,{},'説明',{excerpt:'言っていない',summary:'説明'},
    {excerpt:'詳しく聞きたい',summary:''},{excerpt:'詳しく聞きたい',summary:'長'.repeat(121)}]) {
    const entry=explainedPoint();entry.emotionState._analysis.axes.interest.explanation=explanation;
    assert.equal(estimateExplanation([entry],0,'interest'),null);
  }
  assert.equal(estimateExplanation([point('old',.5)],0,'interest'),null);
});

const replyAudit = (id,source='current') => ({version:'emotion-reply-v1',replyToMessageId:id,source,
  sourceMessageId:source==='current'?id:'origin',observedAt:'2026-11-19T01:00:00Z',generationSource:'openai',
  scores:Object.fromEntries(['positive_affect','interest','anxiety','loneliness','valence','arousal','energy','motivation'].map(key=>[key,key==='interest'?.75:null])),strategies:['explore_interest']});

test('reply audit remains a frozen generation snapshot when chart values are held',()=>{
  const raw=[evidencePoint('origin',0,.5),{...evidencePoint('gap',1,null),emotionReplyContext:replyAudit('gap','previous')}];
  const points=withHeldScores(raw);
  assert.equal(score(points[1],'energy'),.5);
  assert.equal(replyContext(points[1]).scores.energy,null);
  assert.equal(replyContext(points[1]).scores.interest,.75);
  assert.equal(replyContext(points[1]).source,'previous');
  assert.equal(raw[1].emotionState.energy,null);
});

test('reply audit rejects mismatched messages, unknown fields and malformed scores without guessing',()=>{
  const entry={...point('a',.5),emotionReplyContext:replyAudit('a')};
  assert.ok(replyContext(entry));
  for(const change of [{version:'future'},{replyToMessageId:'other'},{sourceMessageId:'other'},{source:{toString:null}},
    {strategies:['<img onerror=alert(1)>']},{generationSource:'unknown'},{observedAt:'bad'},
    {scores:{interest:.5}},{scores:{...entry.emotionReplyContext.scores,interest:2}}]) {
    assert.equal(replyContext({...entry,emotionReplyContext:{...entry.emotionReplyContext,...change}}),null);
  }
  assert.equal(replyContext(point('a',.5)),null);
});
test('history sorts chronologically without mutating input or reordering tied and unknown dates',()=>{
  const points=[point('2',.5),{...point('missing',.5),createdAt:null},point('0',.5),{...point('invalid',.5),createdAt:'invalid'},point('1',.5),{...point('tie',.5),createdAt:point('1',.5).createdAt}];
  const original=[...points];
  assert.deepEqual(chronologicalPoints(points).map(p=>p.id),['0','1','tie','2','missing','invalid']);
  assert.deepEqual(points,original);
});
test('trend gaps are never connected or imputed as zero; zero is a valid estimate',()=>{
  const points=[point('0',0),point('1',null),point('2',.8),point('3',.9)];
  const graph=trendGeometry(points,'interest');
  assert.equal((graph.path.match(/M/g)??[]).length,2);
  assert.equal((graph.path.match(/L/g)??[]).length,1);
  assert.match(graph.path,/M46,150/);
  assert.equal(score(points[1],'interest'),null);
  assert.equal(score(point('0',2),'interest'),null);
});
test('separate conversations break trajectories; timestamps never collapse distinct utterances',()=>{
  const graph=trendGeometry([point('0',.2),point('1',.4,'other')],'interest');
  assert.equal((graph.path.match(/M/g)??[]).length,2);
  assert.equal(trendGeometry([point('0',.2)],'interest').xs[0],326);
  assert.deepEqual(trendGeometry([point('0',.2),point('0',.4)],'interest').xs,[46,606]);
  const missing=trendGeometry([{...point('0',.2),createdAt:null},point('1',.4)],'interest');
  assert.deepEqual(missing.xs,[46,606]);
});
test('utterances are equally spaced and held versus estimated states are preserved',()=>{
  const points=[point('0',.2),point('1',.3),point('5',.4)];
  assert.equal(trendGeometry(points,'interest').xs[1],326);
  const held={...points[0],emotionState:{interest:.2,_analysis:{axes:{interest:{status:'held',reason:'insufficient_evidence'}}}}};
  assert.match(axisLabel(held,'interest'),/^▲ .*前回値を維持/);
  assert.match(axisLabel({...held,emotionState:{interest:.2,_analysis:{axes:{interest:{status:'estimated'}}}}},'interest'),/^● 推定済み/);
});

test('legacy scales convert to nine signed levels without fabricating added axes',()=>{
  assert.equal(score(point('0',0),'interest'),-1);
  assert.equal(score(point('0',.5),'interest'),0);
  assert.equal(score(point('0',1),'interest'),1);
  assert.equal(score(point('0',.7),'interest'),.5);
  const legacy={...point('0',.2),emotionState:{energy:.8,_analysis:{version:'context-v1'}}};
  assert.equal(score(legacy,'energy'),null);
  const v2={...legacy,emotionState:{energy:.8,valence:-.5,_analysis:{version:'context-v2'}}};
  assert.equal(score(v2,'energy'),.5);
  assert.equal(score(v2,'valence'),-.5);
});

test('signed records preserve negative and neutral estimates but hide unestimated zero',()=>{
  const signed=(value,status='estimated',version='context-v4')=>({...point('0',value),emotionState:{interest:value,_analysis:{version,axes:{interest:{status}}}}});
  for(const value of [-1,-.75,-.5,-.25,0,.25,.5,.75,1]) assert.equal(score(signed(value),'interest'),value);
  assert.equal(score(signed(0,'unestimated'),'interest'),null);
  assert.match(axisLabel(signed(0,'unestimated'),'interest'),/^未推定/);
  assert.equal(score(signed(-.5,'held'),'interest'),-.5);
  assert.equal(score(signed(-1.25),'interest'),null);
  assert.equal(score(signed(.4,'estimated','context-v3'),'interest'),.4);
  assert.equal(score(signed(.5,'estimated','context-v5'),'interest'),null);
  const graph=trendGeometry([signed(-1),signed(0,'unestimated'),signed(1)],'interest');
  assert.equal((graph.path.match(/M/g)??[]).length,2);
  assert.match(graph.path,/M46,150/);
  assert.match(graph.path,/M606,30/);
  assert.match(trendGeometry([signed(0)],'interest').path,/M326,90/);
});

// Windows follow the selected utterance while retaining nearby context.
test('thirty-utterance windows start at the latest history and track boundary navigation',()=>{
  assert.deepEqual(trendWindow(100,99),{start:70,end:100});
  assert.deepEqual(trendWindow(100,85,70),{start:70,end:100});
  assert.deepEqual(trendWindow(100,69,70),{start:69,end:99});
  assert.deepEqual(trendWindow(100,0,70),{start:0,end:30});
  assert.deepEqual(trendWindow(100,30,0),{start:1,end:31});
  assert.deepEqual(trendWindow(100,99,0),{start:70,end:100});
  assert.deepEqual(trendWindow(5,0),{start:0,end:5});
  assert.deepEqual(trendWindow(1,0),{start:0,end:1});
});

test('held values trace stored links to an earlier estimate in the same conversation',()=>{
  const state=(id,status,previousMessageId=null,conversationId='c')=>({...point(id,.75,conversationId),content:`発言${id}`,emotionState:{interest:.75,_analysis:{version:'context-v4',axes:{interest:{status,previousMessageId}}}}});
  const points=[state('a','estimated'),state('b','held','a'),state('c','held','b')];
  assert.equal(estimateOrigin(points,0,'interest'),points[0]);
  assert.equal(estimateOrigin(points,2,'interest'),points[0]);
  assert.equal(estimateOrigin(points.slice(1),1,'interest'),null,'truncated origin must not be guessed');
  assert.equal(estimateOrigin([state('a','estimated','', 'other'),points[1]],1,'interest'),null);
  assert.equal(estimateOrigin([state('a','held','b'),state('b','held','a')],1,'interest'),null,'cycles cannot follow future messages');
  assert.equal(estimateOrigin([state('a','unestimated')],0,'interest'),null);
  assert.equal(estimateOrigin([state('a','held')],0,'interest'),null);
});

const evidencePoint=(id,minute,value,reason='insufficient_evidence',source='openai',conversationId='c')=>({
  id,conversationId,createdAt:new Date(Date.UTC(2026,10,10,0,minute)).toISOString(),
  emotionState:{energy:value,_analysis:{version:'context-v4',source,axes:{energy:{status:value===null?'unestimated':'estimated',reason:value===null?reason:'estimated',previousMessageId:null}}}},
});
test('display holds real estimates through insufficient evidence, preserving zero and original provenance',()=>{
  const raw=[evidencePoint('initial',0,null),evidencePoint('origin',1,0),evidencePoint('gap',2,null),evidencePoint('gap2',3,null),evidencePoint('changed',4,-.75)];
  const before=JSON.stringify(raw), points=withHeldScores(raw);
  assert.equal(score(points[0],'energy'),null);
  assert.equal(score(points[2],'energy'),0);
  assert.equal(score(points[3],'energy'),0);
  assert.deepEqual(points[2].displayHeldAxes,['energy']);
  assert.equal(estimateOrigin(points,3,'energy'),raw[1]);
  assert.equal(score(points[4],'energy'),-.75);
  assert.equal((trendGeometry(points,'energy').path.match(/L/g)??[]).length,3);
  assert.equal(JSON.stringify(raw),before,'display continuity must not mutate stored data');
});
test('display connects triangles beyond thirty minutes until a new estimate arrives',()=>{
  const points=withHeldScores([evidencePoint('origin',0,.5),evidencePoint('held',20,null),evidencePoint('later',31,null),evidencePoint('muchLater',180,null),evidencePoint('new',181,-.5),evidencePoint('afterNew',240,null)]);
  assert.equal(score(points[2],'energy'),.5);
  assert.equal(score(points[3],'energy'),.5);
  assert.equal(score(points[5],'energy'),-.5);
  assert.equal(estimateOrigin(points,1,'energy'),points[0]);
  assert.equal(estimateOrigin(points,3,'energy'),points[0]);
  assert.equal(estimateOrigin(points,5,'energy'),points[4]);
  const path=trendGeometry(points,'energy').path;
  assert.equal((path.match(/M/g)??[]).length,1);
  assert.equal((path.match(/L/g)??[]).length,5);
});
test('errors and pending analysis hold the last value while keeping the reason and original source',()=>{
  for(const [reason,source] of [['api_error','error'],['api_unavailable','unavailable']]) {
    const points=withHeldScores([evidencePoint('origin',0,.5),evidencePoint('gap',1,null,reason,source)]);
    assert.equal(score(points[1],'energy'),.5);
    assert.equal(points[1].emotionState._analysis.axes.energy.status,'held');
    assert.equal(points[1].emotionState._analysis.axes.energy.reason,reason);
    assert.equal(points[1].emotionState._analysis.source,source);
    assert.equal(estimateOrigin(points,1,'energy'),points[0]);
    assert.match(trendGeometry(points,'energy').path,/L/);
  }
});
test('display never fills before the first value, safety responses, unknown timestamps or another conversation',()=>{
  assert.equal(score(withHeldScores([evidencePoint('initial',0,null,'api_error','error')])[0],'energy'),null);
  const safety=withHeldScores([evidencePoint('origin',0,.5),evidencePoint('safety',1,null,'safety_skipped','skipped'),evidencePoint('after',2,null)]);
  assert.equal(score(safety[1],'energy'),null);
  assert.equal(score(safety[2],'energy'),null,'safety events clear earlier anchors');
  assert.equal(score(withHeldScores([evidencePoint('origin',0,.5),evidencePoint('other',1,null,'insufficient_evidence','openai','other')])[1],'energy'),null);
  assert.equal(score(withHeldScores([evidencePoint('origin',0,.5),{...evidencePoint('undated',1,null),createdAt:null}])[1],'energy'),null);
});
