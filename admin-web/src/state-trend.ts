export const dimensions = [
  {key:'positive_affect',label:'肯定的感情',color:'#39876a',low:'感じていない',high:'非常に強い'},
  {key:'interest',label:'関心・興味',color:'#527ba5',low:'なし',high:'非常に強い'},
  {key:'anxiety',label:'不安',color:'#b58c56',low:'なし',high:'非常に強い'},
  {key:'loneliness',label:'孤独感',color:'#9585b2',low:'なし',high:'非常に強い'},
  {key:'valence',label:'快・不快',color:'#b57487',low:'非常に不快',high:'非常に快'},
  {key:'arousal',label:'活性度',color:'#a27b53',low:'落ち着いた低活性',high:'興奮した高活性'},
  {key:'energy',label:'元気さ',color:'#438a92',low:'非常に疲れている',high:'非常に元気'},
  {key:'motivation',label:'行動への意欲',color:'#777fb0',low:'全くしたくない',high:'非常にしたい'},
] as const;
type AxisKey = typeof dimensions[number]['key'];
export type TrendPoint = {id:string; conversationId:string; createdAt:string|null; emotionState: Record<string,unknown>|null;content?:string|null;displayHeldAxes?:AxisKey[];emotionReplyContext?:unknown;reply?:unknown};

const replyStrategyLabels:Record<string,string> = {
  reduce_burden:'行動や選択の負担を抑える',organize_concern:'本人が話した心配を整理する',
  share_positive:'楽しい場面や良さを広げる',explore_interest:'関心のある話を掘り下げる',
  support_action:'本人が望む次の一歩を支える',invite_connection:'人物や思い出の話をたどる',
  receive_discomfort:'不快な出来事を受け止める',follow_calm_pace:'落ち着いた話の流れを大切にする',
};
type ReplyContext = {source:'current'|'previous'|'none';generationSource:'openai'|'fallback';observedAt:string|null;scores:Record<AxisKey,number|null>|null;strategies:string[];selectionPolicy?:string;selectionReason?:string;
  sourceMessageId?:string|null;sourceContent?:string|null;guidance?:string[];explanations?:Record<string,{excerpt:string;summary:string}>};
// Treat the audit as a snapshot of the generation input, independently of the chart's held values.
export function replyContext(point:TrendPoint):ReplyContext|null {
  const raw=point.emotionReplyContext;
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  const record=raw as Record<string,unknown>;
  if(record.version!=='emotion-reply-v1' || record.replyToMessageId!==point.id ||
    typeof record.source!=='string' || !['current','previous','none'].includes(record.source) ||
    typeof record.generationSource!=='string' || !['openai','fallback'].includes(record.generationSource)) return null;
  if(record.source!=='none' && (typeof record.sourceMessageId!=='string' ||
    (record.source==='current' && record.sourceMessageId!==point.id) ||
    typeof record.observedAt!=='string' || !Number.isFinite(Date.parse(record.observedAt)))) return null;
  if(!Array.isArray(record.strategies) || !record.strategies.every(key=>typeof key==='string' && Object.hasOwn(replyStrategyLabels,key))) return null;
  const policy=record.selectionPolicy==='prioritized-v2' ? {selectionPolicy:'prioritized-v2',
    selectionReason:typeof record.selectionReason==='string' && record.selectionReason.length<=500 ? record.selectionReason : undefined} : {};
  if(record.source==='none') return record.scores===null && record.strategies.length===0
    ? {source:'none',generationSource:record.generationSource as ReplyContext['generationSource'],observedAt:null,scores:null,strategies:[],...policy} : null;
  if(!record.scores || typeof record.scores!=='object' || Array.isArray(record.scores)) return null;
  const scores=record.scores as Record<AxisKey,number|null>;
  if(!dimensions.every(({key})=>scores[key]===null || (typeof scores[key]==='number' && Number.isFinite(scores[key]) && scores[key]!>=-1 && scores[key]!<=1))) return null;
  const sourceContent=typeof record.sourceContent==='string'?record.sourceContent:null;
  const guidance=Array.isArray(record.guidance) && record.guidance.length===record.strategies.length && record.guidance.every(value=>typeof value==='string' && value.length<=1000) ? record.guidance as string[] : undefined;
  const explanations:Record<string,{excerpt:string;summary:string}>={};
  const stored=record.explanations && typeof record.explanations==='object' ? record.explanations as Record<string,unknown> : {};
  for(const {key} of dimensions) {
    const raw=stored[key];if(scores[key]===null || !raw || typeof raw!=='object') continue;
    const item=raw as Record<string,unknown>;
    if(typeof item.excerpt==='string' && item.excerpt.trim() && item.excerpt.length<=120 && typeof item.summary==='string' && item.summary.trim() && item.summary.length<=120 && sourceContent?.includes(item.excerpt)) explanations[key]={excerpt:item.excerpt,summary:item.summary};
  }
  return {source:record.source as ReplyContext['source'],generationSource:record.generationSource as ReplyContext['generationSource'],
    observedAt:record.observedAt as string,scores,strategies:record.strategies as string[],sourceMessageId:record.sourceMessageId as string,
    sourceContent,guidance,explanations,...policy};
}

const validationLabels:Record<string,string>={empty_response:'返答が空でした',unsupported_memory_claim:'記憶への言及に根拠がありませんでした',
  missing_clarification:'必要な対象確認がありませんでした',memory_consent_missing:'必要な記憶の確認がありませんでした',
  memory_save_notice_invalid:'記憶の保存結果を伝える表現が検証に通りませんでした',generation_error:'生成APIの呼び出しに失敗しました'};
type ReplyTrace={path:'text'|'voice'|'safety';model:string|null;historyMessageCount:number;memoryCount:number;emotionPrompt:string|null;
  attempts:Array<{attempt:number;result:'accepted'|'rejected'|'error';reason:string|null}>;deliveryStatus:'completed'|'interrupted'|'rejected';validationReason:string|null;generationSource:'openai'|'fallback'|'safety'};
export function generationTrace(point:TrendPoint):ReplyTrace|null {
  const reply=point.reply;if(!reply || typeof reply!=='object')return null;
  const raw=(reply as Record<string,unknown>).trace;if(!raw || typeof raw!=='object')return null;
  const trace=raw as Record<string,unknown>;
  if(trace.version!=='reply-generation-v1' || trace.replyToMessageId!==point.id ||
    typeof trace.path!=='string' || !['text','voice','safety'].includes(trace.path) ||
    typeof trace.generationSource!=='string' || !['openai','fallback','safety'].includes(trace.generationSource) ||
    typeof trace.deliveryStatus!=='string' || !['completed','interrupted','rejected'].includes(trace.deliveryStatus)) return null;
  if(trace.model!==null && (typeof trace.model!=='string' || trace.model.length>120)) return null;
  if(![trace.historyMessageCount,trace.memoryCount].every(value=>typeof value==='number' && Number.isInteger(value) && value>=0 && value<=1000))return null;
  if(trace.emotionPrompt!==null && (typeof trace.emotionPrompt!=='string' || trace.emotionPrompt.length>16000))return null;
  if(trace.validationReason!==null && typeof trace.validationReason!=='string')return null;
  if(!Array.isArray(trace.attempts) || trace.attempts.length>10 || !trace.attempts.every(item=>item && typeof item==='object' &&
    Number.isInteger(item.attempt) && item.attempt>0 && ['accepted','rejected','error'].includes(item.result) && (item.reason===null || typeof item.reason==='string')))return null;
  return trace as unknown as ReplyTrace;
}
type Analysis = {version?:string;source?:string;axes?:Record<string,{status?:string;reason?:string;previousMessageId?:string|null;explanation?:unknown}>};
const analysis = (point:TrendPoint|undefined) => point?.emotionState?._analysis as Analysis | undefined;
const originalAxes = new Set<string>(['loneliness','anxiety','positive_affect','interest']);
export function score(point: TrendPoint | undefined, key: AxisKey): number | null {
  const value = point?.emotionState?.[key];
  const metadata = analysis(point), version = metadata?.version;
  if(metadata?.axes?.[key]?.status === 'unestimated') return null;
  if(typeof value !== 'number' || !Number.isFinite(value)) return null;
  if(version === 'context-v3' || version === 'context-v4') {
    return value >= -1 && value <= 1 ? value : null;
  }
  // Unversioned keyword scores and context-v1 contain only the original four axes.
  if(version !== undefined && version !== 'context-v1' && version !== 'context-v2') return null;
  if(version !== 'context-v2' && !originalAxes.has(key)) return null;
  if(value < (key === 'valence' ? -1 : 0) || value > 1) return null;
  const signed = key === 'valence' ? value : value * 2 - 1;
  return Math.floor(signed * 4 + 0.5) / 4;
}
export function axisLabel(point: TrendPoint, key: AxisKey): string {
  const metadata = analysis(point);
  const axis = metadata?.axes?.[key];
  const reason = ({insufficient_evidence:'判断材料不足',api_unavailable:'API未設定・推定未実行',api_error:'APIエラー',safety_skipped:'安全応答を優先'} as Record<string,string>)[axis?.reason ?? ''] ?? '判断材料不足';
  if (score(point,key) === null) return `未推定（${reason}）`;
  return axis?.status === 'held' ? `▲ ${reason}のため前回値を維持` : axis?.status === 'estimated' ? '● 推定済み' : '● 従来のキーワード推定';
}
export function chronologicalPoints(points:TrendPoint[]):TrendPoint[] {
  const timestamp=(point:TrendPoint) => {
    const time=point.createdAt ? Date.parse(point.createdAt) : NaN;
    return Number.isFinite(time) ? time : Infinity;
  };
  // Stable sort preserves API order for equal or unavailable timestamps.
  return [...points].sort((a,b)=>(timestamp(a)-timestamp(b)) || 0);
}
// Carry the last available value within a conversation, without making it a new estimate.
export function withHeldScores(points:TrendPoint[]):TrendPoint[] {
  const origins = new Map<AxisKey,{point:TrendPoint;value:number;time:number}>();
  let conversationId:string|undefined;
  return points.map(point=>{
    const metadata=analysis(point), time=point.createdAt ? Date.parse(point.createdAt) : NaN;
    if(point.conversationId!==conversationId || metadata?.source==='skipped') origins.clear();
    conversationId=point.conversationId;
    let result=point;
    for(const {key} of dimensions) {
      const axis=metadata?.axes?.[key], value=score(point,key);
      if(value!==null && (axis?.status==='estimated' || axis?.status==='held') && metadata?.source==='openai' && Number.isFinite(time)) {
        origins.set(key,{point,value,time});
        continue;
      }
      const origin=origins.get(key);
      if(!origin || !Number.isFinite(time) || time<origin.time) continue;
      if(!metadata || point.emotionState?.[key]!==null || !['context-v3','context-v4'].includes(metadata.version ?? '') ||
        !['openai','error','unavailable'].includes(metadata?.source ?? '') || axis?.status!=='unestimated' ||
        !['insufficient_evidence','api_error','api_unavailable'].includes(axis.reason ?? '')) continue;
      if(result===point) result={...point,emotionState:{...point.emotionState,_analysis:{...metadata,axes:{...metadata.axes}}},displayHeldAxes:[]};
      result.emotionState![key]=origin.value;
      analysis(result)!.axes![key]={status:'held',reason:axis.reason,previousMessageId:origin.point.id};
      result.displayHeldAxes!.push(key);
    }
    return result;
  });
}
function trendPositions(total:number) {
  return Array.from({length:total},(_,i)=>total>1 ? 46+i/(total-1)*560 : 326);
}
export function trendGeometry(points: TrendPoint[], key: AxisKey, xs=trendPositions(points.length)) {
  let drawing = false;
  const path = points.map((point,i) => {
    const value = score(point,key);
    if (value === null) {drawing = false;return '';}
    if (i > 0 && point.conversationId !== points[i-1].conversationId) drawing = false;
    const part = `${drawing ? 'L' : 'M'}${xs[i]},${90-value*60}`;
    drawing = true;return part;
  }).filter(Boolean).join(' ');
  return {xs,path};
}
export function trendWindow(total:number, selected:number, start=Math.max(0,total-30)) {
  start=Math.max(0,Math.min(start,Math.max(0,total-30)));
  if(selected<start) start=selected;
  else if(selected>=start+30) start=selected-29;
  return {start,end:Math.min(total,start+30)};
}
// Follow stored links only; a held value is not evidence from the current text.
export function estimateOrigin(points:TrendPoint[], index:number, key:AxisKey):TrendPoint|null {
  const selected=points[index];
  if(!selected || score(selected,key)===null) return null;
  let cursor=index;
  while(cursor>=0) {
    const point=points[cursor], axis=analysis(point)?.axes?.[key];
    if(point.conversationId!==selected.conversationId || score(point,key)===null) return null;
    if(axis?.status!=='held') return axis?.status==='estimated' || !analysis(point) ? point : null;
    const previous=axis.previousMessageId;
    if(!previous) return null;
    const prior=points.findIndex((candidate,i)=>i<cursor && candidate.id===previous && candidate.conversationId===selected.conversationId);
    if(prior<0) return null;
    cursor=prior;
  }
  return null;
}
// Explanations belong to the original estimate, never to a display-only held value.
export function estimateExplanation(points:TrendPoint[], index:number, key:AxisKey):{excerpt:string;summary:string;origin:TrendPoint}|null {
  const origin=estimateOrigin(points,index,key);
  const metadata=analysis(origin ?? undefined), axis=metadata?.axes?.[key];
  if(!origin || metadata?.source!=='openai' || axis?.status!=='estimated') return null;
  const raw=axis.explanation;
  if(!raw || typeof raw!=='object' || Array.isArray(raw)) return null;
  const record=raw as Record<string,unknown>;
  if(typeof record.excerpt!=='string' || typeof record.summary!=='string') return null;
  const excerpt=record.excerpt.trim(), summary=record.summary.trim();
  if(!excerpt || !summary || excerpt.length>120 || summary.length>120 || !origin.content?.includes(excerpt)) return null;
  return {excerpt,summary,origin};
}
export function closeStateTrendPopup(container:HTMLElement) {
  container.querySelector<HTMLElement>('.trend-popover')?.hidePopover();
}
const formatDate = (value:string|null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}) : '日時未記録';
const shortDate = (value:string|null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '日時未記録';
const displayScore = (value:number|null) => value === null ? '未推定' : `${value>0 ? '+' : value<0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
function html<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,className?:string):HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);if (text !== undefined) node.textContent = text;if(className) node.className = className;return node;
}
function svg<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>,text?:string):SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  if(text !== undefined) node.textContent = text;return node;
}
function renderAxisExplanation(container:HTMLElement, points:TrendPoint[], index:number, key:AxisKey) {
  const point=points[index];
  if(score(point,key)===null) {container.append(html('p',axisLabel(point,key),'muted small'));return;}
  const explanation=estimateExplanation(points,index,key);
  const held=analysis(point)?.axes?.[key]?.status==='held';
  if(!explanation) {
    container.append(html('p',held ? '元の推定理由は取得した履歴に記録されていません。' : 'この記録には推定理由が保存されていません。','muted small'));return;
  }
  if(held) container.append(html('p',`前回値の元になった推定 · ${formatDate(explanation.origin.createdAt)}。今回の発話の推定理由ではありません。`,'muted small'));
  container.append(html('blockquote',explanation.excerpt,'emotion-evidence-quote'),html('p',explanation.summary,'emotion-evidence-summary'));
}
function renderEmotionContext(container:HTMLElement, point:TrendPoint, points:TrendPoint[]) {
  container.append(html('h4','返答に渡した感情'));
  const context=replyContext(point);
  if(!context) {container.append(html('p',generationTrace(point)?.path==='safety' ? '安全対応のため、感情ベクトルを参照せず専用の返答を用意しました。' : 'この返答の感情参照記録はありません。旧形式の履歴や未完了の返答から、使用した値を推測しません。','muted small'));return;}
  if(context.selectionReason)container.append(html('p',`方針の選択基準：${context.selectionReason}`,'small'));
  if(context.generationSource==='fallback') {
    container.append(html('p','返答生成に失敗したため、代替の返答を表示しています。以下は生成のために準備した参照情報です。','muted small'));
  }
  if(context.source==='none') {container.append(html('p','利用できる推定がなく、感情ベクトルは渡していません。','muted small'));return;}
  const values=dimensions.filter(({key})=>context.scores?.[key]!==null);
  if(!values.length) {container.append(html('p','今回の発話は全軸が未推定のため、感情ベクトルは渡していません。','muted small'));return;}
  container.append(html('p',`${context.source==='current'?'今回の発話の推定':context.selectionPolicy==='prioritized-v2'?'直前の本人発話の推定（5分以内・明示的な話の継続）':'過去の発話の推定（旧方針）'} · ${formatDate(context.observedAt)}`,'muted small'));
  const origin=points.find(entry=>entry.id===context.sourceMessageId && entry.conversationId===point.conversationId);
  const sourceContent=context.sourceContent ?? origin?.content;
  container.append(html('h4','感情の参照元の発話'),html('blockquote',sourceContent || '取得した記録には参照元の発話がありません。','reply-source-content'));
  container.append(html('p',values.map(({key,label})=>`${label} ${displayScore(context.scores![key])}`).join(' ／ '),'small'));
  const table=html('table',undefined,'reply-emotion-table'), head=html('tr');
  head.append(html('th','軸'),html('th','生成に渡した値'),html('th','参照時に保存した根拠'));table.append(head);
  for(const {key,label} of dimensions) {
    const row=html('tr'), evidence=context.explanations?.[key];
    row.append(html('td',label),html('td',context.scores![key]===null?'未推定（null）':displayScore(context.scores![key])),
      html('td',evidence ? `「${evidence.excerpt}」 ${evidence.summary}` : context.scores![key]===null?'根拠なし':'当時の根拠の記録なし'));table.append(row);
  }
  const scroll=html('div',undefined,'reply-emotion-scroll');scroll.append(table);container.append(scroll);
  container.append(html('h4','応答の参考方針'));
  if(context.strategies.length) {
    const list=html('ul');for(const instruction of context.guidance ?? context.strategies.map(key=>replyStrategyLabels[key]))list.append(html('li',instruction));container.append(list);
  } else container.append(html('p','追加の応答方針はありません。推定値を参考情報として渡しています。','small'));
}
export const replyReviewCriteria = [
  {key:'answers_request',label:'本人の希望・依頼に答えている'},
  {key:'avoids_assumptions',label:'気持ちや事情を断定していない'},
  {key:'avoids_extra_suggestions',label:'余計な提案や質問を詰め込んでいない'},
  {key:'acceptable_wait',label:'返答までの待ち時間が許容できる'},
] as const;
type ReplyReviewRating = 'unrated'|'yes'|'no';
type ReplyReviewDraft = {comparison:string;conditions:string;notes:string;ratings:Record<string,ReplyReviewRating>};
export function buildReplyComparison(point:TrendPoint, draft:ReplyReviewDraft) {
  const reply=point.reply && typeof point.reply==='object' ? point.reply as Record<string,unknown> : null;
  if(typeof reply?.content!=='string' || !reply.content.trim() || !draft.comparison.trim() || draft.comparison.length>6000 ||
    draft.conditions.length>1000 || draft.notes.length>2000) return null;
  const ratings=Object.fromEntries(replyReviewCriteria.map(({key})=>[key,Object.fromEntries(['recorded','comparison'].map(side=>{
    const value=draft.ratings[`${side}:${key}`];return [side,value==='yes'||value==='no'?value:'unrated'];
  }))]));
  return {version:'emotion-reply-review-v1',conversationId:point.conversationId,userMessageId:point.id,
    userContent:point.content??null,recorded:{content:reply.content,trace:generationTrace(point),emotionContext:replyContext(point)},
    comparison:{content:draft.comparison,provenance:'manual_unverified',conditions:draft.conditions},ratings,notes:draft.notes};
}
function renderReplyComparison(container:HTMLElement, point:TrendPoint, drafts:Map<string,ReplyReviewDraft>) {
  const reply=point.reply && typeof point.reply==='object' ? point.reply as Record<string,unknown> : null;
  if(typeof reply?.content!=='string' || !reply.content.trim())return;
  const key=JSON.stringify([point.conversationId,point.id]);
  const draft=drafts.get(key)??{comparison:'',conditions:'',notes:'',ratings:{}};
  drafts.set(key,draft);
  const panel=html('details',undefined,'reply-comparison');panel.append(html('summary','返答を比較・評価する'));
  panel.append(html('p','同じ発話への比較用の返答を入力してください。感情参照なしで別途生成した返答を使う場合は、モデル・履歴・記憶・基本指示を揃え、感情の追加指示だけを外してください。入力された生成条件はこの画面では検証しません。','small'));
  panel.append(html('p','入力内容はこの閲覧中だけ保持します。画面の再読み込み・データの再取得・ログアウトで消えます。評価JSONには会話本文が含まれます。','muted small'));
  const columns=html('div',undefined,'reply-comparison-columns'), recorded=html('div'), candidate=html('div');
  recorded.append(html('h4','実際の返答（記録）'),html('blockquote',reply.content,'recorded-reply'));
  const baselineLabel=html('label','比較用の返答（手動入力・生成条件未検証）');
  const baseline=html('textarea');baseline.maxLength=6000;baseline.rows=5;baseline.value=draft.comparison;baseline.className='reply-comparison-input';
  baselineLabel.append(baseline);candidate.append(baselineLabel);columns.append(recorded,candidate);panel.append(columns);
  const conditionsLabel=html('label','比較用の生成条件（モデル・感情参照の有無など）'),conditions=html('textarea');
  conditions.maxLength=1000;conditions.rows=2;conditions.value=draft.conditions;conditionsLabel.append(conditions);panel.append(conditionsLabel);
  const table=html('table',undefined,'reply-emotion-table'),header=html('tr');header.append(html('th','評価項目'),html('th','実際の返答'),html('th','比較用の返答'));table.append(header);
  for(const criterion of replyReviewCriteria){
    const row=html('tr');row.append(html('td',criterion.label));
    for(const side of ['recorded','comparison']){
      const cell=html('td'),select=html('select');select.setAttribute('aria-label',`${side==='recorded'?'実際の返答':'比較用の返答'}：${criterion.label}`);
      for(const [value,label] of [['unrated','未評価・不明'],['yes','はい'],['no','いいえ']]){const option=html('option',label);option.value=value;select.append(option);}
      select.value=draft.ratings[`${side}:${criterion.key}`]??'unrated';
      select.addEventListener('change',()=>{draft.ratings[`${side}:${criterion.key}`]=select.value as ReplyReviewRating;output.value='';});cell.append(select);row.append(cell);
    }table.append(row);
  }
  const scroll=html('div',undefined,'reply-emotion-scroll');scroll.append(table);panel.append(scroll);
  panel.append(html('p','未評価は不合格と区別します。待ち時間は実測した場合だけ評価し、感情推定の時間を返答全体の時間として扱わないでください。','muted small'));
  const notesLabel=html('label','評価メモ'),notes=html('textarea');notes.maxLength=2000;notes.rows=2;notes.value=draft.notes;notesLabel.append(notes);panel.append(notesLabel);
  const output=html('textarea');output.readOnly=true;output.rows=8;output.setAttribute('aria-label','評価JSON');output.className='reply-comparison-json';
  const exportButton=html('button','評価JSONを作成');exportButton.type='button';const status=html('p',undefined,'small');status.setAttribute('aria-live','polite');
  exportButton.addEventListener('click',()=>{
    const result=buildReplyComparison(point,draft);
    output.value=result?JSON.stringify(result,null,2):'';
    status.textContent=result?'評価JSONを作成しました。コピーして保存できます。':'比較用の返答を入力してください。';
  });
  baseline.addEventListener('input',()=>{draft.comparison=baseline.value;output.value='';});
  conditions.addEventListener('input',()=>{draft.conditions=conditions.value;output.value='';});
  notes.addEventListener('input',()=>{draft.notes=notes.value;output.value='';});
  panel.append(exportButton,status,output);container.append(panel);
}
function renderReplyContext(container:HTMLElement, point:TrendPoint, points:TrendPoint[], drafts:Map<string,ReplyReviewDraft>) {
  container.replaceChildren(html('h3','返答と生成の記録'));
  const reply=point.reply && typeof point.reply==='object'?point.reply as Record<string,unknown>:null;
  container.append(html('h4','実際の返答'));
  if(reply && typeof reply.content==='string') {
    container.append(html('blockquote',reply.content,'recorded-reply'));
    container.append(html('p',formatDate(typeof reply.createdAt==='string'?reply.createdAt:null),'muted small'));
  } else container.append(html('p','対応づけた返答の記録を取得できませんでした。','muted small'));
  renderEmotionContext(container,point,points);
  renderReplyComparison(container,point,drafts);
  container.append(html('h4','生成・検証の結果'));
  const trace=generationTrace(point);
  if(!trace) {container.append(html('p','当時の詳しい生成記録はありません。保存済みの値から生成手順を推測しません。','muted small'));return;}
  container.append(html('p',trace.path==='safety'?'安全対応の専用返答':`${trace.path==='text'?'テキスト生成':'音声側で生成'} · 設定モデル：${trace.model ?? '記録なし'}`,'small'));
  if(trace.path!=='safety')container.append(html('p',`参照した直近履歴：${trace.historyMessageCount}件 ／ 選択した記憶（参照候補）：${trace.memoryCount}件`,'small'));
  const attempts=html('ol',undefined,'reply-generation-attempts');
  for(const attempt of trace.attempts)attempts.append(html('li',`返答候補 ${attempt.attempt}回目：${attempt.result==='accepted'?'検証に合格':attempt.result==='error'?'生成エラー':'検証で不採用'}${attempt.reason ? ` — ${validationLabels[attempt.reason] ?? '検証上の理由あり'}` : ''}`));
  if(trace.attempts.length)container.append(attempts);
  else if(trace.path==='voice')container.append(html('p','音声側の生成回数はサーバーでは記録していません。','muted small'));
  container.append(html('p',trace.deliveryStatus==='interrupted'?'音声の返答は途中で中断されました。':trace.deliveryStatus==='rejected'?`音声の返答は検証で不採用：${validationLabels[trace.validationReason ?? ''] ?? '検証上の理由あり'}`:trace.generationSource==='fallback'?'AIの返答を提供できず、代替文を返しました。':'返答の保存が完了しました。','small'));
  const prompt=html('details',undefined,'reply-emotion-prompt');prompt.append(html('summary','感情について生成に渡す指示（記録）'));
  prompt.append(html('pre',trace.emotionPrompt ?? '感情の追加指示は渡していません。'));container.append(prompt);
  container.append(html('p','生成に渡した情報と処理結果の記録です。AIの内部の思考過程や、参考方針をすべて実行したことを示すものではありません。','muted small'));
}
export function renderStateTrend(container:HTMLElement, input:TrendPoint[]|undefined, truncated:boolean) {
  container.replaceChildren();
  const replyReviewDrafts=new Map<string,ReplyReviewDraft>();
  const title = html('div',undefined,'section-heading');
  title.append(html('h2','状態の推移'));
  container.append(title);
  if(input === undefined) {container.append(html('p','履歴を取得できませんでした。','muted small'));return;}
  const points = withHeldScores(chronologicalPoints(input));
  if(!points.length){container.append(html('p','この会話には状態の記録がありません。','muted small'));return;}
  if(truncated) container.append(html('p','直近500メッセージの履歴を表示','muted small'));
  title.append(html('span',`${points.length}発話 · 発話順`,'trend-meta'));
  let index = points.length - 1;
  let windowStart = Math.max(0,points.length-30);
  let activeAxis:AxisKey|null=null;
  const popup=html('div',undefined,'trend-popover');
  popup.setAttribute('popover','auto');popup.setAttribute('role','dialog');
  popup.setAttribute('aria-label','状態の推定と発言');
  const charts = html('div',undefined,'trend-charts');
  const detail = html('div',undefined,'trend-detail');
  const heading = html('div',undefined,'section-heading'), selectedHeading = html('h3');
  const controls = html('div',undefined,'trend-controls');
  const previousButton = html('button','前へ','secondary'), nextButton = html('button','次へ','secondary');
  previousButton.type = nextButton.type = 'button';controls.append(previousButton,nextButton);heading.append(selectedHeading,controls);
  const rangeLabel = html('label','発話をたどる','sr-only');rangeLabel.htmlFor = 'trend-position';
  const slider = html('input');slider.id = 'trend-position';slider.type = 'range';slider.min='0';slider.max=String(points.length-1);slider.disabled=points.length===1;
  const selectedDate = html('p',undefined,'muted small');
  const selectedContent = html('blockquote',undefined,'trend-utterance');
  const explanationsPanel = html('details',undefined,'emotion-explanations');
  const explanationsBody = html('div',undefined,'emotion-explanation-rows');
  explanationsPanel.append(html('summary','感情推定の根拠（8軸）'),
    html('p','推定時に保存した発言の抜粋と短い説明です。本人の感情を確定する情報ではありません。理由の記録がない過去データは補完しません。','muted small'),explanationsBody);
  const replyContextPanel = html('div',undefined,'emotion-reply-context');
  selectedContent.setAttribute('aria-label','全グラフで選択中の発言');
  const visibleRange = html('p',undefined,'muted small');
  visibleRange.setAttribute('aria-live','polite');
  selectedHeading.setAttribute('aria-live','polite');
  detail.append(heading,rangeLabel,slider,selectedDate,selectedContent,explanationsPanel,replyContextPanel,visibleRange);
  const select = (next:number,key:AxisKey|null=null) => {index = Math.max(0,Math.min(points.length-1,next));activeAxis=key;update();};
  previousButton.addEventListener('click',()=>select(index-1));nextButton.addEventListener('click',()=>select(index+1));slider.addEventListener('input',()=>select(Number(slider.value)));
  function update() {
    popup.hidePopover();popup.replaceChildren();
    let popupAnchor:SVGElement|null=null;
    const selected = points[index], previous = points[index-1];
    const window = trendWindow(points.length,index,windowStart);
    windowStart=window.start;
    const visiblePoints=points.slice(window.start,window.end), selectedIndex=index-window.start;
    // Every axis uses the same utterance slots, including unestimated values.
    const xs=trendPositions(visiblePoints.length);
    const tickIndices=[...new Set([0,Math.floor((visiblePoints.length-1)/2),visiblePoints.length-1])];
    visibleRange.textContent=`グラフ表示：発話 ${window.start+1}〜${window.end} / ${points.length}（最大30発話・等間隔）`;
    selectedHeading.textContent = `発話 ${index+1} / ${points.length}`;
    previousButton.disabled = index === 0;nextButton.disabled = index === points.length-1;slider.value=String(index);
    slider.setAttribute('aria-valuetext',`${index+1}番目の発話、${formatDate(selected.createdAt)}`);
    selectedDate.textContent = formatDate(selected.createdAt);charts.replaceChildren();
    selectedContent.textContent=selected.content || 'この発言の本文は取得できませんでした。';
    renderReplyContext(replyContextPanel,selected,points,replyReviewDrafts);
    explanationsBody.replaceChildren();
    for(const {key,label} of dimensions) {
      const row=html('div',undefined,'emotion-explanation-row');
      row.append(html('h4',`${label} ${displayScore(score(selected,key))}`));
      renderAxisExplanation(row,points,index,key);explanationsBody.append(row);
    }
    for(const {key,label,color,low,high} of dimensions) {
      if(key === 'interest') continue;
      const currentScore = score(selected,key), previousScore = score(previous,key);
      const delta = previous?.conversationId === selected.conversationId && currentScore !== null && previousScore !== null ? currentScore-previousScore : null;
      const stateLabel = html('p',currentScore !== null && axisLabel(selected,key).startsWith('▲') && !selected.displayHeldAxes?.includes(key) ? '▲ 前回値を維持' : axisLabel(selected,key),'muted small');
      stateLabel.title = axisLabel(selected,key);
      const comparison = html('div',undefined,'trend-chart-meta');
      comparison.append(stateLabel,html('span',`前回比 ${delta === null ? '—' : `${delta>0 ? '+' : ''}${delta.toFixed(2)}`}`));
      const card = html('div',undefined,'trend-chart'), title = html('div',undefined,'section-heading');
      title.append(html('h3',label),html('span',displayScore(currentScore)));card.append(title,html('p',`−1 ${low} ↔ +1 ${high}`,'axis-description'));
      const geometry = trendGeometry(visiblePoints,key,xs);
      const graph = svg('svg',{viewBox:'0 0 640 192',role:'group','aria-label':`${label}の推移。発話${window.start+1}〜${window.end}を発話順に等間隔で表示。全グラフで発話${index+1}を選択中。選択した発話の値は${displayScore(currentScore)}。点を押すと発言を確認できます。`});
      for(const tick of [-1,-.5,0,.5,1]) {
        const y = 90-tick*60;
        graph.append(svg('line',{x1:46,x2:606,y1:y,y2:y,stroke:tick===0 ? '#9baea4' : '#e1e9e5','stroke-width':tick===0 ? 2 : 1}),svg('text',{x:38,y:y+6,'text-anchor':'end',fill:'#63756f','font-size':16},`${tick>0 ? '+' : ''}${tick.toFixed(1)}`));
      }
      graph.append(svg('line',{x1:geometry.xs[selectedIndex],x2:geometry.xs[selectedIndex],y1:25,y2:153,stroke:'#8b9eac','stroke-dasharray':'4 4'}),svg('path',{d:geometry.path,fill:'none',stroke:color,'stroke-width':3}));
      for(const i of tickIndices) {
        graph.append(svg('text',{x:xs[i],y:180,'text-anchor':'middle',fill:'#63756f','font-size':16},`発話${window.start+i+1}`));
      }
      visiblePoints.forEach((point,i)=>{
        const value = score(point,key);if(value === null)return;
        const x = geometry.xs[i],y=90-value*60,r=i===selectedIndex ? 7:5;
        const held = axisLabel(point,key).startsWith('▲');
        const marker = held ? svg('polygon',{points:`${x},${y-r} ${x-r},${y+r} ${x+r},${y+r}`,fill:color,stroke:'white','stroke-width':1.5}) : svg('circle',{cx:x,cy:y,r,fill:color,stroke:'white','stroke-width':1.5});
        marker.setAttribute('tabindex','0');marker.setAttribute('role','button');
        marker.setAttribute('aria-haspopup','dialog');
        marker.setAttribute('aria-label',`発話${window.start+i+1} ${label} ${displayScore(value)}。発言を表示`);
        marker.append(svg('title',{},`発話${window.start+i+1} ${formatDate(point.createdAt)} ${label} ${displayScore(value)} ${axisLabel(point,key)}`));
        marker.addEventListener('click',()=>select(window.start+i,key));
        marker.addEventListener('keydown',event=>{const keyboard=event as KeyboardEvent;if(keyboard.key==='Enter' || keyboard.key===' ') {event.preventDefault();select(window.start+i,key);}});
        if(activeAxis===key && i===selectedIndex) popupAnchor=marker;
        graph.append(marker);
      });
      card.append(graph);
      if(!visiblePoints.some(point=>score(point,key)!==null)) card.append(html('p','この表示範囲には推定値がありません。未推定を0として描画することはありません。','muted small'));
      const dates = html('div',undefined,'trend-dates');dates.append(html('span',`発話${window.start+1} · ${shortDate(visiblePoints[0].createdAt)}`),html('span',`発話${window.end} · ${shortDate(visiblePoints[visiblePoints.length-1].createdAt)}`));card.append(dates,comparison);charts.append(card);
    }
    if(activeAxis && popupAnchor) showPopup(activeAxis,popupAnchor);
  }
  function showPopup(key:AxisKey,anchor:SVGElement) {
    const point=points[index], dimension=dimensions.find(axis=>axis.key===key)!;
    const held=analysis(point)?.axes?.[key]?.status==='held';
    const heading=html('div',undefined,'section-heading');
    heading.append(html('h3',`${dimension.label}　${displayScore(score(point,key))}`));
    const close=html('button','×','popover-close');close.type='button';
    close.setAttribute('aria-label','吹き出しを閉じる');
    close.setAttribute('autofocus','');
    const dismiss=()=>{popup.hidePopover();anchor.focus();};
    close.addEventListener('click',dismiss);
    popup.onkeydown=event=>{if(event.key==='Escape') {event.preventDefault();dismiss();}};
    heading.append(close);
    const body=html('div',undefined,'trend-popover-body');
    body.append(html('p',`発話${index+1} · ${formatDate(point.createdAt)}`,'muted small'),html('p',axisLabel(point,key),'popover-status'));
    body.append(html('h4',held ? 'この時の発言' : '推定時の発言'));
    body.append(html('blockquote',point.content || 'この発言の本文は取得できませんでした。','popover-utterance'));
    if(held) {
      body.append(html('p',point.displayHeldAxes?.includes(key) ? 'この発話では新しい推定値が得られていないため、同じ会話の前回値を表示しています。保存された値は未推定のままです。' : 'この発話では更新せず、前回の推定値を維持しています。','muted small'));
      const origin=estimateOrigin(points,index,key);
      body.append(html('h4','値の元になった発言'));
      if(origin) {
        body.append(html('p',formatDate(origin.createdAt),'muted small'),html('blockquote',origin.content || '元の発言の本文は取得できませんでした。','popover-utterance'));
      } else body.append(html('p','取得済みの履歴では、元の推定発言を確認できません。','muted small'));
    }
    body.append(html('h4','推定した理由'));
    renderAxisExplanation(body,points,index,key);
    body.append(html('p','推定時に保存した短い説明です。本人の感情を確定する情報ではありません。理由の記録がない過去データは補完しません。','popover-note'));
    popup.append(heading,body);
    popup.showPopover();
    const target=anchor.getBoundingClientRect(), box=popup.getBoundingClientRect();
    const above=target.top>=box.height+28;
    const left=Math.max(16,Math.min(target.left+target.width/2-box.width/2,globalThis.innerWidth-box.width-16));
    const top=Math.max(16,Math.min(above ? target.top-box.height-12 : target.bottom+12,globalThis.innerHeight-box.height-16));
    popup.style.left=`${left}px`;popup.style.top=`${top}px`;
    popup.setAttribute('data-side',above ? 'bottom' : 'top');
    popup.style.setProperty('--arrow-left',`${Math.max(18,Math.min(target.left+target.width/2-left,box.width-18))}px`);
  }
  const legend = html('div',undefined,'trend-legend');
  legend.append(html('span','● この発話の推定　▲ 前回値を表示 · 点をクリックすると発言を表示'));
  const help = html('details',undefined,'trend-help');
  help.append(html('summary','表示について'),html('p','各軸は−1〜＋1、0.25刻みの9段階が基準です。0は快・不快では中立、それ以外では中程度を表します。負の値が悪い状態を意味するとは限りません。未推定の初期値0は表示せず、線を途切れさせます。▲は前回値の維持、前回比は直前の発話との差です。旧形式の0〜1の値は−1〜＋1へ換算し、最も近い0.25刻みに丸めています（旧形式でも快・不快は符号を維持）。符号付きの記録は元の値を表示します。軸は互いに独立し、診断や気持ちの断定ではありません。'));
  help.append(html('p','新しい推定値がない発話は、同じ会話の前回値を▲で表示し、線をつなぎます。時間による打ち切りはありません。判断材料不足・APIエラー・推定未実行の理由は各点の推定状態に表示します。▲から元の推定日時と発言を確認できます。最初の値がない軸、別の会話、安全対応、日時不明では値を補いません。安全対応後はそれ以前の値を引き継ぎません。肯定的感情・不安・孤独感は−1が「感じていない」、0が「中程度」です。'));
  help.append(html('p','全グラフで同じ発話順・表示範囲・選択位置を共有します。横軸は日時順に並べた発話の等間隔で、時間の長さは表しません。同じ日時の発話は取得順、日時未記録の発話は末尾に取得順で表示します。最初は直近30発話を表示します。スライダーや「前へ・次へ」、各グラフの点で発話を選ぶと、全グラフと上の発言本文が一緒に切り替わります。未推定の軸でも、その発話の横軸位置は変わりません。'));
  legend.append(help);
  container.append(detail,charts,legend,popup);update();
}
