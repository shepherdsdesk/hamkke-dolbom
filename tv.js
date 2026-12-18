/* 함께 돌봄 5.2 — TV 현황판(새가족부실 TV 등): 심방 현황 · 새가족 단계 · 새가족교육을 번갈아 크게 보여 줍니다.
   자료는 서버 함수 church_tv()가 가려서 줍니다. 전화번호·생일·메모·기도제목·소통 메모·사랑방 이름은 서버가 아예 보내지 않고,
   성도 이름은 그대로 오고, 관리자가 "이름 가리기"를 켜면 "김○○"처럼 가려서 옵니다. 이 화면은 저장 단추가 없고, 계정도 보기 전용입니다.
   계산(TvCore)은 화면과 따로 시험합니다: tests/web/tv.test.cjs */
(function (root) {
  'use strict';
  const C = root.MinistryCore || (typeof require !== 'undefined' ? require('./core.js') : null);
  const K = root.CareCore || (typeof require !== 'undefined' ? require('./care.js') : null);
  const N = root.NewcomerCore || (typeof require !== 'undefined' ? require('./newcomer.js') : null);
  const DAY = 86400000;
  const LATE_WEEKS = 3; // 등록 뒤 이 주가 지나도록 4과목을 하나도 시작하지 않으면 눈에 띄게 표시

  // 서버가 준 요약을 앱의 계산 함수가 쓰는 모양으로 바꿉니다.
  function toState(d) {
    const s = C.empty();
    s.people = (d.people || []).map(p => ({ ...p }));
    s.visits = d.visits || []; s.progress = d.progress || []; s.education = d.education || [];
    s.reports = d.reports || []; s.settings = d.settings || [];
    return s;
  }

  function visitBoard(state, staff, at = K.now()) {
    const week = K.reportWindow(-1, at), last = K.reportWindow(0, at), today = C.iso(at);
    const since30 = C.iso(new Date(at.getTime() - 30 * DAY));
    const care = K.carePeople(state), careIds = new Set(care.map(p => p.id));
    const vis = state.visits.filter(v => careIds.has(v.personId));
    const thisWeek = vis.filter(v => K.inWindow(v, week));
    const connected30 = new Set(vis.filter(v => K.CONNECTED.includes(v.result) && v.date >= since30 && v.date <= today).map(v => v.personId));
    const names = [...new Set([...C.groups(state).map(g => g.name), ...care.map(p => p.district)])].filter(Boolean);
    const districts = names.map(name => {
      const ppl = care.filter(p => p.district === name), ids = new Set(ppl.map(p => p.id));
      const week1 = new Set(thisWeek.filter(v => ids.has(v.personId)).map(v => v.personId)).size;
      const c30 = ppl.filter(p => connected30.has(p.id)).length;
      return { name, total: ppl.length, week: week1, recent: c30, pct: ppl.length ? Math.round(c30 / ppl.length * 100) : 0 };
    }).filter(x => x.total);
    const workers = (staff || []).filter(w => w.role === 'visitor').map(w => {
      const mine = thisWeek.filter(v => v.authorId === w.userId);
      return { name: w.name, district: w.district, attempts: mine.length, people: new Set(mine.map(v => v.personId)).size,
        reported: state.reports.some(r => r.type === 'visit' && r.authorId === w.userId && r.weekKey === last.key) };
    }).sort((a, b) => String(a.district).localeCompare(String(b.district), 'ko') || String(a.name).localeCompare(String(b.name), 'ko'));
    return {
      week: week.label, lastWeek: last.label,
      totals: { people: care.length, weekPeople: new Set(thisWeek.map(v => v.personId)).size, weekAttempts: thisWeek.length,
        weekConnected: thisWeek.filter(v => K.CONNECTED.includes(v.result)).length, recent: connected30.size },
      districts, workers, reported: workers.filter(w => w.reported).length,
    };
  }

  // 새가족 단계 보드: 지금 해야 할 단계(다음 단계) 칸에 이름을 놓습니다. 중단한 분은 빼고, 정착한 분은 "인계 대기".
  function stageBoard(state, at = K.now()) {
    const today = C.iso(at);
    // TV 칸은 좁으므로 단계 이름을 한 줄로 들어가게 줄여 씁니다(모든 칸이 같은 줄 수).
    const TV_SHORT = { groupInvite: '단톡방 초대', education: '교육 4과목', matching: '양육 매칭', fellowship: '새사귐반', settled: '정착 확인' };
    const cols = N.STAGES.filter(s => s.key !== 'registered').map(s => ({ key: s.key, label: TV_SHORT[s.key] || s.label, people: [] }));
    cols.push({ key: 'handover', label: '인계 대기', people: [] });
    let paused = 0;
    for (const p of N.newcomers(state)) {
      const pr = N.progressOf(state, p.id);
      if (pr.status === 'paused') { paused++; continue; }
      const st = N.stages(state, p, today), nx = N.nextStage(st), weeks = N.weeksSince(p, today);
      const key = nx ? nx.key : 'handover';
      const late = st.some(s => s.overdue) || (key === 'education' && weeks !== null && weeks > LATE_WEEKS && C.welcomeCompleted(state, p.id) === 0);
      (cols.find(c => c.key === key) || cols[cols.length - 1]).people.push({ name: p.name, district: p.district, weeks, late });
    }
    for (const c of cols) c.people.sort((a, b) => (b.late - a.late) || String(a.name).localeCompare(String(b.name), 'ko'));
    return { cols, total: cols.reduce((n, c) => n + c.people.length, 0), late: cols.reduce((n, c) => n + c.people.filter(x => x.late).length, 0), paused };
  }

  // 새가족교육 4과목: 과목마다 이수 · 결석 · 보강 · 아직. 4과목을 모두 마친 분과 중단한 분은 빼고 봅니다.
  function eduBoard(state, at = K.now()) {
    const today = C.iso(at), names = N.courses(state).welcome;
    const mark = (pid, sub) => {
      const e = state.education.find(x => x.personId === pid && x.course === 'welcome' && String(x.subject) === String(sub));
      return e ? (e.status === 'completed' ? 'done' : e.status === 'makeup' ? 'makeup' : 'absent') : 'none';
    };
    const rows = N.newcomers(state).filter(p => N.progressOf(state, p.id).status !== 'paused' && C.welcomeCompleted(state, p.id) < 4).map(p => {
      const marks = [1, 2, 3, 4].map(i => mark(p.id, i)), weeks = N.weeksSince(p, today), done = marks.filter(m => m === 'done').length;
      const notStarted = done === 0 && !marks.some(m => m !== 'none');
      return { name: p.name, district: p.district, weeks, marks, done, missed: marks.filter(m => m === 'absent').length, notStarted, late: notStarted && weeks !== null && weeks > LATE_WEEKS };
    }).sort((a, b) => (b.late - a.late) || (b.missed - a.missed) || ((b.weeks || 0) - (a.weeks || 0)) || String(a.name).localeCompare(String(b.name), 'ko'));
    const finished = N.newcomers(state).filter(p => C.welcomeCompleted(state, p.id) === 4).length;
    return { subjects: names, rows, finished, learning: rows.filter(r => !r.notStarted).length, missed: rows.filter(r => r.missed).length,
      notStarted: rows.filter(r => r.notStarted).length, late: rows.filter(r => r.late) };
  }

  const TvCore = { toState, visitBoard, stageBoard, eduBoard, LATE_WEEKS };
  root.TvCore = TvCore;
  if (typeof module !== 'undefined') module.exports = TvCore;
  if (!root.UI || !root.document) return;

  // ── 화면: 위 띠(이름·화면 고르기·시계) · 제목 줄(진행 막대) · 본문 · 아래 띠. 모든 칸은 같은 간격·같은 둥근 모서리.
  const { $, esc } = root.UI, store = root.HamkkeStore;
  const Pages = root.HamkkePages = root.HamkkePages || {};
  const SLIDE_MS = 20000, DATA_MS = 3 * 60000;
  const SLIDES = [['visit', '심방 현황', '이번 주와 최근 30일, 교구마다 얼마나 돌보았는지'], ['stages', '새가족 단계', '지금 해야 할 단계에 이름이 있습니다'], ['edu', '새가족교육 4과목', '과목마다 이수 · 결석 · 보강 · 아직']];
  let data = null, error = '', slide = 0, paused = false, fetchedAt = null, slideT = null, clockT = null, dataT = null;
  const MAX = { col: 8, row: 12, worker: 9 };
  const pad = n => String(n).padStart(2, '0');
  const MARK = { done: ['이수', 'ok'], absent: ['결석', 'bad'], makeup: ['보강', 'warn'], none: ['아직', 'none'] };

  function ring(pct, big, small) {
    const r = 52, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
    return `<div class="tv-ring" role="img" aria-label="${esc(big)} ${esc(small)}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}" class="track"/>
      <circle cx="60" cy="60" r="${r}" class="arc" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 60 60)"/></svg>
      <div class="tv-ring-text"><b>${esc(big)}</b><span>${esc(small)}</span></div></div>`;
  }
  const stat = (label, num, unit, sub, tone = '') => `<div class="tv-stat ${tone}"><span class="tv-stat-label">${esc(label)}</span><b class="tv-stat-num">${num}<small>${esc(unit)}</small></b><span class="tv-stat-sub">${sub ? esc(sub) : '&nbsp;'}</span></div>`; // 설명이 없어도 한 줄을 비워 두어 칸 높이·글자 위치를 같게
  const bar = (pct, label) => `<div class="tv-bar" role="img" aria-label="${esc(label)}"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></div>`;

  function visitSlide(v) {
    const t = v.totals, pct = t.people ? Math.round(t.recent / t.people * 100) : 0;
    return `<div class="tv-grid visit">
      <section class="tv-panel tv-hero"><h3>최근 30일 돌봄</h3>${ring(pct, pct + '%', `${t.recent} / ${t.people}명`)}<p class="tv-cap">통화 · 방문이 닿은 성도</p></section>
      <div class="tv-stack">
        ${stat('이번 주 연락한 성도', t.weekPeople, '명', `연락 시도 ${t.weekAttempts}건`)}
        ${stat('이번 주 통화 · 방문', t.weekConnected, '건', '연결된 연락만')}
        ${stat('지난주 보고 승인', v.reported, ` / ${v.workers.length}명`, '심방사역자', v.workers.length && v.reported < v.workers.length ? 'warn' : '')}
      </div>
      <section class="tv-panel"><h3>교구별 최근 30일 돌봄</h3>${v.districts.length ? `<ul class="tv-dist">${v.districts.map(d => `<li><span class="tv-name">${esc(d.name)}</span>${bar(d.pct, d.name + ' ' + d.pct + '%')}<b class="tv-num">${d.pct}%</b><span class="tv-sub">이번 주 ${d.week}명</span></li>`).join('')}</ul>` : '<p class="tv-empty">심방 명단이 아직 없습니다.</p>'}</section>
      <section class="tv-panel"><h3>심방사역자 이번 주</h3>${v.workers.length ? `<ul class="tv-people">${v.workers.slice(0, MAX.worker).map(w => `<li><span class="tv-avatar" aria-hidden="true">${esc(String(w.name).slice(0, 1))}</span><span class="tv-name">${esc(w.name)}<small>${esc(w.district)}</small></span><b class="tv-num">${w.people}<small>명</small></b><span class="tv-chip ${w.reported ? 'ok' : 'none'}">${w.reported ? '보고 승인' : '보고 대기'}</span></li>`).join('')}</ul>
        ${v.workers.length > MAX.worker ? `<p class="tv-note">외 ${v.workers.length - MAX.worker}명</p>` : ''}` : '<p class="tv-empty">등록된 심방사역자가 없습니다.</p>'}</section></div>`;
  }
  function stageSlide(b) {
    return `<div class="tv-summary">${stat('진행 중', b.total, '명')}${stat('늦어진 분', b.late, '명', '예정일이 지났거나 교육 미시작', b.late ? 'bad' : '')}${stat('정착 · 인계 대기', b.cols[b.cols.length - 1].people.length, '명')}${stat('중단', b.paused, '명', '현황판에 표시 안 함')}</div>
      <ol class="tv-steps">${b.cols.map((c, i) => `<li class="tv-step${c.people.some(x => x.late) ? ' has-late' : ''}${c.people.length ? '' : ' empty'}">
        <div class="tv-step-head"><span class="tv-step-no">${i + 1}</span><span class="tv-step-label" title="${esc(c.label)}">${esc(c.label)}</span><b>${c.people.length}</b></div>
        <ul>${c.people.slice(0, MAX.col).map(x => `<li class="${x.late ? 'late' : ''}"><span class="tv-name">${esc(x.name)}</span><span class="tv-sub">${esc(x.district)}${x.weeks ? ' · ' + x.weeks + '주' : ''}</span></li>`).join('')}${c.people.length > MAX.col ? `<li class="tv-more">외 ${c.people.length - MAX.col}명</li>` : ''}</ul></li>`).join('')}</ol>`;
  }
  function eduSlide(e) {
    return `<div class="tv-summary">${stat('4과목 듣는 중', e.learning, '명')}${stat('결석 · 보강 필요', e.missed, '명', '', e.missed ? 'bad' : '')}${stat('아직 시작 안 함', e.notStarted, '명', e.late.length ? `${LATE_WEEKS}주 지난 분 ${e.late.length}명` : '', e.late.length ? 'warn' : '')}${stat('4과목 이수', e.finished, '명', '매칭 · 새사귐으로')}</div>
      <section class="tv-panel tv-edu">${e.rows.length ? `<table class="tv-table"><thead><tr><th>이름</th><th>교구</th><th>등록</th>${e.subjects.map((s, i) => `<th><span class="tv-step-no sm">${i + 1}</span>${esc(s)}</th>`).join('')}</tr></thead><tbody>
        ${e.rows.slice(0, MAX.row).map(r => `<tr class="${r.late ? 'late' : ''}"><td class="tv-name">${esc(r.name)}${r.late ? ' <span class="tv-chip bad">시작 필요</span>' : ''}</td><td>${esc(r.district)}</td><td class="num">${r.weeks ? r.weeks + '주째' : '-'}</td>${r.marks.map(m => `<td><span class="tv-mark ${MARK[m][1]}">${MARK[m][0]}</span></td>`).join('')}</tr>`).join('')}</tbody></table>
        ${e.rows.length > MAX.row ? `<p class="tv-note">외 ${e.rows.length - MAX.row}명</p>` : ''}` : '<p class="tv-empty">4과목을 듣고 있는 새가족이 없습니다.</p>'}
        <p class="tv-legend">${Object.values(MARK).map(([l, k]) => `<span class="tv-mark ${k}">${l}</span>`).join('')}</p></section>`;
  }

  function clock() { const d = K.now(); return { date: `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; }
  function body() {
    if (error) return `<div class="tv-center"><p>${esc(error)}</p><p class="tv-note">잠시 뒤 다시 불러옵니다.</p></div>`;
    if (!data) return '<div class="tv-center"><p>불러오는 중…</p></div>';
    const st = toState(data), key = SLIDES[slide][0];
    return key === 'visit' ? visitSlide(visitBoard(st, data.staff)) : key === 'stages' ? stageSlide(stageBoard(st)) : eduSlide(eduBoard(st));
  }
  function frame(ctx) {
    const c = clock(), week = K.reportWindow(-1).label;
    return `<div class="tv${paused ? ' paused' : ''}" id="tv"><header class="tv-top">
        <div class="tv-brand"><span class="tv-logo" aria-hidden="true"><img src="icon.svg" alt=""></span><span><b>함께 돌봄</b><small>심방 · 새가족 현황판</small></span></div>
        <nav class="tv-tabs" aria-label="화면 고르기">${SLIDES.map(([, l], i) => `<button type="button" data-slide="${i}" class="${i === slide ? 'active' : ''}" ${i === slide ? 'aria-current="true"' : ''}>${esc(l)}</button>`).join('')}</nav>
        <div class="tv-clock"><b id="tvTime">${c.time}</b><span id="tvDate">${c.date}</span></div></header>
      <main class="tv-main" id="main"><div class="tv-head"><div><h1>${esc(SLIDES[slide][1])}</h1><p>${esc(SLIDES[slide][2])} · 이번 주 ${esc(week)}</p></div>
        <div class="tv-ctrl"><button type="button" id="tvPause">${paused ? '넘기기 계속' : '멈춤'}</button>${ctx.me.role === 'viewer' ? '<button type="button" id="tvLogout">로그아웃</button>' : ''}</div></div>
        <div class="tv-progress" aria-hidden="true"><span style="animation-duration:${SLIDE_MS}ms"></span></div>
        <div id="tvBody" class="tv-body">${body()}</div></main>
      <footer class="tv-foot"><span>${data && !data.showNames ? '성도 이름은 가려서 보입니다 · ' : ''}전화번호 · 메모 · 기도제목은 보이지 않습니다</span><span>${fetchedAt ? '갱신 ' + pad(fetchedAt.getHours()) + ':' + pad(fetchedAt.getMinutes()) + ' · ' : ''}${esc(root.UI.CREDIT)}</span></footer></div>`;
  }
  async function fetchData(ctx) {
    try { data = await (root.HAMKKE_TV_KEY && store.tvPublic ? store.tvPublic(root.HAMKKE_TV_KEY) : store.tv()); error = ''; fetchedAt = K.now(); }
    catch (e) { error = /NOT_ALLOWED/.test(e.message) ? (root.HAMKKE_TV_KEY ? '이 TV 링크는 꺼졌거나 바뀌었습니다. 관리자에게 새 링크를 받아 주세요.' : 'TV 현황판 계정(또는 관리자)만 볼 수 있습니다.') : '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'; }
    paint(ctx, true);
  }
  // keep=true: 자료만 새로 그림(넘기기 시간은 그대로)
  function paint(ctx, keep) {
    const el = $('#tv'); if (!el) return stop();
    el.outerHTML = frame(ctx); bind(ctx);
    if (!keep || !slideT) { clearTimeout(slideT); slideT = paused ? null : setTimeout(() => { slide = (slide + 1) % SLIDES.length; slideT = null; paint(ctx); }, SLIDE_MS); }
  }
  function stop() { clearTimeout(slideT); clearInterval(clockT); clearInterval(dataT); slideT = clockT = dataT = null; }
  function bind(ctx) {
    root.document.querySelectorAll('[data-slide]').forEach(b => b.onclick = () => { slide = Number(b.dataset.slide); clearTimeout(slideT); slideT = null; paint(ctx); });
    const p = $('#tvPause'); if (p) p.onclick = () => { paused = !paused; clearTimeout(slideT); slideT = null; paint(ctx); };
    const lo = $('#tvLogout'); if (lo) lo.onclick = async () => { if (await ctx.ask('로그아웃', '이 TV에서 로그아웃합니다. 다시 켜려면 이름과 코드가 필요합니다.', '로그아웃')) { stop(); await store.signOut(); } };
  }
  Pages.tv = {
    label: 'TV 현황판',
    render(ctx) { return frame(ctx); },
    bind(ctx) {
      stop(); bind(ctx); fetchData(ctx);
      clockT = setInterval(() => { if (!$('#tv')) return stop(); const c = clock(), t = $('#tvTime'), d = $('#tvDate'); if (t) t.textContent = c.time; if (d) d.textContent = c.date; }, 15000);
      dataT = setInterval(() => fetchData(ctx), DATA_MS);
      try { root.navigator.wakeLock?.request?.('screen').catch(() => { }); } catch (_) { } // 화면이 꺼지지 않게(되는 기기만)
    },
  };
  Pages.tvset = {
    label: 'TV 현황판',
    render(ctx) {
      const hide = (ctx.state.settings || []).find(x => x.id === 'tv')?.showNames === false;
      return `<div class="eyebrow">통계</div><h1 class="page-title">TV 현황판</h1>
      <ol class="flow"><li>"담당자"에서 역할 <b>TV 현황판</b>으로 계정 만들기</li><li>TV 브라우저에서 받은 링크 열기</li><li>저절로 넘어가며 보임</li></ol>
      <section class="card"><h2>TV 주소</h2><p class="muted small">TV 브라우저에서 이 주소를 열고, TV 계정의 이름과 코드로 한 번 로그인하면 계속 보입니다.</p><div class="code-box"><span class="code" id="tvUrl">${esc(new URL('?for=tv', location.href.split('?')[0].split('#')[0]).href)}</span><button type="button" id="tvUrlCopy">복사</button></div></section><section class="card"><h2>TV에 보이는 것</h2>
        <p class="muted">심방 현황(교구별 돌봄 비율, 심방사역자별 이번 주 연락과 보고), 새가족 단계(단계마다 이름), 새가족교육 4과목(이수·결석·보강·미수강)을 20초마다 번갈아 보여 주고, 3분마다 새 자료를 불러옵니다.</p>
        <p class="notice small">TV 계정은 서버에서 <b>보기 전용</b>입니다. 아무것도 고치거나 저장할 수 없고, 전화번호·생일·연락 메모·기도제목·소통 메모·사랑방 이름은 서버가 아예 보내지 않습니다.</p>
        <form id="tvForm" class="stack"><label class="check"><input type="checkbox" name="hideNames" ${hide ? 'checked' : ''}> TV에서 성도 이름 가리기 <span class="muted small">(켜면 "김○○"처럼 보임 · 외부 손님이 드나드는 곳에서만)</span></label>
          <div class="acts"><button class="primary">저장</button></div></form></section>
      <section class="card"><h2>미리 보기</h2><div class="tv-preview">${Pages.tv.render(ctx)}</div></section>`;
    },
    bind(ctx) {
      const cp = $('#tvUrlCopy'); if (cp) cp.onclick = e => root.UI.copyText($('#tvUrl').textContent, e.target); $('#tvForm').onsubmit = async e => {
        e.preventDefault(); const showNames = new FormData(e.target).get('hideNames') !== 'on';
        await ctx.commit(s => { const r = s.settings.find(x => x.id === 'tv'); if (r) r.showNames = showNames; else s.settings.push({ id: 'tv', showNames }); }, showNames ? 'TV에 이름을 그대로 보입니다.' : 'TV에 이름을 가려서 보입니다.');
      };
      Pages.tv.bind(ctx);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
