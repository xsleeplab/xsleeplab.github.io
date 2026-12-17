(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const stages = ['W', 'N1', 'N2', 'N3', 'REM'];
  const modes = {learn: '分期练习 · 即时反馈', random: '随机测试 · 独立评分', continuous: '连续记录 · 独立评分'};
  const stagesCSS = {W:'stage-w', N1:'stage-n1', N2:'stage-n2', N3:'stage-n3', REM:'stage-rem'};
  // Only predictions from the same PSG modalities are displayed and compared.
  // Display only model rows actually supplied by the bank, including explicit
  // missing/not-run statuses. Never rename old methods or fabricate a label.
  const psgModels=['Bitbrain AI PSG','YASA','AnySleep'];
  const learningHints = {
    W:'先看 O1/O2 的枕区优势节律是否持续超过半窗，再比较眼睑活动、扫视和颏肌基线。睁眼清醒也可能没有明显 α 节律。',
    N1:'若清醒时枕区 α 明显，比较前窗，看它是否已被低幅混合频率活动替代超过半窗。若原本就缺乏明显 α，另查背景减慢、顶尖波和慢眼动。不能凭缺少 α 就判 N1。',
    N2:'判定起始时，检查前窗后半和本窗前半，中央区找 11–16 Hz、至少 0.5 秒的纺锤，额区查不伴觉醒的 K 复合波。若已进入 N2，背景延续且没有觉醒或转期证据，本窗可以不再出现纺锤。',
    N3:'先确认额区参考导联。逐个核对 0.5–2 Hz 慢波的峰峰值是否超过 75 µV，再看整窗合格慢波能否累计到 6 秒。排除眼动和漂移。',
    REM:'明确 REM 要联合低幅混合频率脑电、低颏肌张力及快速眼动判读。与前窗比较，若已建立 REM 且低肌电和脑电背景延续，未见觉醒或转期，本窗可以没有快速眼动。'
  };
  function contrast(a,b){
    const pair=[a,b].sort().join('/');
    if(pair==='N2/N3')return '看 F3/F4，先排除眼动。对合适参考下的额区慢波逐个核对 0.5–2 Hz、峰峰值 75 µV，再看全窗能否累计到 6 秒。孤立的大波不够。';
    if(pair==='N2/REM')return '先比较前后窗颏肌张力，再查眼动和中央纺锤。不要把眼动在额区的投影当成 K 复合波。';
    if(pair==='N1/REM')return '先看眼动是缓慢滚动还是成串快速偏转，再与前后窗的颏肌基线比较。入睡时 α 衰减和慢眼动支持 N1。若先前已进入 REM，快眼动暂时消失也可能继续是 REM。低肌电本身不能定期。';
    if(pair==='REM/W')return '先查枕区清醒节律、眨眼和扫视，再看眼动期间的颏肌基线是否持续低下。快速眼动也能出现在清醒时。';
    if(pair==='N1/N2')return '前窗末 15 秒至本窗前 15 秒有没有明确纺锤或不伴觉醒的 K 复合波？先判断是刚入睡还是 N2 已延续。顶尖波和单个尖峰都不能证明 N2。';
    if(pair==='N1/W')return '从前窗找到清醒时的枕区节律，再看本窗有多少时间已被较慢的混合活动取代，结合慢眼动和顶尖波判断。';
    return learningHints[b]||'检查脑电、眼电和肌电是否支持同一判断。';
  }
  const apiRoot = new URL('https://1301866011-ic8x389wkc.ap-beijing.tencentscf.com/api/');
  const stageButtons = [...document.querySelectorAll('[data-stage]')];
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const desk=window.academyDesk;
  let options = null, attempt = null, epoch = null, busy = false, screen = '', signedIn = false;


  const sessionKey='academy.session.'+apiRoot.origin;
  let session='',generation=0;
  function validToken(token){
    return typeof token==='string'&&/^[\x21-\x7e]{1,4096}$/.test(token);
  }
  function setSession(token){
    generation++;
    session=token;
    try{
      sessionStorage.removeItem(sessionKey);
      if(token)sessionStorage.setItem(sessionKey,token);
    }catch{} // Storage may be disabled. Keep the token in memory in that case.
    if(!token){
      $('student-name').textContent='';
      $('password').value='';
    }
    primerLoading=false;
    window.academyPrimer?.reset();
    delete window.academyPrimer;
    $('course-styles')?.remove();
  }
  try{
    const saved=sessionStorage.getItem(sessionKey);
    if(validToken(saved))session=saved;
    else sessionStorage.removeItem(sessionKey);
  }catch{}

  async function request(path,data,priority='auto'){
    if(path==='login'&&session)setSession('');
    const url=new URL(path,apiRoot),version=generation;
    const course=path==='primer.js'||path==='primer.css',writing=data!==undefined;
    if(url.origin!==apiRoot.origin||!url.pathname.startsWith('/api/')||url.username||url.password)
      throw new Error('请求路径无效。');
    const headers={Accept:course?'text/javascript, application/javascript, text/css':'application/json'};
    if(path!=='login'){
      if(!session)throw Object.assign(new Error('请重新登录。'),{status:401});
      headers['X-Academy-Session']=session;
    }
    if(path==='start'&&options?.wave_views)headers['X-Academy-First-Wave']='1';
    const controller=new AbortController();
    const init={method:writing?'POST':'GET',credentials:'omit',mode:'cors',redirect:'error',
      referrerPolicy:'no-referrer',cache:'no-store',headers,signal:controller.signal};
    if(priority==='low')init.priority='low';
    if(writing){
      headers['Content-Type']='application/json';
      init.body=JSON.stringify(data);
    }
    const timer=setTimeout(()=>controller.abort(),30000);
    let response,text;
    try{
      response=await fetch(url,init);
      // Expire a rejected session even if the 401 body is missing or interrupted.
      if(response.status!==401||path==='login')text=await response.text();
    }catch{
      const message=controller.signal.aborted?'学院响应超时。':'未能连接学院，请检查网络。';
      throw new Error(message+(writing&&path!=='login'?'本次操作可能已保存，请先核对状态。':'请稍后再试。'));
    }finally{clearTimeout(timer);}
    if(version!==generation)throw new Error('登录状态已改变。');
    if(response.status===401){
      setSession('');
      if(signedIn){
        report({status:401}); // Also covers background reads.
        throw Object.assign(new Error($('global-error').textContent),{status:401});
      }
    }
    if(course&&response.ok)return text;
    let payload;
    try{payload=JSON.parse(text);}catch{}
    if(!response.ok||!payload||payload.error){
      const message=payload?.error||(response.status===401?'请重新登录。':'无法读取服务器响应，请稍后重试。');
      throw Object.assign(new Error(message),{status:response.status});
    }
    if(path==='login'){
      if(!validToken(payload.session_token))throw new Error('登录响应不完整，请重新登录。');
      setSession(payload.session_token);
      delete payload.session_token;
    }
    return payload;
  }

  async function courseText(path,expected){
    const text=(await request(path)).replace(/\r\n?/g,'\n');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    if(btoa(String.fromCharCode(...new Uint8Array(bytes)))!==expected)
      throw new Error('微课版本不匹配，请刷新页面后重试。');
    return text;
  }
  async function loadCourse(){
    const version=generation;
    try{
      const [scriptText,styles]=await Promise.all([
        courseText('primer.js','UTRPBEnsbYU98GI6nkNhxCMyqGXe/BA1yePNaybtMn4='),courseText('primer.css','TG7JAh/UVrl29xRBJWkYqzSLj2O5rcNXPFgizoXnxgw=')]);
      if(version!==generation||!signedIn)return;
      const script=document.createElement('script'),style=document.createElement('style');
      style.id='course-styles';style.textContent=styles;
      script.textContent=scriptText;
      document.head.append(style,script);
      script.remove();
      if(!window.academyPrimer)throw new Error('微课加载失败，请刷新页面后重试。');
      initPrimer();
    }catch(e){
      if(version===generation){
        $('course-styles')?.remove();
        $('primer-status').textContent=e.message+' 返回首页再点图示微课即可重试。';
      }
    }finally{if(version===generation)primerLoading=false;}
  }
  function show(name) {
    if(name==='login'){
      illustrationReads.clear();
      questionEditors.clear();
      $('beta-note').hidden=true;
      desk.close();desk.menu(null);$('auto-advance').checked=false;
      window.academyPrimer?.reset();window.academyAtlas?.reset();window.academyHome.loading();
    }
    screen = name;
    for (const value of ['login','menu','attempt','result']) $(value+'-screen').hidden = value !== name;
    $('boot-status').hidden = true;
    $('account').hidden = !signedIn;
  }
  function clearError() { $('global-error').hidden = true; $('global-error').textContent = ''; }
  function report(error) {
    if (error?.status===401 && signedIn) {
      const saved=options?.recoverable&&desk.exam(attempt)&&!attempt.submitted;
      signedIn=false; options=null; leaveAttempt();show('login');
      $('global-error').textContent='登录已失效，请重新登录。'+(saved?'有效期内可在首页恢复已保存的测验。':'');
    } else if(apiRoot&&error?.name==='TypeError'&&!error?.status&&/fetch|network|load failed/i.test(error.message)){
      $('global-error').textContent='未能连接学院，请检查网络并重试。'+(options?.recoverable&&desk.exam(attempt)?'可从首页继续最近保存的测验。':'');
    } else $('global-error').textContent=error?.message||'连接失败，请稍后重试。';
    $('global-error').hidden = false;
  }
  function setAccount(student) {
    signedIn=true;
    $('student-name').textContent=typeof student==='string'?student:'已登录';
    $('account').hidden=false;
  }
  // Keep drafts in this signed-in page only. Reuse the editor across redraws
  // so a delayed response cannot reset a different question's text.
  const questionEditors=new Map();
  const notesEnabled=()=>apiRoot&&options?.question_notes===true&&signedIn;
  function hasDrafts(epochOnly=false){
    for(const editor of questionEditors.values()){
      if((!epochOnly||editor.kind==='epoch')&&editor.dirty())return true;
    }
    return false;
  }
  function canLeaveNotes(epochOnly=false){
    return !hasDrafts(epochOnly)||window.confirm('还有未提交或未确认收到的反馈。离开会清除这些草稿，确定继续？');
  }
  window.addEventListener('beforeunload',event=>{
    if(hasDrafts()||quizUnsaved()){event.preventDefault();event.returnValue=true;}
  });
  function questionNote(target,label){
    const key=JSON.stringify(target),cached=questionEditors.get(key);
    if(cached)return cached.root;
    const author=$('student-name').textContent;
    const make=(tag,cls,text='')=>{
      const node=document.createElement(tag);
      node.className=cls;node.textContent=text;
      if(tag==='button')node.type='button';
      return node;
    };
    const root=make('div','qn'),bar=make('div','qn-bar'),panel=make('div','qn-panel');
    root.dataset.kind=target.kind;
    root.setAttribute('role','group');root.setAttribute('aria-label',label+'反馈');
    const toggle=make('button','qn-toggle','反馈本题'),status=make('span','qn-status');
    status.setAttribute('role','status');
    const category=make('select','qn-category');
    category.setAttribute('aria-label','反馈类别');
    for(const [value,name] of Object.entries({stage:'分期与参考',signal:'波形与导联',wording:'题干与解析',
      display:'界面与操作',other:'其他建议'}))category.append(new Option(name,value));
    const field=make('textarea','qn-text');
    field.maxLength=1000;field.rows=3;field.autocomplete='off';
    field.setAttribute('aria-label','反馈内容');
    field.placeholder='请描述疑问和修改建议。涉及波形时，可注明导联、秒数和所在窗。';
    const help=make('span','qn-help','学员编号和题目位置会随意见提交，供教研组复核，不计分。请勿填写姓名、联系方式或患者信息。');
    const actions=make('div','qn-actions'),submit=make('button','qn-submit primary','提交反馈');
    const count=make('span','qn-count');
    actions.append(count,submit);
    panel.append(make('strong','qn-caption',label),category,field,help,actions);
    bar.append(toggle,status);root.append(bar,panel);
    let pending=false,nonce=null;
    const editor={root,kind:target.kind,dirty:()=>pending||!!field.value.trim()};
    function refresh(){
      submit.disabled=pending||!field.value.trim();
      field.disabled=category.disabled=pending;
      count.textContent=field.value.length+' / 1000';
    }
    function expand(open){
      panel.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent=open?'收起反馈':'反馈本题';
    }
    function message(text,error=false){
      status.textContent=text;status.classList.toggle('qn-error',error);
    }
    function edit(){
      nonce=null;message('');refresh();
    }
    field.addEventListener('input',edit);
    category.addEventListener('change',edit);
    toggle.addEventListener('click',()=>{
      if(!notesEnabled())return;
      questionEditors.set(key,editor);
      expand(panel.hidden);
      if(panel.hidden&&editor.dirty()&&!status.textContent)message('草稿未提交');
      if(!panel.hidden&&!pending){
        if(!nonce)message('');
        field.focus();
      }
    });
    submit.addEventListener('click',async()=>{
      if(!notesEnabled()||pending||!field.value.trim()||questionEditors.get(key)!==editor)return;
      pending=true;refresh();message('提交中…');
      try{
        nonce??=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
        const result=await request('question-notes',{...target,author,nonce,category:category.value,message:field.value.trim()});
        if(questionEditors.get(key)!==editor)return;
        if(!result?.ok)throw Error('未收到回执');
        nonce=null;field.value='';category.selectedIndex=0;
        expand(false);message('已收到反馈');
      }catch(e){
        if(questionEditors.get(key)!==editor)return;
        if(e.status===401){report(e);return;}
        message(e.status&&e.status<500?e.message:'未确认收到，内容已保留在本页。请重试。',true);
      }finally{pending=false;refresh();}
    });
    expand(false);refresh();
    return root;
  }
  function epochNote(){
    const host=$('note-epoch');
    host.replaceChildren();host.hidden=true;
    if(!notesEnabled()||!attempt||!epoch)return;
    const index=attempt.index;
    host.append(questionNote({kind:'epoch',attempt:attempt.id,index},'反馈对象 · 第 '+(index+1)+' 窗'));
    host.hidden=false;
  }
  function updateControls() {
    $('home-back').disabled=busy;
    for(const id of ['jump-unscored','open-history','resume-exam','discard-exam','auto-advance'])$(id).disabled=busy;
    $('lesson').disabled=busy||!options;
    if($('quiz-size'))$('quiz-size').disabled=busy||!options;
    $('focus-zoom').disabled=busy||viewSide()!=='target';
    $('login-button').disabled=busy;
    $('logout').disabled=busy||quizSaving();
    $('back-menu').disabled=busy||quizSaving();
    $('result-back').disabled=busy;
    $('result-review').disabled=busy||!attempt?.submitted;
    modeButtons.forEach(b=> {
      let enabled = options && (b.dataset.mode==='learn'?Number(options.learn_count)>0 :
        b.dataset.mode==='random'?Number(options.random_size)>0 && Number(options.random_count)>0 :
        Array.isArray(options.continuous) && options.continuous.length>0);
      b.disabled = busy || !enabled;
    });
    $('continuous-case').disabled=busy||!options?.continuous?.length;
    stageButtons.forEach(b=>b.disabled=busy||!attempt||!!attempt.quiz?.blocked||!epoch||attempt.submitted||attempt.confirming||viewSide()!=='target');
    $('previous').disabled=busy||!attempt||attempt.index<=0;
    $('next').disabled=busy||!attempt||attempt.index>=attempt.count-1;
    $('submit').disabled=busy||quizUnsaved()||!attempt||attempt.submitted||attempt.answers.filter(Boolean).length!==attempt.count;
    const item=currentFeedback();
    $('dispute').disabled=busy||!item?.code;
    $('copy-code').disabled=busy||!item?.code;
    $('export-disputes').disabled=busy||!attempt?.disputes?.some(Boolean);
    const sides=availableContext();
    $('context-before').disabled=busy||!sides.includes('before');
    $('context-target').disabled=busy||!sides.length;
    $('context-after').disabled=busy||!sides.includes('after');
    if (attempt && screen==='attempt') {
      for (const b of $('timeline').querySelectorAll('button')) b.disabled=busy;
    }
  }
  function setBusy(value) { busy=value; updateControls(); }
  // Course examples are immutable. Share pending reads within this sign-in only.
  // No waveform or answer is written to browser storage.
  const illustrationReads=new Map();
  const warmAllowed=()=>signedIn&&apiRoot&&options?.wave_views&&!navigator.connection?.saveData&&
    !/^(slow-)?2g$/.test(navigator.connection?.effectiveType||'');
  function illustration(i,view='atlas',warm=false){
    if(!apiRoot||!options?.wave_views)return request('atlas/'+i);
    const key=view+'/'+i,previous=illustrationReads.get(key);
    if(previous&&previous.until>Date.now()){
      illustrationReads.delete(key);illustrationReads.set(key,previous);
      return previous.read;
    }
    const entry={until:Date.now()+120000};
    entry.read=request(key,undefined,warm?'low':'auto').catch(error=>{
      if(illustrationReads.get(key)===entry)illustrationReads.delete(key);
      throw error;
    });
    illustrationReads.delete(key);illustrationReads.set(key,entry);
    if(illustrationReads.size>6)illustrationReads.delete(illustrationReads.keys().next().value);
    return entry.read;
  }
  function warmIllustration(i,view){
    if(warmAllowed()&&Number.isInteger(i)&&i>=0&&i<options.atlas?.length)
      illustration(i,view,true).catch(()=>{});
  }
  const atlasView=()=>options?.atlas_focus?'atlas-focus':'atlas';
  const readAtlas=(i,targetOnly=false)=>illustration(i,targetOnly?'atlas-target':atlasView());
  readAtlas.warm=i=>warmIllustration(i,atlasView());
  readAtlas.neighbor=(i,side)=>request('atlas-context/'+i+'/'+side);
  let primerLoading=false;
  function initPrimer(){
    if(!signedIn||!options||(apiRoot&&!options.primer))return;
    if(window.academyPrimer){
      $('primer-status').hidden=true;
      if(!$('panel-primer').hidden)window.academyPrimer.init(options?.lessons?.mixed?()=>{
        if(screen!=='menu'||busy||!options?.lessons?.mixed)return;
        $('lesson').value='mixed';return start('learn');
      }:undefined,options.atlas?.length?{list:options.atlas,read:i=>illustration(i,'primer-wave'),
        warm:i=>warmIllustration(i,'primer-wave'),report}:null,
      notesEnabled()?questionNote:null);
      window.academyHome.tally();
    }else if(apiRoot&&!primerLoading){
      primerLoading=true;
      $('primer-status').hidden=false;
      $('primer-status').textContent='正在加载微课…';
      loadCourse();
    }
  }
  async function showMenu() {
    const prior=options?['lesson','quiz-size','continuous-case'].map(id=>[id,$(id).value]):[];
    clearError(); options=null;
    window.academyHome.loading();
    desk.menu(null);
    show('menu');
    $('learn-count').textContent='加载题库…'; $('random-count').textContent='加载题库…';
    $('continuous-case').replaceChildren(new Option('正在加载记录…',''));
    updateControls();
    try{options=await request('options');}
    catch(e){
      window.academyHome.failed(async()=>{
        if(busy)return;
        setBusy(true);
        try{await showMenu();}catch(err){report(err);}finally{setBusy(false);}
      });
      throw e;
    }
    $('beta-note').hidden=!notesEnabled();
    if($('practice-policy'))$('practice-policy').hidden=options.offline||options.practice_basis!=='first';
    const courses=options.lessons||{all:options.learn_count};
    const choices={mixed:'五期入门',long:'五期进阶',extended:'五期强化',onset:'N1 与 N2 · 起始和延续',light_rem:'N1 与 REM · 眼动与肌电',n2_rem:'N2 与 REM · 转期线索',depth:'N2 与 N3 · 慢波占时',wake:'W 与 N1 · 入睡边界',focus:'N2 / N3 / REM 速练',clear:'五期 · 全部一致窗',discussion:'分歧讨论 · 不计分',all:'全部练习'};
    $('lesson').replaceChildren(...Object.keys(choices).filter(k=>courses[k]>0).map(k=>new Option(choices[k]+' · '+courses[k]+' 窗',k)));
    $('learn-count').textContent=options.learn_count?'选择练习 · 共 '+options.learn_count+' 窗':'暂未开放';
    const counts=options.learning_counts;
    if(counts&&$('learn-distribution')){
      const node=$('learn-distribution');node.hidden=false;
      node.replaceChildren(...stages.map(s=>{const b=document.createElement('span');b.textContent=s+' '+(counts[s]||0);return b;}));
      node.title='各期可计分练习窗数，不含讨论窗';
    }
    if($('quiz-size')){
      const sizes=options.quiz_sizes||[],selector=$('quiz-size');
      selector.hidden=$('quiz-label').hidden=!sizes.length;
      selector.replaceChildren(...sizes.map(n=>new Option(({12:'快速',25:'标准',50:'进阶',100:'综合'})[n]+' · '+n+' 窗',String(n))));
      if(sizes.includes(25))selector.value='25';
    }
    $('random-count').textContent=Number(options.random_size)>0?
      '独立题库 · '+Number(options.random_count)+' 窗':'暂未开放';
    const list=Array.isArray(options.continuous)?options.continuous:[];
    $('continuous-case').replaceChildren(...(list.length?
      list.map(c=>new Option(String(c.title)+' · '+Number(c.count)+' 窗'+(c.graded===0?' / 仅讨论':Number.isInteger(c.graded)?' / '+c.graded+' 计分':''),String(c.id))):
      [new Option('暂无可用连续记录','')]));
    for(const [id,value] of prior){
      if(Array.from($(id).children).some(o=>o.value===value))$(id).value=value;
    }
    updateControls();
    desk.menu(options);
    window.academyHome.configure(options,{
      busy:()=>busy,clear:clearError,primer:initPrimer,profile:options.progress_key||null,
      start:mode=>{if(screen==='menu')return start(mode);},
      atlas:()=>window.academyAtlas.init(options.atlas,readAtlas,report,key=>{
        if(!busy&&screen==='menu'&&options?.lessons?.[key]){$('lesson').value=key;return start('learn');}
      },notesEnabled()?questionNote:null)
    });
    if(options.offline||options.primer)initPrimer();
    if(warmAllowed()){
      // Fetch only the first lesson's traces alongside the lesson script.
      if((options.primer)&&!window.academyHome.bookmark?.('primer'))
        warmIllustration(13,'primer-wave');
      const menu=options;
      if(options.atlas?.length&&!window.academyHome.bookmark?.('atlas')){
        window.setTimeout(()=>{
          if(options===menu&&screen==='menu'&&!busy&&(!$('home-hub').hidden||!$('panel-primer').hidden))
            readAtlas.warm(menu.atlas.indexOf('N2'));
        },1400);
      }
    }
  }
  function attemptPath(tail) { return 'attempt/'+encodeURIComponent(attempt.id)+'/'+tail; }
  function validStage(value) { return stages.includes(value); }
  function contextSides(data){
    return Array.isArray(data?.available_context)?['before','after'].filter(side=>data.available_context.includes(side)):[];
  }
  function availableContext(){
    if(!attempt||attempt.mode==='continuous'||!epoch||epoch.index!==attempt.index||(attempt.mode!=='learn'&&!currentFeedback()))return [];
    return epoch.contextAvailable||[];
  }
  function viewSide(){
    return availableContext().includes(epoch?.contextView)?epoch.contextView:'target';
  }
  function timeOffset(){
    return viewSide()==='before'?-30:viewSide()==='after'?30:0;
  }
  function renderContext(){
    const available=availableContext(),side=viewSide(),panel=$('context-panel');
    panel.hidden=!available.length;panel.classList.toggle('neighbor',side!=='target');
    for(const v of ['before','target','after']) $('context-'+v).setAttribute('aria-pressed',String(side===v));
    if(!available.length){$('context-status').textContent='';return;}
    const missing=['before','after'].filter(v=>!available.includes(v));
    for(const v of ['before','after'])$('context-'+v).title=available.includes(v)?'查看真实相邻 30 秒波形':'未提供该方向的真实邻窗';
    const note=side==='target'?'当前显示本题 0 至 30 s；相邻波形仅用于观察转期形态。':
      (side==='before'?'当前显示前邻窗 −30 至 0 s。':'当前显示后邻窗 30 至 60 s。')+
      ' 此邻窗仅供参考，不单独评分；右栏答案、证据及疑义始终属于本题。'+(!attempt.submitted?' 返回本题后方可修改评分。':'');
    $('context-status').textContent=note+(missing.length?' '+missing.map(v=>v==='before'?'前邻窗':'后邻窗').join('、')+'未提供。':'');
  }
  function currentFeedback() {
    if(!attempt) return null;
    return attempt.submitted||(attempt.mode==='learn'&&validStage(attempt.answers[attempt.index]))?
      attempt.feedback[attempt.index]||null:null;
  }
  function storeFeedback(index,data) {
    const prior=attempt.feedback[index];
    const code=typeof data.feedback_code==='string'&&/^Q-[0-9a-f]{16}$/i.test(data.feedback_code)?data.feedback_code:prior?.code||null;
    attempt.feedback[index]={
      reference:Object.prototype.hasOwnProperty.call(data,'reference')?(validStage(data.reference)?data.reference:null):prior?.reference||null,
      evidence:Object.prototype.hasOwnProperty.call(data,'evidence')?(data.evidence&&typeof data.evidence==='object'?data.evidence:null):prior?.evidence||null,
      gradable:data.gradable===true,
      teaching:data.teaching||prior?.teaching,
      signalReview:data.signal_review===true,
      code
    };
  }
  function clearEvidence() {
    $('evidence-panel').hidden=true;$('evidence-jump').hidden=true;
    $('workbench').classList.toggle('has-evidence',false);
    for(const id of ['evidence-own','evidence-consensus','evidence-reference','feedback-code'])$(id).textContent='—';
    for(const id of ['evidence-scorers','evidence-models'])$(id).replaceChildren();
    $('evidence-model-note').hidden=true;$('evidence-model-note').textContent='';
    $('evidence-disagreement').textContent='';$('dispute-status').textContent='';
    $('dispute').setAttribute('aria-pressed','false');
  }
  function knownLabels(rows) {
    return (Array.isArray(rows)?rows:[]).filter(validSourceStage).map(row=>row.stage);
  }
  function validSourceStage(row){return (row?.status==null||row.status==='available')&&validStage(row?.stage);}
  function samePsgModelRows(rows){
    const supplied=Array.isArray(rows)?rows:[];
    return psgModels.map(name=>supplied.find(row=>row?.name===name)).filter(Boolean);
  }
  function renderSources(id,rows,reference) {
    const list=$(id);list.replaceChildren();
    if(!Array.isArray(rows)||!rows.length){
      const li=document.createElement('li');li.className='unavailable';li.textContent='未提供可用的独立来源标签。';list.append(li);return;
    }
    rows.forEach(row=>{
      const li=document.createElement('li'),name=document.createElement('span'),tag=document.createElement('span'),detail=document.createElement('small');
      name.textContent=String(row?.name||'来源未命名');tag.className='source-stage';
      if(validSourceStage(row)){
        tag.textContent=row.stage;
        if(reference){
          detail.textContent=row.stage===reference?'与本次评分参考一致':'与本次评分参考不同';
          if(row.stage!==reference)tag.className+=' different';
        }
      }else{
        tag.textContent='—';
        detail.textContent=row?.status==='unlabeled'?'未标注':
          row?.status==='not_run'?'不可用（尚未运行，未获得预测，不参与对照）':
          row?.status==='unavailable'?'不可用（未获得阶段标注，不参与对照）':
          row?.status==='not_provided'?'未提供可用预测，不参与对照':'未提供阶段标注';
      }
      li.append(name,tag,detail);list.append(li);
    });
  }
  function renderEvidence() {
    const item=currentFeedback();
    if(!item){clearEvidence();return;}
    const ref=item.reference, evidence=item.evidence||{}, own=attempt.answers[attempt.index];
    const consensus=validStage(evidence.human_consensus)?evidence.human_consensus:null;
    const modelRows=samePsgModelRows(evidence.models);
    const people=knownLabels(evidence.scorers),models=knownLabels(modelRows);
    $('evidence-panel').hidden=false;$('evidence-jump').hidden=false;
    $('workbench').classList.toggle('has-evidence',true);
    $('evidence-own').textContent=own||'未作答';
    $('evidence-consensus').textContent=consensus||'未提供';
    $('grade-label').textContent=item.gradable?'计分参考':'讨论窗';
    $('evidence-reference').textContent=item.gradable?ref:'不计分';
    renderSources('evidence-scorers',evidence.scorers,ref);
    renderSources('evidence-models',modelRows,ref);
    const anySleepProvided=modelRows.some(row=>row.name==='AnySleep');
    $('evidence-model-note').hidden=anySleepProvided;
    $('evidence-model-note').textContent=anySleepProvided?'':'本窗未提供 AnySleep 预测记录；不推断该模型标签。';
    const disagreement=$('evidence-disagreement'),messages=[];
    const humanLabels=[...(consensus?[consensus]:[]),...people],comparisons=[...people,...models];
    const humanDiff=new Set(humanLabels).size>1||(ref&&people.some(s=>s!==ref));
    const modelDiff=new Set(models).size>1||models.some(s=>consensus?s!==consensus:ref?s!==ref:false);
    const refDiff=!!ref&&comparisons.some(s=>s!==ref);
    const consensusDiff=!!ref&&!!consensus&&ref!==consensus;
    if(consensusDiff)messages.push('人工共识与本次评分参考不同。');
    if(humanDiff)messages.push('人工来源标注存在分歧。');
    if(modelDiff)messages.push('算法预测之间或与人工参考存在差异。');
    if(!comparisons.length)messages.push('没有可用于对照的另源阶段标签；不能据此判定一致或分歧。');
    else if(ref&&!refDiff&&!humanDiff&&!modelDiff&&!consensusDiff)messages.push('本窗可用另源标签均与评分参考一致。');
    if(!ref)messages.push('未提供评分参考，不依据其他来源投票推断。');
    if(ref&&own&&own!==ref&&comparisons.includes(own))messages.push('你的判断也有另源支持，适合复核。');
    if(!item.gradable)messages.push('此窗不计分，人工标签也需要结合波形核查。');
    if(!messages.length)messages.push('请结合真实波形分别复核各来源。');
    disagreement.className='message '+(refDiff||humanDiff||modelDiff||consensusDiff?'warning':'');
    disagreement.textContent=messages.join(' ');
    $('feedback-code').textContent=item.code||'—（未提供）';
    const marked=!!attempt.disputes[attempt.index],count=attempt.disputes.filter(Boolean).length;
    $('dispute').setAttribute('aria-pressed',String(marked));
    $('dispute').textContent=marked?'已标记疑义 · 点击取消':'标记疑义';
    $('dispute-status').textContent=(marked?'本窗已标记。':'')+'本次共 '+count+' 个疑义窗。标记仅保留在当前页面，可导出清单。'+
      (notesEnabled()?'要向教研组提交意见，请点「反馈本题」。':'标记不改变评分参考或成绩。');
  }
  // Navigation cue only. Rank six 5 s bins from the actual displayed channels.
  // No threshold, stage estimate, event annotation or effect on scoring.
  function guideFor(channels,stage){
    const config={
      W:[/^PSG_O[12]$/,8,12,'放大核对枕区节律。局部 α 活动不能代表整窗清醒。'],
      N1:[/^PSG_EOG/,0.3,1.5,'眼电慢活动较强。与前窗枕区节律对照，先排除漂移和眨眼。定位仅供观察，不能确认慢眼动。'],
      N2:[/^PSG_C[34]$/,11,16,'中央区 11–16 Hz 活动较强。找成串的节律，核对持续时间并排除肌电。频带能量不能确认纺锤。'],
      N3:[/^PSG_F[34]$/,0.5,2,'额区 0.5–2 Hz 活动较强。放大后测单波，再回到全窗累计。慢活动也可能来自眼动或漂移。'],
      REM:[/^PSG_EOG/,0.5,5,'眼电低频活动较强。请对照肌电水平与脑电背景。眼电偏转本身不能确认快速眼动。']
    }[stage];
    if(!config)return null;
    const [pattern,lo,hi,note]=config;
    let best=null;
    for(const ch of channels.filter(c=>pattern.test(c.name))){
      const n=ch.fs*5;
      for(let start=0;start<30;start+=5){
        const v=ch.values.slice(start*ch.fs,start*ch.fs+n);
        if(v.length!==n||!v.every(Number.isFinite))continue;
        const mean=v.reduce((a,b)=>a+b,0)/n;
        for(let j=0;j<n;j++)v[j]=(v[j]-mean)*(.5-.5*Math.cos(2*Math.PI*j/(n-1)));
        let energy=0;
        for(let k=Math.ceil(lo*5);k<=hi*5;k++){
          const angle=2*Math.PI*k/n,co=Math.cos(angle),si=Math.sin(angle);
          let x=1,y=0,re=0,im=0;
          for(let j=0;j<n;j++){
            re+=x*v[j];im+=y*v[j];
            const next=x*co-y*si;y=x*si+y*co;x=next;
          }
          energy+=re*re+im*im;
        }
        if(energy>0&&(!best||energy>best.energy))best={start,energy,note,channel:ch.name.replace('PSG_','')};
      }
    }
    return best;
  }
  function renderProgress() {
    if (!attempt) return;
    const filled=attempt.answers.filter(Boolean).length;
    $('progress-label').textContent=(attempt.submitted?'已提交 · 复核中 · ':'已评分 ')+filled+' / '+attempt.count+' 窗';
    $('progress').max=attempt.count; $('progress').value=filled;
    $('epoch-title').textContent='第 '+(attempt.index+1)+' / '+attempt.count+' 窗';
    $('timeline-title').textContent=attempt.mode==='continuous'?'我的连续分期轨迹':'我的评分进度';
    $('wave-title').textContent='PSG 原始信号';
    $('submit').textContent=attempt.confirming?'重新确认提交':attempt.mode==='learn'?'结束练习并回顾':'提交评分';
    $('submit-note').textContent=attempt.mode==='learn'?
      (options?.practice_basis==='first'?'可改判。按首次选择统计学习成绩，分歧窗不计分。'+(options.offline?'仅本页显示，不存档。':''):'即时反馈，可改判。练习结果不存档。'):'全部完成后交卷，按最终选择统计各期成绩。'+(options?.offline?'仅本页显示，不存档。':options?.recoverable?'开卷 3 小时内可回首页续答。':'');
    if(attempt.confirming)$('submit-note').textContent='尚未收到提交结果。请恢复连接后重新确认，同一份试卷只记一次成绩。';
    $('back-menu').textContent=attempt.submitted?'← 返回回顾':'← 返回首页';
    $('scoring-heading').textContent=attempt.submitted?'复核本窗评分':'判断睡眠期';
    $('scoring-instruction').textContent=attempt.submitted?'已提交，可回看本窗波形与判读依据。':'为当前 30 秒窗选择唯一分期。';
    $('submit').hidden=!!attempt.submitted;
    $('submit-note').hidden=!!attempt.submitted;
    $('stage-buttons').hidden=!!attempt.submitted;
    $('workbench').classList.toggle('is-review',!!attempt.submitted);
    const selected=attempt.answers[attempt.index];
    $('guided-focus').hidden=true;
    // Only the published, graded feedback for this window may mark a stage.
    const item=currentFeedback(),reference=item?.reference;
    const graded=item?.gradable&&validStage(selected)&&validStage(reference);
    for (const b of stageButtons) {
      const chosen=selected===b.dataset.stage,correct=reference===b.dataset.stage;
      b.setAttribute('aria-pressed',String(chosen));
      if(graded&&(chosen||correct))b.setAttribute('data-outcome',correct?(chosen?'hit':'reference'):'miss');
      else b.removeAttribute('data-outcome');
    }
    const fragment=document.createDocumentFragment();
    const excluded=new Set(attempt.result?.coverage?.discussion||[]);
    const misses=new Set((attempt.result?.coverage?.misses||[]).map(m=>m.index));
    for (let i=0;i<attempt.count;i++) {
      const answer=attempt.answers[i], b=document.createElement('button');
      b.type='button'; b.className=(stagesCSS[answer]||'stage-unanswered')+(i===attempt.index?' current':'')+(attempt.disputes[i]?' disputed':'');
      const number=document.createElement('small'), stage=document.createElement('b');
      number.textContent=String(i+1); stage.textContent=answer||'–';
      b.append(number,stage);
      b.title='第 '+(i+1)+' 窗 · '+(answer||'尚未评分')+(attempt.disputes[i]?' · 已标记疑义':''); b.setAttribute('aria-label',b.title);
      if(attempt.submitted&&(excluded.has(i)||misses.has(i))){
        const note=excluded.has(i)?'讨论':'复看';
        b.className+=excluded.has(i)?' ungraded':' revisit';
        number.textContent=(i+1)+' · '+note;
        b.title+=' · '+note;b.setAttribute('aria-label',b.title);
      }
      if(attempt.quiz?.failed.has(i)){
        number.textContent=(i+1)+' !';
        b.title+=' · 未确认保存，请点击核对';
        b.setAttribute('aria-label',b.title);
      }
      if (i===attempt.index) b.setAttribute('aria-current','true');
      b.addEventListener('click',()=>goto(i)); fragment.append(b);
    }
    $('timeline').replaceChildren(fragment);
    desk.progress(attempt,goto);
    const feedback=$('feedback');
    feedback.hidden=!item;feedback.textContent='';
    if(reference) {
      if(!item.gradable){
        const labels=[...knownLabels(item.evidence?.scorers),...knownLabels(samePsgModelRows(item.evidence?.models))];
        const alt=selected!==reference?selected:labels.find(v=>v!==reference);
        feedback.className='message discussion';
        feedback.textContent='讨论窗 · 不判对错。你选了 '+selected+'，人工参考为 '+reference+'。'+(item.signalReview?'有导联振幅异常，请检查漂移、体动或平直信号，比较其余导联。':alt?contrast(alt,reference):'证据不足，建议结合相邻窗复看。');
      }else{
        feedback.className='message '+(reference===selected?'success':'warning');
        feedback.textContent=(reference===selected?'与一致窗参考相符。':'你选了 '+selected+'，一致窗参考为 '+reference+'。')+(item.teaching?.why||contrast(selected,reference));
        if(epoch?.index===attempt.index){
          if(epoch.guide===undefined)epoch.guide=item.teaching?
            {channel:item.teaching.leads.map(n=>n.replace('PSG_','')).join(' / '),start:item.teaching.start,duration:10,note:item.teaching.tip}:guideFor(epoch.channels,reference);
          const g=epoch.guide;
          if(g){
            $('guided-focus').hidden=false;
            $('focus-zoom').textContent='放大 '+g.channel+' · '+g.start+' 至 '+(g.start+(g.duration||5))+' s';
            $('focus-note').textContent=g.note;
          }
        }
      }
    }else if(item){
      feedback.className='message';feedback.textContent='当前未提供评分参考，请查看标注证据。';
    }
    renderEvidence();
    renderContext();
    updateControls();
  }
  function resetTime() { $('zoom').value='30'; renderWindowStart(); }
  function renderWindowStart() {
    const length=Number($('zoom').value)||30, starts=[];
    const offset=timeOffset();
    for(let s=0;s+length<=30;s+=length) starts.push(new Option((offset+s)+' 至 '+(offset+s+length)+' s',String(s)));
    $('window-start').replaceChildren(...starts);
    $('window-start').value='0';
    $('window-start').disabled=starts.length===1;
  }
  // Cache only the trace and context availability, never a previously selected
  // stage or feedback. Answers must come from a confirmed write or a fresh read.
  function rememberWave(owner,index,data){
    if(!owner.waves||owner!==attempt||owner.submitted||data.index!==index||
       !Array.isArray(data.channels)||!data.channels.length)return;
    const {channels,available_context}=data;
    owner.waves.delete(index);
    owner.waves.set(index,{index,channels,available_context,until:Date.now()+90000});
    if(owner.waves.size>4)owner.waves.delete(owner.waves.keys().next().value);
  }
  function warmNext(owner,index){
    const n=index+1;
    if(!owner.waves||!warmAllowed()||owner.submitted||owner.confirming||n>=owner.count||
       owner.answers[n]||owner.unconfirmed.has(n)||owner.waves.get(n)?.until>Date.now()||
       owner.pendingWave)return;
    const pending={index:n};
    owner.pendingWave=pending;
    pending.read=request(attemptPath('epoch/'+n),undefined,'low').then(data=>{
      if(owner!==attempt||owner.pendingWave!==pending||owner.submitted||
         Object.keys(data).some(k=>!['index','channels','available_context'].includes(k)))return;
      rememberWave(owner,n,data);
    }).catch(()=>{}).finally(()=>{
      if(owner.pendingWave===pending)owner.pendingWave=null;
    });
  }
  async function loadEpoch(index,firstWave) {
    // Do not replace the currently visible epoch until the next one succeeds.
    const savedAttempt=attempt,wasPending=attempt.quiz?.pending.has(index);
    if(savedAttempt.pendingWave?.index===index)await savedAttempt.pendingWave.read;
    if(attempt!==savedAttempt)return;
    const cached=attempt.waves?.get(index);
    const data=firstWave?.index===index&&firstWave.channels?.length ? firstWave :
      cached?.until>Date.now()&&!attempt.submitted&&!attempt.unconfirmed.has(index) ? cached :
      await request(attemptPath('epoch/'+index));
    if (attempt!==savedAttempt) return;
    if (data.index!==index || !Array.isArray(data.channels) || !data.channels.length) throw new Error('当前评分窗波形不可用。');
    reconcileQuiz(attempt,index,data,wasPending);
    if(!cached||cached!==data)rememberWave(attempt,index,data);
    attempt.index=index;
    if ((attempt.submitted||(attempt.mode==='learn'&&validStage(attempt.answers[index])))) {
      if(validStage(data.own_stage))attempt.answers[index]=data.own_stage;
      if(attempt.mode==='learn'&&validStage(data.first_stage))attempt.first[index]=data.first_stage;
      if(attempt.submitted||Object.prototype.hasOwnProperty.call(data,'reference')||Object.prototype.hasOwnProperty.call(data,'evidence'))storeFeedback(index,data);
    }
    epoch={index,channels:data.channels,focus:data.focus,project:data.project,contextAvailable:attempt.mode==='learn'||(attempt.mode!=='continuous'&&currentFeedback())?contextSides(data):[],contextView:'target',contextCache:{}};
    $('mode-label').textContent=attempt.submitted?'交卷后复核':modes[attempt.mode]||'睡眠分期';
    $('wave-loading').hidden=true; $('waveform').hidden=false;
    $('save-status').textContent=attempt.answers[index]==='?'?'证据不足':attempt.answers[index]?'本人评分为 '+attempt.answers[index]:'尚未评分';
    if(attempt.quiz?.failed.has(index)){
      epoch.recheck=true;
      epoch.revision=true;
    }
    quizStatus(attempt);
    epochNote();
    resetTime();
    renderProgress(); draw();
    warmNext(savedAttempt,index);
  }
  async function start(mode,resuming=false) {
    if (busy||!options) return;
    const draft=options.resume;
    if(resuming&&(!draft||mode!==draft.mode))return;
    const replace=!resuming&&draft&&desk.exam({mode});
    if(replace&&!window.confirm('你还有一份未交测验。开始新卷将删除原卷的已存进度。确定换卷？'))return;
    if(attempt?.disputes?.some(Boolean)&&!window.confirm('开始新练习会清除本次疑义标记。请先按需导出。'))return;
    if(attempt&&!canLeaveNotes(true))return;
    clearError(); setBusy(true);
    try {
      const body={mode};
      if(replace)body.replace_draft=draft.draft_id;
      if(mode==='continuous') body.case_id=$('continuous-case').value;
      if(mode==='random'&&options.quiz_sizes?.length)body.size=Number($('quiz-size').value);
      if(mode==='learn'&&options.lessons)body.lesson=$('lesson').value;
      $('gain').value='1';
      const info=resuming?await request('resume',{draft_id:draft.draft_id}):
        await request('start',body);
      if(!info.attempt_id||!Number.isSafeInteger(info.count)||info.count<=0) throw new Error('本次训练未能建立。');
      if(resuming&&(!Array.isArray(info.answers)||info.answers.length!==info.count||
          !info.answers.every(v=>v===null||validStage(v))||!Number.isInteger(info.index)||
          info.index<0||info.index>=info.count||info.mode!==mode))throw new Error('存档读取不完整，请刷新首页。');
      if(attempt)leaveAttempt();
      if(desk.exam({mode}))delete options.resume;
      attempt={id:info.attempt_id,mode:info.mode||mode,count:info.count,index:resuming?info.index:0,answers:resuming?info.answers.slice():Array(info.count).fill(null),feedback:Array(info.count).fill(null),disputes:Array(info.count).fill(false),submitted:false,result:null};
      attempt.first=Array(info.count).fill(null);
      if(attempt.mode==='random'&&options.check_submission){
        attempt.quiz={pending:new Map(),failed:new Map(),path:attemptPath('answer'),generation};
        attempt.unconfirmed=new Set();
      }
      if(apiRoot&&options.wave_views){
        attempt.waves=new Map();attempt.unconfirmed=new Set();
      }
      epoch=null; $('waveform').hidden=true; $('wave-loading').hidden=false; $('wave-note').textContent='';
      $('montage-info').textContent='正在读取波形…'; $('save-status').textContent='';
      $('mode-label').textContent=modes[attempt.mode]; $('wave-loading').textContent='正在加载波形…';
      show('attempt'); renderProgress();
      window.scrollTo(0,0);
      await loadEpoch(attempt.index,info.first_wave);
    } catch(e) {
      if(screen==='attempt'&&!epoch) $('wave-loading').textContent='波形加载失败，请返回首页重试。';
      if(e.status===409&&screen==='menu')await showMenu().catch(report);
      report(e);
    } finally { setBusy(false); }
  }
  async function discard(){
    if(busy||!options?.resume||screen!=='menu'||!window.confirm('确认放弃未交测验？已保存的本卷选择将被删除。'))return;
    setBusy(true);clearError();
    try{
      await request('discard',{draft_id:options.resume.draft_id});
      delete options.resume;desk.menu(options);
    }catch(e){
      if(e.status===409)await showMenu().catch(report);
      report(e);
    }finally{setBusy(false);}
  }
  function nextGap(){
    if(busy||!attempt||attempt.submitted)return;
    const i=desk.nextUnanswered(attempt.answers,attempt.index);
    if(i>=0)return i===attempt.index&&viewSide()!=='target'?switchContext('target'):goto(i);
  }
  async function goto(index) {
    if(busy||!attempt||index<0||index>=attempt.count||(epoch&&index===attempt.index&&!epoch.recheck)) return;
    clearError(); setBusy(true);
    $('save-status').textContent='正在加载第 '+(index+1)+' 窗…';
    try { await loadEpoch(index); }
    catch(e) { report(e); if(attempt)$('save-status').textContent='未能切换，可重试。'; }
    finally { setBusy(false); }
  }
  // In a blind quiz the stage is local input, not a grading result. Only
  // allow submission after every displayed choice has a server receipt.
  function quizSaving(owner=attempt) {
    return !!owner?.quiz?.pending.size;
  }
  function quizUnsaved(owner=attempt) {
    return quizSaving(owner)||!!owner?.quiz?.failed.size;
  }
  function canLeaveQuiz() {
    if(quizSaving())return false;
    return !quizUnsaved()||window.confirm('有评分尚未确认保存。离开后只能恢复云端已保存的选择。确定离开？');
  }
  function quizStatus(owner) {
    if(owner!==attempt||!owner.quiz||owner.submitted||owner.confirming||!epoch)return;
    const {pending,failed,blocked}=owner.quiz, i=owner.index;
    const local=owner.answers[i];
    let label=local?(pending.has(i)?'已选 '+local:'已保存 · '+local):'尚未评分';
    if(pending.size)label+=' · '+(pending.size===1&&pending.has(i)?'保存中…':pending.size+' 窗保存中…');
    if(failed.size){
      const j=failed.has(i)?i:failed.keys().next().value;
      label='第 '+(j+1)+' 窗未确认保存 '+failed.get(j)+'。'+
        (j===i?'请重选分期，或点下方本窗核对。':'请点下方该窗核对。');
    }
    if(blocked)label='测验状态已改变，请回首页查看可恢复的进度。';
    $('save-status').textContent=label;
  }
  // Revisit after a lost receipt: show a confirmed choice only if it is
  // also the intended one. Never let an older GET undo a local revision.
  function reconcileQuiz(owner,index,data,wasPending) {
    const q=owner.quiz;
    if(!q||owner.submitted){
      owner.unconfirmed?.delete(index);
      if(validStage(data.previous_stage))owner.answers[index]=data.previous_stage;
      return;
    }
    if(wasPending||q.pending.has(index))return;
    if(q.failed.has(index)){
      if(data.previous_stage!==q.failed.get(index))return;
      q.failed.delete(index);
      owner.unconfirmed.delete(index);
      owner.answers[index]=data.previous_stage;
    }else if(!owner.answers[index]&&validStage(data.previous_stage)){
      owner.answers[index]=data.previous_stage;
    }
  }
  function markUnconfirmed(owner,job) {
    const {index,stage}=job;
    owner.quiz.failed.set(index,stage);
    owner.unconfirmed.add(index);
    owner.waves?.delete(index);
    owner.answers[index]=null;
    if(epoch&&owner.index===index){
      epoch.recheck=true;
      epoch.revision=true;
    }
  }
  function checkQuizConflict(owner,error) {
    if(!owner.quiz||error.status!==409)return;
    // The server verifies every choice again under the grading lock. An
    // earlier timed-out write could have arrived after the latest receipt.
    const mismatch=/^第\s*(\d+)\s*窗与已保存的分期不一致/.exec(error.message);
    if(!mismatch)return;
    const index=Number(mismatch[1])-1;
    const stage=owner.answers[index];
    if(!validStage(stage))return;
    markUnconfirmed(owner,{index,stage});
    quizStatus(owner);
  }
  async function saveQuiz(owner) {
    const q=owner.quiz;
    if(q.running)return;
    q.running=true;
    const active=()=>owner===attempt&&generation===q.generation&&!owner.submitted;
    try{
      // One POST at a time. Replacing an entry supersedes older receipts
      // for that window, even if the user changes back to the first value.
      while(active()&&q.pending.size){
        const job=q.pending.values().next().value;
        let error;
        try{
          const data=await request(q.path,job);
          if(data?.ok!==true)throw new Error('评分保存未获确认。');
        }catch(e){error=e;}
        if(!active())return;
        if(error?.status===404||error?.status===409){
          q.blocked=true;
          for(const pending of q.pending.values())markUnconfirmed(owner,pending);
          q.pending.clear();
          report(error);
        }else{
          if(q.pending.get(job.index)!==job)continue;
          q.pending.delete(job.index);
          if(error)markUnconfirmed(owner,job);
        }
        // No waveform redraw or focus change on a receipt. A delayed
        // response must not replace a different question or feedback form.
        if(error)renderProgress();
        else updateControls();
        if(!busy)quizStatus(owner);
      }
    }finally{q.running=false;}
  }
  function chooseQuiz(stage) {
    const owner=attempt, i=owner.index, q=owner.quiz;
    if(q.blocked||q.pending.get(i)?.stage===stage)return;
    const advance=!owner.answers[i]&&!q.failed.has(i)&&!epoch.revision&&
      $('auto-advance').checked&&!$('note-epoch').querySelector('.qn-toggle[aria-expanded="true"]');
    clearError();
    q.failed.delete(i);
    owner.unconfirmed.delete(i);
    epoch.recheck=false;
    owner.answers[i]=stage;
    q.pending.set(i,{index:i,stage});
    renderProgress();
    quizStatus(owner);
    void saveQuiz(owner);
    if(advance)return nextGap();
  }
  async function answer(stage) {
    if(busy||!attempt||attempt.submitted||attempt.confirming||!epoch||!validStage(stage)||viewSide()!=='target') return;
    if(attempt.quiz)return chooseQuiz(stage);
    clearError(); setBusy(true);
    const index=attempt.index,fresh=!attempt.answers[index]&&!epoch.revision; $('save-status').textContent='正在保存评分…';
    let onward=false;
    try {
      const data=await request(attemptPath('answer'),{index,stage});
      if(!data.ok) throw new Error('评分未保存，请重试。');
      attempt.answers[index]=stage;
      attempt.unconfirmed?.delete(index);
      epoch.recheck=false;
      if(attempt.mode==='learn'){
        if(validStage(data.first_stage))attempt.first[index]=data.first_stage;
        else attempt.first[index]??=stage;
        storeFeedback(index,data);
        if(Object.prototype.hasOwnProperty.call(data,'available_context'))epoch.contextAvailable=contextSides(data);
      }
      $('save-status').textContent=attempt.mode==='learn'&&options?.practice_basis==='first'?
        '首次 '+attempt.first[index]+' · 当前 '+stage:'已保存 · '+stage;
      renderProgress();draw();
      onward=fresh&&desk.exam(attempt)&&$('auto-advance').checked&&
        !$('note-epoch').querySelector?.('.qn-toggle[aria-expanded="true"]');
    } catch(e) {
      report(e);
      if(attempt&&epoch){
        // The server may have committed the change before the connection failed.
        // Count neither the old nor the new choice until a read or write confirms it.
        epoch.recheck=true;
        epoch.revision=!fresh;
        attempt.waves?.delete(index);
        attempt.unconfirmed?.add(index);
        attempt.answers[index]=null;
        $('save-status').textContent='未确认保存 '+stage+'。请重选分期，或点下方第 '+(index+1)+' 窗核对已保存的选择。';
        renderProgress();
      }
    }
    finally { setBusy(false); }
    if(onward)await nextGap();
  }
  function formatPercent(value) {
    return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?value.toFixed(1).replace(/\.0$/,'')+'%':'—';
  }
  function validCount(value){return Number.isSafeInteger(value)&&value>=0;}
  function renderResults(result) {
    window.academyFeedback?.reset();
    const openAt=index=>{if(!busy&&screen==='result'){attempt.reviewIndex=index;return reviewFromResult();}};
    attempt.review=window.academyFeedback?.summarize?.(result,attempt.answers);
    desk.results(attempt,openAt);
    const rows=$('stage-results');
    rows.replaceChildren();
    const ungraded=result.total===0;
    $('result-title').textContent=ungraded?'已完成讨论练习':'本次分期结果';
    for(const id of ['result-heading','result-table-wrap','overall-result'])$(id).hidden=ungraded;
    const links=$('review-links');
    links.replaceChildren();
    function jump(index,label){
      const b=document.createElement('button');b.className='quiet';b.textContent=label;
      b.addEventListener('click',()=>{if(!busy){attempt.reviewIndex=index;reviewFromResult();}});
      links.append(b);
    }
    $('reflection').textContent='参考证据对照';
    const excluded=result.coverage?.discussion||[],misses=result.coverage?.misses||[];
    $('coverage').textContent=(result.basis==='first'?'练习成绩与复看均按首次选择。':'')+'共完成 '+attempt.count+' 窗，'+result.total+' 窗计分，'+excluded.length+' 窗仅讨论。'+
      (ungraded?'本次无计分窗，不记为零分。':'仅计算一致窗，不能据此推算整夜表现。');
    const pairs=new Map();
    for(const m of misses){
      const key='参考 '+m.reference+' → 我选 '+m.own;
      if(!pairs.has(key))pairs.set(key,[]);
      pairs.get(key).push(m.index);
    }
    const insights=window.academyFeedback?.render(result,attempt.answers,jump,openAt,key=>{
      if(!busy&&screen==='result'&&options?.lessons?.[key]){
        $('lesson').value=key;
        return start('learn');
      }
    },options?.lessons);
    if(!insights)for(const [label,indices] of [...pairs].sort((a,b)=>b[1].length-a[1].length)){
      jump(indices[0],label+' · '+indices.length+' 窗，复看首窗');
    }
    if(excluded.length)jump(excluded[0],'从第 '+(excluded[0]+1)+' 窗开始复看讨论题');
    for(const stage of stages){
      const stat=result.per_stage?.[stage],total=stat?.total,correct=stat?.correct;
      const available=validCount(total)&&validCount(correct)&&correct<=total;
      const hasSamples=available&&total>0,focus=['N2','N3','REM'].includes(stage);
      const tr=document.createElement('tr'),label=document.createElement('td'),value=document.createElement('td'),percentage=document.createElement('td');
      tr.className=(focus?'focus-stage ':'')+(hasSamples?'':'no-sample');
      const stageTag=document.createElement('span');stageTag.className='stage-tag '+stagesCSS[stage];stageTag.textContent=stage;label.append(stageTag);
      if(focus){const badge=document.createElement('small');badge.className='focus-hint';badge.textContent='重点';label.append(badge);}
      value.textContent=available?(hasSamples?correct+' / '+total:'— / 0'):'—';
      percentage.textContent=hasSamples?formatPercent(stat.accuracy):'—';
      if(!hasSamples)percentage.title=available?'本期无有效样本':'本期统计未提供';
      tr.append(label,value,percentage);rows.append(tr);
    }
    const total=result.total,correct=result.correct,overall=validCount(total)&&validCount(correct)&&correct<=total;
    $('accuracy').textContent=overall&&total>0?formatPercent(result.accuracy):'—';
    $('score-detail').textContent=overall?(total>0?'正确 '+correct+' / '+total+' 个有效窗口':'无有效计分窗口'):'总体统计未提供';
    const summary=result.evidence_summary,summaryLine=$('result-evidence-summary'),missLine=$('result-evidence-misses');
    if(summary&&validCount(summary.compared_items)&&validCount(summary.disagreed_items)&&validCount(summary.reference_misses_matching_other)&&validCount(summary.unavailable_items)){
      if(summary.compared_items>0){
        summaryLine.textContent='有其他来源可对照的共 '+summary.compared_items+' 题，其中存在分歧的有 '+summary.disagreed_items+' 题。另有 '+summary.unavailable_items+' 题缺少其他来源。';
        missLine.textContent='其中 '+summary.reference_misses_matching_other+' 窗，你的判断与其他来源相符、与人工参考不同。这些窗只讨论，不改变成绩。';
      }else{
        summaryLine.textContent='没有可用的独立另源阶段标签：'+summary.unavailable_items+' 题。不能由缺失标签推断一致或分歧。';
        missLine.textContent='缺少对照的窗口不纳入计分。';
      }
    }else{
      summaryLine.textContent='另源对照统计未提供。';
      missLine.textContent='请在逐窗复核中检查实际可用标注；缺失不代表一致。';
    }
  }
  async function submit() {
    if (busy||quizUnsaved()||!attempt||attempt.submitted||attempt.answers.some(x=>!x)) return;
    if (!attempt.confirming&&!window.confirm('确认完成本次判读？提交后可逐窗复看，只有一致窗计分。')) return;
    clearError(); setBusy(true);
    try {
      const expected=attempt.mode==='learn'?attempt.first:attempt.answers;
      attempt.waves?.clear();
      attempt.pendingWave=null;
      const result=await request(attemptPath('submit'),options.check_submission?{expected}:{});
      if(result.basis==='first')attempt.answers=attempt.first.slice();
      window.academyMeasure?.reset();
      attempt.confirming=false;
      attempt.submitted=true;attempt.result=result;attempt.reviewIndex=0;epoch=null;
      renderResults(result); show('result'); window.scrollTo(0,0);
    } catch(e) {
      report(e);
      if(attempt&&!attempt.submitted&&apiRoot){
        attempt.confirming=!e.status||e.status===200||e.status>=500;
        checkQuizConflict(attempt,e);
        if(epoch)epoch.recheck=true;
        renderProgress();
      }
    }
    finally { setBusy(false); }
  }
  async function reviewFromResult(){
    if(busy||!attempt?.submitted)return;
    clearError();setBusy(true);epoch=null;
    epochNote();
    attempt.index=attempt.reviewIndex||0;
    $('waveform').hidden=true;$('wave-loading').hidden=false;$('wave-loading').textContent='正在加载复核波形…';
    $('wave-note').textContent='';$('montage-info').textContent='正在读取复核证据…';$('mode-label').textContent='交卷后复核';
    show('attempt');renderProgress();window.scrollTo(0,0);
    try{await loadEpoch(attempt.index);}
    catch(e){$('wave-loading').textContent='复核加载失败，请点击对应窗口重试。';report(e);}
    finally{setBusy(false);}
  }
  function leaveAttempt() {
    for(const b of stageButtons)b.removeAttribute('data-outcome');
    for(const [key,editor] of questionEditors)if(editor.kind==='epoch')questionEditors.delete(key);
    for(const id of ['step-plot','final-plot','agreement']){$(id).replaceChildren();$(id).hidden=true;}
    window.academyFeedback?.reset();
    window.academyMeasure?.reset();
    $('review-links').replaceChildren();
    $('waveform').width=$('waveform').width;
    attempt=null;epoch=null;clearEvidence();renderContext();$('feedback').textContent='';$('feedback').hidden=true;
    epochNote();
    $('timeline').replaceChildren();$('stage-results').replaceChildren();
    for(const id of ['accuracy','score-detail','result-evidence-summary','result-evidence-misses'])$(id).textContent='';
  }
  async function back(abandon=false) {
    if(busy||!canLeaveQuiz()) return;
    if(abandon&&attempt?.submitted){
      attempt.reviewIndex=attempt.index;epoch=null;window.academyMeasure?.reset();clearError();show('result');renderResults(attempt.result);updateControls();window.scrollTo(0,0);return;
    }
    if(abandon&&attempt&&!(options?.recoverable&&desk.exam(attempt))&&
       attempt.answers.some(Boolean)&&!window.confirm('返回后会结束本次未提交训练。确定返回？')) return;
    if(attempt?.disputes?.some(Boolean)&&!window.confirm('离开后将清除本次页面中的疑义标记。请确认已按需导出。'))return;
    if(!canLeaveNotes(true))return;
    clearError(); setBusy(true); leaveAttempt();
    try { await showMenu(); } catch(e) { report(e); } finally { setBusy(false); }
  }
  function toggleDispute(){
    if(busy||!attempt||!currentFeedback()?.code)return;
    attempt.disputes[attempt.index]=!attempt.disputes[attempt.index];renderProgress();
  }
  async function switchContext(side){
    const sides=availableContext();
    if(busy||!epoch||!sides.length||(side!=='target'&&!sides.includes(side))||side===viewSide())return;
    if(side==='target'){
      epoch.contextView='target';resetTime();renderContext();draw();updateControls();return;
    }
    clearError();setBusy(true);
    const savedEpoch=epoch,index=attempt.index;
    $('context-status').textContent='正在读取真实邻窗波形…';
    try{
      if(!savedEpoch.contextCache[side]){
        const data=await request(attemptPath('epoch/'+index+'/context/'+side));
        if(epoch!==savedEpoch)return;
        if(data.side!==side||!Array.isArray(data.channels)||!data.channels.length)throw new Error('该邻窗波形不可用，仍可查看本题。');
        savedEpoch.contextCache[side]=data.channels;
      }
      savedEpoch.contextView=side;resetTime();renderContext();draw();
    }catch(e){report(e);if(epoch===savedEpoch)renderContext();}
    finally{setBusy(false);}
  }
  async function copyCode(){
    const item=currentFeedback();if(!item?.code||busy)return;
    let copied=false;
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(item.code);copied=true;}}catch{}
    if(currentFeedback()!==item)return;
    $('dispute-status').textContent=copied?'已复制匿名反馈码 '+item.code+'。':'当前浏览器未允许直接复制。可手动选择反馈码或标记疑义后导出 CSV。';
  }
  function exportDisputes(){
    if(busy||!attempt)return;
    const lines=[['feedback_code','window_number','mode','own_stage','reference_stage']];
    attempt.disputes.forEach((marked,index)=>{
      const item=attempt.feedback[index];
      if(marked&&item?.code)lines.push([item.code,String(index+1),attempt.mode,attempt.answers[index]||'',item.reference||'']);
    });
    if(lines.length<=1)return;
    const content=lines.map(row=>row.map(cell=>'"'+String(cell).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='x-sleeplab_disputes.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('dispute-status').textContent='已生成 '+(lines.length-1)+' 个疑义窗的 CSV 清单；仅包含匿名反馈码、本人评分和已开放参考。';
  }

  // Display-only gain and DC centering. No resampling, filtering or modification
  // of the API payload. At high sample density, min/max pixel envelopes keep peaks.
  function signalKind(name) {
    const n=String(name).trim().toUpperCase();
    if(/EOG|ROC|LOC|(?:^|[ _-])E[12](?:$|[ _-])/.test(n)) return 'EOG';
    if(/EMG|CHIN/.test(n)) return 'EMG';
    if(/ECG|EKG/.test(n)) return 'ECG';
    if(/EEG|(?:^|[ _])(?:FP|F|C|T|P|O)[Z0-9]+(?:$|[ _-])/.test(n)) return 'EEG';
    return '其他';
  }
  function signalRange(kind) {return {EOG:150,EMG:75,ECG:500}[kind]||100;}
  const wavePalettes={
    paper:{
      EEG:'#203e54',EOG:'#176c77',EMG:'#674577',ECG:'#815720',other:'#50626d',
      bg:'#ffffff',alt:'#f7fafb',divider:'#a5bac4',line:'#dce5e9',axis:'#526a75',
      grid:'#c2d1d8',minor:'#e9eef0',zero:'#d5e1e4',units:'#315b79',ruler:'#a36718',
      warnBg:'#fff3df',warnInk:'#835b22'
    },
    dusk:{
      EEG:'#c5dfee',EOG:'#73d6c7',EMG:'#e1b0e8',ECG:'#f4c27e',other:'#c6d6da',
      bg:'#14212a',alt:'#182833',divider:'#536d79',line:'#324b59',axis:'#b0c7d2',
      grid:'#425866',minor:'#293f49',zero:'#3b525e',units:'#a7d4ed',ruler:'#eeb662',
      warnBg:'#533a21',warnInk:'#ffdca9'
    }
  };
  function calibration(range) {
    const desired=range/2,power=10**Math.floor(Math.log10(desired)),ratio=desired/power;
    return (ratio>=5?5:ratio>=2?2:1)*power;
  }
  function nice(v) {return Number.isInteger(v)?String(v):v.toFixed(1);}
  function draw() {
    if(screen!=='attempt'||!epoch||$('waveform').hidden) return;
    const view=viewSide(),origin=timeOffset(),canvas=$('waveform'), channels=view==='target'?epoch.channels:epoch.contextCache[view];
    if(!channels?.length)return;
    const n=channels.length;
    const rect=canvas.getBoundingClientRect(), width=Math.floor(rect.width);
    if(width<160) return;
    const density=$('density').value, gain=Number($('gain').value)||1, centered=$('center').checked;
    const zoom=Number($('zoom').value)||30,start=Number($('window-start').value)||0;
    const available=window.innerHeight-Math.max(0,rect.top)-46;
    const rowH=density==='fit'?(width<560?72:Math.min(76,Math.max(n>=7?47:60,Math.floor((available-32)/n)))):Number(density);
    const compact=rowH<57, top=6,bottom=26,height=top+n*rowH+bottom;
    const left=width<460?104:Math.min(146,Math.max(120,Math.round(width*.17)));
    const right=width<460?46:63, plotW=width-left-right;
    const dpr=Math.min(window.devicePixelRatio||1,3);
    canvas.style.height=height+'px'; canvas.height=Math.round(height*dpr); canvas.width=Math.round(width*dpr);
    const ctx=canvas.getContext('2d');
    if(!ctx) return;
    // The standalone blind viewer embeds this renderer without the student toolbar.
    const controls=typeof waveDisplay==='undefined'?null:waveDisplay;
    const dark=!!controls?.glare?.checked,showScale=!!controls?.scale?.checked;
    const palette=dark?wavePalettes.dusk:wavePalettes.paper;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle=palette.bg;ctx.fillRect(0,0,width,height);
    const counts={EEG:0,EOG:0,EMG:0,ECG:0,'其他':0};
    for(const ch of channels)counts[signalKind(ch.name)]++;
    const viewName=view==='before'?'前邻窗':view==='after'?'后邻窗':'本题';
    canvas.setAttribute('aria-label',viewName+'多导联脑电、眼电和肌电波形');
    $('montage-info').textContent=(view==='target'?'':viewName+' · ')+n+' 个真实导联 · '+Object.entries(counts).filter(x=>x[1]).map(x=>x[0]+' '+x[1]).join(' / ')+' · '+zoom+' s';
    let totalClipped=0,totalMissing=0,envelope=false,scaleVisible=false,scaleOverflow=false;
    channels.forEach((ch,i)=>{
      const kind=signalKind(ch.name), color=palette[kind]||palette.other, rowTop=top+i*rowH, middle=rowTop+rowH/2;
      const half=rowH/2-5, range=signalRange(kind)/gain, values=ch.values,fs=Number(ch.fs);
      let sum=0,count=0;
      if(centered) for(const v of values) if(Number.isFinite(v)){sum+=v;count++;}
      const offset=count?sum/count:0;
      const y=v=>middle-(v-offset)*half/range;
      ctx.fillStyle=i%2?palette.alt:palette.bg;ctx.fillRect(0,rowTop,width,rowH);
      ctx.fillStyle=color;ctx.fillRect(0,rowTop+2,3,rowH-4);
      const groupBreak=i>0&&kind!==signalKind(channels[i-1].name);
      ctx.strokeStyle=groupBreak?palette.divider:palette.line;ctx.lineWidth=groupBreak?1.4:.8;
      ctx.beginPath();ctx.moveTo(0,rowTop);ctx.lineTo(width,rowTop);ctx.stroke();
      ctx.textBaseline='middle';ctx.textAlign='left';ctx.font='600 '+(compact?11:12)+'px system-ui';
      ctx.fillStyle=color;ctx.fillText(String(ch.name),8,rowTop+(compact?9:13),left-14);
      ctx.font='10px system-ui';ctx.fillStyle=palette.axis;
      ctx.fillText(kind+' · '+nice(fs)+' Hz · ±'+nice(range)+' µV',8,rowTop+(compact?23:29),left-14);
      ctx.fillText('基线 '+nice(offset)+' µV',8,rowTop+(compact?37:44),left-14);
      const step=zoom===5?.5:1;
      for(let k=0;k<=Math.round(zoom/step);k++){
        const t=k*step,x=left+plotW*t/zoom, major=zoom===30?k%5===0:Number.isInteger(t);
        ctx.strokeStyle=major?palette.grid:palette.minor;ctx.lineWidth=.8;
        ctx.beginPath();ctx.moveTo(x,rowTop);ctx.lineTo(x,rowTop+rowH);ctx.stroke();
      }
      ctx.strokeStyle=palette.zero;ctx.beginPath();ctx.moveTo(left,middle);ctx.lineTo(left+plotW,middle);ctx.stroke();
      // Fixed physical separation, anchored on this channel's display baseline.
      // Crossing both lines is neither required nor sufficient for staging.
      if(showScale&&kind==='EEG'&&/(?:^|[ _])F[34](?:$|[ _-])/i.test(ch.name)&&/^[uµμ]V$/.test(ch.unit)){
        if(range<37.5)scaleOverflow=true;
        else{
          scaleVisible=true;
          ctx.save();ctx.strokeStyle=palette.ruler;ctx.lineWidth=1;ctx.setLineDash?.([5,4]);
          ctx.beginPath();
          for(const v of [-37.5,37.5]){
            const line=y(offset+v);
            ctx.moveTo(left,line);ctx.lineTo(left+plotW,line);
          }
          ctx.stroke();ctx.restore();
        }
      }
      const a=Math.max(0,Math.ceil(start*fs)), b=Math.min(values.length,Math.ceil((start+zoom)*fs));
      const dense=b-a>2*plotW;let clipped=0,missing=0;
      ctx.save();ctx.beginPath();ctx.rect(left,rowTop+2,plotW,rowH-4);ctx.clip();ctx.strokeStyle=color;ctx.lineWidth=1;
      ctx.beginPath();
      if(dense){
        envelope=true;const columns=Math.max(1,Math.floor(plotW));let last=null;
        for(let p=0;p<columns;p++){
          let lo=Infinity,hi=-Infinity,first=null,end=null,gap=false;
          const from=a+Math.floor((b-a)*p/columns),to=a+Math.floor((b-a)*(p+1)/columns);
          for(let j=from;j<to;j++){
            const v=values[j];
            if(!Number.isFinite(v)){missing++;gap=true;continue;}
            if(Math.abs(v-offset)>range)clipped++;
            if(first===null)first=v;end=v;lo=Math.min(lo,v);hi=Math.max(hi,v);
          }
          if(first===null){last=null;continue;}
          const x=left+plotW*(p+.5)/columns;
          if(last!==null&&!gap){ctx.moveTo(x-plotW/columns,y(last));ctx.lineTo(x,y(first));}
          ctx.moveTo(x,y(lo));ctx.lineTo(lo===hi?x+.6:x,y(hi));
          last=gap?null:end;
        }
      }else{
        let open=false;
        for(let j=a;j<b;j++){
          const v=values[j];
          if(!Number.isFinite(v)){open=false;missing++;continue;}
          if(Math.abs(v-offset)>range)clipped++;
          const x=left+(j/fs-start)*plotW/zoom;
          if(open)ctx.lineTo(x,y(v));else{ctx.moveTo(x,y(v));open=true;}
        }
      }
      ctx.stroke();ctx.restore();
      totalClipped+=clipped;totalMissing+=missing;
      // Scale mark represents a physical amplitude, not normalized units.
      const cal=calibration(range),dy=cal*half/range,cx=left+plotW+7,cy=middle+dy/2;
      ctx.strokeStyle=palette.units;ctx.lineWidth=1.3;ctx.beginPath();
      ctx.moveTo(cx-3,cy);ctx.lineTo(cx+3,cy);ctx.moveTo(cx,cy);ctx.lineTo(cx,cy-dy);ctx.moveTo(cx-3,cy-dy);ctx.lineTo(cx+3,cy-dy);ctx.stroke();
      ctx.fillStyle=palette.units;ctx.font='10px system-ui';ctx.fillText(nice(cal)+'µV',cx+5,middle,right-14);
      if(clipped){
        const share=100*clipped/Math.max(1,b-a-missing);
        const pct=share<.1?'<0.1':share>99.9&&share<100?'>99.9':nice(Math.round(10*share)/10);
        const tagWidth=Math.min(86,plotW),tagX=left+plotW-tagWidth;
        ctx.fillStyle=palette.warnBg;ctx.fillRect(tagX,rowTop+1,tagWidth,13);
        ctx.fillStyle=palette.warnInk;ctx.fillText('超出范围 '+pct+'%',tagX+3,rowTop+8,tagWidth-6);
      }
    });
    ctx.strokeStyle=palette.grid;ctx.beginPath();ctx.moveTo(left,height-bottom);ctx.lineTo(left+plotW,height-bottom);ctx.stroke();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='11px system-ui';ctx.fillStyle=palette.axis;
    const labelStep=zoom===30?(plotW>300?5:10):zoom===10?2:1;
    for(let t=0;t<=zoom;t+=labelStep)ctx.fillText((origin+start+t)+' s',left+plotW*t/zoom,height-12);
    if(zoom%labelStep)ctx.fillText((origin+start+zoom)+' s',left+plotW,height-12);
    const rulerNote=!showScale?'':scaleOverflow?'75 µV 标尺超出当前量程，请将增益降至 2× 或更低。':
      scaleVisible?'额区两条虚线距基线各 37.5 µV，间距 75 µV。请量同一波的峰谷差，无需同时跨过两条线。':
      '未找到以微伏为单位的 F3 或 F4，无法显示标尺。';
    const advice=!centered?'勾选“居中”可减小基线偏移的影响。':
      gain===1?'将增益降到 0.5× 可把 EEG 显示范围扩大至 ±200 µV。':
      gain>.25?'降低增益可查看更多波峰和波谷。':'当前已是最低增益。';
    const rangeNote=totalClipped?'“超出范围”表示该导联当前时段内超出显示范围的采样点占比。'+advice:'';
    $('wave-note').textContent=rangeNote+rulerNote+(view==='target'?'':'邻窗仅供观察，评分和证据仍属本题。')+
      (centered?'以各导联 30 s 均值居中，原始电位不变。':'以 0 µV 为基线。')+
      (envelope?' 密集采样保留每像素极值。':' 原始采样轨迹。')+
      (totalMissing?' 缺失值以断线显示。':'');
    window.academyMeasure?.render({canvas,channels,origin,start,zoom,left,plotW,top,rowH,width,height,dark});
  }

  $('login-form').addEventListener('submit',async event=>{
    event.preventDefault(); if(busy)return;clearError();setBusy(true);
    const student=$('student').value.trim(),password=$('password').value;
    $('password').value='';
    try{const result=await request('login',{student,password});setAccount(result.student||student);await showMenu();}
    catch(e){report(e);}finally{setBusy(false);}
  });
  $('logout').addEventListener('click',async()=>{
    if(busy)return;
    if(!canLeaveQuiz())return;
    if(attempt&&!attempt.submitted&&attempt.answers.some(Boolean)&&!window.confirm(
      options?.recoverable&&desk.exam(attempt)?'开卷 3 小时内可重新登录继续测验。确认退出？':'退出登录会结束当前尚未提交的训练。'))return;
    if(attempt?.disputes?.some(Boolean)&&!window.confirm('退出会清除本页疑义标记。请确认已按需导出。'))return;
    if(!canLeaveNotes())return;
    clearError();setBusy(true);
    try{await request('logout',{});}
    catch(e){if(e.status!==401)report(new Error('已在本页退出。网络异常，无法确认服务器是否已结束会话。'));}
    finally{
      setSession('');signedIn=false;options=null;leaveAttempt();
      show('login');setBusy(false);
    }
  });
  modeButtons.forEach(b=>b.addEventListener('click',()=>start(b.dataset.mode)));
  $('focus-zoom').addEventListener('click',()=>{
    if(busy||!epoch?.guide||viewSide()!=='target'||!currentFeedback()?.gradable)return;
    const width=epoch.guide.duration||5,start=epoch.guide.start;
    $('zoom').value=String(width);renderWindowStart();
    if(start%width)$('window-start').append(new Option(start+' 至 '+(start+width)+' s',String(start)));
    $('window-start').value=String(start);draw();
    $('waveform').scrollIntoView({block:'nearest'});
  });
  stageButtons.forEach(b=>b.addEventListener('click',()=>answer(b.dataset.stage)));
  $('previous').addEventListener('click',()=>goto(attempt.index-1));
  $('next').addEventListener('click',()=>goto(attempt.index+1));
  $('submit').addEventListener('click',submit);
  $('back-menu').addEventListener('click',()=>back(true));
  $('result-back').addEventListener('click',()=>back(false));
  $('result-review').addEventListener('click',reviewFromResult);
  $('dispute').addEventListener('click',toggleDispute);
  $('copy-code').addEventListener('click',copyCode);
  $('export-disputes').addEventListener('click',exportDisputes);
  $('evidence-jump').addEventListener('click',()=>$('evidence-panel').scrollIntoView({block:'nearest'}));
  for(const side of ['before','target','after'])$('context-'+side).addEventListener('click',()=>switchContext(side));
  $('zoom').addEventListener('change',()=>{renderWindowStart();draw();});
  for(const control of ['window-start','gain','density','center'])$(control).addEventListener('change',draw);
  const waveDisplay={scale:$('frontal-scale'),glare:$('low-glare')};
  for(const control of Object.values(waveDisplay))control?.addEventListener('change',draw);
  $('wide').addEventListener('change',()=>{$('workbench').classList.toggle('wide',$('wide').checked);draw();});
  window.addEventListener('resize',draw);
  desk.bind({
    request,report,nextGap,answer,discard,
    active:()=>screen==='attempt'&&!!attempt&&!!epoch&&!busy,
    canHistory:()=>screen==='menu'&&!!options?.history&&!busy,
    resume:()=>{if(screen==='menu'&&options?.resume)return start(options.resume.mode,true);},
    step:delta=>goto(attempt.index+delta),
    neighbor:side=>switchContext(viewSide()===side?'target':side),
    zoom:()=>{
      const field=$('zoom');field.value=({'30':'10','10':'5','5':'30'})[field.value]||'30';
      renderWindowStart();draw();
    },
    gain:delta=>{
      const field=$('gain'),list=['.25','.33','.5','1','2','4'];
      const next=list[list.indexOf(field.value)+delta];
      if(next){field.value=next;draw();}
    }
  });
  async function boot(){
    setBusy(true);
    try{if(!session){show('login');return;}const me=await request('me');if(me.authenticated){setAccount(me.student);await showMenu();}else{setSession('');show('login');}}
    catch(e){if(!signedIn)show('login');report(e);}
    finally{setBusy(false);}
  }
  boot();
})();
