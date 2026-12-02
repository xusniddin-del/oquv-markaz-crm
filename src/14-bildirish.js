
/* =====================================================================
   18. BILDIRISHNOMALAR (🔔)
   Sotuvchidan xabar, sinov va obuna eslatmalari ekranni egallamaydi —
   qo‘ng‘iroqchaga tushadi. «O‘qildi» bosilsa o‘chadi. Eng ko‘pi 5 ta:
   yangisi kelsa, eng eskisi chiqib ketadi. Har xodimga alohida.
   ===================================================================== */
const BILD_MAX = 5;
const Bild = {
  kalit: () => `${SOZLAMALAR.omborKaliti}-bild-${DB.litsenziya.markazId || "m"}-${(men() || {}).id || "x"}`,
  ol() { try { const d = JSON.parse(Mahalliy.ol(this.kalit()) || "{}"); return { l: Array.isArray(d.l) ? d.l : [], oqilgan: Array.isArray(d.oqilgan) ? d.oqilgan : [] }; } catch (e) { return { l: [], oqilgan: [] }; } },
  saqla(d) { Mahalliy.qoy(this.kalit(), JSON.stringify(d)); },
  royxat() { return this.ol().l; },
  soni() { return this.ol().l.length; },
  // Bir xil id ikki marta qo‘shilmaydi; o‘qilgani qayta chiqmaydi
  qosh(x) {
    const d = this.ol();
    if (d.l.some(y => y.id === x.id) || d.oqilgan.includes(x.id)) return false;
    d.l.unshift({ vaqt: Date.now(), ...x });
    // 5 tadan oshgani chiqib ketadi va qayta qo‘shilmaydi
    d.l.slice(BILD_MAX).forEach(y => { d.oqilgan = [y.id, ...d.oqilgan.filter(z => z !== y.id)].slice(0, 40); });
    d.l = d.l.slice(0, BILD_MAX);
    this.saqla(d); return true;
  },
  oqildi(id) {
    const d = this.ol();
    d.l = d.l.filter(y => y.id !== id);
    d.oqilgan = [id, ...d.oqilgan.filter(y => y !== id)].slice(0, 40);
    this.saqla(d);
  },
  hammasi() { this.ol().l.forEach(x => this.oqildi(x.id)); },
};
const qisqaXesh = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

// Manbalardan bildirishnoma yig‘ish (render oldidan chaqiriladi)
function bildYigish() {
  if (!men() || DB.meta.demo) return;
  const L = litsenziyaHolati(), x = DB.litsenziya.xabar;
  if (x) Bild.qosh({ id: "srv:" + qisqaXesh(x), sarlavha: "Sotuvchidan xabar", matn: x, ic: "message" });
  if (mumkin("lidlar")) LD().filter(l => l.manba === "Telegram bot" && l.holat === "yangi" && l.yaratildi > Date.now() - 3 * 864e5).slice(-3)
    .forEach(l => Bild.qosh({ id: "lid:" + l.id, sarlavha: "Botdan yangi ariza", matn: `${l.ism} · ${l.tel}${l.qiziqish ? " · " + l.qiziqish : ""}`, ic: "funnel", act: "bild-lid", tugma: "Lidlarga o‘tish" }));
  if (direktorMi()) {
    const aloqa = DB.litsenziya.tolovYoqilgan ? "Davom ettirish uchun tarif tanlab to‘lang." : `Davom ettirish uchun sotuvchiga murojaat qiling${SOZLAMALAR.sotuvchi.tel ? `: ${SOZLAMALAR.sotuvchi.tel}` : "."}`;
    if (L.tur === "sinov" && L.qoldi !== null && L.qoldi <= SOZLAMALAR.sinovKun)
      Bild.qosh({ id: "sinov:" + bugun(), sarlavha: `Bepul sinov: ${L.qoldi === 0 ? "bugun oxirgi kun" : `${L.qoldi} kun qoldi`}`, matn: `${sanaMatn(L.tugash)} gacha. ${aloqa}`, ic: "gift", act: "litsenziya-och", tugma: "Tarif tanlash" });
    else if (L.tur === "faol" && L.qoldi <= 7)
      Bild.qosh({ id: "obuna:" + bugun(), sarlavha: `Obuna ${L.qoldi === 0 ? "bugun" : `${L.qoldi} kundan keyin`} tugaydi`, matn: `${sanaMatn(L.tugash)}. ${aloqa}`, ic: "alert", act: "litsenziya-och", tugma: "Uzaytirish" });
  }
}

function bildTugma() {
  const n = Bild.soni();
  return `<button class="icon-btn bild-btn" data-act="bild-och" aria-label="Bildirishnomalar${n ? `: ${n} ta yangi` : ""}">${icon("bell", 20)}${n ? `<span class="bild-son">${n}</span>` : ""}</button>`;
}

function bildOyna() {
  const l = Bild.royxat();
  Modal.och(`<div id="bild-oyna"><div class="qator-orasi" style="margin-bottom:6px"><h2 class="sheet-h" style="margin:0">Bildirishnomalar</h2>
      ${l.length > 1 ? `<button class="btn btn-ghost btn-sm" data-act="bild-hammasi">${icon("check2", 16)} Hammasi o‘qildi</button>` : ""}</div>
    ${l.length ? `<div class="bild-royxat">${l.map(x => `<div class="bild-qator">
        <span class="bild-ic">${icon(x.ic || "message", 20)}</span>
        <div class="bild-mat"><b>${esc(x.sarlavha)}</b><div>${esc(x.matn)}</div><span class="muted sm">${bildVaqt(x.vaqt)}</span>
          ${x.act ? `<div><button class="btn btn-soft btn-sm" data-act="${x.act}" style="margin-top:6px">${esc(x.tugma || "Ochish")}</button></div>` : ""}</div>
        <button class="btn btn-ghost btn-sm" data-act="bild-oqildi" data-id="${esc(x.id)}">${icon("check2", 16)} O‘qildi</button></div>`).join("")}</div>
      <p class="muted sm" style="margin:10px 0 0">Eng ko‘pi ${BILD_MAX} ta saqlanadi — yangisi kelsa, eng eskisi o‘chadi.</p>`
    : `<div class="bosh-holat" style="padding:24px 0"><div class="bh-ic">${icon("bell", 28)}</div><h3>Yangi bildirishnoma yo‘q</h3></div>`}
    <div class="sheet-actions"><button class="btn btn-ghost" data-act="modal-yop">Yopish</button></div></div>`);
}
const bildVaqt = t => { const d = new Date(t), b = new Date(); const s = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; return d.toDateString() === b.toDateString() ? `Bugun, ${s}` : `${sanaMatn(d.toISOString().slice(0, 10))}, ${s}`; };

Object.assign(AMALLAR, {
  "bild-och": () => bildOyna(),
  "bild-lid": () => { Modal.yop(); ot("lidlar"); },
  "bild-oqildi": el => { Bild.oqildi(el.dataset.id); render(); if (Bild.soni()) bildOyna(); else Modal.yop(); },
  "bild-hammasi": () => { Bild.hammasi(); render(); Modal.yop(); toast("Hammasi o‘qildi"); },
});
