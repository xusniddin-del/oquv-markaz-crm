/* =====================================================================
   22. YORDAM REJIMI — sotuvchi admin paneldan «Direktor bo‘lib kirish»
   Admin panel bir martalik havola beradi: ?yordam=KOD (10 daqiqa).
   Bu tabda ma’lumot alohida joyda saqlanadi (sotuvchining o‘z
   markazi bilan aralashmaydi), tab yopilsa yoki «Chiqish» bosilsa tozalanadi.
   Markaz direktoriga 🔔 orqali «Sotuvchi tizimga kirdi» xabari boradi.
   ===================================================================== */
const Yordam = {
  kod: (() => { try { return new URLSearchParams(location.search).get("yordam") || ""; } catch (e) { return ""; } })(),
  faol: false,
  PREFIKS: "yordam-",
};
try { Yordam.faol = !!Yordam.kod || sessionStorage.getItem("oquv-yordam") === "1"; } catch (e) { Yordam.faol = !!Yordam.kod; }
// Yordam tabida hamma mahalliy kalitlar alohida nom ostida
if (Yordam.faol) {
  const o = Mahalliy.ol.bind(Mahalliy), q = Mahalliy.qoy.bind(Mahalliy), c = Mahalliy.ochir.bind(Mahalliy);
  Mahalliy.ol = (k, z) => o(Yordam.PREFIKS + k, z);
  Mahalliy.qoy = (k, v) => q(Yordam.PREFIKS + k, v);
  Mahalliy.ochir = k => c(Yordam.PREFIKS + k);
  try { sessionStorage.setItem("oquv-yordam", "1"); } catch (e) {}
}
Yordam.tozala = () => {
  try { Object.keys(localStorage).filter(k => k.startsWith(Yordam.PREFIKS)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  try { sessionStorage.removeItem("oquv-yordam"); } catch (e) {}
};
Yordam.boshla = async () => {
  if (!Yordam.kod) return;
  try { history.replaceState({ d: 0 }, "", location.pathname + "#bosh"); } catch (e) {}
  $("#main").innerHTML = `<div class="kirish"><div class="kirish-bosh"><div class="logo katta">${icon("lock", 28)}</div><h1>Yordam rejimi</h1><p>Markaz ma’lumotlari yuklanmoqda…</p></div></div>`;
  let j;
  try { j = await Server.sorov("yordam_kirish", { kod: Yordam.kod }); } catch (e) { j = { ok: false, xato: "Serverga ulanib bo‘lmadi: " + e.message }; }
  if (!j.ok) {
    Yordam.tozala();
    $("#main").innerHTML = `<div class="kirish"><div class="kirish-bosh"><div class="logo katta xavf">${icon("alert", 28)}</div><h1>Kirib bo‘lmadi</h1><p>${esc(j.xato || "Xato")}</p></div></div>`;
    return;
  }
  const db = boshDB();
  Sinx.qolla(j.ozg, db);
  db.litsenziya = { ...db.litsenziya, royxat: j.royxat || bugun(), sinovTugash: j.sinovTugash || "", tugash: j.tugash || "", markazId: j.id, token: j.token, holat: j.holat || "faol",
    xabar: "", tarif: j.tarif || "", tekshirildi: Date.now(), tolovYoqilgan: !!j.tolovYoqilgan, kutilayotgan: 0, ...(j.tariflar ? { tariflar: j.tariflar } : {}), ...(j.oylar ? { oylar: j.oylar } : {}) };
  Sinx.jim = true;
  try { await Ombor.almashtir(db); } finally { Sinx.jim = false; }
  Sinx.h = { s: j.s, navbat: {}, soz: JSON.stringify(DB.sozlamalar), sh: JSON.stringify(DB.shablonlar), toliq: "" }; Sinx.saqla();
  Server.bugun = j.bugun || ""; Server.holat = "ok";
  // Markaz direktoriga ko‘rinadigan iz: «Sotuvchi tizimga kirdi»
  DB.sozlamalar.yordamTarix = [...(DB.sozlamalar.yordamTarix || []), { vaqt: Date.now() }].slice(-20);
  Ombor.sozYoz();
  Sessiya.qoy(j.xodimId); UI.bolim = "bosh"; Ilova.holat = "ichida";
  render(); toast(`«${markazNomi()}» tizimiga direktor sifatida kirdingiz`);
};

// Tepada doimiy eslatma
(() => {
  const asl = renderBanner;
  renderBanner = function () {
    const h = asl.apply(this, arguments);
    if (!Yordam.faol || Ilova.holat !== "ichida") return h;
    return `<div class="banner yordam-banner" role="status">${icon("lock")}<div class="b-mat"><b>Yordam rejimi.</b> Siz «${esc(markazNomi())}» tizimida direktor sifatida ishlayapsiz. O‘zgarishlar markazga darhol yetadi.</div>
      <button class="btn btn-sm btn-primary" data-act="yordam-chiq">${icon("logout", 18)} Yakunlash</button></div>` + h;
  };
})();
Object.assign(AMALLAR, {
  "yordam-chiq": async () => {
    toast("O‘zgarishlar yuborilmoqda…");
    try { if (Sinx.kutmoqda()) await Sinx.yubor(); } catch (e) {}
    if (Sinx.kutmoqda()) return toast("Internet yo‘q: o‘zgarishlar hali yuborilmadi. Ulanib, qayta bosing.", "warn");
    Yordam.tozala(); Sessiya.xodimId = ""; Ilova.holat = "kirish";
    document.body.classList.add("kirish-rejim");
    $("#top").innerHTML = ""; $("#yon").innerHTML = ""; $("#pastki").innerHTML = "";
    $("#main").innerHTML = `<div class="kirish"><div class="kirish-bosh"><div class="logo katta">${icon("check2", 28)}</div><h1>Yordam yakunlandi</h1><p>Barcha o‘zgarishlar markazga yuborildi. Bu tabni yopishingiz mumkin.</p></div></div>`;
    try { window.close(); } catch (e) {}
  },
});
// Yordam rejimida oddiy «Chiqish» ham yakunlash
(() => { const c = AMALLAR.chiqish; AMALLAR.chiqish = (...a) => (Yordam.faol ? AMALLAR["yordam-chiq"]() : c(...a)); })();
