
/* =====================================================================
   19. LAVOZIMLAR, RUXSATLAR VA ISH VAQTI
   Direktor lavozim yaratadi (Administrator, Ustoz, Kassir, ...) va har biriga:
   — qaysi bo‘limlarni ko‘radi,
   — qaysi amallarni bajara oladi (to‘lov qabul, davomat, oylikni ko‘rish...),
   — tizimga qaysi kunlari, soat nechadan nechagacha kira oladi.
   Lavozimlar DB.sozlamalar.lavozimlar da saqlanadi (bulut orqali hamma qurilmaga).
   Direktor hamma narsani ko‘radi va cheklanmaydi.
   ===================================================================== */
const AMAL_NOMI = {
  tolovQabul:   "To‘lov qabul qilish",
  moliyaKorish: "Tushum, qarzlar va hisobotlarni ko‘rish",
  xarajat:      "Xarajat kiritish",
  oylikTolash:  `${katta(T.oqituvchi)}larga oylik berish`,
  oylikKorish:  "O‘z oyligini ko‘rish",
  davomat:      "Davomat olish va darsni bekor qilish",
  oquvchiQosh:  `${katta(T.oquvchi)} qo‘shish va tahrirlash`,
  oquvchiOchir: `${katta(T.oquvchi)}ni o‘chirish`,
  importExcel:  "Excel’dan yuklash va ommaviy amallar",
  kursGuruh:    `Kurs va ${T.guruh} ochish, tahrirlash`,
  eksport:      "Ma’lumotni Excel’ga yuklab olish",
};
// Amal tugmasi → kerakli ruxsat
const AMAL_RUXSAT = {
  tolovQabul: ["tolovga", "tolov-forma"],
  tolovOchir: ["t-ochir", "t-tahrir", "t-tahrir-forma", "xarajat-ochir"],   // faqat direktor
  xarajat: ["xarajat-yangi", "xarajat-forma"],
  oylikTolash: ["oylik-tola", "oylik-forma"],
  davomat: ["dav-belgi", "dav-baho", "dav-hammasi", "dav-saqla", "dav-bekor", "dav-bekor-qaytar", "bekor-forma"],
  oquvchiQosh: ["oq-yangi", "oq-tahrir", "oquvchi-forma", "azolik-yangi", "azolik-tahrir", "azolik-ketdi", "azolik-forma", "lid-oquvchi"],
  oquvchiOchir: ["oq-ochir", "om-ochir"],
  importExcel: ["import", "import-kurs", "import-guruh", "import-tasdiq", "om-kochir", "om-kochir-ok", "om-chiqar", "om-oxirgi"],
  kursGuruh: ["kurs-yangi", "kurs-tahrir", "kurs-forma", "kurs-ochir", "guruh-yangi", "guruh-tahrir", "guruh-forma", "guruh-holat", "guruh-ochir", "guruh-kursga"],
  eksport: ["csv"],
};
const FAQAT_DIREKTOR = ["tolovOchir"];
const KUN_QISQA = ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];   // getDay() tartibida
const HAMMA_AMAL = Object.fromEntries(Object.keys(AMAL_NOMI).map(k => [k, true]));
// Avvalgi qattiq lavozimlardan boshlang‘ich ruxsatlar
const LAVOZIM_ASL = [
  { id: "admin", nom: "Administrator", turi: "xodim", bolimlar: SOZLAMALAR.huquqlar.admin, amallar: { ...HAMMA_AMAL, tolovOchir: false, oylikTolash: false, oylikKorish: false, oquvchiOchir: false } },
  { id: "menejer", nom: "Sotuv menejeri", turi: "xodim", bolimlar: SOZLAMALAR.huquqlar.menejer, amallar: { oquvchiQosh: true } },
  { id: "kassir", nom: "Kassir", turi: "xodim", bolimlar: SOZLAMALAR.huquqlar.kassir, amallar: { tolovQabul: true, moliyaKorish: true, xarajat: true } },
  { id: "oqituvchi", nom: katta(T.oqituvchi), turi: "oqituvchi", bolimlar: SOZLAMALAR.huquqlar.oqituvchi, amallar: { davomat: true, oylikKorish: true } },
];
const vaqtAsl = () => ({ yoqilgan: false, dan: "08:00", gacha: "20:00", kunlar: [1, 2, 3, 4, 5, 6] });
function lavozimlar() {
  const s = DB.sozlamalar;
  if (!Array.isArray(s.lavozimlar) || !s.lavozimlar.length) return LAVOZIM_ASL.map(l => ({ ...l, bolimlar: [...l.bolimlar], amallar: { ...l.amallar }, vaqt: vaqtAsl() }));
  return s.lavozimlar;
}
const lavozim = id => lavozimlar().find(l => l.id === id) || null;
const rolNomi = id => (id === "direktor" ? "Direktor" : (lavozim(id) || {}).nom || ROL_NOMI[id] || "Xodim");
const menLavozim = () => (direktorMi() ? null : lavozim(rol()));
function ruxsat(k) {
  if (!men()) return false;
  if (direktorMi()) return true;
  if (FAQAT_DIREKTOR.includes(k)) return false;   // saqlangan to‘lov muzlatiladi: o‘zgartirish/o‘chirish faqat direktorda
  const l = menLavozim();
  return !!(l && l.amallar && l.amallar[k]);
}
// Ish vaqti: { ok, matn }
function ishVaqti(x = men()) {
  if (!x || x.rol === "direktor") return { ok: true };
  const l = lavozim(x.rol), v = l && l.vaqt;
  if (!v || !v.yoqilgan) return { ok: true };
  const d = new Date(), soat = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const kunOk = (v.kunlar || []).includes(d.getDay()), soatOk = soat >= v.dan && soat < v.gacha;
  const kunlar = [1, 2, 3, 4, 5, 6, 0].filter(k => (v.kunlar || []).includes(k)).map(k => KUN_QISQA[k]).join(", ");
  return { ok: kunOk && soatOk, matn: `${kunlar || "—"} · ${v.dan}–${v.gacha}` };
}

const qsa = s => Array.from(document.querySelectorAll(s));
// Pastki menyu (telefon): ruxsat berilgan eng kerakli 4 bo‘lim + Menyu
function pastkiMenyu() {
  if (direktorMi()) return SOZLAMALAR.pastkiMenyu.direktor.filter(x => x === "menyu" || mumkin(x));
  const l = menLavozim(), tartib = l && l.turi === "oqituvchi" ? ["bosh", "jadval", "davomat", "vazifalar", "oquvchilar"] : ["bosh", "oquvchilar", "davomat", "tolov", "lidlar", "qarzdorlar", "kassa", "jadval"];
  return [...tartib.filter(mumkin).slice(0, 4), "menyu"];
}

// Amal tugmalari va formalar uchun himoya (tugma ko‘rinib qolsa ham bajarilmaydi)
(() => {
  const qoriqla = (obj, nom, k) => { const f = obj[nom]; if (typeof f !== "function") return; obj[nom] = function (...a) { if (!ruxsat(k)) { toast(FAQAT_DIREKTOR.includes(k) ? "Saqlangan to‘lovni faqat direktor o‘zgartira oladi." : "Bu amal uchun ruxsatingiz yo‘q. Direktorga murojaat qiling.", "warn"); return; } return f.apply(this, a); }; };
  Object.entries(AMAL_RUXSAT).forEach(([k, l]) => l.forEach(nom => { qoriqla(AMALLAR, nom, k); qoriqla(FORMALAR, nom, k); }));
})();

/* ---------- Sozlamalar → Lavozimlar ---------- */
function lavozimlarKarta() {
  if (!direktorMi()) return "";
  const l = lavozimlar(), son = id => DB.xodimlar.filter(x => x.rol === id && x.faol !== false).length;
  return `<section class="card forma"><div class="card-h" style="margin:0"><div><h2>Lavozimlar va ruxsatlar</h2><div class="muted sm">Kim nimani ko‘radi, nima qila oladi va qachon kira oladi</div></div>
      <button class="btn btn-soft btn-sm" data-act="lav-yangi">${icon("plus", 16)} Lavozim</button></div>
    <div class="royxat">${l.map(x => { const v = x.vaqt && x.vaqt.yoqilgan ? ishVaqti({ rol: x.id }).matn : "Istalgan vaqt";
      const amal = Object.keys(AMAL_NOMI).filter(k => x.amallar && x.amallar[k]).length;
      return `<div class="qator"><button class="qator-btn" data-act="lav-tahrir" data-id="${esc(x.id)}"><span class="avatar">${icon(x.turi === "oqituvchi" ? "teacher" : "user", 18)}</span>
        <span class="q-mat"><span class="q-nom">${esc(x.nom)}</span><span class="q-sub">${son(x.id)} ta xodim · ${(x.bolimlar || []).filter(b => BOLIMLAR[b] && b !== "menyu").length} bo‘lim · ${amal} amal · ${esc(v)}</span></span>
        ${icon("chevR", 18)}</button></div>`; }).join("")}</div></section>`;
}
function lavozimForma(id) {
  const x = id ? lavozim(id) : { id: "", nom: "", turi: "xodim", bolimlar: ["bosh", "oquvchilar"], amallar: {}, vaqt: vaqtAsl() };
  const v = { ...vaqtAsl(), ...(x.vaqt || {}) };
  const guruhlar = [];
  Object.entries(BOLIMLAR).forEach(([k, b]) => { if (!b.guruh || ["sozlamalar", "filiallar"].includes(k)) return; let g = guruhlar.find(y => y.n === b.guruh); if (!g) guruhlar.push(g = { n: b.guruh, l: [] }); g.l.push(k); });
  const soatlar = Array.from({ length: 33 }, (_, i) => { const m = 360 + i * 30; return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; });
  Modal.och(`<form id="lav-forma" class="forma" data-id="${esc(x.id)}">
    <h2 class="sheet-h">${id ? "Lavozimni tahrirlash" : "Yangi lavozim"}</h2>
    <div class="ikki"><label class="maydon"><span>Nomi</span><input id="lav-nom" required value="${esc(x.nom)}" placeholder="Masalan: Administrator, Kassir" autocomplete="off"></label>
      <label class="maydon"><span>Turi</span><select id="lav-turi"><option value="xodim" ${x.turi !== "oqituvchi" ? "selected" : ""}>Xodim — hamma ${T.guruhlar}</option><option value="oqituvchi" ${x.turi === "oqituvchi" ? "selected" : ""}>${katta(T.oqituvchi)} — faqat o‘z ${T.guruhlar}i</option></select></label></div>
    <fieldset class="maydon lav-fs"><legend>Ko‘radigan bo‘limlari</legend>
      ${guruhlar.map(g => `<div class="lav-guruh"><span class="muted sm">${g.n}</span><div class="lav-chk">${g.l.map(k => `<label class="toggle"><input type="checkbox" data-bolim="${k}" ${(x.bolimlar || []).includes(k) || k === "bosh" ? "checked" : ""} ${k === "bosh" ? "disabled" : ""}> ${BOLIMLAR[k].nom}</label>`).join("")}</div></div>`).join("")}</fieldset>
    <fieldset class="maydon lav-fs"><legend>Bajara oladigan amallari</legend><div class="lav-chk">
      ${Object.entries(AMAL_NOMI).map(([k, n]) => `<label class="toggle"><input type="checkbox" data-amal="${k}" ${x.amallar && x.amallar[k] ? "checked" : ""}> ${n}</label>`).join("")}</div></fieldset>
    <fieldset class="maydon lav-fs"><legend>Kirish vaqti</legend>
      <label class="toggle"><input type="checkbox" id="lav-vaqt" ${v.yoqilgan ? "checked" : ""}> Faqat ish vaqtida kira olsin</label>
      <div class="ikki"><label class="maydon"><span>Soat nechadan</span><select id="lav-dan">${soatlar.map(s => `<option ${s === v.dan ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label class="maydon"><span>Soat nechagacha</span><select id="lav-gacha">${soatlar.map(s => `<option ${s === v.gacha ? "selected" : ""}>${s}</option>`).join("")}</select></label></div>
      <div class="kun-tanlov">${[1, 2, 3, 4, 5, 6, 0].map(k => `<label class="kun-chk"><input type="checkbox" data-kun="${k}" ${(v.kunlar || []).includes(k) ? "checked" : ""}><span>${KUN_QISQA[k]}</span></label>`).join("")}</div>
      <p class="muted sm" style="margin:0">Belgilansa, bu lavozimdagi xodimlar boshqa vaqtda tizimga kira olmaydi.</p></fieldset>
    <p class="xato" id="lav-xato" hidden></p>
    <div class="sheet-actions">${id ? `<button type="button" class="btn btn-ghost btn-qizil-matn chap" data-act="lav-ochir" data-id="${esc(x.id)}">${icon("trash", 18)} O‘chirish</button>` : ""}
      <button type="button" class="btn btn-ghost" data-act="modal-yop">Bekor qilish</button><button class="btn btn-primary">Saqlash</button></div></form>`, { keng: true });
}
function lavozimSaqla(l) { DB.sozlamalar.lavozimlar = l; Ombor.sozYoz(); }

FORMALAR["lav-forma"] = f => {
  const nom = ($("#lav-nom").value || "").trim(), id0 = f.dataset.id;
  if (!nom) return xatoKorsat("#lav-xato", "Lavozim nomini yozing.");
  const l = lavozimlar().map(x => ({ ...x }));
  if (l.some(x => x.nom.toLowerCase() === nom.toLowerCase() && x.id !== id0) || nom.toLowerCase() === "direktor") return xatoKorsat("#lav-xato", "Bunday nomli lavozim bor.");
  const v = { yoqilgan: $("#lav-vaqt").checked, dan: $("#lav-dan").value, gacha: $("#lav-gacha").value, kunlar: qsa("[data-kun]").filter(c => c.checked).map(c => +c.dataset.kun) };
  if (v.yoqilgan && v.dan >= v.gacha) return xatoKorsat("#lav-xato", "Ish vaqti noto‘g‘ri: boshlanishi tugashidan oldin bo‘lsin.");
  if (v.yoqilgan && !v.kunlar.length) return xatoKorsat("#lav-xato", "Kamida bitta ish kunini belgilang.");
  const y = { id: id0 || "lv" + Date.now().toString(36), nom, turi: $("#lav-turi").value,
    bolimlar: ["bosh", "menyu", ...qsa("[data-bolim]").filter(c => c.checked && c.dataset.bolim !== "bosh").map(c => c.dataset.bolim)],
    amallar: Object.fromEntries(qsa("[data-amal]").map(c => [c.dataset.amal, c.checked])), vaqt: v };
  const i = l.findIndex(x => x.id === y.id);
  if (i >= 0) l[i] = y; else l.push(y);
  lavozimSaqla(l); Modal.yop(); render(); toast(`«${nom}» saqlandi`);
};
Object.assign(AMALLAR, {
  "lav-yangi": () => lavozimForma(""),
  "lav-tahrir": el => lavozimForma(el.dataset.id),
  "lav-ochir": async el => {
    const id = el.dataset.id, n = DB.xodimlar.filter(x => x.rol === id).length;
    if (n) return toast(`Bu lavozimda ${n} ta xodim bor. Avval ularni boshqa lavozimga o‘tkazing.`, "warn");
    if (!(await tasdiq(`«${esc(rolNomi(id))}» lavozimi o‘chirilsinmi?`, { tugma: "O‘chirish", xavfli: true }))) return;
    lavozimSaqla(lavozimlar().filter(x => x.id !== id)); render(); toast("Lavozim o‘chirildi");
  },
});

// Ish vaqtidan tashqarida ekran
function ishVaqtiEkran() {
  if (Ilova.holat !== "ichida" || !men()) return "";
  const v = ishVaqti();
  if (v.ok) return "";
  return `<div class="server-ekran"><div class="card forma" style="max-width:440px;margin:10vh auto;text-align:center">
    <div class="bh-ic" style="margin:0 auto">${icon("lock", 28)}</div>
    <h2 style="margin:0">Hozir ish vaqti emas</h2>
    <p class="muted" style="margin:0">«${esc(rolNomi(rol()))}» lavozimi uchun kirish vaqti: <b>${esc(v.matn)}</b>. Shoshilinch bo‘lsa, direktorga murojaat qiling.</p>
    <button class="btn btn-ghost" data-act="chiqish">${icon("logout", 18)} Chiqish</button></div></div>`;
}
