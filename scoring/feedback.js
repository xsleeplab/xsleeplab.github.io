/* Use submitted, scored windows only. Never infer a reference from a student's
 * ungraded response. The diagonal comes from the server's correct counts.
 * Reading prompts follow the existing course:
 * https://aasm.org/wp-content/uploads/2017/11/Summary-of-Updates-in-v2.1-FINAL.pdf
 * https://pmc.ncbi.nlm.nih.gov/articles/PMC2771960/
 */
(() => {
  'use strict';
  const stages=['W','N1','N2','N3','REM'];
  const index=stage=>stages.indexOf(stage);
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const hints={
    'N1/REM':'先看 EOG 是缓慢滚动还是成串的快速眼动，再把颏肌基线与邻窗比较。两期都可有低幅混合频率脑电。若本窗没看到快速眼动，回看是否处在连续的 REM 中。',
    'N1/N2':'先放大 C3、C4 寻找睡眠纺锤，再看 F3、F4 有无不伴觉醒的 K 复合波。检查前窗后半和本窗前半。如果前窗已进入 N2，还要核对其间是否发生觉醒或转期。',
    'N2/REM':'先找中央区纺锤和额区 K 复合波，核对它们出现的时间。再比较快速眼动与持续低颏肌张力出现的先后，结合邻窗判断转期的位置。',
    'N2/N3':'在合适的额区参考导联上逐个核对慢波的频率和峰峰值，排除眼动与漂移，再看合格慢波在整窗是否累计到 6 秒。左右同步的波只计一次。',
    'W/N1':'先看 O1、O2。若清醒时枕区 α 节律清楚，比较它在本窗保留了多久，再查缓慢眼动与背景频率的变化。α 节律不明显时，回看邻窗的清醒基线。',
    'W/N2':'将枕区较持续的清醒 α 节律与中央区短暂成串的纺锤分开看。再核对眼动、颏肌张力及有无不伴觉醒的 K 复合波。',
    'W/N3':'逐行比较额区、眼电与肌电。先排除眨眼、体动和基线漂移，再核对额区合格慢波在 30 秒内的累计时长。',
    'W/REM':'清醒时也可能出现快速眼动。先比较枕区清醒节律和颏肌基线，再看相邻窗能否支持持续低肌张力的 REM。',
    'N1/N3':'观察额区大波是否与缓慢眼动同步。排除眼电投影后，核对合格慢波累计时长，再看背景节律是否支持刚入睡。',
    'N3/REM':'将额区波形与眼电对时，区分眼动投影与合格慢波。核对慢波累计时长，再对照颏肌基线和邻窗眼动。'
  };
  const priorities=Object.keys(hints);
  const drills={'N1/REM':'light_rem','N1/N2':'onset','N2/REM':'n2_rem','N2/N3':'depth','W/N1':'wake'};
  const pair=(r,c)=>[stages[Math.min(r,c)],stages[Math.max(r,c)]].join('/');
  let generation=0;

  function derive(result,answers){
    const info=result?.coverage, stats=result?.per_stage;
    if(!stats||!count(result.total)||!result.total||!count(result.correct)||
       !Array.isArray(info?.misses)||info.misses.length+result.correct!==result.total)return null;
    const excluded=info.discussion??[];
    if(!Array.isArray(excluded))return null;
    const n=result.total+excluded.length;
    if(!count(n)||(info.presented!=null&&info.presented!==n)||
       (answers!=null&&(!Array.isArray(answers)||answers.length!==n)))return null;
    const used=new Set(excluded);
    if(used.size!==excluded.length||excluded.some(i=>!count(i)||i>=n))return null;
    const grid=stages.map(()=>stages.map(()=>[]));
    for(const item of info.misses){
      const i=item?.index,r=index(item?.reference),c=index(item?.own);
      if(!count(i)||i>=n||used.has(i)||r<0||c<0||r===c||
         (answers&&answers[i]!==item.own))return null;
      used.add(i);
      grid[r][c].push(i);
    }
    const pairs=[];
    let hits=0;
    for(const [r,s] of stages.entries()){
      const row=stats[s];
      if(!count(row?.correct)||!count(row?.total)||
         row.correct+grid[r].reduce((a,b)=>a+b.length,0)!==row.total)return null;
      hits+=row.correct;
      for(const [c,ids] of grid[r].entries()){
        if(ids.length)pairs.push({r,c,ids:ids.sort((a,b)=>a-b),key:pair(r,c)});
      }
    }
    if(hits!==result.correct)return null;
    if(answers){
      const right=Array(stages.length).fill(0);
      for(let i=0;i<n;i++)if(!used.has(i)){
        const k=index(answers[i]);
        if(k<0)return null;
        right[k]++;
      }
      if(stages.some((s,k)=>right[k]!==stats[s].correct))return null;
    }
    pairs.sort((a,b)=>b.ids.length-a.ids.length||
      priorities.indexOf(a.key)-priorities.indexOf(b.key)||a.ids[0]-b.ids[0]);
    return {grid,pairs,stats};
  }

  function summarize(result,answers){
    const model=derive(result,answers);
    if(!model)return null;
    const {grid,stats}=model,n=result.total;
    const reference=answers.slice();
    for(const i of result.coverage.discussion||[])reference[i]=null;
    for(const m of result.coverage.misses)reference[m.index]=m.reference;
    const cols=stages.map((s,c)=>stats[s].correct+grid.reduce((sum,row)=>sum+row[c].length,0));
    const chance=stages.reduce((sum,s,i)=>sum+stats[s].total*cols[i],0);
    const kappa=n*n===chance?null:(n*result.correct-chance)/(n*n-chance);
    const focus=['N2','N3','REM'];
    const macro_f1=focus.every(s=>stats[s].total>0)?
      focus.reduce((sum,s)=>sum+2*stats[s].correct/(stats[s].total+cols[index(s)]),0)/focus.length:null;
    return {reference,kappa,macro_f1};
  }

  function node(tag,text,cls){
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  }
  function reset(){
    generation++;
    const root=document.getElementById('stage-insights');
    if(root){root.replaceChildren();root.hidden=true;}
  }
  function render(result,answers,_jump,openAt,practice,courses={}){
    reset();
    const root=document.getElementById('stage-insights');
    if(!root)return false;
    const model=derive(result,answers);
    if(!model)return false;
    const {grid,pairs,stats}=model,token=generation;
    const focus=node('div',null,'si-focus'),actions=node('div',null,'si-actions');
    const tip=node('p',null,'si-tip'),title=node('strong',null,'si-title');
    const countLine=node('span',null,'si-count');
    const intro=node('div',null,'si-intro');
    intro.setAttribute('aria-live','polite');
    intro.append(title,countLine);
    focus.append(intro,actions,tip);
    const details=node('details'),summary=node('summary','查看五期混淆矩阵');
    const legend=node('p','行是参考分期，列是你的选择。数字为计分窗数，横线表示该期没有计分样本。'+
      (pairs.length?'点击着色的错窗数可切换复习建议。':''),'si-legend');
    const table=node('table'),head=node('thead'),row=node('tr'),body=node('tbody');
    table.setAttribute('aria-label','五期混淆矩阵，按参考分期分行、你的选择分列，单位为窗');
    for(const text of ['参考 / 我选',...stages]){
      const h=node('th',text);h.setAttribute('scope','col');row.append(h);
    }
    head.append(row);table.append(head,body);
    const buttons=new Map();
    function select(p){
      if(generation!==token)return;
      actions.replaceChildren();
      for(const [item,b] of buttons)b.setAttribute('aria-pressed',String(item===p));
      title.textContent='参考 '+stages[p.r]+' → 我选 '+stages[p.c];
      countLine.textContent=(p===pairs[0]?'优先复习 · ':'')+'同方向 '+p.ids.length+' 窗';
      tip.textContent=hints[p.key];
      if(typeof openAt!=='function')return;
      let chosen=p.ids[0];
      if(p.ids.length>1){
        const which=node('select');
        which.setAttribute('aria-label','选择要复看的错窗');
        for(const id of p.ids){
          const option=node('option','第 '+(id+1)+' 窗');option.value=String(id);
          which.append(option);
        }
        which.addEventListener('change',()=>{if(p.ids.includes(Number(which.value)))chosen=Number(which.value);});
        actions.append(which);
      }
      const review=node('button',p.ids.length>1?'复看波形':'复看第 '+(chosen+1)+' 窗','si-open');
      review.type='button';
      review.addEventListener('click',()=>{if(generation===token)openAt(chosen);});
      actions.append(review);
      if(typeof practice==='function'){
        const key=drills[p.key]||'mixed';
        if(courses[key]){
          const drill=node('button',key==='mixed'?'去练五期综合 →':'去练 '+p.key+' 专项 →','si-drill');
          drill.type='button';
          drill.addEventListener('click',()=>{if(generation===token)return practice(key);});
          actions.append(drill);
        }
      }
    }
    for(const [r,s] of stages.entries()){
      const tr=node('tr'),th=node('th',s);
      th.setAttribute('scope','row');tr.append(th);
      for(const [c,ids] of grid[r].entries()){
        const td=node('td');
        if(stats[s].total===0){td.textContent='—';td.className='si-empty';}
        else if(r===c){
          td.textContent=String(stats[s].correct);
          td.className=stats[s].correct?'si-hit':'si-zero';
        }else if(ids.length){
          const p=pairs.find(item=>item.r===r&&item.c===c);
          const b=node('button',String(ids.length),'si-miss');b.type='button';
          b.setAttribute('aria-label','参考 '+s+'，我选 '+stages[c]+'，共 '+ids.length+' 窗，查看建议');
          b.addEventListener('click',()=>select(p));buttons.set(p,b);td.append(b);
        }else {td.textContent='0';td.className='si-zero';}
        tr.append(td);
      }
      body.append(tr);
    }
    if(pairs.length){select(pairs[0]);root.append(focus);}
    details.append(summary,legend,table);
    root.append(details);root.hidden=false;
    return typeof openAt==='function';
  }
  window.academyFeedback=Object.freeze({render,reset,summarize});
})();
