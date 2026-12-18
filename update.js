/* 함께 돌봄 — 새 버전 알아채기. 앱을 다시 설치하지 않아도 됩니다.
   게시할 때마다 version.txt가 바뀝니다. 켜 둔 앱은 10분마다(그리고 화면을 다시 볼 때) 이 파일만 살짝 확인합니다.
   바뀌었으면: 사역자 화면은 "새 버전이 있습니다 · 새로 고침" 띠를 보여 주고(쓰던 내용이 있을 수 있어 저절로 바꾸지 않음),
   TV 현황판은 아무도 누르지 않으므로 저절로 새로 고칩니다. 성도 자료와는 상관없는 작은 글자 파일입니다. */
(function (root) {
  'use strict';
  if (root.HAMKKE_DEMO || !root.fetch || !root.document) return;
  let first = null, busy = false, shown = false;
  async function check() {
    if (busy) return; busy = true;
    try {
      const r = await root.fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const v = (await r.text()).trim();
      if (!v) return;
      if (first === null) { first = v; return; }
      if (v === first || shown) return;
      const tv = root.document.body && root.document.body.classList.contains('m-tv');
      if (tv) { root.location.reload(); return; }
      shown = true;
      if (root.HamkkeApp && root.HamkkeApp.showUpdate) root.HamkkeApp.showUpdate();
    } catch (_) { } finally { busy = false; }
  }
  check();
  root.setInterval(check, 10 * 60000);
  root.document.addEventListener('visibilitychange', () => { if (root.document.visibilityState === 'visible') check(); });
  root.HamkkeUpdate = { check };
})(window);
