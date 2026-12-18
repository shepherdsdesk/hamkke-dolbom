/* 함께 돌봄 5.2 — 로그인 없는 TV 링크(…/#tv=열쇠).
   셔틀버스처럼 주소만 열면 현황판이 뜹니다. 열쇠는 관리자가 "통계 › TV 현황판"에서 만들고, 새로 만들거나 끄면 이전 링크는 바로 끊깁니다.
   열쇠는 주소의 # 뒤에 있어 서버(GitHub) 기록에 남지 않고, 서버에는 열쇠의 해시만 저장됩니다. 보이는 내용은 TV 계정과 같습니다(전화·메모·기도제목 없음). */
(function (root) {
  'use strict';
  const read = () => { try { const m = /[#&]tv=([0-9a-f]{32,128})/i.exec(root.location.hash || ''); return m ? m[1] : ''; } catch (_) { return ''; } };
  const key = read();
  if (key) { root.HAMKKE_TV_KEY = key; root.HAMKKE_NO_BOOT = true; } // 로그인 화면 대신 현황판만

  function bootPublic() {
    const UI = root.UI, store = root.HamkkeStore, Pages = root.HamkkePages || {};
    if (!Pages.tv) return;
    root.document.body.className = 'm-tv';
    try { root.document.title = '함께 돌봄 · TV 현황판'; } catch (_) { }
    const ctx = { me: { role: 'public', name: '' }, state: { settings: [] }, ask: UI.ask, toast: UI.toast };
    root.document.getElementById('app').innerHTML = Pages.tv.render(ctx);
    Pages.tv.bind(ctx);
  }
  if (key) root.addEventListener('DOMContentLoaded', bootPublic);

  // 서버 호출(로그인이 없어도 공개 키로 부름)
  function attach() {
    const store = root.HamkkeStore; if (!store || store.tvPublic) return;
    const rpc = (fn, body) => store.request('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify({ c: store.server().churchId, ...body }) });
    store.tvPublic = k => rpc('church_tv_public', { k });
    store.tvKeyNew = () => rpc('church_tv_key_new', {});
    store.tvKeyOff = () => rpc('church_tv_key_off', {});
    store.tvKeyStatus = () => rpc('church_tv_key_status', {});
  }
  attach();

  // 관리자 "통계 › TV 현황판"에 로그인 없는 링크 칸을 붙입니다. 링크(열쇠)는 만들 때 이 화면에서 한 번만 보입니다.
  const Pages = root.HamkkePages = root.HamkkePages || {};
  const base = Pages.tvset;
  if (base) {
    let shown = '';
    const linkOf = k => root.location.href.split('?')[0].split('#')[0] + '#tv=' + k;
    Pages.tvset = {
      ...base,
      render(ctx) {
        const esc = root.UI.esc;
        const card = `<section class="card"><h2>로그인 없는 TV 링크</h2>
          <p class="muted small">셔틀버스처럼 이 링크만 TV 브라우저에서 열면 바로 현황판이 뜹니다. 링크를 아는 사람은 누구나 볼 수 있으니 TV에만 넣어 두세요. 다른 곳에 퍼졌으면 "새 링크 만들기"를 누르면 이전 링크는 바로 끊깁니다.</p>
          ${shown ? `<div class="code-box"><span class="code" id="tvPubUrl">${esc(shown)}</span><button type="button" id="tvPubCopy">복사</button></div><p class="notice small">이 링크는 지금 이 화면에서만 보입니다. 복사해서 TV에서 여세요.</p>` : '<p class="small" id="tvPubState">확인 중…</p>'}
          <div class="acts"><button type="button" class="primary" id="tvPubNew">${shown ? '새 링크 다시 만들기' : '링크 만들기'}</button><button type="button" id="tvPubOff">링크 끄기</button></div></section>`;
        return base.render(ctx).replace('<section class="card"><h2>TV 주소</h2>', card + '<section class="card"><h2>TV 주소</h2>');
      },
      bind(ctx) {
        base.bind(ctx);
        const $ = root.UI.$, store = root.HamkkeStore;
        const st = $('#tvPubState');
        if (st) store.tvKeyStatus().then(s => { st.textContent = s && s.on ? '링크가 켜져 있습니다(만든 날: ' + String(s.createdAt || '').slice(0, 10) + '). 링크 주소를 다시 보려면 새로 만들어야 합니다.' : '아직 링크가 없습니다.'; }).catch(e => { st.textContent = e.message; });
        const cp = $('#tvPubCopy'); if (cp) cp.onclick = e => root.UI.copyText($('#tvPubUrl').textContent, e.target);
        $('#tvPubNew').onclick = async () => {
          if (!(await ctx.ask('TV 링크 만들기', '새 링크를 만들면 이전에 만든 링크는 바로 끊깁니다. 만들까요?', '만들기'))) return;
          try { shown = linkOf(await store.tvKeyNew()); ctx.render(); } catch (e) { ctx.toast(e.message); }
        };
        $('#tvPubOff').onclick = async () => {
          if (!(await ctx.ask('TV 링크 끄기', '링크를 끄면 그 링크로 보던 TV에 현황판이 더 이상 나오지 않습니다.', '끄기', true))) return;
          try { await store.tvKeyOff(); shown = ''; ctx.toast('TV 링크를 껐습니다.'); ctx.render(); } catch (e) { ctx.toast(e.message); }
        };
      },
    };
  }
})(window);
