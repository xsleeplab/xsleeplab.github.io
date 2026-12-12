/* Scoring workbench. All reference data comes from an already submitted result.
 * Adult teaching reminders were checked against the AASM scoring summaries
 * https://isr.aasm.org/helpv6/ScoringArousalsA.html and the reviews
 * https://pmc.ncbi.nlm.nih.gov/articles/PMC2771960/
 * https://www.ncbi.nlm.nih.gov/books/NBK563147/
 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const stages=['W','N1','N2','N3','REM'];
  const levels=['W','REM','N1','N2','N3'];
  const exam=a=>a?.mode==='random'||a?.mode==='continuous';
  const labels={learn:'分期练习',random:'五期测验',continuous:'连续评分'};
  const tracks={mixed:'五期入门',long:'五期进阶',extended:'五期强化',focus:'三期速练',onset:'N1 / N2',light_rem:'N1 / REM',depth:'N2 / N3',n2_rem:'N2 / REM',wake:'W / N1',discussion:'分歧讨论',all:'全部练习',clear:'一致窗'};
  const el=(tag,text,cls)=>{
    const object=document.createElement(tag);
    if(text!=null)object.textContent=text;
    if(cls)object.className=cls;
    return object;
  };
  const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
  const percent=x=>Number.isFinite(x)?Number(x.toFixed(1))+'%':'—';
  const pctRatio=x=>Number.isFinite(x)?percent(x*100):'—';
  function nextUnanswered(answers,index){
    for(let k=1;k<=answers.length;k++){
      const j=(index+k)%answers.length;
      if(!answers[j])return j;
    }
    return -1;
  }

  // Keep blanks and discussion windows as gaps, including inside a stage run.
  function plot(id,a,jump,reference){
    const root=$(id);
    root.hidden=true;root.replaceChildren();
    if(a?.mode!=='continuous'||!a.count)return;
    const ref=a.submitted&&Array.isArray(reference)&&reference.length===a.count?reference:null;
    const frame=el('div',null,'hypno-frame'),axis=el('div',null,'hypno-axis'),graph=el('div',null,'hypno-chart');
    for(const s of levels)axis.append(el('span',s));
    frame.append(axis,graph);
    const caption=el('div',null,'hypno-caption');
    caption.append(el('strong','连续睡眠图'),el('span','我的分期','hypno-own'));
    if(ref)caption.append(el('span','参考分期','hypno-ref'),el('span','仅讨论窗不画参考线'));
    else caption.append(el('span','空白处尚未评分'));
    function segment(values,i,button,isRef){
      const v=levels.indexOf(values[i]),last=levels.indexOf(values[i-1]);
      if(v<0)return;
      const y=r=>10+20*r+(ref?(isRef?2:-2):0);
      const line=el('span',null,'hypno-line'+(isRef?' is-ref':''));
      line.style.top=y(v)+'%';
      button.append(line);
      if(last>=0&&last!==v){
        const join=el('span',null,'hypno-join'+(isRef?' is-ref':''));
        join.style.top=y(Math.min(last,v))+'%';
        join.style.height=Math.abs(last-v)*20+'%';
        button.append(join);
      }
    }
    for(let i=0;i<a.count;i++){
      const b=el('button',null,'hypno-col');
      b.type='button';
      if(id==='step-plot'&&a.index===i)b.setAttribute('aria-current','step');
      b.title='第 '+(i+1)+' 窗 · 我的分期 '+(a.answers[i]||'未评')+(ref?' · '+(ref[i]?'参考 '+ref[i]:'仅讨论'):'');
      b.setAttribute('aria-label',b.title);
      b.addEventListener('click',()=>jump(i));
      segment(a.answers,i,b,false);
      if(ref)segment(ref,i,b,true);
      if(i===0||(i+1)%4===0)b.append(el('small',String(i+1)));
      graph.append(b);
    }
    const scroller=el('div',null,'hypno-scroll');scroller.append(frame);
    root.append(caption,scroller);root.hidden=false;
  }

  function progress(a,jump){
    const left=a.count-a.answers.filter(Boolean).length;
    const waiting=$('jump-unscored');
    waiting.hidden=!left||a.submitted;
    waiting.textContent=left>1?'未评 '+left+' 窗 →':'最后 1 窗 →';
    waiting.title='跳至下一个尚未评分的窗口';
    $('auto-wrap').hidden=!exam(a)||a.submitted;
    $('rule-open').hidden=exam(a)&&!a.submitted;
    plot('step-plot',a,jump,a.review?.reference);
  }
  function results(a,openAt){
    const box=$('agreement'),report=a.review;
    box.replaceChildren();box.hidden=!report;
    plot('final-plot',a,openAt,report?.reference);
    if(!report)return;
    const row=el('div',null,'metric-row');
    for(const [name,value] of [['一致性 κ',num(report.kappa)],['N2 / N3 / REM 宏平均 F1',pctRatio(report.macro_f1)]]){
      const item=el('div');item.append(el('span',name),el('strong',value));row.append(item);
    }
    const note=el('p','κ 校正随机一致的影响。重点三期的 F1 等权平均，同时考虑漏判和误判。任一重点期无参考样本时不计算宏平均。','secondary');
    if(a.result.total<25)note.append(el('span',' 本次计分窗少，建议结合各期题量解读。'));
    if(report.kappa==null)note.append(el('span',' 本卷 κ 分母为零。'));
    box.append(row,note);
  }
  const keyInfo=[
    ['W 或 0','清醒 W'],['1 / 2 / 3','分别选 N1、N2、N3'],['R 或 4','REM'],
    ['← / →','上一窗 / 下一窗'],['U','跳至下一未评窗，末尾自动回到前面的漏题'],
    ['[ / ]','查看可用的前窗 / 后窗，重复按同一键回到目标窗。按 0 只用于清醒评分。'],
    ['Z','依次切换 30、10、5 秒视图'],['+ / −','调高或降低增益'],['M','开关两点测量'],['? / Esc','查看快捷键 / 关闭浮窗']
  ];
  const rules=[
    ['W','闭眼清醒时若有明显的枕区 α 节律，先看它是否占本窗一半以上。结合眨眼、扫视和颏肌张力判断清醒。'],
    ['N1','若原先 α 明显，检查其是否被低幅混合频率活动替代超过半窗。若无明显 α，比较清醒基线，找背景减慢、慢眼动或顶尖波。'],
    ['N2 起始','前窗后半或本窗前半出现睡眠纺锤，或出现不伴觉醒的 K 复合波。纺锤通常在中央区明显，11–16 Hz，持续至少 0.5 秒。K 复合波先负后正，总时长至少 0.5 秒。'],
    ['N2 延续','已进入 N2，若背景延续且没有终止证据，即使本窗没有纺锤也可延续。转为 W、N3 或 REM 时结束。若觉醒后出现低幅混合活动，按 N1 重新寻找 N2 起始证据。大体动后需结合眼动和后续脑电复核。'],
    ['N3','在合适参考的额区导联上，按 0.5–2 Hz 和 75 µV 峰峰值门槛核对单个慢波。30 秒内合格活动累计至少 6 秒，同步出现的左右慢波只计一次。两条虚线仅作振幅参照，单波不必以零线为中心。'],
    ['REM','明确 REM 要联合低幅混合频率脑电、持续低颏肌张力及快速眼动。已进入 REM 后，低肌张力和背景持续时，部分窗可以没有快速眼动。'],
    ['短暂觉醒','前有至少 10 秒稳定睡眠，脑电频率突变至少 3 秒，排除纺锤。REM 中还要见颏肌活动同步升高至少 1 秒。觉醒事件与整窗分期分开判断。']
  ];

  let dialogToken=0;
  function close(){
    dialogToken++;
    const d=$('desk-dialog');
    if(d.open)d.close();
    $('desk-body').replaceChildren();
  }
  function dialog(title){
    const d=$('desk-dialog'),body=$('desk-body');
    $('desk-dialog-title').textContent=title;
    body.replaceChildren();
    if(!d.open)d.showModal();
    body.scrollTop=0;
    return ++dialogToken;
  }
  function guide(kind){
    const keys=kind==='keys';
    dialog(keys?'判读快捷键':'成人睡眠分期速查');
    const body=$('desk-body'),list=el('dl',null,'desk-list');
    body.append(el('p',keys?'评分时按键生效。使用下拉框时先移开焦点。邻窗和交卷复核中不能改判。':
      '按 AASM 成人规则整理的学习提示。先看完整 30 秒，转期时结合邻窗。特殊情况请对照实验室采用的评分手册。','secondary'));
    for(const [name,description] of keys?keyInfo:rules)list.append(el('dt',name),el('dd',description));
    body.append(list);
  }
  async function history(request,report){
    const token=dialog('我的记录'),body=$('desk-body');
    body.append(el('p','正在读取已提交的记录…'));
    try{
      const data=await request('history');
      if(dialogToken!==token)return;
      const list=data.attempts;
      body.replaceChildren(el('p','个人账号最近 30 次提交，按时间倒序。练习统计首次判断，测验统计交卷时的选择。横线表示没有可用样本或指标无法计算。','secondary'));
      if(!list.length){body.append(el('p','还没有记录。完成一组练习或测验后，在这里看各期表现。','desk-empty'));return;}
      const box=el('div',null,'past-scroll'),table=el('table',null,'past-table'),head=el('thead'),hr=el('tr'),rows=el('tbody');
      for(const name of ['提交时间 · 北京','训练','计分 / 总窗','N2','N3','REM','W','N1','κ','三期 F1'])hr.append(el('th',name));
      head.append(hr);
      const fmt=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
      for(const r of list){
        const row=el('tr');
        row.append(el('td',fmt.format(new Date(r.completed_at))),el('td',tracks[r.lesson]||labels[r.mode]||'训练'),el('td',r.total+' / '+r.presented));
        for(const s of ['N2','N3','REM','W','N1']){
          const v=r.per_stage?.[s],td=el('td',v?.total?percent(v.accuracy):'—');
          if(v?.total)td.append(el('small',v.correct+' / '+v.total));
          row.append(td);
        }
        row.append(el('td',num(r.kappa)),el('td',pctRatio(r.macro_f1)));
        rows.append(row);
      }
      table.append(head,rows);box.append(table);body.append(box);
    }catch(e){
      if(dialogToken!==token)return;
      if(e?.status===401){close();report(e);return;}
      body.replaceChildren(el('p','记录暂时无法读取，请稍后重试。'));
    }
  }
  function menu(opts){
    const d=opts?.resume;
    $('home-personal').hidden=!d&&!opts?.history;
    $('open-history').hidden=!opts?.history;
    $('draft-panel').hidden=!d;
    $('draft-note').hidden=!opts?.recoverable;
    $('draft-title').textContent=d?'继续'+labels[d.mode]+' · 已评 '+d.answered+' / '+d.count+' 窗':'';
    $('draft-detail').textContent=d?'开卷 3 小时内可恢复。加载首页时剩余约 '+Math.max(1,Math.ceil(d.remaining_seconds/60))+' 分钟。':'';
  }
  function bind(cmd){
    $('desk-close').addEventListener('click',close);
    $('desk-dialog').addEventListener('cancel',event=>{event.preventDefault();close();});
    $('key-open').addEventListener('click',()=>guide('keys'));
    $('rule-open').addEventListener('click',()=>{if(!$('rule-open').hidden)guide('rules');});
    $('jump-unscored').addEventListener('click',cmd.nextGap);
    $('open-history').addEventListener('click',()=>{if(cmd.canHistory())history(cmd.request,cmd.report);});
    $('resume-exam').addEventListener('click',cmd.resume);
    $('discard-exam').addEventListener('click',cmd.discard);
    window.addEventListener('keydown',event=>{
      const target=event.target;
      if(event.isComposing||event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey||
        $('desk-dialog').open||!cmd.active()||target?.isContentEditable||
        (/^(INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(target?.tagName)&&target.type!=='checkbox'))return;
      const k=event.key.toLowerCase();
      const mapped={w:'W','0':'W','1':'N1','2':'N2','3':'N3',r:'REM','4':'REM'};
      const stage=mapped[k];
      let fn;
      if(stages.includes(stage))fn=()=>cmd.answer(stage);
      else if(k==='?')fn=()=>guide('keys');
      else if(k==='arrowleft'||k==='arrowright')fn=()=>cmd.step(k==='arrowright'?1:-1);
      else if(k==='u')fn=cmd.nextGap;
      else if(k==='['||k===']')fn=()=>cmd.neighbor(k==='['?'before':'after');
      else if(k==='z')fn=cmd.zoom;
      else if(k==='m')fn=()=>window.academyMeasure?.toggle?.();
      else if(['+','=','-','−'].includes(k))fn=()=>cmd.gain(k==='+'||k==='='?1:-1);
      if(fn){event.preventDefault();if(!event.repeat)return fn();}
    });
  }
  window.academyDesk=Object.freeze({menu,bind,close,progress,results,nextUnanswered,exam});
})();
