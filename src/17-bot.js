
/* =====================================================================
   21. TELEGRAM BOT (Sozlamalar → Telegram bot)
   Markaz BotFather’dan bot ochadi va tokenini shu yerga qo‘yadi. Server
   botni o‘zi sozlaydi (webhook, buyruqlar). Bot:
   — yangi o‘quvchini ro‘yxatdan o‘tkazadi → «Lidlar»ga tushadi, adminga xabar + SMS;
   — /direktor /admin /ustoz /otaona — telefon raqami orqali bazadan tekshirib ulaydi.
   ===================================================================== */
const BotUI = { j: null, yuk: false, xato: "" };
// Bot ulanganini hamma qurilmalar bilsin (hodisalar faqat bot bo‘lsa yuboriladi)
function botBelgi(j) {
  const u = j && j.ulangan ? j.username : "";
  if (((DB.sozlamalar.bot || {}).username || "") === u) return;
  DB.sozlamalar.bot = u ? { username: u } : null; Ombor.sozYoz();
}
async function botSorov(amal, q = {}) {
  const L = DB.litsenziya;
  return Server.sorov(amal, { id: L.markazId, token: L.token, ...q });
}
async function botYangila() {
  if (BotUI.yuk || !Sinx.faol()) return;
  BotUI.yuk = true;
  try { const j = await botSorov("botHolat"); if (j.ok) { BotUI.j = j; BotUI.xato = ""; botBelgi(j); } else BotUI.xato = j.xato || "Xato"; }
  catch (e) { BotUI.xato = "Server bilan bog‘lanib bo‘lmadi"; }
  BotUI.yuk = false;
  if (UI.bolim === "sozlamalar" && UI.sozTab === "bot") render();
}
function botKarta() {
  if (!direktorMi()) return `<section class="card"><p class="muted">Botni faqat direktor sozlaydi.</p></section>`;
  if (DB.meta.demo || !Sinx.faol()) return `<section class="card forma"><h2 style="margin:0">Telegram bot</h2><p class="muted" style="margin:0">Bot markaz ro‘yxatdan o‘tib, serverga ulangandan keyin ishlaydi.</p></section>`;
  if (!BotUI.j && !BotUI.xato) { botYangila(); return `<section class="card"><p class="muted">Yuklanmoqda…</p></section>`; }
  const j = BotUI.j || {};
  const telsiz = DB.xodimlar.filter(x => x.faol !== false && !x.tel && !(x.oqituvchiId && (oqituvchi(x.oqituvchiId) || {}).tel));
  const qanday = `<section class="card forma"><div class="card-h" style="margin:0"><h2>Bot nima qiladi?</h2></div>
    <ul class="muted" style="margin:0;padding-left:18px;line-height:1.7">
      <li><b>Ro‘yxatdan o‘tish:</b> telefon → kurs → ism → qulay vaqt. Ariza «Lidlar»ga tushadi, direktor va adminga bot va SMS orqali xabar keladi, arizachiga SMS ketadi.</li>
      <li><b>Qabul (/qabul):</b> admin va direktor botning o‘zida yangi o‘quvchi qo‘shadi — ism, telefon, ota-ona telefoni, guruh. O‘quvchi CRM’ga tushadi, ota-onaga xush kelibsiz SMS ketadi.</li>
      <li><b>Ulanish:</b> /direktor, /admin, /ustoz, /otaona — telefon raqami markaz bazasi bilan tekshiriladi. Topilmasa: «bazamizda yo‘qsiz, markazga murojaat qiling».</li>
      <li><b>Direktorga:</b> har kuni kechqurun hisobot (tushum, kim qabul qildi, ustozlar bo‘yicha, davomat olinmagan darslar, bekor qilinganlar, yangi va ketganlar, qarzdorlar) + to‘lovlar Excel’da; oyning 1-kuni — PDF va Excel.</li>
      <li><b>Ota-onaga:</b> farzandi keldi/kechikdi/kelmadi, to‘lov cheki, dars bekor qilinsa; oy oxirida rasmli karta (davomat kalendari, to‘lovlar, baho).</li>
      <li><b>Ustozga:</b> bugungi va ertangi darslar, olinmagan davomat, guruhidagi to‘lovlar; oylik rasmli hisobot.</li></ul></section>`;
  if (!j.ulangan) return `<div class="ikki-ustun"><section class="card forma"><div class="card-h" style="margin:0"><h2>${icon("send", 20)} Telegram botni ulash</h2></div>
      <ol class="muted" style="margin:0;padding-left:18px;line-height:1.7">
        <li>Telegram’da <b>@BotFather</b> ni oching va <b>/newbot</b> yozing.</li>
        <li>Bot nomini yozing (masalan: <i>${esc(markazNomi())}</i>), keyin manzilini — oxiri <b>bot</b> bilan tugasin (masalan: <i>yuksaktalim_bot</i>).</li>
        <li>BotFather bergan <b>tokenni</b> nusxalab, shu yerga qo‘ying.</li></ol>
      <label class="maydon"><span>Bot tokeni</span><input id="bot-token" placeholder="123456789:AAH…" autocomplete="off" spellcheck="false"></label>
      <p class="xato" id="bot-xato" ${BotUI.xato ? "" : "hidden"}>${esc(BotUI.xato)}</p>
      <button class="btn btn-primary" data-act="bot-ulash">${icon("send", 18)} Botni ulash</button>
      <p class="muted sm" style="margin:0">Bot nomi va havolasi tokendan o‘zi olinadi. Token sir — uni boshqalarga bermang.</p></section>${qanday}</div>`;
  const son = j.son || {}, kurslar = DB.kurslar.filter(k => k.holat !== "yopilgan"), tanlangan = (j.sozlama || {}).kurslar || [];
  const w = j.webhook;
  return `<div class="ikki-ustun"><section class="card forma">
      <div class="card-h" style="margin:0"><div><h2>${icon("send", 20)} ${esc(j.nomi || "Bot")}</h2><a class="link" href="${esc(j.link)}" target="_blank" rel="noopener">@${esc(j.username)}</a></div>
        <a class="btn btn-soft btn-sm" href="${esc(j.link)}" target="_blank" rel="noopener">Botni ochish</a></div>
      ${w && w.xato && Date.now() / 1000 - w.xatoVaqt < (w.kutmoqda ? 3600 : 600) ? (/timeout|timed out/i.test(w.xato)
        ? `<div class="banner" style="margin:0">${icon("alert")}<div class="b-mat"><b>Bot javobi kechikdi</b> (Google serveri sekin javob berdi). Xabarlar yo‘qolmaydi — Telegram ularni qayta yuboradi.${w.kutmoqda ? ` Navbatda: ${w.kutmoqda} ta.` : ""}</div></div>`
        : `<div class="banner xavf" style="margin:0">${icon("alert")}<div class="b-mat"><b>Bot xabarlarni qabul qilishda xato:</b> ${esc(w.xato)}. Serverdagi Code.gs yangi versiyada «Deploy» qilinganini tekshiring.</div></div>`) : `<div class="muted sm">${icon("check2", 16)} Bot ishlayapti${w && w.kutmoqda ? ` · navbatda ${w.kutmoqda} ta xabar` : ""}</div>`}
      <div class="tilelar">${[["direktor", "Direktor"], ["admin", "Admin"], ["ustoz", "Ustoz"], ["otaona", "Ota-ona"]].map(([k, n]) => tile(n, son[k] || 0, "ulangan", k === "otaona" ? "users" : "user")).join("")}</div>
      ${telsiz.length ? `<div class="info-quti"><span class="matn">${telsiz.length} ta xodimning telefoni yozilmagan: ${telsiz.slice(0, 5).map(x => esc(x.ism)).join(", ")}${telsiz.length > 5 ? "…" : ""}. Botga ulanishi uchun Sozlamalar → Xodimlar’da telefonini kiriting.</span></div>` : ""}
      <div class="amal-qator"><button class="btn btn-ghost btn-sm" data-act="bot-yangila">${icon("refresh", 16)} Yangilash</button><button class="btn btn-ghost btn-sm btn-qizil-matn" data-act="bot-uzish">Botni uzish</button></div></section>
    <section class="card forma"><div class="card-h" style="margin:0"><div><h2>Ro‘yxatdan o‘tish</h2><div class="muted sm">Botda qaysi kurslar ko‘rinsin</div></div></div>
      ${kurslar.length ? `<div class="lav-chk">${kurslar.map(k => `<label class="toggle"><input type="checkbox" data-bot-kurs="${k.id}" ${!tanlangan.length || tanlangan.includes(k.id) ? "checked" : ""}> ${esc(k.nomi)}</label>`).join("")}</div>
        <button class="btn btn-primary btn-sm" data-act="bot-kurs-saqla">Saqlash</button>` : `<p class="muted" style="margin:0">Hali kurs yo‘q. «Kurslar» bo‘limida kurs qo‘shsangiz, botda tanlash uchun chiqadi.</p>`}
    </section>${botXabarKarta()}${qanday}</div>`;
}
Object.assign(AMALLAR, {
  "bot-ulash": async el => {
    const t = ($("#bot-token") || {}).value || "";
    if (!t.trim()) return xatoKorsat("#bot-xato", "Tokenni qo‘ying.");
    el.disabled = true; el.textContent = "Ulanmoqda…";
    try { const j = await botSorov("botUlash", { botToken: t.trim() }); if (!j.ok) throw new Error(j.xato); BotUI.j = j; BotUI.xato = ""; botBelgi(j); render(); toast(`@${j.username} ulandi`); }
    catch (e) { el.disabled = false; el.textContent = "Botni ulash"; xatoKorsat("#bot-xato", e.name === "TypeError" ? "Internet yo‘q" : e.message); }
  },
  "bot-yangila": () => { BotUI.j = null; botYangila(); render(); },
  "bot-uzish": async () => {
    if (!(await tasdiq("Bot markazdan uziladi va xabar yubormay qo‘yadi. Keyin qayta ulash mumkin.", { tugma: "Uzish", xavfli: true, sarlavha: "Botni uzish" }))) return;
    try { const j = await botSorov("botUzish"); if (!j.ok) throw new Error(j.xato); BotUI.j = j; botBelgi(j); render(); toast("Bot uzildi"); } catch (e) { toast(e.message || "Xato", "warn"); }
  },
  "bot-kurs-saqla": async el => {
    const all = Array.from(document.querySelectorAll("[data-bot-kurs]")), on = all.filter(c => c.checked).map(c => c.dataset.botKurs);
    if (!on.length) return toast("Kamida bitta kursni belgilang", "warn");
    el.disabled = true;
    try { const j = await botSorov("botSozla", { sozlama: { kurslar: on.length === all.length ? [] : on } }); if (!j.ok) throw new Error(j.xato); BotUI.j = { ...BotUI.j, ...j }; toast("Saqlandi"); }
    catch (e) { toast(e.message || "Xato", "warn"); }
    el.disabled = false;
  },
});
