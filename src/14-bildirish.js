
/* =====================================================================
   18. BILDIRISHNOMALAR (🔔)
   Sotuvchidan xabar, sinov va obuna eslatmalari ekranni egallamaydi —
   qo‘ng‘iroqchaga tushadi. Yangilar eng ko‘pi 5 ta: 6-chisi kelsa, eng eskisi
   «O‘qilganlar»ga o‘tadi. «O‘qildi» bosilgani ham shu yerga tushadi va
   o‘chirilmaydi (oxirgi 100 tasi). Har xodimga alohida.
   ===================================================================== */
const BILD_MAX = 5, BILD_ARXIV = 100;
const Bild = {
  kalit: () => `${SOZLAMALAR.omborKaliti}-bild-${DB.litsenziya.markazId || "m"}-${(men() || {}).id || "x"}`,
  // l — yangi (o‘qilmagan, eng ko‘pi 5); arxiv — o‘qilganlar (eng ko‘pi 100); idlar — ko‘rilgan idlar (qayta chiqmasin)
  ol() {
    let d; try { d = JSON.parse(Mahalliy.ol(this.kalit()) || "{}"); } catch (e) { d = {}; }
    const l = Array.isArray(d.l) ? d.l : [], arxiv = Array.isArray(d.arxiv) ? d.arxiv : [];
    const idlar = Array.isArray(d.idlar) ? d.idlar : (Array.isArray(d.oqilgan) ? d.oqilgan.filter(x => typeof x === "string") : []);
    return { l, arxiv, idlar };
  },
  saqla(d) { Mahalliy.qoy(this.kalit(), JSON.stringify({ l: d.l, arxiv: d.arxiv.slice(0, BILD_ARXIV), idlar: d.idlar.slice(0, 400) })); },
  royxat() { return this.ol().l; },
  arxiv() { return this.ol().arxiv; },
  soni() { return this.ol().l.length; },
  arxivga(d, x) { d.arxiv = [{ ...x, oqildi: Date.now() }, ...d.arxiv.filter(y => y.id !== x.id)].slice(0, BILD_ARXIV); },
  // Bir xil id ikki marta qo‘shilmaydi
  qosh(x) {
    const d = this.ol();
    if (d.l.some(y => y.id === x.id) || d.idlar.includes(x.id)) return false;
    d.l.unshift({ vaqt: Date.now(), ...x });
    d.idlar = [x.id, ...d.idlar];
    // 6-chi kelsa, eng eski yangi xabar «O‘qilganlar»ga o‘tadi — yo‘qolmaydi
    d.l.slice(BILD_MAX).reverse().forEach(y => this.arxivga(d, y));
    d.l = d.l.slice(0, BILD_MAX);
    this.saqla(d); return true;
  },
  oqildi(id) {
    const d = this.ol(), x = d.l.find(y => y.id === id);
    if (!x) return;
    d.l = d.l.filter(y => y.id !== id);
    this.arxivga(d, x);
    this.saqla(d);
  },
  hammasi() { const d = this.ol(); d.l.slice().reverse().forEach(x => this.arxivga(d, x)); d.l = []; this.saqla(d); },
};
const qisqaXesh = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

// Manbalardan bildirishnoma yig‘ish (render oldidan chaqiriladi)
function bildYigish() {
  if (!men() || DB.meta.demo) return;
  const L = litsenziyaHolati(), x = DB.litsenziya.xabar;
  if (x) Bild.qosh({ id: "srv:" + qisqaXesh(x), sarlavha: "Sotuvchidan xabar", matn: x, ic: "message" });
  if (mumkin("lidlar")) LD().filter(l => l.manba === "Telegram bot" && l.holat === "yangi" && l.yaratildi > Date.now() - 3 * 864e5).slice(-3)
    .forEach(l => Bild.qosh({ id: "lid:" + l.id, sarlavha: "Botdan yangi ariza", matn: `${l.ism} · ${l.tel}${l.qiziqish ? " · " + l.qiziqish : ""}`, ic: "funnel", act: "bild-lid", tugma: "Lidlarga o‘tish" }));
  // Sotuvchi admin paneldan yordam uchun kirgan bo‘lsa — direktorga
  const yt = (DB.sozlamalar.yordamTarix || []).slice(-1)[0];
  if (yt && direktorMi() && !(typeof Yordam !== "undefined" && Yordam.faol) && yt.vaqt > Date.now() - 7 * 864e5)
    Bild.qosh({ id: "yordam:" + yt.vaqt, sarlavha: "Sotuvchi tizimga kirdi", matn: `${bildVaqt(yt.vaqt)} — sotuvchi yordam uchun markazingiz tizimiga direktor sifatida kirdi.`, ic: "lock" });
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

function bildOyna(tab = UI.bildTab || "yangi") {
  UI.bildTab = tab;
  const l = Bild.royxat(), ar = Bild.arxiv(), yangi = tab === "yangi";
  const qator = (x, oqilgan) => `<div class="bild-qator ${oqilgan ? "oqilgan" : ""}">
        <span class="bild-ic">${icon(x.ic || "message", 20)}</span>
        <div class="bild-mat"><b>${esc(x.sarlavha)}</b><div>${esc(x.matn)}</div><span class="muted sm">${bildVaqt(x.vaqt)}</span>
          ${x.act ? `<div><button class="btn btn-soft btn-sm" data-act="${x.act}" style="margin-top:6px">${esc(x.tugma || "Ochish")}</button></div>` : ""}</div>
        ${oqilgan ? "" : `<button class="btn btn-ghost btn-sm" data-act="bild-oqildi" data-id="${esc(x.id)}">${icon("check2", 16)} O‘qildi</button>`}</div>`;
  const ichi = yangi
    ? (l.length ? `<div class="bild-royxat">${l.map(x => qator(x, false)).join("")}</div>`
      : `<div class="bosh-holat" style="padding:24px 0"><div class="bh-ic">${icon("bell", 28)}</div><h3>Yangi bildirishnoma yo‘q</h3></div>`)
    : (ar.length ? `<div class="bild-royxat">${ar.map(x => qator(x, true)).join("")}</div>`
      : `<div class="bosh-holat" style="padding:24px 0"><div class="bh-ic">${icon("check2", 28)}</div><h3>O‘qilgan xabar hali yo‘q</h3></div>`);
  Modal.och(`<div id="bild-oyna"><div class="qator-orasi" style="margin-bottom:6px"><h2 class="sheet-h" style="margin:0">Bildirishnomalar</h2>
      ${yangi && l.length > 1 ? `<button class="btn btn-ghost btn-sm" data-act="bild-hammasi">${icon("check2", 16)} Hammasi o‘qildi</button>` : ""}</div>
    <div class="chiplar bild-tab"><button class="chip" data-act="bild-tab" data-v="yangi" aria-pressed="${yangi}">Yangi <span class="son">${l.length}</span></button>
      <button class="chip" data-act="bild-tab" data-v="arxiv" aria-pressed="${!yangi}">O‘qilganlar <span class="son">${ar.length}</span></button></div>
    ${ichi}
    <p class="muted sm" style="margin:10px 0 0">${yangi ? `Yangi xabarlar eng ko‘pi ${BILD_MAX} ta turadi: 6-chisi kelsa, eng eskisi «O‘qilganlar»ga o‘tadi.` : `O‘qilgan xabarlar shu yerda saqlanadi (oxirgi ${BILD_ARXIV} tasi).`}</p>
    <div class="sheet-actions"><button class="btn btn-ghost" data-act="modal-yop">Yopish</button></div></div>`);
}
const bildVaqt = t => { const d = new Date(t), b = new Date(); const s = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; return d.toDateString() === b.toDateString() ? `Bugun, ${s}` : `${sanaMatn(d.toISOString().slice(0, 10))}, ${s}`; };

Object.assign(AMALLAR, {
  "bild-och": () => bildOyna("yangi"),
  "bild-tab": el => bildOyna(el.dataset.v),
  "bild-lid": () => { Modal.yop(); ot("lidlar"); },
  "bild-oqildi": el => { Bild.oqildi(el.dataset.id); render(); bildOyna("yangi"); },
  "bild-hammasi": () => { Bild.hammasi(); render(); bildOyna("arxiv"); toast("Hammasi «O‘qilganlar»ga o‘tdi"); },
});
