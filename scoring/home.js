// One navigation state for the local, classroom and offline editions.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const titles={primer:'图示微课',atlas:'真实波形图解',learn:'分期练习',random:'五期混合测验',continuous:'连续记录评分'};
  const keys=Object.keys(titles);
  let active=null, hooks=null;
  const make=(tag,cls='',text='')=>{
    const el=document.createElement(tag);
    el.className=cls;el.textContent=text;
    return el;
  };
  // Separate local bookmarks for each signed-in member and each offline edition.
  // The anonymous shared-password demo must never read another person's work.
  let scope='',storage=null,failedStorage=false;
  function configureStorage(opts,profile){
    const next=opts.offline?'offline:'+opts.learn_count:
      typeof profile==='string'&&profile?'member:'+(window.location?.pathname||'')+':'+profile:'';
    if(scope!==next){
      window.academyPrimer?.reset?.();
      window.academyAtlas?.reset?.();
    }
    scope=next;storage=null;failedStorage=false;
    if(!scope)return;
    try{storage=window.localStorage||null;}catch{failedStorage=true;}
  }
  function bookmark(part,value){
    if(!hooks||!storage||!scope||!['primer','atlas'].includes(part))return;
    const key='xsl:study:1:'+scope+':'+part;
    try{
      if(value===null){storage.removeItem(key);return;}
      if(failedStorage)return;
      if(value===undefined){
        const raw=storage.getItem(key);
        if(!raw||raw.length>20000)return;
        try{return JSON.parse(raw);}catch{return;}
      }
      storage.setItem(key,JSON.stringify(value));
    }catch{failedStorage=true;}
  }
  function storageNote(cleared=false){
    const box=$('study-storage');
    box.hidden=!scope;
    box.replaceChildren();
    if(!scope)return;
    const note=make('span','',!storage||failedStorage?
      '浏览器无法保存学习进度，本页仍可继续学习。':
      cleared?'已清除本机微课和图解进度。':'微课和图解进度保存在此浏览器。');
    note.setAttribute('role','status');
    const clear=make('button','study-forget','清除本机进度');
    clear.type='button';
    clear.addEventListener('click',()=>{
      if(!hooks||hooks.busy()||active||
         !window.confirm('清除本浏览器中本账号或离线版的微课和图解进度？已提交的成绩不受影响。'))return;
      bookmark('primer',null);bookmark('atlas',null);
      window.academyPrimer?.reset?.();window.academyAtlas?.reset?.();
      tally();storageNote(true);
    });
    box.append(note,clear);
  }
  function route(opts,visible){
    const panel=$('study-path');
    const steps=[['primer','图示微课'],['atlas','波形图解'],
      ['learn',opts.lessons?.onset?'专项练习':'分期练习'],
      ['random',opts.quiz_sizes?.includes(25)?'25 窗测验':'五期测验'],['continuous','连续评分']]
      .filter(([key])=>visible[key]);
    panel.hidden=steps.length<2;
    $('academy-intro').hidden=!panel.hidden;
    panel.replaceChildren(make('strong','','推荐路径'));
    const list=make('ol');
    for(const [,title] of steps)list.append(make('li','',title));
    panel.append(list);
  }
  function launch(mode,value){
    if(!hooks||active!==mode||hooks.busy())return;
    const field=$(mode==='learn'?'lesson':'quiz-size');
    field.value=String(value);
    if(field.value===String(value))return hooks.start(mode);
  }
  const sections=[
    ['综合练习',[
      ['mixed','五期入门'],['long','五期进阶'],['extended','五期强化'],['focus','N2 / N3 / REM 速练']
    ]],
    ['易混两期专项',[
      ['onset','N1 / N2','起始和延续'],['light_rem','N1 / REM','眼动与肌电'],
      ['n2_rem','N2 / REM','转期线索'],['depth','N2 / N3','慢波占时'],['wake','W / N1','入睡边界']
    ]],
    ['完整练习与讨论',[
      ['clear','全部一致窗'],['discussion','分歧讨论','不计分'],['all','全部练习','含讨论窗']
    ]]
  ];
  function buildChoices(opts){
    const lessons=$('study-lessons'),quizzes=$('study-quizzes');
    lessons.replaceChildren();quizzes.replaceChildren();
    lessons.hidden=quizzes.hidden=true;
    if(typeof hooks.start!=='function')return;
    const counts=opts.lessons||{all:opts.learn_count};
    for(const [heading,items] of sections){
      const available=items.filter(([id])=>counts[id]>0);
      if(!available.length)continue;
      const group=make('section','study-group');
      const title=heading==='完整练习与讨论'&&!counts.discussion?'完整练习':heading;
      const grid=make('div','study-options');
      group.append(make('h3','',title),grid);
      for(const [key,title,detail] of available){
        const b=make('button','study-start');b.type='button';
        b.append(make('strong','',title));
        if(detail&&(key!=='all'||counts.discussion))b.append(make('span','',detail));
        b.append(make('span','study-size',counts[key]+' 窗 →'));
        b.addEventListener('click',()=>launch('learn',key));
        grid.append(b);
      }
      lessons.append(group);
    }
    lessons.hidden=!lessons.children.length;
    const sizes=opts.quiz_sizes||[];
    quizzes.setAttribute('role','group');
    quizzes.setAttribute('aria-label','选择题量后直接开始测验');
    for(const size of sizes){
      const b=make('button','study-quiz');b.type='button';
      b.append(make('strong','',size+' 窗'),make('span','',({12:'快速',25:'标准',50:'进阶',100:'综合'})[size]||'开始'));
      b.addEventListener('click',()=>launch('random',size));
      quizzes.append(b);
    }
    quizzes.hidden=!sizes.length;
  }
  function tally(){
    const stats=window.academyPrimer?.stats?.();
    $('count-primer').textContent=stats?.total?
      (stats.done?'已答 '+stats.done+' / '+stats.total+' 题':stats.total+' 题'):'看图答题';
  }
  function display(key){
    $('home-hub').hidden=!!key;
    $('home-bar').hidden=!key;
    $('training-tools').hidden=!['learn','random','continuous'].includes(key);
    for(const k of keys)$('panel-'+k).hidden=k!==key;
    $('module-name').textContent=titles[key]||'';
    active=key;
  }
  function open(key){
    if(!hooks||hooks.busy()||$('entry-'+key).hidden)return;
    hooks.clear();
    display(key);
    window.scrollTo(0,0);
    $('module-name').focus?.({preventScroll:true});
    if(key==='primer')hooks.primer();
    if(key==='atlas')hooks.atlas();
  }
  function back(){
    if(!hooks||hooks.busy()||!active)return;
    const origin=$('entry-'+active);
    hooks.clear();
    display(null);
    tally();
    storageNote();
    origin.focus?.({preventScroll:true});
    origin.scrollIntoView({block:'nearest'});
  }
  function loading(){
    hooks=null;
    display(null);
    $('study-path').hidden=$('study-storage').hidden=true;
    $('home-grid').hidden=$('home-note').hidden=$('home-retry').hidden=true;
    $('home-loading').hidden=false;
    window.scrollTo(0,0);
  }
  function failed(retry){
    $('home-loading').hidden=true;
    $('home-retry').hidden=false;
    $('home-retry').onclick=retry;
  }
  function configure(opts,callbacks){
    hooks=callbacks;
    configureStorage(opts,callbacks.profile);
    const runs=opts.continuous||[];
    const visible={
      primer:opts.offline?!!window.academyPrimer:opts.primer===true,
      atlas:opts.atlas?.length&&window.academyAtlas,
      learn:opts.learn_count>0,
      random:opts.random_size>0&&opts.random_count>0,
      continuous:runs.length
    };
    for(const key of keys)$('entry-'+key).hidden=!visible[key];
    const count=keys.filter(k=>visible[k]).length;
    $('home-grid').classList.toggle('compact',count===4||count<=2);
    $('home-grid').classList.toggle('five',count===5);
    $('home-grid').hidden=false;
    $('home-loading').hidden=$('home-retry').hidden=true;
    $('count-atlas').textContent=(opts.atlas?.length||0)+' 例';
    $('count-learn').textContent=opts.learn_count+' 题';
    $('count-random').textContent=opts.random_count+' 题';
    $('count-continuous').textContent=runs.length+' 段 · '+runs.reduce((n,c)=>n+c.count,0)+' 窗';
    const notes=[];
    if(visible.atlas)notes.push('图解选自练习题库');
    if(opts.lessons?.discussion)notes.push('练习中有 '+opts.lessons.discussion+' 题仅供讨论');
    if(opts.offline)notes.push('离线成绩仅在本次答题结束时显示');
    $('home-note').textContent=notes.join(' · ');
    $('home-note').hidden=!notes.length;
    route(opts,visible);
    buildChoices(opts);
    tally();
    storageNote();
    display(null);
  }
  for(const key of keys)$('entry-'+key).addEventListener('click',()=>open(key));
  $('home-back').addEventListener('click',back);
  window.academyHome=Object.freeze({configure,loading,failed,tally,bookmark});
})();
