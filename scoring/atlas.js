/* Inline diagrams drawn from the original channel samples, never from held-out exams. */
(()=>{
  'use strict';
  const labels=['W','N1','N2','N3','REM'];
  const contrasts={
    light_rem:['N1','REM','先比较双眼电偏转的速度和形态，再看颏肌及脑电背景。两个片段可能来自不同人，请回到各自前后窗核对肌电基线。'],
    onset:['N1','N2','先对照 C3、C4。N2 示例的中央短阵有多长？再找前窗依据，区分 N2 刚开始与已经延续。'],
    n2_rem:['N2','REM','看中央区的节律是否成串，再查眼电和颏肌。已建立的 REM 或 N2 也可能不出现新的标志事件。'],
    depth:['N2','N3','相同量程下比较额区慢波的分布。切回完整 30 秒，核实波形、参考方式和合格慢波的累计时间。'],
    wake:['W','N1','先跟踪 O1、O2 枕区节律，再核实入睡变化在 30 秒窗中覆盖了多长时间。']
  };
  const links={W:['wake','W 与 N1'],N1:['light_rem','N1 与 REM'],N2:['onset','N1 与 N2'],N3:['depth','N2 与 N3'],REM:['n2_rem','N2 与 REM']};
  const make=(tag,cls='',text='')=>{
    const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
  };
  function action(label,handler,active,cls=''){
    const b=make('button',cls,label);b.type='button';
    if(active!==undefined)b.setAttribute('aria-pressed',String(active));
    b.addEventListener('click',handler);
    return b;
  }
  const color=n=>n.includes('EOG')?'#007c78':n.includes('EMG')?'#85477f':'#183f61';
  function ranges(sets){
    const out=new Map();
    for(const group of sets)for(const c of group){
      const mean=c.values.reduce((s,x)=>s+x,0)/c.values.length;
      const deviations=Array.from(c.values,x=>Math.abs(x-mean)).sort((a,b)=>a-b);
      // Same range for this derivation in all three windows. Mark excursions.
      const v=deviations[Math.floor(deviations.length*.9975)]*1.14;
      const rounded=[10,15,20,25,30,40,50,75,100,150,200,250,350,500,750,1000,1500,2500,5000].find(x=>x>=v)||Math.ceil(v);
      out.set(c.name,Math.max(out.get(c.name)||0,rounded));
    }
    return out;
  }
  function plot(canvas,channels,scales,start,widthSec,offset,segment,lesson){
    const width=Math.floor(canvas.getBoundingClientRect().width);
    if(width<140)return;
    const left=width<480?78:98,wide=width-left-(lesson?20:14);
    const row=lesson?Math.round((width<480?168:200)/channels.length):
      channels.length>5?57:Math.max(70,Math.min(108,Math.round(294/channels.length)));
    const h=channels.length*row+29,dpr=Math.min(3,window.devicePixelRatio||1);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(h*dpr);canvas.style.height=h+'px';
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.textBaseline='middle';
    let clipped=false;
    for(const [idx,ch] of channels.entries()){
      const top=row*idx,y0=top+row/2,range=scales.get(ch.name),v=ch.values,fs=ch.fs;
      const baseline=v.reduce((a,b)=>a+b,0)/v.length;
      const first=Math.round(start*fs),count=widthSec*fs;
      ctx.fillStyle=idx%2?'#f9fbfc':'white';ctx.fillRect(0,top,width,row);
      if(segment!=null){
        ctx.fillStyle='#e1f5ef';ctx.fillRect(left+wide*segment/30,top,wide/3,row);
      }
      if(lesson?.mark){
        const [a,b]=lesson.mark.map(t=>left+wide*Math.max(0,Math.min(1,(t-start)/widthSec)));
        ctx.fillStyle='#cef1e7';ctx.fillRect(a,top,b-a,row);
        ctx.fillStyle='#4a9d8c';ctx.fillRect(a,top,1,row);ctx.fillRect(b,top,1,row);
      }
      const fine=lesson&&widthSec===1;
      for(let tick=0;tick<=(fine?10:widthSec);tick++){
        const s=fine?tick/10:tick;
        const x=left+s*wide/widthSec;
        if(lesson?.mark?.includes(start+s))continue;
        ctx.fillStyle=(s%5===0)?'#c3d5da':'#e5eef0';ctx.fillRect(x,top,1,row);
      }
      ctx.fillStyle='#e0eaeb';ctx.fillRect(left,y0,wide,1);ctx.fillRect(0,top,width,1);
      const ink=color(ch.name);
      ctx.textAlign='left';ctx.fillStyle=ink;ctx.font='bold 13px system-ui';
      ctx.fillText(lesson?.labels[idx]||ch.name.replace('PSG_',''),10,y0-9,left-16);
      ctx.font='11px system-ui';ctx.fillStyle='#546b77';ctx.fillText('±'+range+' µV',10,y0+10,left-16);
      const half=row/2-6,y=x=>y0-(x-baseline)*half/range;
      let cut=false;
      ctx.save();ctx.beginPath();ctx.rect(left,top+2,wide,row-4);ctx.clip();
      ctx.lineWidth=lesson&&widthSec<30?1.3:1;ctx.strokeStyle=ink;ctx.beginPath();
      // Time-ordered minima and maxima per physical pixel avoid aliasing narrow peaks.
      const cols=Math.min(count,Math.max(1,Math.floor(wide*dpr)));
      const point=i=>{const a=y(v[i]);if(Math.abs(a-y0)>half+4)cut=true;ctx.lineTo(left+wide*(i-first)/count,a);};
      ctx.moveTo(left,y(v[first]));
      for(let c=0;c<cols;c++){
        let lo=first+Math.floor(c*count/cols),hi=lo;
        const end=first+Math.floor((c+1)*count/cols);
        for(let i=lo+1;i<end;i++){if(v[i]<v[lo])lo=i;if(v[i]>v[hi])hi=i;}
        point(Math.min(lo,hi));if(lo!==hi)point(Math.max(lo,hi));
      }
      ctx.stroke();ctx.restore();
      if(idx===0&&lesson?.peaks){
        for(const i of lesson.peaks){
          const x=left+wide*(i-first)/count;
          ctx.beginPath();ctx.arc(x,y(v[i]),4,0,2*Math.PI);
          ctx.fillStyle='#b74a0a';ctx.fill();
          ctx.lineWidth=1.3;ctx.strokeStyle='white';ctx.stroke();
        }
      }
      if(cut){clipped=true;ctx.fillStyle='#9b5603';ctx.fillText('超出范围',6,top+7,left-12);}
    }
    ctx.textAlign='center';ctx.fillStyle='#526773';ctx.font='11px system-ui';
    const step=widthSec===30?(wide<400?(lesson?15:10):5):lesson?1:(wide<400?5:2);
    const ticks=lesson&&widthSec===1?(wide<235?2:5):widthSec/step;
    for(let i=0;i<=ticks;i++){
      const elapsed=lesson&&widthSec===1?i/ticks:i*step;
      ctx.fillText(Number((offset+start+elapsed).toFixed(1))+' s',left+elapsed*wide/widthSec,h-13);
    }
    return clipped;
  }

  // Reuse the atlas renderer without changing the reader's atlas position.
  // Keep both windows of a comparison and both time scales on the same gain.
  function primerPlot(canvas,rows,labels,start,duration,mark,peaks){
    const amplitudes=new Map(),scales=new Map();
    for(const c of rows){
      const mean=c.values.reduce((a,b)=>a+b,0)/c.values.length;
      const peak=c.values.reduce((m,v)=>Math.max(m,Math.abs(v-mean)),0);
      const kind=color(c.name);
      amplitudes.set(kind,Math.max(amplitudes.get(kind)||0,peak));
    }
    for(const c of rows){
      const peak=amplitudes.get(color(c.name)),step=peak>90?10:5;
      scales.set(c.name,Math.max(step,Math.ceil(peak*1.03/step)*step));
    }
    return plot(canvas,rows,scales,start,duration,0,null,{labels,mark,peaks});
  }

  let instance=null,redraw=()=>{};
  window.addEventListener('resize',()=>redraw());
  function reset(){
    if(instance){instance.generation++;instance.observer?.disconnect();instance.root.replaceChildren();instance.root.hidden=true;}
    instance=null;redraw=()=>{};
  }
  function init(list,read,report,practice,questionNote){
    const root=document.getElementById('atlas');
    if(!root||!list?.length)return;
    if(instance&&instance.root===root){redraw();return;}
    reset();
    const state={root,generation:0};instance=state;
    let key=list.includes('N2')?'N2':list[0],pos=0,deck=[],active=null,side='target',zoom=true,all=false,choice=null;
    const top=make('div','at-top'),nav=make('div','at-nav'),content=make('div','at-content'),toggle=make('div','at-nav');
    const title=make('div');
    title.append(make('div','eyebrow','波形图解 · BOAS PSG'),make('h2','',list.length+' 个真实读图例题'));
    const body=make('div','at-body');
    const pairs=make('div','at-pairs');
    top.append(title,nav,toggle);body.append(pairs,content);
    root.className='panel';root.replaceChildren(top,body);root.hidden=false;
    const count=k=>list.filter(s=>s===k).length;
    const edition=list.reduce((v,s)=>Math.imul(v,31)+labels.indexOf(s)|0,1);
    const available=k=>k==='mixed'||(labels.includes(k)&&count(k)>0)||
      (Object.keys(contrasts).includes(k)&&contrasts[k].slice(0,2).every(count));
    const saved=window.academyHome?.bookmark?.('atlas');
    function remember(){
      // Restore a shuffled read-through in its original order. No labels,
      // waveforms, individual guesses or assessment material are recorded.
      window.academyHome?.bookmark?.('atlas',{edition,key,pos,order:key==='mixed'?deck:undefined});
    }
    function select(k,resume){
      key=k;pos=0;
      const ids=s=>list.map((t,i)=>i).filter(i=>s==='mixed'||list[i]===s);
      if(contrasts[k]){
        const a=ids(contrasts[k][0]),b=ids(contrasts[k][1]);
        deck=Array.from({length:Math.max(a.length,b.length)},(_,i)=>[a[i%a.length],b[i%b.length]]);
      }else deck=ids(k);
      if(key==='mixed'){
        const order=resume?.order;
        if(Array.isArray(order)&&order.length===deck.length&&new Set(order).size===deck.length&&
           order.every(i=>Number.isInteger(i)&&i>=0&&i<deck.length))deck=order;
        else for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
      }
      if(Number.isInteger(resume?.pos)&&resume.pos>=0&&resume.pos<deck.length)pos=resume.pos;
      load();
    }
    function navigation(){
      nav.replaceChildren(...labels.filter(count).map(s=>action(s+' · '+count(s),()=>select(s),key===s)),
        action('遮住答案练习',()=>select('mixed'),key==='mixed'));
      pairs.replaceChildren(make('strong','','并排看区别'),
        ...Object.entries(contrasts).filter(([,p])=>count(p[0])&&count(p[1]))
          .map(([id,p])=>action(p[0]+' / '+p[1],()=>select(id),key===id)));
      toggle.replaceChildren(action('←',()=>{pos=(pos+deck.length-1)%deck.length;load();}),make('span','at-idx',(pos+1)+' / '+deck.length),
        action('下一例 →',()=>{pos=(pos+1)%deck.length;load();}));
      toggle.children[0].setAttribute('aria-label','上一例');
    }
    async function load(){
      const stamp=++state.generation;navigation();
      choice=null;side='target';zoom=key!=='mixed';all=key==='mixed';redraw=()=>{};
      content.className='at-content';
      content.replaceChildren(make('p','secondary','正在读取真实波形…'));
      try{
        if(contrasts[key]){
          // The two comparison panes never render neighboring epochs.
          const pair=await Promise.all(deck[pos].map(i=>read(i,true)));
          if(stamp!==state.generation||instance!==state)return;
          if(!pair.every((r,i)=>r.card.stage===contrasts[key][i]))throw Error('配对图例未对齐。');
          const scales=ranges(pair.map(d=>d.channels));
          active=null;
          function compare(){
            content.className='at-compare';
            const prompt=make('div','at-brief');
            prompt.append(make('p','',contrasts[key][2]),action(zoom?'看两窗完整 30 s':'放大各自 10 s',()=>{zoom=!zoom;compare();}),
              action('练这一组 →',()=>practice(key),undefined,'quiet'));
            const views=pair.map(({card,channels})=>{
              const pane=make('section'),canvas=make('canvas'),line=make('p','at-note');
              const derivations={light_rem:['O2','C3','EOGL','EOGR','EMG'],onset:['C3','C4','F3','O2'],
                n2_rem:['C3','C4','EOGL','EOGR','EOG','EMG'],depth:['F3','F4','C3','C4'],wake:['O1','O2','C3','C4']};
              const rows=derivations[key].map(n=>channels.find(x=>x.name==='PSG_'+n)).filter(Boolean);
              canvas.setAttribute('aria-label',card.stage+' '+rows.map(c=>c.name).join('、'));
              const head=make('div','at-brief'),id=pair[0].card===card?0:1;
              head.append(make('h3','',card.stage+' · '+card.feature),action('查前后窗',()=>{
                const k=card.stage,global=deck[pos][id];
                key=k;deck=list.map((s,i)=>i).filter(i=>list[i]===k);pos=deck.indexOf(global);load();
              }));
              pane.append(head,canvas,line,make('p','',card.why));
              if(questionNote)pane.append(questionNote({kind:'atlas',index:deck[pos][id]},'真实波形图解 · '+card.title));
              return {pane,draw:()=>{
                const cut=plot(canvas,rows,scales,zoom?card.start:0,zoom?10:30,0,zoom?null:card.start);
                line.textContent=(cut?'部分波形超出显示范围。':'')+'同名导联使用相同量程 · '+(zoom?'局部放大':'浅绿区显示局部位置');
              }};
            });
            content.replaceChildren(prompt,...views.map(v=>v.pane));
            redraw=()=>views.forEach(v=>v.draw());redraw();
          }
          compare();remember();return;
        }
        const data=await read(deck[pos]);
        if(stamp!==state.generation||instance!==state)return;
        if(data.card.stage!==list[deck[pos]]||!data.channels?.length)throw Error('图例与当前索引不一致。');
        // The compact online response supplies the same three-window ranges.
        // Offline and older packages still hold the neighboring traces in memory.
        const scales=data.scales?new Map(Object.entries(data.scales)):
          ranges([data.channels,...Object.values(data.context||{})]);
        if(!data.channels.every(c=>Number.isFinite(scales.get(c.name))&&scales.get(c.name)>0))
          throw Error('图例量程不完整。');
        active={...data,context:{...data.context},scales};
        render();
        remember();
        if(pos+1<deck.length)read.warm?.(deck[pos+1]);
      }catch(e){
        if(stamp!==state.generation||instance!==state)return;
        content.replaceChildren(make('p','secondary','这个图例未能载入。可以重试或继续其他练习。'),action('重试',load));
        report(e);
      }
    }
    function render(){
      const {card,channels,context,scales}=active,open=key!=='mixed'||!!choice;
      const diagram=make('div','at-diagram'),aside=make('div','at-notes');
      const tools=make('div','at-tools'),view=make('div','at-nav'),coverage=make('div','at-nav');
      let pendingSide=null;
      const group=side==='target'?channels:context[side],focus=side==='target'&&zoom;
      const rows=all?group:card.leads.map(n=>group.find(ch=>ch.name===n)).filter(Boolean);
      for(const [s,label] of [['before','前窗'],['target','目标窗'],['after','后窗']]){
        const b=action(label,async()=>{
          if(pendingSide)pendingSide();
          pendingSide=null;
          if(s!=='target'&&!context[s]){
            const stamp=state.generation;
            const restore=()=>{b.disabled=false;b.textContent=label;b.removeAttribute('aria-busy');};
            pendingSide=restore;
            const current=()=>pendingSide===restore&&instance===state&&stamp===state.generation&&content.contains(b);
            b.disabled=true;b.textContent=label+'…';b.setAttribute('aria-busy','true');
            try{
              const data=await read.neighbor(deck[pos],s);
              if(!current())return;
              if(data.side!==s||!Array.isArray(data.channels)||data.channels.length!==channels.length||
                 !channels.every((c,i)=>c.name===data.channels[i]?.name&&c.fs===data.channels[i].fs&&
                   c.unit===data.channels[i].unit&&c.values.length===data.channels[i].values?.length))
                throw Error('相邻图例未对齐。');
              context[s]=data.channels;
            }catch(e){
              if(!current())return;
              if(e?.status===401){report(e);return;}
              pendingSide=null;restore();b.textContent='重试'+label;
              note.textContent=label+'未能载入。仍显示原波形，请重试。';
              return;
            }
          }
          side=s;zoom=false;render();
        },side===s);
        b.disabled=s!=='target'&&!context[s]&&!(read.neighbor&&active.available_context?.includes(s));
        view.append(b);
      }
      if(open){
        coverage.append(action('放大 '+card.start+'–'+(card.start+10)+' s',()=>{side='target';zoom=true;all=false;render();},focus),
          action('完整 30 s',()=>{zoom=false;render();},!focus),
          action(all?'精简导联':'全部 '+channels.length+' 导',()=>{all=!all;render();}));
      }
      tools.append(view,coverage);
      const canvas=make('canvas'),note=make('p','at-note');
      canvas.setAttribute('aria-label',(side==='target'?'目标窗':side==='before'?'前窗':'后窗')+' · '+rows.map(c=>c.name).join('、')+' 的真实波形');
      diagram.append(tools,canvas,note);
      aside.append(make('div','eyebrow',key==='mixed'?'独立读图 · 自查，不存成绩':'看图学习 · '+card.stage));
      aside.append(make('h3','',open?card.feature:card.title));
      if(open){
        if(choice){
          const result=make('p','at-answer');
          if(choice===card.stage)result.append(make('span','at-correct','✓ 你的判断与参考一致 · '+choice));
          else result.append(make('span','at-missed','你的判断 '+choice),make('span','at-correct','✓ 参考 '+card.stage));
          aside.append(result);
        }
        aside.append(make('p','',card.why),make('p','at-tip',card.tip));
        if(card.prev||card.next)aside.append(make('div','at-sequence','人工参考　'+(card.prev||'—')+'　→　'+card.stage+'　→　'+(card.next||'—')));
        const [track,text]=links[card.stage];
        aside.append(action('练习 '+text+' →',()=>practice(track),undefined,'quiet'));
      }else{
        aside.append(make('p','',card.question));
        const buttons=make('div','at-nav');
        for(const s of labels){
          const b=action(s,()=>{choice=s;all=false;zoom=false;render();});
          b.disabled=side!=='target';buttons.append(b);
        }
        aside.append(buttons,make('p','at-tip',side==='target'?'结合前后窗判断中间 30 秒。选择后显示参考分期与建议观察区间。':'当前为相邻窗，请回到目标窗再作答。'));
      }
      if(questionNote)aside.append(questionNote({kind:'atlas',index:deck[pos]},'真实波形图解 · '+card.title));
      content.replaceChildren(diagram,aside);
      redraw=()=>{
        const clipped=plot(canvas,rows,scales,focus?card.start:0,focus?10:30,side==='before'?-30:side==='after'?30:0,open&&!focus&&side==='target'?card.start:null);
        note.textContent='256 Hz · 各窗分别居中，同一导联跨窗量程一致。'+(clipped?'部分波形超出显示范围。':'')+
          (open?(focus?'放大区域仅供定位，分期请看完整 30 秒。':side==='target'?'浅绿区为建议观察区间，未经逐事件人工标注。':'前后窗仅供参考，右侧讲解始终指目标窗。'):'');
      };
      redraw();
    }
    if(typeof ResizeObserver!=='undefined'){
      state.observer=new ResizeObserver(()=>{if(instance===state)redraw();});state.observer.observe(root);
    }
    if(saved?.edition===edition&&available(saved.key))select(saved.key,saved);
    else select(key);
  }
  window.academyAtlas=Object.freeze({init,reset,primerPlot});
})();
