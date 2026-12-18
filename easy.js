/* 함께 돌봄 5.2 — 쉬운 화면: 심방사역자·새가족위원(어르신)이 휴대폰에서 큰 단추 몇 개로 쓰는 첫 화면.
   "자세한 화면"과 같은 자료·같은 서버 규칙을 씁니다. 화면만 단순하게 바꾼 것이고, 권한은 서버가 판정합니다.
   문자: 문자 앱을 열어 줄 뿐이며 "보냄"으로 기록하지 않습니다(실제로 보냈는지 앱은 알 수 없음). */
(function (root) {
  'use strict';
  const { $, $$, esc, toast, dialog, closeDialog, ask } = root.UI;
  const C = root.MinistryCore, K = root.CareCore, M = root.Messages, N = root.NewcomerCore;
  const Pages = root.HamkkePages = root.HamkkePages || {};
  const uid = () => (root.crypto?.randomUUID ? root.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const today = () => C.iso(K.now());
  const ago = d => { const n = K.daysBetween(d, today()); return n <= 0 ? '오늘' : n === 1 ? '어제' : n + '일 전'; };
  const SHOW = 8; // 한 묶음에 처음 보이는 분 수(나머지는 "더 보기")
  const opened = new Set();

  // ── 공통: 큰 단추 줄(전화 · 문자 · 기록)
  function acts(p, recKey) {
    const has = !!p.phone;
    return `<div class="easy-acts">
      ${has ? `<a class="button big" href="${M.telHref(p.phone)}">전화</a><button type="button" class="big" data-esms="${esc(p.id)}">문자</button>` : '<button type="button" class="big" disabled>전화</button><button type="button" class="big" disabled>문자</button>'}
      <button type="button" class="big primary" data-${recKey}="${esc(p.id)}">기록</button></div>`;
  }
  function group(key, title, hint, rows) {
    const all = opened.has(key), list = all ? rows : rows.slice(0, SHOW);
    return `<section class="easy-group"><h2>${esc(title)} <span class="chip">${rows.length}</span></h2>${hint ? `<p class="muted small">${esc(hint)}</p>` : ''}
      ${rows.length ? list.join('') + (rows.length > SHOW && !all ? `<button type="button" class="easy-more" data-emore="${key}">${rows.length - SHOW}명 더 보기</button>` : '') : '<p class="muted">없습니다.</p>'}</section>`;
  }
  function tiles(items) { return `<nav class="easy-tiles" aria-label="다른 일">${items.map(([go, label, sub]) => `<button type="button" data-go="${go}"><b>${esc(label)}</b><span>${esc(sub)}</span></button>`).join('')}</nav>`; }
  const hello = ctx => `<div class="easy-hello"><h1>${esc(ctx.me.name || '')} 님, 평안하세요</h1><p class="muted">${esc(today())} · ${esc(ctx.me.district || '')}</p></div>`;

  // ── 문자: 예문 하나를 누르면 이름·서명이 들어간 채로 문자 앱이 열립니다.
  function smsDialog(ctx, pid, ministry) {
    const p = ctx.state.people.find(x => x.id === pid); if (!p || !p.phone) return;
    const tpls = M.templatesFor(ctx.state, ministry), sender = M.loadSender(ctx.me), phone = M.isPhone();
    const body = dialog(p.name + ' 님께 문자', `<p class="muted small">보낼 문자를 누르면 문자 앱이 열립니다. 문자 앱에서 내용을 확인하고 <b>보내기</b>를 눌러 주세요.</p>
      <div class="easy-tpls">${tpls.map(t => `<button type="button" class="big" data-etpl="${esc(t.key)}"><b>${esc(t.label || t.key)}</b><span>${esc(M.fill(t.text, p).slice(0, 26))}…</span></button>`).join('')}</div>
      ${phone ? '' : '<p class="notice small">컴퓨터에서는 문자 앱이 열리지 않을 수 있습니다. 그럴 때는 휴대폰에서 보내 주세요.</p>'}
      <div class="acts"><button type="button" class="quiet" id="eSmsClose">닫기</button></div>`);
    $('#eSmsClose', body).onclick = closeDialog;
    $$('[data-etpl]', body).forEach(b => b.onclick = () => {
      const t = tpls.find(x => x.key === b.dataset.etpl); if (!t) return;
      closeDialog(); root.location.href = M.smsHref(p.phone, M.compose(t.text, p, sender));
      toast('문자 앱을 열었습니다. 보내기는 문자 앱에서 눌러 주세요.');
    });
  }

  // ── 심방사역자: 연락 기록(결과 단추 셋 + 한 줄)
  const QUICK = [['통화 완료', '통화함'], ['방문 완료', '방문함'], ['부재', '안 받으심']];
  function quickVisit(ctx, pid) {
    const p = ctx.state.people.find(x => x.id === pid); if (!p) return;
    let pick = '';
    const body = dialog(p.name + ' · 연락 기록', `<form id="eVisit" class="stack">
      <div class="easy-result" role="radiogroup" aria-label="어떻게 하셨어요?">${QUICK.map(([v, l]) => `<button type="button" class="big" role="radio" aria-checked="false" data-eres="${esc(v)}">${esc(l)}</button>`).join('')}</div>
      <label>한 줄 메모 <span class="muted small">(선택 · 건강·가정사 자세한 내용은 쓰지 않기)</span><input name="memo" maxlength="200" autocomplete="off"></label>
      <details class="more"><summary>더 적기 (기도제목 · 다음 연락일)</summary><div class="stack">
        <label>기도제목<textarea name="prayer" maxlength="500" rows="2"></textarea></label>
        <label>다음 연락 예정일<input type="date" name="nextDate" min="${today()}"></label></div></details>
      <div class="acts"><button type="button" class="quiet big" id="eVisitCancel">취소</button><button class="primary big" id="eVisitSave" disabled>저장</button></div></form>`);
    $$('[data-eres]', body).forEach(b => b.onclick = () => {
      pick = b.dataset.eres; $$('[data-eres]', body).forEach(x => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
      $('#eVisitSave', body).disabled = false;
    });
    $('#eVisitCancel', body).onclick = closeDialog;
    $('#eVisit', body).onsubmit = async e => {
      e.preventDefault(); if (!pick) return toast('통화함 · 방문함 · 안 받으심 중 하나를 눌러 주세요.');
      const f = new FormData(e.target), last = K.lastVisit(ctx.state, pid);
      const v = { id: uid(), personId: pid, authorId: ctx.me.userId, authorName: ctx.me.name, createdAt: K.now().toISOString(), date: today(), result: pick,
        affiliation: last?.affiliation || K.AFFILIATION[0], careNeed: K.CARE_NEED[0], memo: String(f.get('memo') || '').trim(),
        prayer: String(f.get('prayer') || '').trim(), prayerInReport: true, nextDate: f.get('nextDate') || '' };
      closeDialog(); await ctx.commit(s => { s.visits.push(v); }, '기록했습니다.');
    };
  }
  function visitRow(ctx, p, tag) {
    const v = K.lastVisit(ctx.state, p.id);
    return `<article class="easy-person"><div class="easy-name"><b>${esc(p.name)}</b>${tag ? ` <span class="chip warn">${esc(tag)}</span>` : ''}</div>
      <p class="muted small">${v ? `마지막 연락 ${esc(ago(v.date))} · ${esc(v.authorName || '')} · ${esc(v.result)}` : '아직 연락 기록이 없습니다'}</p>${acts(p, 'evisit')}</article>`;
  }
  Pages.easy = {
    label: '쉬운 화면',
    render(ctx) {
      const s = ctx.state;
      const bdays = K.carePeople(s).map(p => ({ p, d: C.birthdayDistance(p, today()) })).filter(x => x.d !== null && x.d >= 0 && x.d <= 7).sort((a, b) => a.d - b.d);
      const due = K.dueRecontacts(s), seen = new Set([...bdays.map(x => x.p.id), ...due.map(x => x.p.id)]);
      const long = K.longNoContact(s).filter(x => !seen.has(x.p.id));
      const w = K.reportWindow(0), pending = !K.latestReport(s, 'visit', ctx.me.userId, w.key) && K.visitDraft(s, ctx.me, w).rows.length;
      return `${hello(ctx)}
      ${pending ? `<button type="button" class="easy-banner" data-go="report"><b>지난주 심방 보고를 승인해 주세요</b><span>주일 10시에 초안이 만들어졌습니다 →</span></button>` : ''}
      ${group('bday', '생일인 분', '오늘부터 7일 안', bdays.map(x => visitRow(ctx, x.p, x.d === 0 ? '오늘 생일' : x.d + '일 뒤 생일')))}
      ${group('due', '다시 연락드릴 분', '연락하기로 한 날이 된 분', due.map(x => visitRow(ctx, x.p, '예정 ' + x.v.nextDate.slice(5))))}
      ${group('long', '오래 연락 못 드린 분', `통화·방문이 ${K.settings(s).longDays}일 넘게 없는 분`, long.map(x => visitRow(ctx, x.p, x.days !== null ? x.days + '일째' : '기록 없음')))}
      ${tiles([['people', '교구 성도 전체', '이름으로 찾기'], ['message', '여러 분께 문자', '한 번에 고르기'], ['report', '주일 보고', '지난주 보고 보기 · 승인']])}`;
    },
    bind(ctx) { bindCommon(ctx, 'visit'); $$('[data-evisit]').forEach(b => b.onclick = () => quickVisit(ctx, b.dataset.evisit)); },
  };

  // ── 새가족위원: 새가족마다 "다음 할 일" 하나와 [했어요]
  const NEXT_HINT = { welcomeCall: '환영 전화를 드려 주세요', groupInvite: '교구 단톡방에 초대해 주세요', education: '새가족교육 4과목을 듣고 계십니다', matching: '양육도우미를 기다리는 중입니다(새가족 관리자)',
    fellowship: '새사귐반(8주)을 하고 계십니다', friends: '교구 프렌즈 모임에 오시도록 도와주세요', loveGroup: '사랑방에 연결해 주세요', settled: '정착을 확인해 주세요' };
  function newRow(ctx, p) {
    const s = ctx.state, st = N.stages(s, p), nx = N.nextStage(st), weeks = N.weeksSince(p, today()), late = st.some(x => x.overdue);
    const wDone = C.completed(s, p.id, 'welcome'), fDone = C.completed(s, p.id, 'fellowship'), names = N.courses(s);
    let action = '';
    if (!nx) action = '<p class="muted small">정착 확인을 마쳤습니다. 교구 목사님이 인계를 받으시면 목록에서 빠집니다.</p>';
    else if (N.MANUAL.includes(nx.key)) action = `<button type="button" class="big primary easy-done" data-edone="${esc(p.id)}" data-key="${nx.key}">${esc(nx.label)} 했어요</button>`;
    else if (nx.key === 'education') {
      const next = [1, 2, 3, 4].find(i => !wDone.has(String(i)));
      action = `<div class="easy-dots" aria-label="4과목 ${wDone.size}/4">${[1, 2, 3, 4].map(i => `<span class="${wDone.has(String(i)) ? 'on' : ''}">${i}</span>`).join('')}</div>
        ${next ? `<button type="button" class="big easy-done" data-eedu="${esc(p.id)}" data-course="welcome" data-sub="${next}">${next}과 "${esc(names.welcome[next - 1])}" 들으셨어요</button>` : ''}`;
    } else if (nx.key === 'fellowship') {
      const next = [1, 2, 3, 4, 5, 6, 7, 8].find(i => !fDone.has(String(i)));
      action = `<div class="easy-dots eight" aria-label="새사귐 ${fDone.size}/8주">${[1, 2, 3, 4, 5, 6, 7, 8].map(i => `<span class="${fDone.has(String(i)) ? 'on' : ''}">${i}</span>`).join('')}</div>
        ${next ? `<button type="button" class="big easy-done" data-eedu="${esc(p.id)}" data-course="fellowship" data-sub="${next}">새사귐 ${next}주 했어요</button>` : ''}`;
    }
    return `<article class="easy-person${late ? ' late' : ''}"><div class="easy-name"><b>${esc(p.name)}</b>${weeks ? ` <span class="chip">${weeks}주째</span>` : ''}${late ? ' <span class="chip bad">늦어짐</span>' : ''}</div>
      <p class="easy-next"><span class="muted small">다음 할 일</span> ${esc(nx ? NEXT_HINT[nx.key] || nx.label : '인계 대기')}</p>${action}${acts(p, 'enrec')}</article>`;
  }
  async function markDone(ctx, pid, key) {
    const p = ctx.state.people.find(x => x.id === pid); if (!p) return;
    const label = N.STAGES.find(x => x.key === key)?.label || key;
    if (key === 'loveGroup') {
      const body = dialog(p.name + ' · 사랑방', `<form id="eLove" class="stack"><label>어느 사랑방에 연결되셨나요?<input name="name" maxlength="40" placeholder="예: 5-3 사랑방" required autocomplete="off"></label>
        <div class="acts"><button type="button" class="quiet big" id="eLoveCancel">취소</button><button class="primary big">저장</button></div></form>`);
      $('#eLoveCancel', body).onclick = closeDialog;
      $('#eLove', body).onsubmit = async e => { e.preventDefault(); const name = String(new FormData(e.target).get('name') || '').trim(); closeDialog();
        await ctx.commit(s => N.setMilestone(s, pid, key, { completedAt: today(), name }), '사랑방 연결을 기록했습니다.'); };
      return;
    }
    const msg = key === 'settled' ? `${p.name} 님의 정착을 오늘 날짜로 확인합니다. 교구 목사님 화면의 "인계 대기"에 나타납니다.` : `${p.name} 님의 "${label}"을(를) 오늘 한 것으로 기록할까요?`;
    if (!(await ask(label, msg, '기록하기'))) return;
    await ctx.commit(s => N.setMilestone(s, pid, key, { completedAt: today() }), `${label}을(를) 기록했습니다.`);
  }
  async function markEdu(ctx, pid, course, sub) {
    const p = ctx.state.people.find(x => x.id === pid); if (!p) return;
    const names = N.courses(ctx.state), title = course === 'welcome' ? `${sub}과 "${names.welcome[sub - 1]}"` : `새사귐 ${sub}주`;
    if (!(await ask('교육 기록', `${p.name} 님이 오늘 ${title}을(를) 마친 것으로 기록할까요?`, '기록하기'))) return;
    await ctx.commit(s => C.upsertEducation(s, { id: uid(), personId: pid, course, subject: String(sub), status: 'completed', date: today(), recordedBy: ctx.me.name }), `${title} 이수를 기록했습니다.`);
  }
  Pages.easyNew = {
    label: '쉬운 화면',
    render(ctx) {
      const s = ctx.state, w = K.reportWindow(0);
      const list = N.newcomers(s).filter(p => N.progressOf(s, p.id).status !== 'paused')
        .map(p => ({ p, st: N.stages(s, p) })).sort((a, b) => (b.st.some(x => x.overdue) - a.st.some(x => x.overdue)) || String(a.p.registeredAt || '').localeCompare(String(b.p.registeredAt || '')));
      const reqs = N.openRequests(s, ctx.me), pname = id => s.people.find(p => p.id === id)?.name || '';
      const pending = !K.latestReport(s, 'newcomer', ctx.me.userId, w.key) && N.newcomerDraft(s, ctx.me, w).rows.length;
      return `${hello(ctx)}
      ${pending ? `<button type="button" class="easy-banner" data-go="nreport"><b>지난주 새가족 보고를 승인해 주세요</b><span>주일 10시에 초안이 만들어졌습니다 →</span></button>` : ''}
      ${reqs.length ? `<section class="easy-group"><h2>목사님 확인 요청 <span class="chip warn">${reqs.length}</span></h2>${reqs.map(n => `<article class="easy-person"><div class="easy-name"><b>${esc(pname(n.personId))}</b> <span class="muted small">${esc(n.authorName || '')}</span></div><p>${esc(n.text)}</p><button type="button" class="big primary" data-eres2="${esc(n.id)}">확인했어요</button></article>`).join('')}</section>` : ''}
      ${group('new', '새가족', '위에서부터 차례로 챙겨 주세요(늦어진 분이 먼저)', list.map(x => newRow(ctx, x.p)))}
      ${tiles([['board', '새가족 현황판', '단계 · 자세히 보기'], ['attendance', '4과목 출석', '여러 분 한 번에'], ['message', '여러 분께 문자', '한 번에 고르기'], ['nreport', '주간 보고', '지난주 보고 · 승인']])}`;
    },
    bind(ctx) {
      bindCommon(ctx, 'new');
      $$('[data-edone]').forEach(b => b.onclick = () => markDone(ctx, b.dataset.edone, b.dataset.key));
      $$('[data-eedu]').forEach(b => b.onclick = () => markEdu(ctx, b.dataset.eedu, b.dataset.course, Number(b.dataset.sub)));
      $$('[data-enrec]').forEach(b => b.onclick = () => quickVisit(ctx, b.dataset.enrec));
      $$('[data-eres2]').forEach(b => b.onclick = () => { const id = b.dataset.eres2; ctx.commit(s => { const n = s.notes.find(x => x.id === id); if (n) N.resolveNote(n, ctx.me); }, '확인했습니다.'); });
    },
  };
  function bindCommon(ctx, ministry) {
    $$('[data-go]').forEach(b => b.onclick = () => ctx.go(b.dataset.go));
    $$('[data-emore]').forEach(b => b.onclick = () => { opened.add(b.dataset.emore); ctx.render(); });
    $$('[data-esms]').forEach(b => b.onclick = () => smsDialog(ctx, b.dataset.esms, ministry));
  }
  root.HamkkeEasy = { quickVisit, smsDialog, QUICK };
})(window);
