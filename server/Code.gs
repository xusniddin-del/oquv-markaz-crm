/**
 * O‘quv Markaz CRM — markazlar serveri (Google Apps Script + Google Sheets)
 *
 * «Markazlar» varag‘i: har bir ro‘yxatdan o‘tgan o‘quv markaz — bitta qator
 *   (nomi, rahbar, telefon, holati, muddati, tarifi).
 * «Tolovlar» varag‘i: markazlarning obuna to‘lovlari (TezCheck orqali yoki naqd).
 * «Loginlar» varag‘i: xodimlar logini va parol xeshi (istalgan qurilmadan kirish uchun).
 * Markazning o‘quvchi, to‘lov va boshqa ma’lumotlari — Google Drive'dagi «O‘quv Markaz CRM — ma’lumotlar»
 * papkasida, har markazga bitta JSON fayl. Qurilmalar o‘zgarishlarni yozuv darajasida birlashtiradi (sinx).
 *
 * «SmsDevices», «SmsQueue», «SmsSnap» varaqlari: Avto-SMS (markaz telefonidagi SIM kartadan SMS) — 7-bo‘lim.
 *
 * Sozlash: SOZLASH.md faylidagi qadamlarni bajaring.
 */

const VARAQ = "Markazlar";
const USTUNLAR = ["id", "token", "nomi", "rahbar", "tel", "manzil", "hajm", "login", "royxat", "sinovTugash", "tugash",
  "holat", "xabar", "izoh", "oxirgiKirish", "oquvchilar", "guruhlar", "xodimlar", "versiya", "tarif", "tiklash", "fayl", "smsCfg", "stat"];
const TOLOV_VARAQ = "Tolovlar";
const TOLOV_USTUNLAR = ["billId", "markazId", "markaz", "tarif", "oylar", "summa", "holat", "yaratildi", "tolandi", "usul", "havola", "muhit", "izoh"];
const XABAR_VARAQ = "Xabarlar";   // markaz ↔ sotuvchi chati (parolni unutish va boshqa savollar)
const XABAR_USTUNLAR = ["id", "markazId", "markaz", "kimdan", "turi", "matn", "vaqt", "oqildi", "login"];
const LOGIN_VARAQ = "Loginlar";
const LOGIN_USTUNLAR = ["markazId", "login", "xesh", "faol", "xodimId", "ism", "rol"];
// Sinxronlanadigan bo‘limlar (CRM dagi KOLLEKSIYALAR + davomat, bekor darslar, sozlamalar)
const NOMLAR = ["xodimlar", "oqituvchilar", "xonalar", "guruhlar", "oquvchilar", "tolovlar", "lidlar", "xarajatlar",
  "filiallar", "kurslar", "mavsumlar", "chegirmalar", "vazifalar", "sorovlar", "cheklar", "davomat", "bekorlar", "baholar", "_obj"];
const SINOV_KUN = 14;
const VAQT_ZONA = "Asia/Tashkent";

// Tariflar (oylik narx, so‘m). limit — faol o‘quvchilar soni (0 = cheksiz). filial — bir nechta filial ochish mumkinmi
const TARIFLAR = [
  { k: "start", nom: "Start", narx: 100000, limit: 100, filial: false },
  { k: "standart", nom: "Standart", narx: 150000, limit: 300, filial: false },
  { k: "premium", nom: "Premium", narx: 200000, limit: 0, filial: true },
];
const OYLAR = [1, 3, 6, 12];

// TezCheck to‘lov tizimi. Maxfiy API kalit kodda EMAS: Project Settings → Script properties → TEZCHECK_KALIT
const TEZCHECK = "https://api.tezcheck.uz/api/merchant/v1";
const KASSA_KODI = "cdk_BO4xr5eNqXXsuxNz5SpNTX1CLomQ";   // sir emas, kassani bildiradi
const CRM_MANZIL = "https://xusniddin-del.github.io/oquv-markaz-crm/";

/* ---------- 1. Sozlash (birinchi marta va har yangilanishdan keyin bir marta Run) ---------- */
function sozlash() {
  const PAROL = "BU_YERGA_PAROL_YOZING";   // ← admin parolni almashtirmoqchi bo‘lsangizgina yozing (kamida 8 belgi)
  const TEZCHECK_KALIT = "";                // ← TezCheck maxfiy API kaliti (aps_…). Bir marta Run qilgach, bu yerdan o‘chirib qo‘ysangiz bo‘ladi
  const P = PropertiesService.getScriptProperties();
  if (TEZCHECK_KALIT) P.setProperty("TEZCHECK_KALIT", TEZCHECK_KALIT.trim());
  if (PAROL !== "BU_YERGA_PAROL_YOZING") {
    if (PAROL.length < 8) throw new Error("Parol kamida 8 belgi bo‘lsin.");
    P.setProperty("ADMIN_PAROL", PAROL);
  }
  if (!P.getProperty("ADMIN_PAROL")) throw new Error("Admin parol hali qo‘yilmagan: PAROL qatoriga parol yozib, qayta Run qiling.");
  varaq(); tolovVaraq(); xabarVaraq(); loginVaraq(); papka(); smsVaraqlar(); botVaraq(); botfVaraq();
  // Bot hisobotlari va eslatmalari: har soatda
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "botSoatlik").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("botSoatlik").timeBased().everyHours(1).create();
  // Kutilayotgan to‘lovlarni har 10 daqiqada tekshiruvchi taymer
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "tolovlarniTekshir").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("tolovlarniTekshir").timeBased().everyMinutes(10).create();
  // Avto-SMS: har soatda avtomatik eslatmalar va osilib qolgan SMS'lar
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "smsAvto").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("smsAvto").timeBased().everyHours(1).create();
  Logger.log(P.getProperty("TEZCHECK_KALIT") ? "Tayyor. To‘lov tizimi ulangan." : "Tayyor. Diqqat: TEZCHECK_KALIT qo‘yilmagan — online to‘lov ishlamaydi.");
}

/* ---------- 2. Yordamchilar ---------- */
function varaqOl(nom, ustunlar) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(nom);
  if (!sh) { sh = ss.insertSheet(nom); sh.setFrozenRows(1); }
  const sar = sh.getRange(1, 1, 1, ustunlar.length).getValues()[0];
  if (ustunlar.some((u, i) => sar[i] !== u)) {   // yangi ustun qo‘shilgan bo‘lsa, sarlavhani yangilaydi
    sh.getRange(1, 1, sh.getMaxRows(), ustunlar.length).setNumberFormat("@");   // hammasi oddiy matn: telefon va sanalar o‘zgarib ketmasin
    sh.getRange(1, 1, 1, ustunlar.length).setValues([ustunlar]).setFontWeight("bold");
  }
  return sh;
}
const varaq = () => varaqOl(VARAQ, USTUNLAR);
const tolovVaraq = () => varaqOl(TOLOV_VARAQ, TOLOV_USTUNLAR);
const xabarVaraq = () => varaqOl(XABAR_VARAQ, XABAR_USTUNLAR);
const loginVaraq = () => varaqOl(LOGIN_VARAQ, LOGIN_USTUNLAR);
function bugun() { return Utilities.formatDate(new Date(), VAQT_ZONA, "yyyy-MM-dd"); }
function hozir() { return Utilities.formatDate(new Date(), VAQT_ZONA, "yyyy-MM-dd HH:mm"); }
function sanaQosh(s, kun) {
  const p = s.split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + kun));
  return d.toISOString().slice(0, 10);
}
function oyQosh(s, n) {
  const p = s.split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1 + n, 1));
  const oxir = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return Utilities.formatDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Math.min(p[2], oxir), 12)), "UTC", "yyyy-MM-dd");
}
function matn(v) {   // jadvalda qo‘lda yozilgan sana Date bo‘lib qolsa ham matnga keltiradi
  if (v instanceof Date) return Utilities.formatDate(v, VAQT_ZONA, "yyyy-MM-dd");
  return v === null || v === undefined ? "" : String(v);
}
function qatorlarOl(sh, ustunlar, kalit) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, ustunlar.length).getValues().map((r, i) => {
    const o = { _qator: i + 2 };
    ustunlar.forEach((k, j) => { o[k] = matn(r[j]); });
    return o;
  }).filter(o => o[kalit]);
}
// Jadvalga formula bo‘lib tushmasin: = + - @ bilan boshlangan qiymat oldiga ' qo‘yiladi (Sheets uni ko‘rsatmaydi va qaytarmaydi)
const xavfsiz = v => (/^[=+\-@]/.test(v) ? "'" + v : v);
function yozOl(sh, ustunlar, o) {
  const arr = ustunlar.map(k => xavfsiz(o[k] === undefined || o[k] === null ? "" : String(o[k])));
  if (o._qator) sh.getRange(o._qator, 1, 1, ustunlar.length).setValues([arr]);
  else sh.appendRow(arr);
}
const qatorlar = sh => qatorlarOl(sh, USTUNLAR, "id");
const yoz = (sh, o) => yozOl(sh, USTUNLAR, o);
const tolovlar = sh => qatorlarOl(sh, TOLOV_USTUNLAR, "billId");
const tolovYoz = (sh, o) => yozOl(sh, TOLOV_USTUNLAR, o);
const xabarlar = sh => qatorlarOl(sh, XABAR_USTUNLAR, "id");
const xabarYoz = (sh, o) => yozOl(sh, XABAR_USTUNLAR, o);
const YASHIRIN = "••••••••";
// Chat xabarini tashqariga chiqarish. Yangi parol faqat markazga, faqat bir marta ochiq ko‘rinadi
function xabarOchiq(x, parolBilan) {
  const r = { id: x.id, kimdan: x.kimdan, turi: x.turi, matn: x.turi === "parol" && !parolBilan ? YASHIRIN : x.matn, vaqt: +x.vaqt, oqildi: x.oqildi, login: x.login };
  return r;
}
function chatXabarlar(markazId, sh) {
  return xabarlar(sh || xabarVaraq()).filter(x => x.markazId === markazId).sort((a, b) => +a.vaqt - +b.vaqt).slice(-60);
}
const tel9 = t => String(t || "").replace(/\D/g, "").slice(-9);
const prop = k => PropertiesService.getScriptProperties().getProperty(k);
const tarifOl = k => TARIFLAR.find(t => t.k === k);
function ochiq(o) {   // admin uchun: token va tiklash kodisiz
  const r = {}; USTUNLAR.forEach(k => { if (k !== "token" && k !== "tiklash" && k !== "smsCfg" && k !== "stat") r[k] = o[k]; });
  try { r.stat = o.stat ? JSON.parse(o.stat) : null; } catch (e) { r.stat = null; }
  r.serverda = !!o.fayl; return r;
}
function holatJavob(o, kutilayotgan) {
  return { ok: true, id: o.id, nomi: o.nomi, holat: o.holat || "faol", sinovTugash: o.sinovTugash, tugash: o.tugash, xabar: o.xabar,
    royxat: o.royxat, tarif: o.tarif || "", tariflar: TARIFLAR, oylar: OYLAR, tolovYoqilgan: !!prop("TEZCHECK_KALIT"), kutilayotgan: kutilayotgan || 0, bugun: bugun(), smsTariflar: smsGlobal().tariflar };
}
function javob(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- 3. Markaz ma’lumotlari (Google Drive) ---------- */
function papka() {
  const P = PropertiesService.getScriptProperties(), id = P.getProperty("MALUMOT_PAPKA");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder("O‘quv Markaz CRM — ma’lumotlar");
  P.setProperty("MALUMOT_PAPKA", f.getId());
  return f;
}
// Markaz faylini o‘qiydi (yo‘q bo‘lsa yaratadi): { file, f: { v: versiya, ns: { bo‘lim: { kalit: {v, t, s} } } } }
function faylOl(sh, o) {
  if (o.fayl) {
    try { const file = DriveApp.getFileById(o.fayl); return { file, f: JSON.parse(file.getBlob().getDataAsString("UTF-8")) }; }
    catch (e) { throw new Error("Markaz fayli ochilmadi (" + o.fayl + "): " + e.message + ". Sotuvchiga murojaat qiling."); }
  }
  const f = { v: 0, ns: {} }, file = papka().createFile(o.id + ".json", JSON.stringify(f), "application/json");
  o.fayl = file.getId(); yoz(sh, o);
  return { file, f };
}
const faylYoz = (file, f) => file.setContent(JSON.stringify(f));
// Loginlar varag‘ida shu markaz xodimlarini yangilaydi
function loginIndeks(markazId, f) {
  const lsh = loginVaraq(), qolgan = qatorlarOl(lsh, LOGIN_USTUNLAR, "markazId").filter(r => r.markazId !== markazId);
  const xd = f ? f.ns.xodimlar || {} : {};
  Object.keys(xd).forEach(k => { const v = xd[k].v; if (v && v.login) qolgan.push({ markazId, login: String(v.login).toLowerCase(), xesh: v.pinXesh || "", faol: String(v.faol !== false), xodimId: v.id || k, ism: v.ism || "", rol: v.rol || "" }); });
  const n = lsh.getLastRow() - 1;
  if (n > 0) lsh.getRange(2, 1, n, LOGIN_USTUNLAR.length).clearContent();
  if (qolgan.length) lsh.getRange(2, 1, qolgan.length, LOGIN_USTUNLAR.length).setValues(qolgan.map(r => LOGIN_USTUNLAR.map(k => xavfsiz(String(r[k] === undefined ? "" : r[k])))));
}
// CRM bilan bir xil parol xeshi: "sha:" + SHA-256("oquv-crm:" + parol)
function parolXesh(p) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, "oquv-crm:" + p, Utilities.Charset.UTF_8);
  return "sha:" + b.map(x => ((x + 256) % 256).toString(16).padStart(2, "0")).join("");
}
// Sotuvchi yuborgan yangi parolni serverdagi ma’lumotga ham yozadi: rahbar istalgan qurilmadan kira oladi
function parolOrnat(sh, o, login, parol) {
  const fl = faylOl(sh, o), xd = fl.f.ns.xodimlar || {}, kl = Object.keys(xd).filter(k => xd[k].v);
  const k = kl.find(k => login && String(xd[k].v.login).toLowerCase() === login) || kl.find(k => xd[k].v.rol === "direktor" && xd[k].v.faol !== false) || kl.find(k => xd[k].v.rol === "direktor");
  if (!k) return false;
  fl.f.v++;
  xd[k] = { v: Object.assign({}, xd[k].v, { pinXesh: parolXesh(parol), faol: true }), t: Date.now(), s: fl.f.v };
  faylYoz(fl.file, fl.f); loginIndeks(o.id, fl.f);
  CacheService.getScriptCache().put("sv_" + o.id, String(fl.f.v), 21600);
  return true;
}
// Tez yo‘l: yangi o‘zgarish yo‘q bo‘lsa — jadval, fayl va lock’siz javob (qurilmalar har daqiqada so‘raydi)
function sinxTez(d) {
  if (Array.isArray(d.ozg) && d.ozg.length) return null;
  const kesh = CacheService.getScriptCache(), v = kesh.get("sv_" + d.id), tk = kesh.get("tk_" + d.id);
  if (v === null || !tk || tk !== d.token || +v !== +d.s) return null;
  return { ok: true, s: +v, ozg: [] };
}

/* ---------- 4. TezCheck ---------- */
function tcSorov(yol, body, idem) {
  const kalit = prop("TEZCHECK_KALIT");
  if (!kalit) throw new Error("Online to‘lov hali ulanmagan. Sotuvchiga murojaat qiling.");
  const h = { Authorization: "Bearer " + kalit, "X-Cash-Desk-Code": prop("KASSA_KODI") || KASSA_KODI, Accept: "application/json" };
  if (idem) h["Idempotency-Key"] = idem;
  const r = UrlFetchApp.fetch(TEZCHECK + yol, { method: "post", contentType: "application/json", headers: h, payload: JSON.stringify(body || {}), muteHttpExceptions: true });
  const kod = r.getResponseCode();
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (kod >= 300) { const e = j.error || {}; throw new Error("To‘lov tizimi: " + (e.code ? e.code + " — " : "") + (e.message || ("HTTP " + kod))); }
  return j.data || {};
}

// Markaz obunasini uzaytiradi: joriy muddat (yoki bugun) ustiga oylar qo‘shiladi
function uzaytir(o, tarif, oylar) {
  const boshi = [bugun(), o.tugash || "", o.sinovTugash || ""].sort().pop();
  o.tugash = oyQosh(boshi, +oylar);
  o.tarif = tarif;
}

// Bitta chekni TezCheck'dan so‘raydi. To‘langan bo‘lsa — markaz muddati uzayadi
function chekTekshir(tsh, msh, t) {
  const d = tcSorov("/bills/" + encodeURIComponent(t.billId), {});
  const b = d.bill || {}, p = d.payment || {};
  const tolangan = d.paid === true || b.paid === true || p.state === "succeeded";
  const muhit = d.environment || b.environment || p.environment || (d.livemode === false || b.livemode === false ? "test" : "live");
  const tolanganSumma = +(p.amount_minor || b.amount_minor || d.amount_minor || 0);
  // Summa kelgan bo‘lsa — kam to‘langan chek qabul qilinmaydi. Umuman kelmasa — qabul qilinadi, lekin izohga yoziladi
  const summaOk = !tolanganSumma || tolanganSumma >= +t.summa * 100;
  if (!tolanganSumma) t.izoh = (t.izoh ? t.izoh + "; " : "") + "summa tekshirilmadi";
  if (tolangan && summaOk && (muhit === "live" || prop("TEST_TOLOV") === "ha")) {
    t.holat = "tolandi"; t.tolandi = hozir(); t.usul = p.provider_code || ""; t.muhit = muhit;
    tolovYoz(tsh, t);
    const o = qatorlar(msh).find(x => x.id === t.markazId);
    if (o) { uzaytir(o, t.tarif, t.oylar); yoz(msh, o); }
    return "tolandi";
  }
  if (!tolangan && ["expired", "revoked", "exhausted"].indexOf(b.state) >= 0) { t.holat = "bekor"; t.izoh = "Chek " + b.state; tolovYoz(tsh, t); return "bekor"; }
  return "kutilmoqda";
}

// Kutilayotgan cheklarni tekshiradi (3 kundan eskilari «eskirdi» bo‘ladi). Qolgan kutilayotganlar sonini qaytaradi
function kutilayotganlar(markazId, natija) {
  const tsh = tolovVaraq(), msh = varaq(), chegara = sanaQosh(bugun(), -3);
  let qoldi = 0;
  tolovlar(tsh).filter(t => t.holat === "kutilmoqda" && (!markazId || t.markazId === markazId)).forEach(t => {
    if (t.yaratildi.slice(0, 10) < chegara) { t.holat = "eskirdi"; tolovYoz(tsh, t); return; }
    try { const h = chekTekshir(tsh, msh, t); if (h === "kutilmoqda") qoldi++; else if (h === "tolandi" && natija) natija.tolandi = true; } catch (e) { qoldi++; }
  });
  return qoldi;
}

// Taymer (har 10 daqiqada): markaz to‘lov sahifasidan qaytmasa ham to‘lov hisobga olinadi
function tolovlarniTekshir() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { kutilayotganlar(); } finally { lock.releaseLock(); }
}

/* ---------- 5. Kirish nuqtalari ---------- */
function doGet() { return javob({ ok: true, nom: "O‘quv Markaz CRM server", bugun: bugun() }); }

function doPost(e) {
  // Telegram webhook: HtmlService bilan javob (ContentService 302 qaytaradi — Telegram uni xato deb biladi)
  if (e && e.parameter && e.parameter.bot) { try { botWebhook(e); } catch (x) { console.error(x); } return HtmlService.createHtmlOutput("ok"); }
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return javob({ ok: false, xato: "So‘rov noto‘g‘ri." }); }
  if (d && d.amal === "sinx") { try { const t = sinxTez(d); if (t) return javob(t); } catch (x) {} }
  if (d && d.amal === "smsPull") { try { const t = smsTez(d); if (t) return javob(t); } catch (x) {} }
  const lock = LockService.getScriptLock();
  try { lock.waitLock(d && d.amal === "holat" ? 10000 : 25000); }
  catch (x) {
    // Server band (bot hisobotlari va h.k.): holat so‘roviga yozmasdan, faqat o‘qib javob beriladi — dastur «internet yo‘q» deb yopilmasin
    if (d && d.amal === "holat") { try { const o = markazTop(varaq(), d); return javob(o ? holatJavob(o, 0) : { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." }); } catch (e) {} }
    return javob({ ok: false, xato: "Server band. Birozdan keyin urinib ko‘ring." });
  }
  try { return javob(amal(d || {})); }
  catch (x) { return javob({ ok: false, xato: String((x && x.message) || x) }); }
  finally { lock.releaseLock(); }
}

/* ---------- 6. Amallar ---------- */
function markazTop(sh, d) {
  const o = qatorlar(sh).find(x => x.id === d.id);
  return o && o.token === d.token ? o : null;
}

function amal(d) {
  const sh = varaq();
  if (String(d.amal || "").indexOf("sms") === 0) return smsAmal(d, sh);
  if (String(d.amal || "").indexOf("bot") === 0) { const o = markazTop(sh, d); if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." }; return botAmal(d, sh, o); }

  // Yangi markaz ro‘yxatdan o‘tadi
  if (d.amal === "royxat") {
    const nomi = String(d.nomi || "").trim().slice(0, 120), rahbar = String(d.rahbar || "").trim().slice(0, 120), tel = String(d.tel || "").trim().slice(0, 40);
    if (!nomi || !rahbar || tel9(tel).length < 9) return { ok: false, xato: "Markaz nomi, rahbar va telefon to‘liq bo‘lsin." };
    // Spamdan himoya: bir soatda 30 tadan ortiq ro‘yxat va bir raqamdan kuniga bittadan ortiq ro‘yxat qabul qilinmaydi
    const kesh = CacheService.getScriptCache(), soat = +(kesh.get("royxat_soat") || 0);
    if (soat >= 30) return { ok: false, xato: "Hozir ro‘yxatdan o‘tish vaqtincha to‘xtatilgan. Bir soatdan keyin urinib ko‘ring yoki sotuvchiga murojaat qiling." };
    const l = qatorlar(sh);
    if (l.some(o => tel9(o.tel) === tel9(tel) && o.royxat === bugun())) return { ok: false, xato: "Bu telefon raqami bugun ro‘yxatdan o‘tgan. Sotuvchiga murojaat qiling." };
    kesh.put("royxat_soat", String(soat + 1), 3600);
    const avval = l.some(o => tel9(o.tel) === tel9(tel));   // shu raqam avval ro‘yxatdan o‘tgan bo‘lsa, qayta bepul sinov berilmaydi
    const id = "M" + String(l.reduce((m, o) => Math.max(m, +String(o.id).slice(1) || 0), 0) + 1).padStart(4, "0");
    const b = bugun();
    const o = { id, token: Utilities.getUuid(), nomi, rahbar, tel, manzil: String(d.manzil || "").slice(0, 200), hajm: String(d.hajm || "").slice(0, 40),
      login: String(d.login || "").slice(0, 40), royxat: b, sinovTugash: sanaQosh(b, avval ? -1 : SINOV_KUN), tugash: "", holat: "faol",
      xabar: avval ? "Bu telefon raqami avval ro‘yxatdan o‘tgan, shuning uchun bepul sinov berilmadi. Tarif tanlab to‘lang yoki sotuvchiga murojaat qiling." : "", izoh: avval ? "Takroriy ro‘yxat" : "",
      oxirgiKirish: hozir(), oquvchilar: 0, guruhlar: 0, xodimlar: 1, versiya: String(d.versiya || ""), tarif: "" };
    yoz(sh, o);
    return Object.assign(holatJavob(o), { token: o.token, takror: avval });
  }

  // Markaz dasturi har ochilganda holatini so‘raydi (kutilayotgan to‘lovlar ham shu yerda tekshiriladi)
  if (d.amal === "holat" || d.amal === "tolov_tekshir") {
    let o = markazTop(sh, d);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    const n = {}, kutilayotgan = kutilayotganlar(d.id, n);
    if (n.tolandi) o = markazTop(sh, d);   // to‘lov muddatni o‘zgartirgan — qayta o‘qiladi
    o.oxirgiKirish = hozir();
    const s = d.stat || {};
    ["oquvchilar", "guruhlar", "xodimlar", "versiya"].forEach(k => { if (s[k] !== undefined) o[k] = String(s[k]); });
    if (s.qarz !== undefined) o.stat = JSON.stringify({ qarz: +s.qarz || 0, qarzdor: +s.qarzdor || 0, oyTushum: +s.oyTushum || 0, oyXarajat: +s.oyXarajat || 0, dav: s.dav === null ? null : +s.dav || 0, lidOy: +s.lidOy || 0, vaqt: hozir() });
    if (d.nomi) o.nomi = String(d.nomi).trim().slice(0, 120);
    yoz(sh, o);
    return holatJavob(o, kutilayotgan);
  }

  // Qurilma o‘zgarishlarini yuboradi va boshqa qurilmalardagi o‘zgarishlarni oladi.
  // Har yozuv: {n: bo‘lim, k: kalit, v: qiymat (null = o‘chirilgan), t: qurilmadagi vaqt}. Yangisi (t katta) yutadi
  if (d.amal === "sinx") {
    const o = markazTop(sh, d);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    const kesh = CacheService.getScriptCache(); kesh.put("tk_" + o.id, o.token, 21600);
    const fl = faylOl(sh, o), f = fl.f, yangiV = f.v + 1, qabul = {}, kelgan = Array.isArray(d.ozg) ? d.ozg : [];
    let ozgardi = false, xodimOzg = false;
    kelgan.forEach(it => {
      if (!it || NOMLAR.indexOf(it.n) < 0 || it.k === undefined || it.k === null || it.k === "") return;
      const n = it.n, k = String(it.k), t = +it.t || 0, ns = f.ns[n] = f.ns[n] || {}, cur = ns[k];
      if (!cur || t > cur.t || (d.almashtir && t >= cur.t)) {
        ns[k] = { v: it.v === undefined ? null : it.v, t, s: yangiV }; qabul[n + "|" + k] = 1; ozgardi = true; if (n === "xodimlar") xodimOzg = true;
      }
    });
    // Zaxiradan tiklash: qurilmadagi baza to‘liq o‘rnini bosadi — unda yo‘q yozuvlar o‘chiriladi
    if (d.almashtir) Object.keys(f.ns).forEach(n => Object.keys(f.ns[n]).forEach(k => {
      if (!qabul[n + "|" + k] && f.ns[n][k].v !== null) { f.ns[n][k] = { v: null, t: Date.now(), s: yangiV }; ozgardi = true; if (n === "xodimlar") xodimOzg = true; }
    }));
    if (ozgardi) { f.v = yangiV; faylYoz(fl.file, f); if (xodimOzg) loginIndeks(o.id, f); }
    kesh.put("sv_" + o.id, String(f.v), 21600);
    const s0 = +d.s || 0, chiq = [];
    Object.keys(f.ns).forEach(n => Object.keys(f.ns[n]).forEach(k => { const x = f.ns[n][k]; if (x.s > s0 && !qabul[n + "|" + k]) chiq.push({ n, k, v: x.v, t: x.t }); }));
    return { ok: true, s: f.v, ozg: chiq, nomlar: NOMLAR };
  }

  // Sotuvchi admin paneldan «Direktor bo‘lib kirish»: bir martalik kod (10 daqiqa)
  if (d.amal === "yordam_kirish") {
    const kesh = CacheService.getScriptCache(), kod = String(d.kod || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40), id = kod.length >= 16 ? kesh.get("yd_" + kod) : null;
    if (!id) return { ok: false, xato: "Havola eskirgan yoki ishlatilgan. Admin paneldan qaytadan oching." };
    kesh.remove("yd_" + kod);
    const o = qatorlar(sh).find(x => x.id === id);
    if (!o || !o.fayl) return { ok: false, xato: "Markaz ma’lumoti serverda topilmadi." };
    const fl = faylOl(sh, o), ozg = [], xd = nsQator(fl.f, "xodimlar");
    const dir = xd.find(x => x.rol === "direktor" && x.faol !== false) || xd.find(x => x.rol === "direktor");
    if (!dir) return { ok: false, xato: "Markazda direktor topilmadi." };
    Object.keys(fl.f.ns).forEach(n => Object.keys(fl.f.ns[n]).forEach(k => { const x = fl.f.ns[n][k]; if (x.v !== null) ozg.push({ n, k, v: x.v, t: x.t }); }));
    return Object.assign(holatJavob(o), { token: o.token, xodimId: dir.id, s: fl.f.v, ozg, yordam: true });
  }

  // Istalgan qurilmadan kirish: login + parol xeshi. Markaz topilsa, uning butun ma’lumoti qaytadi
  if (d.amal === "kirish") {
    const login = String(d.login || "").trim().toLowerCase().slice(0, 40), xesh = String(d.xesh || "");
    if (!login || !xesh) return { ok: false, xato: "Login va parolni kiriting." };
    const kesh = CacheService.getScriptCache(), kk = "kx_" + login, n = +(kesh.get(kk) || 0);
    if (n >= 10) return { ok: false, kod: "blok", xato: "Ko‘p marta noto‘g‘ri urinish. 15 daqiqadan keyin qayta urinib ko‘ring." };
    const loginlar = qatorlarOl(loginVaraq(), LOGIN_USTUNLAR, "markazId"), mos = loginlar.filter(r => r.login === login && r.xesh === xesh);
    if (!mos.length) {
      kesh.put(kk, String(n + 1), 900);
      // Markaz eski versiyada ro‘yxatdan o‘tgan va ma’lumoti hali serverga yuklanmagan — tushunarli xabar
      const m = qatorlar(sh).find(x => String(x.login).toLowerCase() === login);
      if (m && !loginlar.some(r => r.markazId === m.id))
        return { ok: false, kod: "yuklanmagan", xato: "Bu markaz ma’lumotlari hali serverga yuklanmagan. Markaz ro‘yxatdan o‘tgan kompyuter yoki telefonda saytni bir marta oching (internet bilan) — shundan keyin istalgan qurilmadan kira olasiz." };
      return { ok: false, kod: "parol", xato: "Login yoki parol noto‘g‘ri." };
    }
    const faol = mos.filter(r => r.faol !== "false");
    if (!faol.length) return { ok: false, xato: "Bu xodimning kirishi o‘chirilgan. Rahbaringizga murojaat qiling." };
    const idlar = faol.map(r => r.markazId).filter((x, i, a) => a.indexOf(x) === i);
    if (idlar.length > 1) return { ok: false, xato: "Bu login bir nechta markazda bor. Sotuvchiga murojaat qiling." };
    const o = qatorlar(sh).find(x => x.id === idlar[0]);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    kesh.remove(kk);
    const fl = faylOl(sh, o), ozg = [];
    Object.keys(fl.f.ns).forEach(n => Object.keys(fl.f.ns[n]).forEach(k => { const x = fl.f.ns[n][k]; if (x.v !== null) ozg.push({ n, k, v: x.v, t: x.t }); }));
    o.oxirgiKirish = hozir(); yoz(sh, o);
    return Object.assign(holatJavob(o), { token: o.token, xodimId: faol[0].xodimId, s: fl.f.v, ozg });
  }

  // Boshqa qurilmadan «Parolni unutdim»: faqat rahbar logini bilan. Sotuvchi telefon qilib tekshiradi va yangi parol yuboradi
  if (d.amal === "parol_sorov_login") {
    const login = String(d.login || "").trim().toLowerCase().slice(0, 40);
    if (!login) return { ok: false, xato: "Loginni kiriting." };
    const kesh = CacheService.getScriptCache();
    if (kesh.get("ps_" + login)) return { ok: true };   // 30 daqiqada bir marta
    kesh.put("ps_" + login, "1", 1800);
    const r = qatorlarOl(loginVaraq(), LOGIN_USTUNLAR, "markazId").find(r => r.login === login && r.rol === "direktor");
    const o = r && qatorlar(sh).find(x => x.id === r.markazId);
    if (o) xabarYoz(xabarVaraq(), { id: "x" + Date.now() + Math.floor(Math.random() * 1000), markazId: o.id, markaz: o.nomi, kimdan: "markaz", turi: "parol_sorov", matn: "Parolni unutdim (boshqa qurilmadan)", vaqt: Date.now(), oqildi: "", login });
    return { ok: true };   // login bor-yo‘qligi oshkor qilinmaydi
  }

  // Markaz tarif tanlab to‘lov qilmoqchi: TezCheck'da chek yaratiladi, to‘lov sahifasi havolasi qaytadi
  if (d.amal === "tolov_yarat") {
    const o = markazTop(sh, d);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    if (o.holat === "bloklangan") return { ok: false, xato: "Markaz bloklangan. Sotuvchiga murojaat qiling." };
    const t = tarifOl(d.tarif), oylar = +d.oylar;
    if (!t || OYLAR.indexOf(oylar) < 0) return { ok: false, xato: "Tarif yoki muddat noto‘g‘ri." };
    const summa = t.narx * oylar, tsh = tolovVaraq();
    // Bir kun ichida xuddi shu tarif uchun yaratilgan to‘lanmagan chek bo‘lsa — o‘shani qaytaradi
    const bor = tolovlar(tsh).find(x => x.markazId === o.id && x.holat === "kutilmoqda" && x.tarif === t.k && +x.oylar === oylar && x.havola && x.yaratildi.slice(0, 10) >= sanaQosh(bugun(), -1));
    if (bor) return { ok: true, havola: bor.havola, billId: bor.billId, summa };
    const ref = o.id + "-" + t.k + "-" + oylar + "-" + Date.now();
    const r = tcSorov("/bills", {
      amount_minor: summa * 100,
      title: "O‘quv Markaz CRM — " + t.nom + " tarif, " + oylar + " oy",
      description: o.nomi + " (" + o.id + ")",
      external_reference: ref,
      return_url: CRM_MANZIL + "#tolov",
    }, ref);
    const billId = (r.bill || {}).id, havola = r.payment_url;
    if (!billId || !havola) throw new Error("To‘lov tizimi to‘lov havolasini bermadi.");
    tolovYoz(tsh, { billId, markazId: o.id, markaz: o.nomi, tarif: t.k, oylar, summa, holat: "kutilmoqda", yaratildi: hozir(), tolandi: "", usul: "", havola, muhit: "", izoh: (r.bill || {}).reference || "" });
    return { ok: true, havola, billId, summa };
  }

  // Markaz sotuvchiga yozadi (masalan «Parolni unutdim»). Kirmasdan ham ishlaydi: markaz tokeni qurilmada bor
  if (d.amal === "chat_yoz") {
    const o = markazTop(sh, d);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    const turi = d.turi === "parol_sorov" ? "parol_sorov" : "matn";
    const matnT = String(d.matn || (turi === "parol_sorov" ? "Parolni unutdim" : "")).trim().slice(0, 1000);
    if (!matnT) return { ok: false, xato: "Xabar bo‘sh." };
    const xsh = xabarVaraq();
    xabarYoz(xsh, { id: "x" + Date.now() + Math.floor(Math.random() * 1000), markazId: o.id, markaz: o.nomi, kimdan: "markaz", turi, matn: matnT, vaqt: Date.now(), oqildi: "", login: String(d.login || "").slice(0, 40) });
    return { ok: true, xabarlar: chatXabarlar(o.id, xsh).map(x => xabarOchiq(x, false)) };
  }
  // Markaz chatni o‘qiydi. Sotuvchi yuborgan yangi parol shu yerda bir marta beriladi, keyin jadvalda yashiriladi
  if (d.amal === "chat_ol") {
    const o = markazTop(sh, d);
    if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };
    const xsh = xabarVaraq(), l = chatXabarlar(o.id, xsh), chiq = [];
    l.forEach(x => {
      // Yangi parol faqat 24 soat ichida beriladi; eskirgani jadvalda ham yashiriladi
      const eskirgan = x.kimdan === "admin" && x.turi === "parol" && !x.oqildi && Date.now() - +x.vaqt > 864e5;
      if (eskirgan) { x.oqildi = hozir(); x.matn = YASHIRIN; xabarYoz(xsh, x); }
      const yangiParol = !eskirgan && x.kimdan === "admin" && x.turi === "parol" && !x.oqildi;
      chiq.push(xabarOchiq(x, yangiParol));
      if (x.kimdan === "admin" && !x.oqildi) { x.oqildi = hozir(); if (yangiParol) x.matn = YASHIRIN; xabarYoz(xsh, x); }
    });
    return { ok: true, xabarlar: chiq };
  }

  // ----- Admin amallari: parol talab qilinadi -----
  if (String(d.amal || "").indexOf("admin_") === 0) {
    const kesh = CacheService.getScriptCache();
    const parol = prop("ADMIN_PAROL");
    if (!parol) return { ok: false, xato: "Server sozlanmagan: sozlash() funksiyasini ishga tushiring." };
    // Kirgan admin sessiya kaliti bilan ishlaydi: begona odam parol terib blok qo‘zg‘atsa ham, ochiq panel uzilmaydi
    const sessiyaOk = d.sessiya && String(d.sessiya).length > 30 && kesh.get("admin_s_" + d.sessiya) === "1";
    if (!sessiyaOk) {
      if (d.amal !== "admin_kirish") return { ok: false, kod: "parol", xato: "Sessiya tugadi. Qayta kiring." };
      const xatolar = +(kesh.get("admin_xato") || 0);
      if (xatolar >= 10) return { ok: false, kod: "blok", xato: "Ko‘p marta noto‘g‘ri parol. 10 daqiqadan keyin urinib ko‘ring." };
      if (d.parol !== parol) { kesh.put("admin_xato", String(xatolar + 1), 600); return { ok: false, kod: "parol", xato: "Parol noto‘g‘ri." }; }
      const s = Utilities.getUuid() + Utilities.getUuid();
      kesh.put("admin_s_" + s, "1", 21600);   // 6 soat
      return { ok: true, bugun: bugun(), sessiya: s };
    }
    kesh.put("admin_s_" + d.sessiya, "1", 21600);   // faol ishlayotgan admin uchun muddat uzayadi
    if (d.amal === "admin_kirish") return { ok: true, bugun: bugun(), sessiya: d.sessiya };
    if (d.amal === "admin_chiqish") { kesh.remove("admin_s_" + d.sessiya); return { ok: true }; }
    // Qo‘ng‘iroqcha: markazlardan kelgan o‘qilmagan xabarlar va suhbatlar ro‘yxati
    if (d.amal === "admin_bildirish") {
      const guruh = {};
      xabarlar(xabarVaraq()).forEach(x => {
        const g = guruh[x.markazId] = guruh[x.markazId] || { markazId: x.markazId, markaz: x.markaz, oqilmagan: 0, parolSorov: false, oxirgi: null };
        if (x.kimdan === "markaz" && !x.oqildi) { g.oqilmagan++; if (x.turi === "parol_sorov") g.parolSorov = true; }
        if (!g.oxirgi || +x.vaqt > g.oxirgi.vaqt) g.oxirgi = xabarOchiq(x, false);
      });
      const suhbatlar = Object.keys(guruh).map(k => guruh[k]).sort((a, b) => (b.oqilmagan > 0) - (a.oqilmagan > 0) || b.oxirgi.vaqt - a.oxirgi.vaqt).slice(0, 50);
      return { ok: true, soni: suhbatlar.reduce((s, g) => s + g.oqilmagan, 0), suhbatlar };
    }
    if (d.amal === "admin_sms" || d.amal === "admin_sms_set") return smsAdmin(d, sh);
    if (d.amal === "admin_royxat") {
      if (d.tekshir) kutilayotganlar();
      return { ok: true, bugun: bugun(), markazlar: qatorlar(sh).map(ochiq), tolovlar: tolovlar(tolovVaraq()).map(t => { const r = Object.assign({}, t); delete r._qator; return r; }),
        tariflar: TARIFLAR, oylar: OYLAR, tolovYoqilgan: !!prop("TEZCHECK_KALIT") };
    }

    const o = qatorlar(sh).find(x => x.id === d.id);
    if (!o) return { ok: false, xato: "Markaz topilmadi." };
    if (d.amal === "admin_ozgar") {
      const m = d.maydonlar || {};
      if (m.holat !== undefined) { if (["faol", "bloklangan"].indexOf(m.holat) < 0) return { ok: false, xato: "Holat noto‘g‘ri." }; o.holat = m.holat; }
      if (m.tarif !== undefined) { if (m.tarif && !tarifOl(m.tarif)) return { ok: false, xato: "Tarif noto‘g‘ri." }; o.tarif = m.tarif; }
      ["tugash", "sinovTugash"].forEach(k => { if (m[k] !== undefined) { if (m[k] && !/^\d{4}-\d{2}-\d{2}$/.test(m[k])) throw new Error("Sana noto‘g‘ri."); o[k] = m[k]; } });
      ["xabar", "izoh", "nomi", "rahbar", "tel", "manzil"].forEach(k => { if (m[k] !== undefined) o[k] = String(m[k]).slice(0, 500); });
      yoz(sh, o);
      return { ok: true, bugun: bugun(), markaz: ochiq(o) };
    }
    // Markaz ichi: sozlamalar, xodimlar, lavozimlar va statistika (markaz faylidan)
    if (d.amal === "admin_markaz") {
      if (!o.fayl) return { ok: true, yuklanmagan: true };
      return Object.assign({ ok: true }, adminMarkaz(faylOl(sh, o).f));
    }
    // Sozlamalarni masofadan o‘zgartirish: markaz qurilmalari keyingi sinxronda oladi
    if (d.amal === "admin_soz") {
      if (!o.fayl) return { ok: false, xato: "Markaz ma’lumoti hali serverga yuklanmagan." };
      const m = d.soz || {}, fl = faylOl(sh, o), obj = (fl.f.ns._obj = fl.f.ns._obj || {}), cur = (obj.sozlamalar || {}).v || {}, yangi = Object.assign({}, cur);
      ["markazNomi", "markazTel", "manzil"].forEach(k => { if (m[k] !== undefined) yangi[k] = String(m[k]).trim().slice(0, 200); });
      if (m.logo !== undefined) { const l = String(m.logo || ""); if (l && (!/^data:image\/(png|jpeg|webp);base64,/.test(l) || l.length > 150000)) return { ok: false, xato: "Logo rasm noto‘g‘ri yoki juda katta." }; yangi.logo = l; }
      if (m.chek !== undefined) { if (typeof m.chek !== "object" || JSON.stringify(m.chek).length > 4000) return { ok: false, xato: "Chek sozlamasi noto‘g‘ri." }; yangi.chek = m.chek; }
      if (m.lavozimlar !== undefined) { if (!Array.isArray(m.lavozimlar) || JSON.stringify(m.lavozimlar).length > 30000) return { ok: false, xato: "Lavozimlar noto‘g‘ri." }; yangi.lavozimlar = m.lavozimlar; }
      if (m.yashirin !== undefined) {
        if (!Array.isArray(m.yashirin) || m.yashirin.length > 40 || m.yashirin.some(z => !/^[a-z]{3,20}$/.test(z) || ["bosh", "menyu", "sozlamalar"].indexOf(z) >= 0)) return { ok: false, xato: "Bo‘limlar ro‘yxati noto‘g‘ri." };
        yangi.yashirin = m.yashirin;
      }
      faylgaYoz(fl, "_obj", "sozlamalar", yangi, o);
      if (m.markazNomi) { o.nomi = String(m.markazNomi).trim().slice(0, 120); yoz(sh, o); }
      return Object.assign({ ok: true, markaz: ochiq(o) }, adminMarkaz(fl.f));
    }
    // Xodim: yangi parol, kirishni yoqish/o‘chirish, login
    if (d.amal === "admin_xodim") {
      if (!o.fayl) return { ok: false, xato: "Markaz ma’lumoti hali serverga yuklanmagan." };
      const fl = faylOl(sh, o), xd = fl.f.ns.xodimlar || {}, k = Object.keys(xd).find(z => xd[z].v && (xd[z].v.id === d.xodimId || z === d.xodimId));
      if (!k) return { ok: false, xato: "Xodim topilmadi." };
      const x = Object.assign({}, xd[k].v);
      if (d.parol !== undefined) {
        const p = String(d.parol);
        if (x.rol === "direktor" ? p.length < 8 || p.length > 64 : !/^\d{8}$/.test(p)) return { ok: false, xato: x.rol === "direktor" ? "Rahbar paroli 8–64 belgi bo‘lsin." : "Xodim paroli aynan 8 ta raqam bo‘lsin." };
        x.pinXesh = parolXesh(p);
      }
      if (d.faol !== undefined) { if (x.rol === "direktor" && !d.faol) return { ok: false, xato: "Direktorning kirishini o‘chirib bo‘lmaydi." }; x.faol = !!d.faol; }
      if (d.login !== undefined) {
        const l = String(d.login).trim().toLowerCase();
        if (!/^[a-z0-9._]{3,40}$/.test(l)) return { ok: false, xato: "Login: 3–40 belgi, kichik lotin harf, raqam, nuqta yoki pastki chiziq." };
        if (qatorlarOl(loginVaraq(), LOGIN_USTUNLAR, "markazId").some(r => r.login === l && r.xodimId !== x.id)) return { ok: false, xato: "Bu login band." };
        x.login = l;
      }
      faylgaYoz(fl, "xodimlar", k, x, o); loginIndeks(o.id, fl.f);
      return Object.assign({ ok: true }, adminMarkaz(fl.f));
    }
    // Hisobni nolga tushirish: to‘lovlar, xarajatlar (va cheklar) o‘chadi, qarz esa tanlangan sanadan boshlab hisoblanadi
    if (d.amal === "admin_nol") {
      if (!o.fayl) return { ok: false, xato: "Markaz ma’lumoti hali serverga yuklanmagan." };
      if (String(d.tasdiq || "").trim().toUpperCase() !== "NOL") return { ok: false, xato: "Tasdiqlash uchun NOL so‘zini yozing." };
      const sana = String(d.sana || ""), nima = d.nima || {};
      if (nima.qarz && !/^\d{4}-\d{2}-\d{2}$/.test(sana)) return { ok: false, xato: "Hisob boshlanish sanasi noto‘g‘ri." };
      if (!nima.tolov && !nima.xarajat && !nima.qarz) return { ok: false, xato: "Hech narsa tanlanmagan." };
      const fl = faylOl(sh, o), f = fl.f, yangiV = f.v + 1, t = Date.now(), son = { tolov: 0, xarajat: 0 };
      const tozala = n => { const ns = f.ns[n] || {}; let c = 0; Object.keys(ns).forEach(k => { if (ns[k].v !== null) { ns[k] = { v: null, t, s: yangiV }; c++; } }); return c; };
      if (nima.tolov) { son.tolov = tozala("tolovlar"); tozala("cheklar"); }
      if (nima.xarajat) son.xarajat = tozala("xarajatlar");
      if (nima.qarz) {
        const obj = (f.ns._obj = f.ns._obj || {}), cur = (obj.sozlamalar || {}).v || {};
        obj.sozlamalar = { v: Object.assign({}, cur, { hisobBoshi: sana }), t, s: yangiV };
      }
      f.v = yangiV; faylYoz(fl.file, f);
      CacheService.getScriptCache().put("sv_" + o.id, String(f.v), 21600);
      return Object.assign({ ok: true, ochirildi: son }, adminMarkaz(f));
    }
    // «Direktor bo‘lib kirish»: bir martalik havola (10 daqiqa)
    if (d.amal === "admin_yordam") {
      if (!o.fayl) return { ok: false, xato: "Markaz ma’lumoti hali serverga yuklanmagan: markaz saytni internet bilan bir marta ochishi kerak." };
      const kod = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 8);
      CacheService.getScriptCache().put("yd_" + kod, o.id, 600);
      return { ok: true, kod, havola: CRM_MANZIL + "?yordam=" + kod };
    }
    // Naqd yoki kartaga o‘tkazilgan to‘lovni qo‘lda yozish: muddat uzayadi, tushumga qo‘shiladi
    if (d.amal === "admin_tolov_qosh") {
      const t = tarifOl(d.tarif), oylar = +d.oylar, summa = Math.max(0, Math.round(+d.summa || 0));
      if (!t || !(oylar >= 1 && oylar <= 24)) return { ok: false, xato: "Tarif yoki muddat noto‘g‘ri." };
      const tsh = tolovVaraq(), tol = { billId: "naqd-" + Date.now(), markazId: o.id, markaz: o.nomi, tarif: t.k, oylar, summa: summa || t.narx * oylar, holat: "tolandi",
        yaratildi: hozir(), tolandi: hozir(), usul: String(d.usul || "naqd").slice(0, 40), havola: "", muhit: "qo‘lda", izoh: String(d.izoh || "").slice(0, 300) };
      tolovYoz(tsh, tol);
      uzaytir(o, t.k, oylar); yoz(sh, o);
      const r = Object.assign({}, tol); delete r._qator;
      return { ok: true, bugun: bugun(), markaz: ochiq(o), tolov: r };
    }
    // Suhbatni ochish: markaz xabarlari o‘qilgan bo‘ladi
    if (d.amal === "admin_chat_ol") {
      const xsh = xabarVaraq(), l = chatXabarlar(o.id, xsh);
      l.forEach(x => { if (x.kimdan === "markaz" && !x.oqildi) { x.oqildi = hozir(); xabarYoz(xsh, x); } });
      return { ok: true, xabarlar: l.map(x => xabarOchiq(x, x.kimdan === "admin" && x.turi === "parol" && !x.oqildi)) };
    }
    // Sotuvchi javob yozadi yoki rahbarga yangi parol yuboradi (markaz qurilmasida avtomatik o‘rnatiladi)
    if (d.amal === "admin_chat_yoz") {
      const turi = d.turi === "parol" ? "parol" : "matn", matnT = String(d.matn || "").trim().slice(0, 1000);
      if (turi === "parol" && (matnT.length < 8 || matnT.length > 64)) return { ok: false, xato: "Parol 8–64 belgi bo‘lsin." };
      if (!matnT) return { ok: false, xato: "Xabar bo‘sh." };
      const xsh = xabarVaraq();
      let serverda = true;
      if (turi === "parol") {   // serverdagi ma’lumotga ham yoziladi: rahbar istalgan qurilmadan yangi parol bilan kiradi
        const soLogin = (chatXabarlar(o.id, xsh).filter(x => x.kimdan === "markaz" && x.login).pop() || {}).login || "";
        serverda = parolOrnat(sh, o, String(soLogin).toLowerCase(), matnT);
      }
      xabarYoz(xsh, { id: "x" + Date.now() + Math.floor(Math.random() * 1000), markazId: o.id, markaz: o.nomi, kimdan: "admin", turi, matn: matnT, vaqt: Date.now(), oqildi: "", login: "" });
      return { ok: true, serverda, xabarlar: chatXabarlar(o.id, xsh).map(x => xabarOchiq(x, x.kimdan === "admin" && x.turi === "parol" && !x.oqildi)) };
    }
    if (d.amal === "admin_ochir") {
      if (o.fayl) { try { DriveApp.getFileById(o.fayl).setTrashed(true); } catch (e) {} }   // Drive savatchasida 30 kun turadi
      loginIndeks(o.id, null);
      const kesh = CacheService.getScriptCache(); kesh.remove("tk_" + o.id); kesh.remove("sv_" + o.id);
      smsQurilmaOchir(o.id);
      sh.deleteRow(o._qator); return { ok: true };
    }
  }
  return { ok: false, xato: "Noma’lum amal." };
}

/* =====================================================================
   7. AVTO-SMS — markaz telefonidagi SIM kartadan SMS
   CRM navbatga qo‘yadi (SmsQueue) → markaz telefonidagi «O‘quv Markaz SMS» ilovasi
   har 30 soniyada so‘raydi va SIM kartadan yuboradi → holatni qaytaradi.
   Pullik SMS-shlyuz yo‘q: SMS markazning o‘z tarifi bo‘yicha hisoblanadi.
   ===================================================================== */
const SMS_QURILMA = "SmsDevices";
const SMS_QURILMA_U = ["id", "acc", "token", "model", "sim", "appVer", "lastPing", "status", "createdAt"];
const SMS_NAVBAT = "SmsQueue";
const SMS_NAVBAT_U = ["id", "acc", "pid", "phone", "text", "source", "status", "attempts", "error", "createdAt", "pickedAt", "sentAt", "deliveredAt"];
const SMS_SNAP = "SmsSnap";   // CRM hisoblagan qarzdorlar ro‘yxati (avtomatik eslatma uchun)
const SMS_SNAP_U = ["acc", "vaqt", "sana", "json"];
const SMS_KUNLAR = [1, 3, 7, 14, 30];      // muddati shuncha kun o‘tganda avtomatik eslatma
const SMS_AVTO_SOAT = "10:00";             // avtomatik eslatmalar shu vaqtdan (yoki ish vaqti boshidan) keyin
const SMS_STD_MATN = "[markaz]: Assalomu alaykum! [ism]ning to'lovidan [summa] so'm qarzdorlik bor ([davr]). Iltimos, to'lovni amalga oshiring. Tel: [tel]";
const SMS_GLOBAL_STD = { off: false, limit: 50, gap: 25, tariflar: ["standart", "premium"] };

function smsVaraqlar() { smsQurilmaVaraq(); smsNavbatVaraq(); smsSnapVaraq(); }
const smsQurilmaVaraq = () => varaqOl(SMS_QURILMA, SMS_QURILMA_U);
const smsNavbatVaraq = () => varaqOl(SMS_NAVBAT, SMS_NAVBAT_U);
const smsSnapVaraq = () => varaqOl(SMS_SNAP, SMS_SNAP_U);
const smsQurilmalar = sh => qatorlarOl(sh, SMS_QURILMA_U, "id");
const smsNavbat = sh => qatorlarOl(sh, SMS_NAVBAT_U, "id");
const smsYoz = (sh, o) => yozOl(sh, SMS_NAVBAT_U, o);
const soatMin = () => Utilities.formatDate(new Date(), VAQT_ZONA, "HH:mm");
const msKun = ms => (+ms ? Utilities.formatDate(new Date(+ms), VAQT_ZONA, "yyyy-MM-dd") : "");

// Sotuvchining umumiy sozlamalari (admin saytdan): hamma uchun o‘chirish, standart limit, SMS oralig‘i, qaysi tariflarda
function smsGlobal() {
  let g = {}; try { g = JSON.parse(prop("SMS_GLOBAL") || "{}"); } catch (e) {}
  return Object.assign({}, SMS_GLOBAL_STD, g);
}
// Markazning Avto-SMS sozlamasi (Markazlar varag‘idagi smsCfg ustuni, JSON)
function smsCfgOl(o) {
  let c = {}; try { c = JSON.parse(o.smsCfg || "{}"); } catch (e) {}
  const g = smsGlobal();
  return { auto: c.auto === true, agreed: c.agreed === true, limit: Math.min(150, Math.max(10, +c.limit || g.limit || 50)),
    from: /^\d\d:00$/.test(c.from) ? c.from : "09:00", to: /^\d\d:00$/.test(c.to) ? c.to : "21:00",
    kunlar: Array.isArray(c.kunlar) ? c.kunlar.filter(k => SMS_KUNLAR.indexOf(+k) >= 0).map(Number) : [1, 3, 7],
    matn: String(c.matn || SMS_STD_MATN).slice(0, 400), tel: String(c.tel || "").slice(0, 40) };
}
// Markaz Avto-SMS dan foydalana oladimi (bloklanmagan, muddati bor, tarifi mos)
function smsRuxsat(o, g) {
  g = g || smsGlobal();
  if (g.off) return { ok: false, sabab: "Avto-SMS vaqtincha to‘xtatilgan (sotuvchi tomonidan)." };
  if (o.holat === "bloklangan") return { ok: false, sabab: "Markaz bloklangan." };
  const tugash = [o.sinovTugash, o.tugash].filter(Boolean).sort().pop() || "";
  if (!tugash || tugash < bugun()) return { ok: false, sabab: "Obuna muddati tugagan." };
  const faol = o.tugash && o.tugash >= (o.sinovTugash || "");
  if (faol && g.tariflar.indexOf(o.tarif) < 0) {
    const nomlar = g.tariflar.map(k => (tarifOl(k) || {}).nom || k).join(" yoki ");
    return { ok: false, sabab: "Avto-SMS " + ((tarifOl(o.tarif) || {}).nom || "joriy") + " tarifida yo‘q. " + nomlar + " tarifiga o‘ting.", tarif: true };
  }
  return { ok: true, sabab: "" };
}
// Telefon raqami: +998XXXXXXXXX (O‘zbekiston). Noto‘g‘ri bo‘lsa — ""
function smsTel(t) {
  let r = String(t || "").replace(/\D/g, "");
  if (r.length === 9) r = "998" + r;
  return /^998\d{9}$/.test(r) ? "+" + r : "";
}
// SMS matni: o‘zbekcha tutuq belgilari oddiy ' ga almashtiriladi — aks holda SMS 70 belgilik qismlarga bo‘linib, qimmatga tushadi
function smsMatn(s) {
  return String(s || "").replace(/[‘’ʻʼ`´]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")
    .replace(/[ \t]/g, " ").replace(/ {2,}/g, " ").replace(/\r/g, "").trim().slice(0, 480);
}
function smsSoat(from, to) { const h = soatMin(); return h >= from && h < to; }

// Kesh: tez yo‘l (telefon har 30 soniyada so‘raydi — jadvalni har safar o‘qimaslik uchun)
const SMS_KESH = 21600;
function smsKeshInfo(o, cfg, ruxsat) {
  const g = smsGlobal(), info = { nomi: o.nomi, from: cfg.from, to: cfg.to, limit: cfg.limit, gap: Math.max(5, +g.gap || 25), off: !ruxsat.ok, sabab: ruxsat.sabab };
  CacheService.getScriptCache().put("smsi_" + o.id, JSON.stringify(info), 600);
  return info;
}
function smsPingYoz(acc, d) {
  CacheService.getScriptCache().put("smsp_" + acc, JSON.stringify({ t: Date.now(), sim: String(d.sim || "").slice(0, 60), appVer: String(d.appVer || "").slice(0, 30) }), SMS_KESH);
}
function smsPingOl(acc, q) {
  let p = null; try { p = JSON.parse(CacheService.getScriptCache().get("smsp_" + acc) || "null"); } catch (e) {}
  const t = Math.max(+(p && p.t) || 0, +(q && q.lastPing) || 0);
  return { lastPing: t, online: Date.now() - t < 3 * 60000, sim: (p && p.sim) || (q && q.sim) || "", appVer: (p && p.appVer) || (q && q.appVer) || "" };
}
const smsAppKod = v => { const m = String(v || "").match(/\((\d+)\)/); return m ? +m[1] : 0; };

// Tez yo‘l: navbat bo‘sh bo‘lsa — lock va jadvalsiz javob. null — sekin yo‘lga o‘tish kerak
function smsTez(d) {
  const kesh = CacheService.getScriptCache(), dt = String(d.dt || "");
  if (dt.length < 30) return null;
  const acc = kesh.get("smsdt_" + dt), info = acc && kesh.get("smsi_" + acc);
  if (!acc || !info || !kesh.get("smspw_" + acc)) return null;   // qurilma qatori 10 daqiqada bir yangilanadi
  if (!d.ping && kesh.get("smsq_" + acc) !== "0") return null;
  smsPingYoz(acc, d);
  return Object.assign({ ok: true, items: [] }, JSON.parse(info));
}

// Telefon qurilmasini token bo‘yicha topadi
function smsQurilmaTop(dt) {
  if (String(dt || "").length < 30) return null;
  const qsh = smsQurilmaVaraq(), q = smsQurilmalar(qsh).find(x => x.token === dt);
  return q ? { qsh, q } : null;
}
function smsQurilmaOchir(acc) {
  const qsh = smsQurilmaVaraq(), kesh = CacheService.getScriptCache();
  smsQurilmalar(qsh).filter(x => x.acc === acc).sort((a, b) => b._qator - a._qator).forEach(x => { kesh.remove("smsdt_" + x.token); qsh.deleteRow(x._qator); });
  kesh.remove("smsi_" + acc); kesh.remove("smsp_" + acc); kesh.remove("smspw_" + acc);
}
// 10 daqiqada «sending» dan chiqmagan SMS qayta navbatga; 3 urinishdan keyin — failed
function smsOsilganlar(nsh, l) {
  const t = Date.now();
  l.filter(x => x.status === "sending" && t - +x.pickedAt > 10 * 60000).forEach(x => {
    if (+x.attempts >= 3) { x.status = "failed"; x.error = "Telefon javob bermadi (3 urinish)"; }
    else { x.status = "queued"; x.pickedAt = ""; }
    smsYoz(nsh, x);
  });
}
const smsBugunIshlatilgan = (l, acc) => l.filter(x => x.acc === acc && ["sending", "sent", "delivered", "failed"].indexOf(x.status) >= 0 && msKun(x.pickedAt) === bugun()).length;
function smsNavbatBelgi(acc, l) {
  const bor = l.some(x => x.acc === acc && (x.status === "queued" || x.status === "sending"));
  CacheService.getScriptCache().put("smsq_" + acc, bor ? "1" : "0", SMS_KESH);
}

// CRM uchun to‘liq holat: qurilma, statistika, sozlama, tarix (100 ta)
function smsHolat(o, nsh) {
  const g = smsGlobal(), cfg = smsCfgOl(o), ruxsat = smsRuxsat(o, g), b = bugun();
  const q = smsQurilmalar(smsQurilmaVaraq()).filter(x => x.acc === o.id).pop() || null;
  const l = smsNavbat(nsh || smsNavbatVaraq()).filter(x => x.acc === o.id);
  let qurilma = null;
  if (q) { const p = smsPingOl(o.id, q); qurilma = { model: q.model, sim: p.sim, appVer: p.appVer, appCode: smsAppKod(p.appVer), lastPing: p.lastPing, online: p.online, createdAt: +q.createdAt }; }
  const stat = { yuborildi: l.filter(x => (x.status === "sent" || x.status === "delivered") && msKun(x.sentAt) === b).length,
    navbatda: l.filter(x => x.status === "queued" || x.status === "sending").length,
    xato: l.filter(x => x.status === "failed" && msKun(x.pickedAt || x.createdAt) === b).length,
    ishlatildi: smsBugunIshlatilgan(l, o.id), limit: cfg.limit };
  const tarix = l.sort((a, b2) => +b2.createdAt - +a.createdAt).slice(0, 100).map(x => ({ id: x.id, pid: x.pid, phone: x.phone, text: x.text, source: x.source, status: x.status,
    error: x.error, createdAt: +x.createdAt, sentAt: +x.sentAt || 0, deliveredAt: +x.deliveredAt || 0 }));
  return { ok: true, cfg, ruxsat: ruxsat.ok, sabab: ruxsat.sabab, global: { off: !!g.off, gap: g.gap, tariflar: g.tariflar }, qurilma, stat, tarix, kunlar: SMS_KUNLAR, stdMatn: SMS_STD_MATN };
}

function smsAmal(d, sh) {
  const kesh = CacheService.getScriptCache();

  /* ----- Telefon ilovasi (device-token bilan) ----- */
  if (d.amal === "smsPair") {
    const kod = String(d.code || "").replace(/\D/g, "");
    const xato = +(kesh.get("smspc_xato") || 0);
    if (xato >= 60) return { ok: false, xato: "Juda ko‘p urinish. 10 daqiqadan keyin qayta urinib ko‘ring." };
    const acc = kod.length === 6 ? kesh.get("smspc_" + kod) : null;
    if (!acc) { kesh.put("smspc_xato", String(xato + 1), 600); return { ok: false, kod: "kod", xato: "Kod noto‘g‘ri yoki muddati o‘tgan. CRM’da yangi kod oling." }; }
    const o = qatorlar(sh).find(x => x.id === acc);
    if (!o) return { ok: false, xato: "Markaz topilmadi." };
    smsQurilmaOchir(acc);   // akkauntning eski telefonlari o‘chiriladi
    const token = Utilities.getUuid() + Utilities.getUuid(), t = Date.now();
    yozOl(smsQurilmaVaraq(), SMS_QURILMA_U, { id: "D" + t, acc, token, model: String(d.model || "").slice(0, 80), sim: String(d.sim || "").slice(0, 60),
      appVer: String(d.appVer || "").slice(0, 30), lastPing: t, status: "faol", createdAt: t });
    kesh.remove("smspc_" + kod); kesh.remove("smspa_" + acc);
    kesh.put("smsdt_" + token, acc, SMS_KESH); kesh.put("smspw_" + acc, "1", 600); smsPingYoz(acc, d);
    const cfg = smsCfgOl(o), info = smsKeshInfo(o, cfg, smsRuxsat(o));
    smsNavbatBelgi(acc, smsNavbat(smsNavbatVaraq()));
    return Object.assign({ ok: true, token }, info);
  }

  if (d.amal === "smsPull" || d.amal === "smsReport" || (d.amal === "smsUnpair" && d.dt)) {
    const t0 = smsQurilmaTop(d.dt);
    if (!t0) return { ok: false, kod: "uzilgan", xato: "Telefon uzilgan. CRM’da yangi ulash kodini oling." };
    const { qsh, q } = t0, acc = q.acc, o = qatorlar(sh).find(x => x.id === acc);
    if (!o) return { ok: false, kod: "uzilgan", xato: "Markaz topilmadi." };
    if (d.amal === "smsUnpair") { smsQurilmaOchir(acc); return { ok: true }; }
    kesh.put("smsdt_" + d.dt, acc, SMS_KESH);
    const nsh = smsNavbatVaraq(), l = smsNavbat(nsh);

    if (d.amal === "smsReport") {
      const idx = {}; l.forEach(x => { if (x.acc === acc) idx[x.id] = x; });
      (Array.isArray(d.items) ? d.items : []).slice(0, 50).forEach(it => {
        const x = idx[String(it && it.id)]; if (!x) return;
        const t = +it.t || Date.now();
        if (it.status === "sent") { if (x.status !== "delivered") x.status = "sent"; x.sentAt = x.sentAt || t; x.error = ""; }
        else if (it.status === "delivered") { x.status = "delivered"; x.deliveredAt = t; x.sentAt = x.sentAt || t; x.error = ""; }
        else if (it.status === "failed") { x.status = "failed"; x.error = String(it.error || "Yuborilmadi").slice(0, 200); }
        else return;
        smsYoz(nsh, x);
      });
      smsNavbatBelgi(acc, l);
      return { ok: true };
    }

    // smsPull: qurilma «tirik», navbatdan 5 tagacha SMS
    q.lastPing = Date.now(); q.status = "faol";
    ["sim", "appVer", "model"].forEach(k => { if (d[k]) q[k] = String(d[k]).slice(0, 80); });
    yozOl(qsh, SMS_QURILMA_U, q); kesh.put("smspw_" + acc, "1", 600); smsPingYoz(acc, d);
    const cfg = smsCfgOl(o), ruxsat = smsRuxsat(o), info = smsKeshInfo(o, cfg, ruxsat);
    smsOsilganlar(nsh, l);
    let items = [];
    if (!d.ping && ruxsat.ok && smsSoat(cfg.from, cfg.to)) {
      const qoldi = Math.min(5, cfg.limit - smsBugunIshlatilgan(l, acc));
      if (qoldi > 0) {
        const t = Date.now();
        items = l.filter(x => x.acc === acc && x.status === "queued").sort((a, b) => +a.createdAt - +b.createdAt).slice(0, qoldi);
        items.forEach(x => { x.status = "sending"; x.pickedAt = t; x.attempts = (+x.attempts || 0) + 1; smsYoz(nsh, x); });
      } else info.limitTugadi = true;
    }
    smsNavbatBelgi(acc, l);
    return Object.assign({ ok: true, items: items.map(x => ({ id: x.id, phone: x.phone, text: x.text })) }, info);
  }

  /* ----- CRM (markaz id + token bilan) ----- */
  const o = markazTop(sh, d);
  if (!o) return { ok: false, kod: "topilmadi", xato: "Markaz tizimda topilmadi." };

  if (d.amal === "smsList") return smsHolat(o);

  if (d.amal === "smsSet") {
    const c = smsCfgOl(o), m = d.cfg || {};
    if (m.agreed !== undefined) c.agreed = m.agreed === true;
    if (m.auto !== undefined) c.auto = m.auto === true;
    if (m.limit !== undefined) c.limit = Math.min(150, Math.max(10, Math.round(+m.limit) || 50));
    if (m.from !== undefined || m.to !== undefined) {
      const f = String(m.from || c.from), t = String(m.to || c.to);
      if (!/^\d\d:00$/.test(f) || !/^\d\d:00$/.test(t) || f >= t) return { ok: false, xato: "Ish vaqti noto‘g‘ri: boshlanishi tugashidan oldin bo‘lsin." };
      c.from = f; c.to = t;
    }
    if (Array.isArray(m.kunlar)) c.kunlar = m.kunlar.map(Number).filter((k, i, a) => SMS_KUNLAR.indexOf(k) >= 0 && a.indexOf(k) === i).sort((a, b) => a - b);
    if (m.matn !== undefined) { const t = smsMatn(m.matn); c.matn = t || SMS_STD_MATN; }
    if (m.tel !== undefined) c.tel = String(m.tel).slice(0, 40);
    if (!c.agreed) c.auto = false;
    o.smsCfg = JSON.stringify(c); yoz(sh, o);
    kesh.remove("smsi_" + o.id);
    return smsHolat(o);
  }

  if (d.amal === "smsPairCode") {
    const c = smsCfgOl(o), r = smsRuxsat(o);
    if (!c.agreed) return { ok: false, xato: "Avval shartlarga rozilik bering." };
    if (!r.ok) return { ok: false, xato: r.sabab };
    const eski = kesh.get("smspa_" + o.id); if (eski) kesh.remove("smspc_" + eski);
    let kod = ""; for (let i = 0; i < 6; i++) kod += Math.floor(Math.random() * 10);
    kesh.put("smspc_" + kod, o.id, 600); kesh.put("smspa_" + o.id, kod, 600);
    return { ok: true, code: kod, muddat: Date.now() + 600000 };
  }

  if (d.amal === "smsUnpair") { smsQurilmaOchir(o.id); return smsHolat(o); }

  if (d.amal === "smsEnqueue") {
    const r = smsRuxsat(o);
    if (!r.ok) return { ok: false, xato: r.sabab };
    if (!smsQurilmalar(smsQurilmaVaraq()).some(x => x.acc === o.id)) return { ok: false, xato: "Telefon ulanmagan. Avto-SMS bo‘limida telefonni ulang." };
    const nsh = smsNavbatVaraq(), l = smsNavbat(nsh), source = ["manual", "pc"].indexOf(d.source) >= 0 ? d.source : "manual";
    const bor = {}; l.filter(x => x.acc === o.id && x.status === "queued").forEach(x => { bor[x.phone + "|" + x.text] = 1; });
    const rad = [], yangi = [], t = Date.now();
    (Array.isArray(d.items) ? d.items : []).slice(0, 200).forEach((it, i) => {
      const phone = smsTel(it && it.phone), text = smsMatn(it && it.text);
      if (!phone) return rad.push({ phone: String((it && it.phone) || ""), sabab: "Telefon raqami noto‘g‘ri" });
      if (!text) return rad.push({ phone, sabab: "Matn bo‘sh" });
      if (bor[phone + "|" + text]) return rad.push({ phone, sabab: "Navbatda bor" });
      bor[phone + "|" + text] = 1;
      yangi.push({ id: "S" + t + "_" + i + Math.floor(Math.random() * 1000), acc: o.id, pid: String((it && it.pid) || "").slice(0, 40), phone, text, source, status: "queued",
        attempts: 0, error: "", createdAt: t, pickedAt: "", sentAt: "", deliveredAt: "" });
    });
    if (yangi.length) nsh.getRange(nsh.getLastRow() + 1, 1, yangi.length, SMS_NAVBAT_U.length).setValues(yangi.map(x => SMS_NAVBAT_U.map(k => xavfsiz(String(x[k])))));
    if (yangi.length) kesh.put("smsq_" + o.id, "1", SMS_KESH);
    return { ok: true, qoshildi: yangi.length, rad };
  }

  if (d.amal === "smsCancel") {
    const nsh = smsNavbatVaraq(), l = smsNavbat(nsh);
    l.filter(x => x.acc === o.id && x.status === "queued" && (d.all === true || x.id === d.smsId)).forEach(x => { x.status = "cancelled"; smsYoz(nsh, x); });
    smsNavbatBelgi(o.id, l);
    return smsHolat(o, nsh);
  }

  // CRM hisoblagan qarzdorlar ro‘yxati: [{pid, ism, tel, qarz, kechikish, davr}]. Avtomatik eslatma shundan tuziladi
  if (d.amal === "smsSnap") {
    const l = (Array.isArray(d.qarzdorlar) ? d.qarzdorlar : []).map(x => ({ pid: String(x.pid || "").slice(0, 40), ism: String(x.ism || "").slice(0, 80), tel: String(x.tel || "").slice(0, 40),
      qarz: Math.round(+x.qarz || 0), kechikish: Math.round(+x.kechikish || 0), davr: String(x.davr || "").slice(0, 60) })).filter(x => x.pid && x.qarz > 0)
      .sort((a, b) => b.qarz - a.qarz).slice(0, 300);
    const ssh = smsSnapVaraq(), r = qatorlarOl(ssh, SMS_SNAP_U, "acc").find(x => x.acc === o.id) || {};
    yozOl(ssh, SMS_SNAP_U, { _qator: r._qator, acc: o.id, vaqt: Date.now(), sana: bugun(), json: JSON.stringify(l) });
    return { ok: true, soni: l.length };
  }
  return { ok: false, xato: "Noma’lum amal." };
}

// Taymer (har soatda): osilib qolgan SMS'lar, avtomatik eslatmalar, eski yozuvlarni tozalash
function smsAvto() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    const sh = varaq(), nsh = smsNavbatVaraq(), g = smsGlobal(), P = PropertiesService.getScriptProperties(), b = bugun();
    let l = smsNavbat(nsh);
    smsOsilganlar(nsh, l);
    // Kuniga bir marta: 45 kundan eski yozuvlar o‘chiriladi (jadval kattalashib ketmasin)
    if (P.getProperty("SMS_TOZALASH") !== b) {
      const chegara = Date.now() - 45 * 864e5, qoldi = l.filter(x => +x.createdAt >= chegara || x.status === "queued" || x.status === "sending");
      if (qoldi.length < l.length) {
        const n = nsh.getLastRow() - 1;
        if (n > 0) nsh.getRange(2, 1, n, SMS_NAVBAT_U.length).clearContent();
        if (qoldi.length) nsh.getRange(2, 1, qoldi.length, SMS_NAVBAT_U.length).setValues(qoldi.map(x => SMS_NAVBAT_U.map(k => xavfsiz(String(x[k])))));
        l = smsNavbat(nsh);
      }
      P.setProperty("SMS_TOZALASH", b);
    }
    if (g.off) return;
    const qurilmalar = smsQurilmalar(smsQurilmaVaraq()), snaplar = qatorlarOl(smsSnapVaraq(), SMS_SNAP_U, "acc");
    qatorlar(sh).forEach(o => {
      try {
        const cfg = smsCfgOl(o);
        if (!cfg.auto || !cfg.agreed || !qurilmalar.some(x => x.acc === o.id) || !smsRuxsat(o, g).ok) return;
        const h = soatMin();
        if (h < (cfg.from > SMS_AVTO_SOAT ? cfg.from : SMS_AVTO_SOAT) || h >= cfg.to) return;
        if (P.getProperty("SMS_AVTO_" + o.id) === b) return;   // bugun bajarilgan
        P.setProperty("SMS_AVTO_" + o.id, b);
        const s = snaplar.find(x => x.acc === o.id);
        if (!s || !s.json) return;
        const yosh = Math.round((Date.parse(b) - Date.parse(s.sana)) / 864e5);
        if (!(yosh >= 0 && yosh <= 7)) return;   // CRM bir haftadan beri ochilmagan — ro‘yxat eskirgan, yuborilmaydi
        // «Avto-SMS yuborilmasin» belgilanganlar (o‘quvchi kartasida) — serverdagi ma’lumotdan
        const taqiq = {};
        try { const ns = faylOl(sh, o).f.ns.oquvchilar || {}; Object.keys(ns).forEach(k => { const v = ns[k].v; if (v && v.noAutoSms) taqiq[k] = 1; }); } catch (e) {}
        const uch = Date.now() - 3 * 864e5, yaqinda = {};   // bir odamga 3 kunda ko‘pi bilan 1 ta SMS
        l.filter(x => x.acc === o.id && x.status !== "cancelled" && x.status !== "failed" && +x.createdAt > uch).forEach(x => { yaqinda[x.phone] = 1; if (x.pid) yaqinda["p:" + x.pid] = 1; });
        const yangi = [], t = Date.now();
        JSON.parse(s.json).forEach((x, i) => {
          const kech = x.kechikish + yosh, phone = smsTel(x.tel);
          if (!phone || taqiq[x.pid] || yaqinda[phone] || yaqinda["p:" + x.pid] || cfg.kunlar.indexOf(kech) < 0) return;
          const q = { markaz: o.nomi, ism: x.ism, summa: String(x.qarz).replace(/\B(?=(\d{3})+(?!\d))/g, " "), davr: x.davr, tel: cfg.tel || o.tel };
          const text = smsMatn(cfg.matn.replace(/\[(\w+)\]/g, (m0, k) => (q[k] !== undefined ? q[k] : m0)));
          yaqinda[phone] = 1;
          yangi.push({ id: "S" + t + "_a" + i, acc: o.id, pid: x.pid, phone, text, source: "auto", status: "queued", attempts: 0, error: "", createdAt: t, pickedAt: "", sentAt: "", deliveredAt: "" });
        });
        if (yangi.length) {
          nsh.getRange(nsh.getLastRow() + 1, 1, yangi.length, SMS_NAVBAT_U.length).setValues(yangi.map(x => SMS_NAVBAT_U.map(k => xavfsiz(String(x[k])))));
          CacheService.getScriptCache().put("smsq_" + o.id, "1", SMS_KESH);
        }
      } catch (e) { Logger.log("Avto-SMS " + o.id + ": " + e.message); }
    });
  } finally { lock.releaseLock(); }
}

// Admin: ulangan telefonlar, bugungi statistika va umumiy sozlamalar
function smsAdmin(d, sh) {
  if (d.amal === "admin_sms_set") {
    const g = smsGlobal(), m = d.global || {};
    if (m.off !== undefined) g.off = m.off === true;
    if (m.limit !== undefined) g.limit = Math.min(150, Math.max(10, Math.round(+m.limit) || 50));
    if (m.gap !== undefined) g.gap = Math.min(300, Math.max(5, Math.round(+m.gap) || 25));
    if (Array.isArray(m.tariflar)) g.tariflar = m.tariflar.filter(k => tarifOl(k));
    PropertiesService.getScriptProperties().setProperty("SMS_GLOBAL", JSON.stringify(g));
    const kesh = CacheService.getScriptCache(); qatorlar(sh).forEach(o => kesh.remove("smsi_" + o.id));
  }
  const b = bugun(), markazlar = qatorlar(sh), l = smsNavbat(smsNavbatVaraq());
  const qurilmalar = smsQurilmalar(smsQurilmaVaraq()).map(q => {
    const o = markazlar.find(x => x.id === q.acc) || {}, p = smsPingOl(q.acc, q), m = l.filter(x => x.acc === q.acc), cfg = o.id ? smsCfgOl(o) : {};
    return { acc: q.acc, markaz: o.nomi || q.acc, tel: o.tel || "", model: q.model, sim: p.sim, appVer: p.appVer, appCode: smsAppKod(p.appVer), lastPing: p.lastPing, online: p.online,
      createdAt: +q.createdAt, auto: !!cfg.auto, limit: cfg.limit || 0,
      bugun: m.filter(x => (x.status === "sent" || x.status === "delivered") && msKun(x.sentAt) === b).length,
      xato: m.filter(x => x.status === "failed" && msKun(x.pickedAt || x.createdAt) === b).length,
      navbatda: m.filter(x => x.status === "queued" || x.status === "sending").length };
  });
  const jami = { bugun: qurilmalar.reduce((s, x) => s + x.bugun, 0), xato: qurilmalar.reduce((s, x) => s + x.xato, 0),
    navbatda: qurilmalar.reduce((s, x) => s + x.navbatda, 0), onlayn: qurilmalar.filter(x => x.online).length };
  return { ok: true, global: smsGlobal(), qurilmalar, jami, tariflar: TARIFLAR };
}

/* =====================================================================
   9. TELEGRAM BOT (har markazning o‘z boti)
   Markaz BotFather’dan olgan tokenni CRM’ga kiritadi → server webhook o‘rnatadi:
     <exec URL>?bot=<markazId>&k=<maxfiy kalit>
   Muhim: Telegram 302 yo‘naltirishni qabul qilmaydi. ContentService 302 qaytaradi,
   HtmlService esa yo‘q — shuning uchun bot so‘rovlariga HtmlService bilan javob beriladi.
   Takror kelgan update_id bir marta ishlanadi.
   Varaqlar: «Botlar» (markaz → token), «BotFoydalanuvchilar» (chat → lavozim, holat).
   ===================================================================== */
const BOT_VARAQ = "Botlar", BOT_U = ["markazId", "token", "username", "nomi", "kalit", "ulangan", "sozlama"];
const BOTF_VARAQ = "BotFoydalanuvchilar", BOTF_U = ["id", "markazId", "chatId", "rol", "tel", "ism", "kimId", "holat", "data", "vaqt"];
const botVaraq = () => varaqOl(BOT_VARAQ, BOT_U);
const botfVaraq = () => varaqOl(BOTF_VARAQ, BOTF_U);
const ROL_BOT = { direktor: "Direktor", admin: "Administrator", ustoz: "Ustoz", otaona: "Ota-ona" };
const htmlE = s => String(s == null ? "" : s).replace(/[<>&]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
const telKor = t => { const d = tel9(t); return d.length === 9 ? `+998 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7)}` : String(t || ""); };

function tg(token, method, p) {
  try {
    const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/" + method, { method: "post", contentType: "application/json", payload: JSON.stringify(p || {}), muteHttpExceptions: true });
    return JSON.parse(r.getContentText());
  } catch (e) { return { ok: false, description: String(e.message || e) }; }
}
function tgYoz(token, chatId, matn, extra) {
  return tg(token, "sendMessage", Object.assign({ chat_id: chatId, text: String(matn).slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true }, extra || {}));
}
const botTop = id => qatorlarOl(botVaraq(), BOT_U, "markazId").find(r => r.markazId === id) || null;
const botSoz = b => { try { return JSON.parse(b.sozlama || "{}"); } catch (e) { return {}; } };
const botfHammasi = mid => qatorlarOl(botfVaraq(), BOTF_U, "id").filter(r => r.markazId === mid);
const botfData = u => { try { return JSON.parse(u.data || "{}"); } catch (e) { return {}; } };
function botfSaqla(u) { u.vaqt = hozir(); yozOl(botfVaraq(), BOTF_U, u); }
// Markaz faylidagi joriy yozuvlar (o‘chirilmaganlari)
const nsQator = (f, n) => Object.keys((f.ns || {})[n] || {}).map(k => f.ns[n][k].v).filter(v => v);
// Markaz fayliga bitta yozuv qo‘shish/yangilash (CRM qurilmalari sinxronda oladi)
function faylgaYoz(fl, n, id, v, o) {
  const f = fl.f; f.v++;
  (f.ns[n] = f.ns[n] || {})[id] = { v, t: Date.now(), s: f.v };
  faylYoz(fl.file, f);
  CacheService.getScriptCache().put("sv_" + o.id, String(f.v), 21600);
}
// SMS navbatiga (Avto-SMS telefoni ulangan bo‘lsa)
function smsQosh(o, phone, text, pid) {
  try {
    const p = smsTel(phone), t = smsMatn(text);
    if (!p || !t || !smsRuxsat(o).ok || !smsQurilmalar(smsQurilmaVaraq()).some(x => x.acc === o.id)) return false;
    const nsh = smsNavbatVaraq(), x = { id: "S" + Date.now() + Math.floor(Math.random() * 1000), acc: o.id, pid: String(pid || "").slice(0, 40), phone: p, text: t, source: "bot", status: "queued",
      attempts: 0, error: "", createdAt: Date.now(), pickedAt: "", sentAt: "", deliveredAt: "" };
    nsh.getRange(nsh.getLastRow() + 1, 1, 1, SMS_NAVBAT_U.length).setValues([SMS_NAVBAT_U.map(k => xavfsiz(String(x[k])))]);
    CacheService.getScriptCache().put("smsq_" + o.id, "1", SMS_KESH);
    return true;
  } catch (e) { return false; }
}
// Shu markazning bot orqali ulangan xodimlariga xabar
// Bot menyusidagi buyruqlar (yangi buyruq qo‘shilsa, versiya raqamini oshiring — eski botlarda ham yangilanadi)
const BOT_BUYRUQ_V = "3";
function botBuyruqlar(token) {
  tg(token, "setMyCommands", { commands: [
    { command: "start", description: "Menyu" }, { command: "royxat", description: "Kursga ro‘yxatdan o‘tish" }, { command: "otaona", description: "Ota-ona sifatida ulanish" },
    { command: "ustoz", description: "Ustoz sifatida ulanish" }, { command: "admin", description: "Administrator sifatida ulanish" }, { command: "direktor", description: "Direktor sifatida ulanish" }] });
}
function botXodimlarga(b, rollar, matn, istisno) {
  botfHammasi(b.markazId).filter(u => rollar.indexOf(u.rol) >= 0 && u.chatId !== istisno).forEach(u => tgYoz(b.token, u.chatId, matn));
}

/* ---------- CRM’dan boshqarish ---------- */
function botAmal(d, sh, o) {
  if (d.amal === "botUlash") {
    const token = String(d.botToken || "").trim();
    if (!/^\d{6,12}:[\w-]{30,}$/.test(token)) return { ok: false, xato: "Token noto‘g‘ri ko‘rinishda. BotFather bergan tokenni to‘liq nusxalang (masalan 123456789:AA…)." };
    const me = tg(token, "getMe");
    if (!me.ok) return { ok: false, xato: "Telegram tokenni qabul qilmadi: " + (me.description || "token noto‘g‘ri") };
    const bsh = botVaraq(), l = qatorlarOl(bsh, BOT_U, "markazId");
    if (l.some(r => r.token === token && r.markazId !== o.id)) return { ok: false, xato: "Bu bot boshqa markazga ulangan." };
    const kalit = Utilities.getUuid().replace(/-/g, ""), url = ScriptApp.getService().getUrl() + "?bot=" + encodeURIComponent(o.id) + "&k=" + kalit;
    const w = tg(token, "setWebhook", { url, allowed_updates: ["message"], drop_pending_updates: true, max_connections: 10 });
    if (!w.ok) return { ok: false, xato: "Webhook o‘rnatilmadi: " + (w.description || "") };
    botBuyruqlar(token);
    const eski = l.find(r => r.markazId === o.id);
    const r = Object.assign(eski || {}, { markazId: o.id, token, username: me.result.username, nomi: me.result.first_name, kalit, ulangan: hozir(), sozlama: (eski && eski.sozlama) || "{}" });
    yozOl(bsh, BOT_U, r);
    return Object.assign({ ok: true }, botHolatJavob(r));
  }
  if (d.amal === "botVoqea") return botVoqeaAmal(d, o);
  if (d.amal === "botRasm") return botRasmAmal(d, o);
  if (d.amal === "botBogliq") return botBogliqAmal(o);
  if (d.amal === "botKunlikHozir") {
    const b2 = botTop(o.id); if (!b2) return { ok: false, xato: "Bot ulanmagan." };
    const snaplar = qatorlarOl(smsSnapVaraq(), SMS_SNAP_U, "acc"), snap = (snaplar.find(x => x.acc === "B:" + o.id) || snaplar.find(x => x.acc === o.id) || {}).json;
    return { ok: true, yuborildi: botKunlik(b2, o, botMalumot(faylOl(sh, o).f), bugun(), snap) };
  }
  if (d.amal === "botSnap") {
    const ssh = smsSnapVaraq(), acc = "B:" + o.id, r = qatorlarOl(ssh, SMS_SNAP_U, "acc").find(x => x.acc === acc) || {};
    const l = (Array.isArray(d.qarzdorlar) ? d.qarzdorlar : []).slice(0, 2000).map(x => ({ pid: String(x.pid || "").slice(0, 40), ism: String(x.ism || "").slice(0, 80), tel: String(x.tel || "").slice(0, 30), qarz: +x.qarz || 0, davr: String(x.davr || "").slice(0, 60) }));
    yozOl(ssh, SMS_SNAP_U, { _qator: r._qator, acc, vaqt: Date.now(), sana: bugun(), json: JSON.stringify(l) });
    return { ok: true };
  }
  const b = botTop(o.id);
  if (d.amal === "botHolat") return b ? Object.assign({ ok: true }, botHolatJavob(b, true)) : { ok: true, ulangan: false };
  if (!b) return { ok: false, xato: "Bot ulanmagan." };
  if (d.amal === "botSozla") {
    const s = Object.assign(botSoz(b), d.sozlama && typeof d.sozlama === "object" ? d.sozlama : {});
    b.sozlama = JSON.stringify(s).slice(0, 45000); yozOl(botVaraq(), BOT_U, b);
    return Object.assign({ ok: true }, botHolatJavob(b));
  }
  if (d.amal === "botUzish") {
    tg(b.token, "deleteWebhook", { drop_pending_updates: true });
    botVaraq().deleteRow(b._qator);
    return { ok: true, ulangan: false };
  }
  return { ok: false, xato: "Noma’lum amal." };
}
function botHolatJavob(b, toliq) {
  const u = botfHammasi(b.markazId), son = {};
  u.forEach(x => { if (x.rol) son[x.rol] = (son[x.rol] || 0) + 1; });
  const r = { ulangan: true, username: b.username, nomi: b.nomi, link: "https://t.me/" + b.username, ulanganVaqt: b.ulangan, sozlama: botSozT(b), son };
  if (toliq) { const w = tg(b.token, "getWebhookInfo"); if (w.ok) r.webhook = { kutmoqda: w.result.pending_update_count || 0, xato: w.result.last_error_message || "", xatoVaqt: w.result.last_error_date || 0 }; }
  return r;
}

/* ---------- Webhook ---------- */
// Markaz fayliga yozish CRM sinxroni bilan bir vaqtda bo‘lmasin: umumiy qulf faqat shu qisqa ish uchun
function fayldaYoz(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(25000);
  try { return fn(); } finally { l.releaseLock(); }
}
function botWebhook(e) {
  const mid = String(e.parameter.bot || ""), b = botTop(mid);
  if (!b || b.kalit !== String(e.parameter.k || "")) return;
  let u; try { u = JSON.parse(e.postData.contents); } catch (x) { return; }
  const kesh = CacheService.getScriptCache(), dk = "tgu_" + mid + "_" + u.update_id;
  if (kesh.get(dk)) return;   // takror kelgan update
  kesh.put(dk, "1", 21600);
  // Bot o‘z navbatida ishlaydi — CRM sinxronini kutmaydi (Telegram 1 daqiqadan oshsa «Read timeout» beradi).
  // Markaz fayliga yozadigan joylar (ariza, qabul) alohida fayldaYoz() bilan umumiy qulfni oladi.
  let lock = null; try { lock = LockService.getDocumentLock(); } catch (x) {}
  if (lock) { try { lock.waitLock(15000); } catch (x) { lock = null; } }
  try { botIshla(b, u); } catch (x) { console.error(x); } finally { if (lock) lock.releaseLock(); }
}

// Har rolga o‘z tugmalari: mehmon, ota-ona, ustoz, administrator, direktor
const BT = { royxat: "📝 Ro‘yxatdan o‘tish", ota: "👨‍👩‍👧 Ota-ona", xodim: "👔 Xodimlar uchun", ustozK: "👩‍🏫 Ustoz", adminK: "🧑‍💼 Administrator", direktorK: "👑 Direktor", orqaga: "⬅️ Orqaga",
  davomat: "📊 Davomat", tolov: "💳 To‘lovlar", jadval: "📚 Dars jadvali", farzand: "👦 Farzandlarim", aloqa: "📞 Markaz bilan aloqa", chiq: "🚪 Chiqish",
  bugun: "📅 Bugungi darslar", hafta: "🗓 Haftalik jadval", davsiz: "⚠️ Olinmagan davomat", guruhlar: "👥 Guruhlarim", qarz: "💸 Qarzdorlar",
  qabul: "➕ O‘quvchi qabul qilish", arizalar: "🆕 Yangi arizalar", tushum: "💰 Bugungi tushum", kunlik: "📊 Kunlik hisobot", oylik: "📈 Oylik hisobot", xodimlar: "👥 Botdagi xodimlar" };
const kbYasa = qatorlar => ({ keyboard: qatorlar.map(q => q.map(k => ({ text: BT[k] }))), resize_keyboard: true, is_persistent: true });
const ROL_MENYU = {
  "": [["royxat"], ["ota"], ["xodim"]],
  otaona: [["davomat", "tolov"], ["jadval", "farzand"], ["aloqa", "chiq"]],
  ustoz: [["bugun", "hafta"], ["davsiz", "guruhlar"], ["qarz", "chiq"]],
  admin: [["qabul"], ["arizalar", "qarz"], ["bugun", "davsiz"], ["tushum", "chiq"]],
  direktor: [["qabul"], ["kunlik", "oylik"], ["qarz", "arizalar"], ["bugun", "xodimlar"], ["chiq"]],
};
// Har rol bajara oladigan amallar (tugma yoki buyruq orqali)
const ROL_AMAL = { otaona: ["davomat", "tolov", "jadval", "farzand", "aloqa"], ustoz: ["bugun", "hafta", "davsiz", "guruhlar", "qarz", "aloqa"],
  admin: ["arizalar", "qarz", "bugun", "davsiz", "tushum", "aloqa"], direktor: ["kunlik", "oylik", "qarz", "arizalar", "bugun", "davsiz", "xodimlar", "tushum", "aloqa"] };
// Buyruq → amal
const BUYRUQ_AMAL = { "/davomat": "davomat", "/tolov": "tolov", "/jadval": "jadval", "/farzandlar": "farzand", "/aloqa": "aloqa", "/darslar": "bugun", "/hafta": "hafta",
  "/davomatsiz": "davsiz", "/guruhlar": "guruhlar", "/qarzdorlar": "qarz", "/arizalar": "arizalar", "/tushum": "tushum", "/hisobot": "kunlik", "/oylik": "oylik", "/xodimlar": "xodimlar" };
const ROL_BUYRUQ = {
  otaona: [["start", "Menyu"], ["davomat", "Farzandim davomati"], ["tolov", "To‘lovlar va qarz"], ["jadval", "Dars jadvali"], ["aloqa", "Markaz bilan aloqa"], ["chiqish", "Botdan uzilish"]],
  ustoz: [["start", "Menyu"], ["darslar", "Bugungi darslarim"], ["hafta", "Haftalik jadval"], ["davomatsiz", "Olinmagan davomat"], ["guruhlar", "Guruhlarim"], ["qarzdorlar", "Guruhlarimdagi qarzdorlar"], ["chiqish", "Botdan uzilish"]],
  admin: [["start", "Menyu"], ["qabul", "Yangi o‘quvchi qabul qilish"], ["arizalar", "Yangi arizalar"], ["qarzdorlar", "Qarzdorlar"], ["darslar", "Bugungi darslar"], ["tushum", "Bugungi tushum"], ["chiqish", "Botdan uzilish"]],
  direktor: [["start", "Menyu"], ["qabul", "Yangi o‘quvchi qabul qilish"], ["hisobot", "Kunlik hisobot"], ["oylik", "Oylik hisobot"], ["qarzdorlar", "Qarzdorlar"], ["arizalar", "Yangi arizalar"], ["darslar", "Bugungi darslar"], ["xodimlar", "Botdagi xodimlar"], ["chiqish", "Botdan uzilish"]],
};
// Telegram «Menu» ro‘yxati shu chat uchun rolga qarab
function botRolBuyruq(b, chat, rol) {
  const pp = PropertiesService.getScriptProperties(), k = "bc_" + b.markazId + "_" + chat, v = (rol || "") + BOT_BUYRUQ_V;
  if (pp.getProperty(k) === v) return;
  if (rol && ROL_BUYRUQ[rol]) tg(b.token, "setMyCommands", { scope: { type: "chat", chat_id: +chat || chat }, commands: ROL_BUYRUQ[rol].map(([c, d]) => ({ command: c, description: d })) });
  else tg(b.token, "deleteMyCommands", { scope: { type: "chat", chat_id: +chat || chat } });
  pp.setProperty(k, v);
}
const BOT_MENYU = kbYasa(ROL_MENYU[""]);
const kontaktTugma = m => ({ keyboard: [[{ text: m || "📱 Telefon raqamni yuborish", request_contact: true }], [{ text: "⬅️ Bekor qilish" }]], resize_keyboard: true, one_time_keyboard: true });
const QABUL_TUGMA = BT.qabul;
const botMenyu = u => kbYasa(ROL_MENYU[(u && u.rol) || ""] || ROL_MENYU[""]);
const QABUL_OTISH = "➡️ O‘tkazib yuborish";
const qabulTugma = qoshimcha => ({ keyboard: (qoshimcha || []).map(t => [{ text: t }]).concat([[{ text: "⬅️ Bekor qilish" }]]), resize_keyboard: true });
const VAQTLAR = ["🌅 Ertalab (8:00–12:00)", "☀️ Tushdan keyin (13:00–17:00)", "🌙 Kechqurun (17:00–20:00)"];

function botIshla(b, upd) {
  const m = upd.message;
  if (!m || !m.chat || m.chat.type !== "private") return;
  const sh = varaq(), o = qatorlar(sh).find(x => x.id === b.markazId);
  if (!o) return;
  const chat = String(m.chat.id), text = String(m.text || "").trim(), ism0 = [m.from.first_name, m.from.last_name].filter(Boolean).join(" ");
  const bsh = botfVaraq();
  let u = qatorlarOl(bsh, BOTF_U, "id").find(r => r.markazId === b.markazId && r.chatId === chat);
  if (!u) u = { id: "u" + Date.now() + Math.floor(Math.random() * 1000), markazId: b.markazId, chatId: chat, rol: "", tel: "", ism: ism0, kimId: "", holat: "", data: "{}" };
  const y = (matn, kb) => tgYoz(b.token, chat, matn, kb ? { reply_markup: kb } : { reply_markup: { remove_keyboard: true } });
  const nomi = o.nomi || b.nomi, cmd = text.toLowerCase().split(/[\s@]/)[0];
  const data = botfData(u);
  const tozala = () => { u.holat = ""; u.data = "{}"; };
  // Yangi buyruqlar eski ulangan botlarda ham menyuda chiqsin (bir marta)
  try { const pp = PropertiesService.getScriptProperties(), kk = "botbuyruq_" + b.markazId; if (pp.getProperty(kk) !== BOT_BUYRUQ_V) { botBuyruqlar(b.token); pp.setProperty(kk, BOT_BUYRUQ_V); } } catch (x) {}

  if (u.rol) { try { botRolBuyruq(b, chat, u.rol); } catch (x) {} }
  if (cmd === "/start" || text === "⬅️ Bekor qilish" || text === BT.orqaga) {
    tozala(); botfSaqla(u);
    if (cmd !== "/start" && (u.rol || text === BT.orqaga)) return y(u.rol ? "Bekor qilindi." : "Asosiy menyu 👇", botMenyu(u));
    if (u.rol) return y(`Assalomu alaykum, <b>${htmlE(u.ism || m.from.first_name || "")}</b>! 👋\n«<b>${htmlE(nomi)}</b>» — siz <b>${ROL_BOT[u.rol]}</b> sifatida ulangansiz.\n\n${ROL_IZOH[u.rol]}\n\nPastdagi tugmalardan foydalaning 👇`, botMenyu(u));
    return y(`Assalomu alaykum, <b>${htmlE(m.from.first_name || "")}</b>! 👋\n«<b>${htmlE(nomi)}</b>» botiga xush kelibsiz.\n\n📝 Kursga yozilish — «Ro‘yxatdan o‘tish»\n👨‍👩‍👧 Farzandingiz davomati va to‘lovlari — «Ota-ona»\n👔 Ustoz, administrator va direktor — «Xodimlar uchun»`, botMenyu(u));
  }
  if (text === BT.xodim) return y("Kim sifatida ulanasiz? Telefon raqamingiz markaz bazasidan tekshiriladi.", kbYasa([["ustozK", "adminK"], ["direktorK"], ["orqaga"]]));
  if (cmd === "/chiqish" || text === BT.chiq) {
    if (!u.rol) return y("Siz hali hech kim sifatida ulanmagansiz.", botMenyu(u));
    u.holat = "chiq"; botfSaqla(u);
    return y(`Botdan uzilasizmi? Shundan keyin <b>${ROL_BOT[u.rol]}</b> xabarlari kelmaydi.`, { keyboard: [[{ text: "✅ Ha, uzilish" }], [{ text: "⬅️ Bekor qilish" }]], resize_keyboard: true });
  }
  if (u.holat === "chiq") {
    if (text !== "✅ Ha, uzilish") { tozala(); botfSaqla(u); return y("Bekor qilindi.", botMenyu(u)); }
    if (u._qator) bsh.deleteRow(u._qator);
    try { botRolBuyruq(b, chat, ""); } catch (x) {}
    return y("Botdan uzildingiz. Qayta ulanish uchun pastdagi tugmalardan foydalaning.", BOT_MENYU);
  }
  const rolCmd = { "/direktor": "direktor", "/admin": "admin", "/ustoz": "ustoz", "/otaona": "otaona", "/ota-ona": "otaona" }[cmd] ||
    { [BT.ota]: "otaona", [BT.ustozK]: "ustoz", [BT.adminK]: "admin", [BT.direktorK]: "direktor" }[text];
  if (rolCmd) {
    u.holat = "ulash"; u.data = JSON.stringify({ rol: rolCmd }); botfSaqla(u);
    return y(`<b>${ROL_BOT[rolCmd]}</b> sifatida ulanish.\nPastdagi tugma orqali telefon raqamingizni yuboring — u markaz bazasidan tekshiriladi.`, kontaktTugma());
  }
  // Yangi o‘quvchi qabul qilish — faqat botga ulangan direktor va administrator
  if (cmd === "/qabul" || text === QABUL_TUGMA) {
    if (u.rol !== "direktor" && u.rol !== "admin") return y("➕ O‘quvchi qabul qilish faqat administrator va direktor uchun.\nAvval ulaning: /admin yoki /direktor", botMenyu(u));
    u.holat = "q_ism"; u.data = "{}"; botfSaqla(u);
    return y("➕ <b>Yangi o‘quvchi qabul qilish</b>\n\n1/4. O‘quvchining ism-familiyasini yozing:\n(masalan: <i>Aliyev Vali</i>)", qabulTugma());
  }
  if (u.holat && u.holat.indexOf("q_") === 0) return botQabul(b, o, sh, u, data, text, y);
  // Rol tugmalari va buyruqlari
  const amalK = BUYRUQ_AMAL[cmd] || Object.keys(BT).find(k => BT[k] === text && ROL_AMAL[u.rol] && ROL_AMAL[u.rol].indexOf(k) >= 0) || "";
  const amalNom = amalK === "jadval" && u.rol === "ustoz" ? "hafta" : amalK;
  if (amalNom) {
    if (!u.rol || (ROL_AMAL[u.rol] || []).indexOf(amalNom) < 0) return y(u.rol ? "Bu bo‘lim sizning menyuingizda yo‘q." : "Avval ulaning: pastdagi «👨‍👩‍👧 Ota-ona» yoki «👔 Xodimlar uchun».", botMenyu(u));
    tozala(); botfSaqla(u);
    return y(botRolAmal(b, o, sh, u, amalNom, chat), botMenyu(u));
  }

  if (cmd === "/royxat" || text === "📝 Ro‘yxatdan o‘tish") {
    u.holat = "r_tel"; u.data = "{}"; botfSaqla(u);
    return y("📝 Ro‘yxatdan o‘tish.\n\n1/4. Telefon raqamingizni yuboring (pastdagi tugma) yoki yozing: <i>90 123 45 67</i>", kontaktTugma());
  }

  // Telefon: kontakt tugmasi (o‘ziniki bo‘lishi shart) yoki yozilgan raqam
  const kontakt = m.contact, oziniki = kontakt && (!kontakt.user_id || String(kontakt.user_id) === String(m.from.id));
  if (u.holat === "ulash") {
    if (!kontakt) return y("Iltimos, pastdagi «📱 Telefon raqamni yuborish» tugmasini bosing.", kontaktTugma());
    if (!oziniki) return y("Faqat o‘zingizning raqamingizni yuboring (tugma orqali).", kontaktTugma());
    const rol = data.rol, t9 = tel9(kontakt.phone_number), f = faylOl(sh, o).f;
    const xodimlar = nsQator(f, "xodimlar").filter(x => x.faol !== false), oqit = nsQator(f, "oqituvchilar");
    let topildi = null, matn = "";
    if (rol === "direktor") {
      const x = xodimlar.find(x => x.rol === "direktor" && tel9(x.tel) === t9);
      if (x || tel9(o.tel) === t9) { topildi = { kim: x ? x.id : "direktor", ism: x ? x.ism : o.rahbar }; matn = `Siz «${htmlE(nomi)}» direktori sifatida ulandingiz. Kunlik hisobotlar shu yerga keladi.`; }
    } else if (rol === "admin") {
      const x = xodimlar.find(x => x.rol !== "direktor" && x.rol !== "oqituvchi" && tel9(x.tel) === t9);
      if (x) { topildi = { kim: x.id, ism: x.ism }; matn = "Siz administrator sifatida ulandingiz. Yangi arizalar va muhim xabarlar shu yerga keladi."; }
    } else if (rol === "ustoz") {
      const t = oqit.find(t => t.faol !== false && tel9(t.tel) === t9) || (() => { const x = xodimlar.find(x => x.oqituvchiId && tel9(x.tel) === t9); return x && oqit.find(t => t.id === x.oqituvchiId); })();
      if (t) {
        const gs = nsQator(f, "guruhlar").filter(g => g.oqituvchiId === t.id && g.holat !== "yopilgan");
        topildi = { kim: t.id, ism: t.ism };
        matn = `Siz ustoz sifatida ulandingiz.\nGuruhlaringiz: ${gs.length ? gs.map(g => "<b>" + htmlE(g.nomi) + "</b>").join(", ") : "hali biriktirilmagan"}.\nTo‘lovlar va davomat eslatmalari shu yerga keladi.`;
      }
    } else if (rol === "otaona") {
      const bolalar = nsQator(f, "oquvchilar").filter(x => tel9(x.otaTel) === t9 || tel9(x.tel) === t9);
      if (bolalar.length) {
        const gs = nsQator(f, "guruhlar"), tl = nsQator(f, "oqituvchilar");
        topildi = { kim: bolalar.map(x => x.id).join(","), ism: ism0 };
        matn = `✅ Ulandingiz!\n\n${bolalar.map(x => { const a = (x.azolik || []).filter(z => !z.chiqqan).map(z => gs.find(g => g.id === z.guruhId)).filter(Boolean);
          return `👦 <b>${htmlE(x.ism)}</b>${a.length ? "\n" + a.map(g => { const t = tl.find(t => t.id === g.oqituvchiId); return `   📚 ${htmlE(g.nomi)}${t ? " — ustoz: " + htmlE(t.ism) : ""}`; }).join("\n") : ""}`; }).join("\n\n")}\n\nFarzandingizning davomati va to‘lovlari haqida xabarlar shu yerga keladi.`;
      }
    }
    tozala();
    if (!topildi) { botfSaqla(u); return y(`❌ Siz bazamizda <b>${ROL_BOT[rol]}</b> sifatida topilmadingiz (${telKor(t9)}).\nMarkazga murojaat qiling${o.tel ? ": <b>" + htmlE(telKor(o.tel)) + "</b>" : "."}`, botMenyu(u)); }
    u.rol = rol; u.tel = telKor(t9); u.ism = topildi.ism || ism0; u.kimId = topildi.kim; botfSaqla(u);
    try { botRolBuyruq(b, chat, rol); } catch (x) {}
    if (rol !== "otaona") botXodimlarga(b, ["direktor"], `🔗 Botga ulandi: <b>${htmlE(u.ism)}</b> — ${ROL_BOT[rol]} (${u.tel})`, chat);
    return y(matn + `\n\n${ROL_IZOH[rol]}\n\nPastdagi tugmalardan foydalaning 👇`, botMenyu(u));
  }

  // Ro‘yxatdan o‘tish: telefon → kurs → ism → vaqt
  if (u.holat === "r_tel") {
    const t = kontakt ? (oziniki ? kontakt.phone_number : "") : text;
    if (!t || tel9(t).length !== 9) return y("Telefon raqamni tugma orqali yuboring yoki yozing: <i>90 123 45 67</i>", kontaktTugma());
    const s = botSoz(b), f = faylOl(sh, o).f;
    const kurslar = nsQator(f, "kurslar").filter(k => k.holat !== "yopilgan" && (!s.kurslar || !s.kurslar.length || s.kurslar.indexOf(k.id) >= 0));
    u.holat = "r_kurs"; u.data = JSON.stringify({ tel: telKor(t) }); botfSaqla(u);
    if (!kurslar.length) { u.holat = "r_ism"; botfSaqla(u); return y("2/4. Ism va familiyangizni yozing:", { remove_keyboard: true }); }
    return y("2/4. Qaysi kursga yozilmoqchisiz?", { keyboard: kurslar.map(k => [{ text: k.nomi }]).concat([[{ text: "Hali bilmayman" }], [{ text: "⬅️ Bekor qilish" }]]), resize_keyboard: true });
  }
  if (u.holat === "r_kurs") {
    if (!text) return;
    data.kurs = text.slice(0, 80); u.data = JSON.stringify(data); u.holat = "r_ism"; botfSaqla(u);
    return y(`3/4. Ism va familiyangizni yozing:${ism0 ? `\n(masalan: <i>${htmlE(ism0)}</i>)` : ""}`, { remove_keyboard: true });
  }
  if (u.holat === "r_ism") {
    if (text.length < 3 || /^\//.test(text)) return y("Ism va familiyangizni to‘liq yozing:");
    data.ism = text.slice(0, 80); u.data = JSON.stringify(data); u.holat = "r_vaqt"; botfSaqla(u);
    return y("4/4. Darsga qaysi vaqt qulay?", { keyboard: VAQTLAR.map(v => [{ text: v }]).concat([[{ text: "⬅️ Bekor qilish" }]]), resize_keyboard: true });
  }
  if (u.holat === "r_vaqt") {
    if (!text) return;
    data.vaqt = text.replace(/^[^\wА-Яа-яЎўҚқҒғҲҳ]+/, "").slice(0, 60);
    const id = "bot" + Date.now().toString(36);
    const lid = { id, ism: data.ism, tel: data.tel, qiziqish: [data.kurs, data.vaqt].filter(Boolean).join(" · "), manba: "Telegram bot", holat: "yangi",
      sinovSana: "", keyingiAloqa: bugun(), izoh: `Telegram botdan ro‘yxatdan o‘tdi. Qulay vaqt: ${data.vaqt}`, yaratildi: Date.now(), oquvchiId: "", filialId: "", tgChat: chat };
    fayldaYoz(() => faylgaYoz(faylOl(sh, o), "lidlar", id, lid, o));
    tozala(); u.ism = data.ism; u.tel = u.tel || data.tel; if (!u.rol) u.rol = ""; botfSaqla(u);
    const ism1 = data.ism.split(" ").slice(-1)[0] || data.ism;
    smsQosh(o, data.tel, `${nomi}: ${ism1}, ro'yxatdan o'tganingiz uchun rahmat! Tez orada siz bilan bog'lanamiz.${o.tel ? " Tel: " + telKor(o.tel) : ""}`, id);
    const xabar = `🆕 <b>Yangi ariza</b> (Telegram bot)\n👤 ${htmlE(data.ism)}\n📞 ${htmlE(data.tel)}\n📚 ${htmlE(data.kurs || "—")}\n🕐 ${htmlE(data.vaqt)}\n\nCRM → Lidlar bo‘limida.`;
    botXodimlarga(b, ["direktor", "admin"], xabar);
    if (o.tel) smsQosh(o, o.tel, `${nomi}: yangi ariza - ${data.ism}, ${data.tel}, ${data.kurs || ""}`, id);
    return y(`🎉 Tabriklaymiz, <b>${htmlE(data.ism)}</b>!\nSiz${data.kurs && data.kurs !== "Hali bilmayman" ? ` «<b>${htmlE(data.kurs)}</b>» kursiga` : ""} muvaffaqiyatli ro‘yxatdan o‘tdingiz.\n\nTez orada siz bilan bog‘lanamiz.${o.tel ? `\n📞 ${htmlE(telKor(o.tel))}` : ""}`, botMenyu(u));
  }

  // Boshqa matn
  return y(u.rol ? "Pastdagi tugmalardan birini tanlang 👇" : "Quyidagilardan birini tanlang 👇", botMenyu(u));
}

const ROL_IZOH = {
  otaona: "📊 Davomat, 💳 to‘lovlar va 📚 dars jadvalini shu yerdan ko‘rasiz. Darsga kelmasa yoki to‘lov qilinsa, xabar o‘zi keladi.",
  ustoz: "📅 Bugungi darslar, 🗓 haftalik jadval, ⚠️ olinmagan davomat va guruhlaringizdagi 💸 qarzdorlar shu yerda.",
  admin: "➕ Yangi o‘quvchi qabul qilish, 🆕 arizalar, 💸 qarzdorlar, 📅 bugungi darslar va 💰 tushum shu yerda.",
  direktor: "➕ O‘quvchi qabul qilish, 📊 kunlik va 📈 oylik hisobot, 💸 qarzdorlar, 🆕 arizalar va 👥 botdagi xodimlar shu yerda. Kunlik hisobot har kuni o‘zi keladi.",
};
// Qarzdorlar ro‘yxati: CRM yuborgan oxirgi «surat»
function botQarzOl(o) {
  try {
    const l = qatorlarOl(smsSnapVaraq(), SMS_SNAP_U, "acc"), r = l.find(x => x.acc === "B:" + o.id) || l.find(x => x.acc === o.id);
    if (!r) return null; const j = JSON.parse(r.json || "[]"), q = Array.isArray(j) ? j : j.l || j.qarzdorlar || [];
    return { l: q.map(z => ({ pid: z.pid || z.id || "", ism: z.ism || "", tel: z.tel || "", qarz: +z.qarz || +z.summa || 0, davr: z.davr || "" })).sort((a, c) => c.qarz - a.qarz), sana: r.sana || "" };
  } catch (e) { return null; }
}
function botRolAmal(b, o, sh, u, amal, chat) {
  const M = botMalumot(faylOl(sh, o).f), b0 = bugun(), nomi = o.nomi || b.nomi;
  const kun = HAFTA_K[+Utilities.formatDate(new Date(), VAQT_ZONA, "u") - 1], daq = +Utilities.formatDate(new Date(), VAQT_ZONA, "H") * 60 + +Utilities.formatDate(new Date(), VAQT_ZONA, "m");
  const ust = id => M.oqit.find(t => t.id === id), xona = id => M.xonalar.find(x => x.id === id), gr = id => M.guruhlar.find(g => g.id === id);
  const faolA = a => !a.chiqqan || a.chiqqan > b0;
  const bolalar = () => String(u.kimId || "").split(",").map(id => M.oquvchilar.find(x => x.id === id)).filter(Boolean);
  const bolaGuruh = x => (x.azolik || []).filter(faolA).map(a => gr(a.guruhId)).filter(Boolean);
  const meniki = g => u.rol !== "ustoz" || g.oqituvchiId === u.kimId;
  const guruhQator = g => `📚 <b>${htmlE(g.nomi)}</b>${g.boshlanish ? ` — ${g.boshlanish}${g.tugash ? "–" + g.tugash : ""}` : ""}${(g.kunlar || []).length ? ` (${g.kunlar.join(", ")})` : ""}${xona(g.xonaId) ? " · " + htmlE(xona(g.xonaId).nomi) : ""}`;
  const sonO = g => M.oquvchilar.filter(x => (x.azolik || []).some(a => a.guruhId === g.id && faolA(a))).length;
  const DAV = { keldi: "✅ keldi", kechikdi: "⏰ kechikdi", kelmadi: "❌ kelmadi", sababli: "📝 sababli" };
  if (amal === "aloqa") {
    const s = M.soz || {}, tel = s.markazTel || o.tel;
    return `📞 <b>${htmlE(nomi)}</b>${tel ? `\nTelefon: <b>${htmlE(telKor(tel))}</b>` : ""}${s.manzil || o.manzil ? `\n📍 ${htmlE(s.manzil || o.manzil)}` : ""}`;
  }
  if (amal === "farzand" || amal === "jadval") {
    const l = bolalar(); if (!l.length) return "Farzandlaringiz topilmadi. Markazga murojaat qiling.";
    return (amal === "jadval" ? "📚 <b>Dars jadvali</b>\n\n" : "👦 <b>Farzandlarim</b>\n\n") + l.map(x => { const gs = bolaGuruh(x);
      return `👤 <b>${htmlE(x.ism)}</b>\n${gs.length ? gs.map(g => `${guruhQator(g)}${ust(g.oqituvchiId) ? "\n   👩‍🏫 " + htmlE(ust(g.oqituvchiId).ism) : ""}`).join("\n") : "   Hozir guruhda emas"}`; }).join("\n\n");
  }
  if (amal === "davomat") {
    const l = bolalar(); if (!l.length) return "Farzandlaringiz topilmadi.";
    const dan = sanaQosh(b0, -30);
    return "📊 <b>Davomat (oxirgi 30 kun)</b>\n\n" + l.map(x => {
      const yoz = Object.keys(M.davomat).filter(k => k.slice(-10) >= dan && M.davomat[k][x.id]).map(k => ({ s: k.slice(-10), g: gr(k.split("|")[0]), v: M.davomat[k][x.id], b: (M.baholar[k] || {})[x.id] })).sort((a, c) => c.s.localeCompare(a.s));
      const bl = yoz.filter(z => z.b), ortB = bl.length ? (bl.reduce((s2, z) => s2 + +z.b, 0) / bl.length).toFixed(1) : "";
      const n = v => yoz.filter(z => z.v === v).length, jami = yoz.filter(z => z.v !== "sababli").length, foiz = jami ? Math.round((n("keldi") + n("kechikdi")) * 100 / jami) : null;
      return `👤 <b>${htmlE(x.ism)}</b>${foiz === null ? "" : ` — <b>${foiz}%</b>`}\n✅ ${n("keldi")} · ⏰ ${n("kechikdi")} · ❌ ${n("kelmadi")} · 📝 ${n("sababli")}` + (ortB ? `\n⭐ O‘rtacha baho: <b>${ortB}</b> (${bl.length} ta)` : "") +
        (yoz.length ? "\n" + yoz.slice(0, 8).map(z => `   ${sanaN(z.s).slice(0, 5)} ${DAV[z.v] || z.v}${z.b ? ` · ⭐${z.b}` : ""}${z.g ? " · " + htmlE(z.g.nomi) : ""}`).join("\n") : "\n   Hali yozuv yo‘q");
    }).join("\n\n");
  }
  if (amal === "tolov") {
    const l = bolalar(); if (!l.length) return "Farzandlaringiz topilmadi.";
    const Q = botQarzOl(o);
    return "💳 <b>To‘lovlar</b>\n\n" + l.map(x => {
      const t = M.tolovlar.filter(z => z.oquvchiId === x.id).sort((a, c) => String(c.sana).localeCompare(String(a.sana)) || (+c.yaratildi || 0) - (+a.yaratildi || 0));
      const q = Q && Q.l.find(z => z.pid === x.id);
      return `👤 <b>${htmlE(x.ism)}</b>\n${Q ? (q ? `💸 Qarz: <b>${pulF(q.qarz)} so‘m</b>${q.davr ? " (" + htmlE(q.davr) + ")" : ""}` : "✅ Qarz yo‘q") : ""}` +
        (t.length ? "\n" + t.slice(0, 5).map(z => `   ${sanaN(z.sana)} — ${z.qaytarish ? "−" : ""}${pulF(z.summa)} so‘m${z.usul ? " · " + htmlE(z.usul) : ""}`).join("\n") : "\n   Hali to‘lov yo‘q");
    }).join("\n\n");
  }
  if (amal === "bugun") {
    const gs = M.guruhlar.filter(g => guruhDarsKuni(g, kun) && meniki(g)).sort((a, c) => String(a.boshlanish).localeCompare(String(c.boshlanish)));
    if (!gs.length) return `📅 Bugun (${sanaN(b0)}) ${u.rol === "ustoz" ? "sizda " : ""}dars yo‘q.`;
    return `📅 <b>Bugungi darslar</b> (${sanaN(b0)})\n\n` + gs.map(g => {
      const bek = M.bekorlar[g.id + "|" + b0] !== undefined, dav = M.davomat[g.id + "|" + b0];
      return `${guruhQator(g)}${u.rol !== "ustoz" && ust(g.oqituvchiId) ? "\n   👩‍🏫 " + htmlE(ust(g.oqituvchiId).ism) : ""}\n   👥 ${sonO(g)} ta · ${bek ? "🚫 bekor qilingan" : dav ? "✅ davomat olingan" : "⏳ davomat olinmagan"}`;
    }).join("\n");
  }
  if (amal === "hafta") {
    const gs = M.guruhlar.filter(g => g.holat !== "yopilgan" && meniki(g));
    const kunlar = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"], N = { Du: "Dushanba", Se: "Seshanba", Ch: "Chorshanba", Pa: "Payshanba", Ju: "Juma", Sh: "Shanba", Ya: "Yakshanba" };
    const r = kunlar.map(k => ({ k, l: gs.filter(g => (g.kunlar || []).indexOf(k) >= 0).sort((a, c) => String(a.boshlanish).localeCompare(String(c.boshlanish))) })).filter(z => z.l.length);
    return r.length ? "🗓 <b>Haftalik jadval</b>\n\n" + r.map(z => `<b>${N[z.k]}</b>${z.k === kun ? " (bugun)" : ""}\n` + z.l.map(g => `   ${g.boshlanish || "?"} — ${htmlE(g.nomi)}${xona(g.xonaId) ? " · " + htmlE(xona(g.xonaId).nomi) : ""}`).join("\n")).join("\n\n") : "Sizga hali guruh biriktirilmagan.";
  }
  if (amal === "davsiz") {
    const gs = M.guruhlar.filter(g => guruhDarsKuni(g, kun) && meniki(g) && M.bekorlar[g.id + "|" + b0] === undefined && !M.davomat[g.id + "|" + b0]);
    const otgan = gs.filter(g => { const [h, mm] = String(g.boshlanish || "00:00").split(":").map(Number); return h * 60 + (mm || 0) <= daq; });
    return otgan.length ? `⚠️ <b>Davomat olinmagan</b> (${sanaN(b0)})\n\n` + otgan.map(g => `${guruhQator(g)}${u.rol !== "ustoz" && ust(g.oqituvchiId) ? "\n   👩‍🏫 " + htmlE(ust(g.oqituvchiId).ism) : ""}`).join("\n") + "\n\nCRM → Davomat bo‘limida belgilang."
      : "✅ Bugun boshlangan barcha darslarda davomat olingan.";
  }
  if (amal === "guruhlar") {
    const gs = M.guruhlar.filter(g => g.holat !== "yopilgan" && meniki(g));
    return gs.length ? "👥 <b>Guruhlarim</b>\n\n" + gs.map(g => { const l = M.oquvchilar.filter(x => (x.azolik || []).some(a => a.guruhId === g.id && faolA(a)));
      return `${guruhQator(g)}\n   👥 ${l.length} ta: ${l.slice(0, 25).map(x => htmlE(x.ism)).join(", ")}${l.length > 25 ? "…" : ""}`; }).join("\n\n") : "Sizga hali guruh biriktirilmagan.";
  }
  if (amal === "qarz") {
    const Q = botQarzOl(o); if (!Q) return "💸 Qarzdorlar ro‘yxati CRM ochilganda yangilanadi. Direktor yoki kassir CRM’ni bir marta ochsin.";
    let l = Q.l;
    if (u.rol === "ustoz") { const mening = M.guruhlar.filter(g => g.oqituvchiId === u.kimId).map(g => g.id); l = l.filter(z => { const x = M.oquvchilar.find(y => y.id === z.pid); return x && (x.azolik || []).some(a => faolA(a) && mening.indexOf(a.guruhId) >= 0); }); }
    if (!l.length) return "✅ Qarzdorlar yo‘q.";
    const jami = l.reduce((s2, z) => s2 + z.qarz, 0);
    return `💸 <b>Qarzdorlar</b>: ${l.length} ta, jami <b>${pulF(jami)} so‘m</b>${Q.sana ? ` (${sanaN(Q.sana)} holati)` : ""}\n\n` + l.slice(0, 30).map((z, i) => `${i + 1}. ${htmlE(z.ism)} — <b>${pulF(z.qarz)}</b>${u.rol !== "ustoz" && z.tel ? " · " + htmlE(z.tel) : ""}`).join("\n") + (l.length > 30 ? `\n… yana ${l.length - 30} ta (to‘liq ro‘yxat CRM’da)` : "");
  }
  if (amal === "arizalar") {
    const l = M.lidlar.filter(z => ["yozildi", "rad", "bekor"].indexOf(z.holat) < 0).sort((a, c) => (+c.yaratildi || 0) - (+a.yaratildi || 0));
    return l.length ? `🆕 <b>Ochiq arizalar</b>: ${l.length} ta\n\n` + l.slice(0, 15).map(z => `👤 <b>${htmlE(z.ism)}</b> · ${htmlE(z.tel || "")}${z.qiziqish ? "\n   📚 " + htmlE(z.qiziqish) : ""}\n   ${z.yaratildi ? Utilities.formatDate(new Date(+z.yaratildi), VAQT_ZONA, "dd.MM HH:mm") : ""}${z.manba ? " · " + htmlE(z.manba) : ""}`).join("\n") + (l.length > 15 ? `\n\n… yana ${l.length - 15} ta (CRM → Lidlar)` : "") : "✅ Ochiq ariza yo‘q.";
  }
  if (amal === "tushum") {
    const h = kunHisobot(M, b0);
    return `💰 <b>Bugungi tushum</b> (${sanaN(b0)})\n<b>${pulF(h.tushum)} so‘m</b> · ${h.t.length} ta to‘lov` + (h.usul.length ? "\n" + h.usul.map(z => `   • ${htmlE(z.k)}: ${pulF(z.s)}`).join("\n") : "") + `\n💸 Xarajat: ${pulF(h.chiqim)} so‘m`;
  }
  if (amal === "kunlik") { const Q = botQarzOl(o); botKunlik(b, o, M, b0, Q ? JSON.stringify(Q.l) : "", chat); return "☝️ Bugungi hisobot (hozirgacha)."; }
  if (amal === "oylik") { const Q = botQarzOl(o); botOylikDirektor(b, o, M, b0.slice(0, 7), Q ? JSON.stringify(Q.l) : "", chat); return `☝️ ${oyNom(b0.slice(0, 7))} — oy boshidan bugungacha.`; }
  if (amal === "xodimlar") {
    const l = botfHammasi(b.markazId).filter(z => z.rol && z.rol !== "otaona"), ota = botfHammasi(b.markazId).filter(z => z.rol === "otaona").length;
    return `👥 <b>Botga ulanganlar</b>\n\n` + ["direktor", "admin", "ustoz"].map(r => { const x = l.filter(z => z.rol === r); return `<b>${ROL_BOT[r]}</b> (${x.length}): ${x.length ? x.map(z => htmlE(z.ism || z.tel)).join(", ") : "—"}`; }).join("\n") + `\n<b>Ota-onalar</b>: ${ota} ta`;
  }
  return "Noma’lum bo‘lim.";
}

/* ---------- /qabul: ism → telefon → ota-ona telefoni → guruh → tasdiqlash ----------
   O‘quvchi markaz fayliga yoziladi; CRM qurilmalari keyingi sinxronda oladi. */
const HAFTA_KUN_T = { Du: "Du", Se: "Se", Ch: "Ch", Pa: "Pa", Ju: "Ju", Sh: "Sh", Ya: "Ya" };
function botQabul(b, o, sh, u, data, text, y) {
  const saqla = (holat, d) => { u.holat = holat; u.data = JSON.stringify(d); botfSaqla(u); };
  const telOl = t => { const r = tel9(t); return r.length === 9 ? telKor(r) : ""; };
  if (u.rol !== "direktor" && u.rol !== "admin") { u.holat = ""; u.data = "{}"; botfSaqla(u); return y("Ruxsat yo‘q.", botMenyu(u)); }
  if (u.holat === "q_ism") {
    if (text.length < 3 || /^\//.test(text) || !/[A-Za-zА-Яа-яЎўҚқҒғҲҳʻʼ‘’']/.test(text)) return y("Ism-familiyani to‘liq yozing (kamida 3 harf):", qabulTugma());
    data.ism = text.replace(/\s+/g, " ").slice(0, 80); saqla("q_tel", data);
    return y(`👤 <b>${htmlE(data.ism)}</b>\n\n2/4. O‘quvchining telefon raqami:\n(masalan: <i>90 123 45 67</i>)`, qabulTugma([QABUL_OTISH]));
  }
  if (u.holat === "q_tel") {
    if (text !== QABUL_OTISH) { const t = telOl(text); if (!t) return y("Raqamni to‘g‘ri yozing (9 ta raqam): <i>90 123 45 67</i>", qabulTugma([QABUL_OTISH])); data.tel = t; } else data.tel = "";
    saqla("q_ota", data);
    return y("3/4. Ota-onasining telefon raqami:\n(davomat va to‘lov xabarlari shu raqamga boradi)", qabulTugma([QABUL_OTISH]));
  }
  if (u.holat === "q_ota") {
    if (text !== QABUL_OTISH) { const t = telOl(text); if (!t) return y("Raqamni to‘g‘ri yozing (9 ta raqam): <i>90 123 45 67</i>", qabulTugma([QABUL_OTISH])); data.otaTel = t; } else data.otaTel = "";
    const f = faylOl(sh, o).f, b0 = bugun();
    const oq = nsQator(f, "oquvchilar"), oqit = nsQator(f, "oqituvchilar");
    const gs = nsQator(f, "guruhlar").filter(g => g.holat !== "yopilgan" && (!g.tugashSana || g.tugashSana >= b0))
      .sort((a, c) => String(a.nomi).localeCompare(String(c.nomi)));
    if (!gs.length) { u.holat = ""; u.data = "{}"; botfSaqla(u); return y("Markazda ochiq guruh yo‘q. Avval CRM’da guruh oching.", botMenyu(u)); }
    const band = g => oq.filter(x => (x.azolik || []).some(a => a.guruhId === g.id && (!a.chiqqan || a.chiqqan > b0))).length;
    data.gl = gs.slice(0, 40).map((g, i) => {
      const t = oqit.find(t => t.id === g.oqituvchiId), n = band(g);
      return { id: g.id, t: `${i + 1}. ${String(g.nomi).slice(0, 40)}${g.boshlanish ? " · " + g.boshlanish : ""}${(g.kunlar || []).length ? " " + g.kunlar.join("/") : ""}${g.sigim ? ` (${n}/${g.sigim})` : ""}`,
        nomi: g.nomi, ustoz: t ? t.ism : "", tola: !!(g.sigim && n >= +g.sigim) };
    });
    saqla("q_guruh", data);
    return y("4/4. Qaysi guruhga qabul qilasiz?", qabulTugma(data.gl.map(g => g.t)));
  }
  if (u.holat === "q_guruh") {
    const g = (data.gl || []).find(x => x.t === text) || (/^\d+$/.test(text) && (data.gl || [])[+text - 1]);
    if (!g) return y("Guruhni pastdagi tugmalardan tanlang.", qabulTugma((data.gl || []).map(g => g.t)));
    data.g = { id: g.id, nomi: g.nomi, ustoz: g.ustoz, tola: g.tola }; delete data.gl;
    // Takroriy tekshiruv: shu telefon yoki shu ism bilan o‘quvchi bormi
    const oq = nsQator(faylOl(sh, o).f, "oquvchilar"), t9 = data.tel ? tel9(data.tel) : "", ism = data.ism.toLowerCase();
    const bor = oq.find(x => (t9 && tel9(x.tel) === t9) || String(x.ism || "").toLowerCase() === ism);
    saqla("q_tasdiq", data);
    return y(`📋 <b>Tekshiring:</b>\n\n👤 ${htmlE(data.ism)}\n📞 ${htmlE(data.tel || "—")}\n👨‍👩‍👧 Ota-ona: ${htmlE(data.otaTel || "—")}\n📚 ${htmlE(data.g.nomi)}${data.g.ustoz ? " — " + htmlE(data.g.ustoz) : ""}\n📅 Boshlanish: ${sanaN(bugun())}` +
      (data.g.tola ? "\n\n⚠️ Guruh to‘lgan (sig‘im limiti)." : "") + (bor ? `\n\n⚠️ Bazada shunga o‘xshash o‘quvchi bor: <b>${htmlE(bor.ism)}</b>${bor.tel ? " (" + htmlE(bor.tel) + ")" : ""}.` : ""),
      qabulTugma(["✅ Qabul qilish", "✏️ Qaytadan"]));
  }
  if (u.holat === "q_tasdiq") {
    if (text === "✏️ Qaytadan") { saqla("q_ism", {}); return y("1/4. O‘quvchining ism-familiyasini yozing:", qabulTugma()); }
    if (text !== "✅ Qabul qilish") return y("«✅ Qabul qilish» yoki «✏️ Qaytadan» ni bosing.", qabulTugma(["✅ Qabul qilish", "✏️ Qaytadan"]));
    const b0 = bugun(), id = "bq" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const r = fayldaYoz(() => {
      const fl = faylOl(sh, o), f = fl.f;
      // Tarif limiti: faol o‘quvchilar soni
      const tarif = TARIFLAR.find(t => t.k === o.tarif), faol = nsQator(f, "oquvchilar").filter(x => (x.azolik || []).some(a => !a.chiqqan || a.chiqqan > b0)).length;
      if (tarif && tarif.limit && faol >= tarif.limit) return { xato: `❌ «${tarif.nom}» tarifida eng ko‘pi ${tarif.limit} ta faol o‘quvchi. Tarifni oshiring yoki ketgan o‘quvchilarni chiqaring.` };
      const g = nsQator(f, "guruhlar").find(x => x.id === data.g.id);
      if (!g) return { xato: "Guruh topilmadi (o‘chirilgan bo‘lishi mumkin). Qaytadan: /qabul" };
      const yangi = { id, yaratildi: Date.now(), filialId: g.filialId || "", ism: data.ism, tel: data.tel || "", otaTel: data.otaTel || "", tugilgan: "", manba: "Telegram bot",
        izoh: `Botdan qabul qildi: ${u.ism || ROL_BOT[u.rol]}`, azolik: [{ guruhId: g.id, qoshilgan: b0, chiqqan: "", chegirmaId: "", chegirma: 0 }] };
      faylgaYoz(fl, "oquvchilar", id, yangi, o);
      // Shu telefon bilan lid bo‘lsa — «Yozildi»
      const t9 = [data.tel, data.otaTel].filter(Boolean).map(tel9);
      nsQator(f, "lidlar").filter(l => l.holat !== "yozildi" && !l.oquvchiId && t9.indexOf(tel9(l.tel)) >= 0).slice(0, 3)
        .forEach(l => faylgaYoz(fl, "lidlar", l.id, Object.assign({}, l, { holat: "yozildi", oquvchiId: id }), o));
      return { g };
    });
    if (r.xato) { u.holat = ""; u.data = "{}"; botfSaqla(u); return y(r.xato, botMenyu(u)); }
    const g = r.g;
    u.holat = ""; u.data = "{}"; botfSaqla(u);
    const nomi = o.nomi || b.nomi, ism1 = data.ism.split(" ").slice(-1)[0] || data.ism;
    const smsTel = data.otaTel || data.tel;
    if (smsTel) smsQosh(o, smsTel, `${nomi}: ${data.otaTel ? ism1 + " " : ""}${g.nomi} guruhiga qabul qilindi${g.boshlanish ? ", dars " + g.boshlanish + " da" : ""}. Xush kelibsiz!${o.tel ? " Tel: " + telKor(o.tel) : ""}`, id);
    botXodimlarga(b, ["direktor", "admin"], `🆕 <b>Yangi o‘quvchi qabul qilindi</b>\n👤 ${htmlE(data.ism)}\n📚 ${htmlE(g.nomi)}\n📞 ${htmlE(data.tel || data.otaTel || "—")}\n✍️ Qabul qildi: ${htmlE(u.ism || ROL_BOT[u.rol])}`, u.chatId);
    return y(`✅ <b>${htmlE(data.ism)}</b> «${htmlE(g.nomi)}» guruhiga qabul qilindi.\n\nCRM’da 1–2 daqiqada ko‘rinadi.${smsTel ? "\n📩 " + htmlE(smsTel) + " raqamiga xush kelibsiz SMS yuboriladi." : ""}`,
      botMenyu(u));
  }
  u.holat = ""; u.data = "{}"; botfSaqla(u); return y("Bekor qilindi.", botMenyu(u));
}

/* =====================================================================
   10. BOT XABARLARI VA HISOBOTLARI
   — CRM hodisalari (botVoqea): davomat, to‘lov, bekor qilingan dars →
     ota-onaga (bot + SMS), ustozga, direktorga.
   — Har soatlik taymer (botSoatlik): ustozga bugungi/ertangi darslar va
     olinmagan davomat eslatmasi; direktorga kunlik hisobot + Excel;
     oyning 1-kuni — oylik hisobot PDF + Excel.
   — CRM chizgan oylik kartalar (botRasm) → ota-ona va ustozlarga rasm.
   ===================================================================== */
const BOT_SOZ_ASL = { kunlik: true, hisobotSoat: 20, ustozEslatma: true, otaDavomat: true, otaTolov: true, smsKelmadi: true, smsTolov: true, smsBekor: true, oylik: true };
const botSozT = b => Object.assign({}, BOT_SOZ_ASL, botSoz(b));
const pulF = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const sanaN = s => s ? `${+s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : "";
const HAFTA_K = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];   // Utilities "u": 1=Du … 7=Ya
const OY_N = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const oyNom = m => `${OY_N[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const otaChatlar = (b, oid) => botfHammasi(b.markazId).filter(u => u.rol === "otaona" && String(u.kimId).split(",").indexOf(oid) >= 0);
const ustozChatlar = (b, tid) => botfHammasi(b.markazId).filter(u => u.rol === "ustoz" && u.kimId === tid);
const HOLAT_BOT = { keldi: ["✅", "darsga keldi"], kechikdi: ["⏰", "darsga kechikib keldi"], kelmadi: ["❌", "darsga kelmadi"], sababli: ["📝", "sababli kelmadi"] };

/* ---------- CRM hodisalari ---------- */
function botVoqeaAmal(d, o) {
  const b = botTop(o.id);
  if (!b) return { ok: true, yuborildi: 0, bot: false };
  const s = botSozT(b), nomi = o.nomi || b.nomi, l = Array.isArray(d.voqealar) ? d.voqealar.slice(0, 100) : [];
  let n = 0;
  l.forEach(v => {
    if (v.tur === "davomat" && s.otaDavomat) {
      const h = HOLAT_BOT[v.holat]; if (!h) return;
      const matn = `${h[0]} <b>${htmlE(v.ism)}</b> bugun ${h[1]}.${v.baho ? `\n⭐ Darsdagi baho: <b>${+v.baho}</b>` : ""}\n📚 ${htmlE(v.guruh)}${v.vaqt ? " · " + htmlE(v.vaqt) : ""}\n📅 ${sanaN(v.sana)}`;
      otaChatlar(b, v.oid).forEach(u => { tgYoz(b.token, u.chatId, matn); n++; });
      if (v.holat === "kelmadi" && s.smsKelmadi && v.otaTel) smsQosh(o, v.otaTel, `${nomi}: ${v.ism} bugun (${sanaN(v.sana)}) "${v.guruh}" darsiga kelmadi.`, v.oid);
    }
    if (v.tur === "tolov") {
      const qayt = !!v.qaytarish;
      if (s.otaTolov) {
        const matn = `💳 <b>${qayt ? "Pul qaytarildi" : "To‘lov qabul qilindi"}</b>\n👦 ${htmlE(v.ism)}${v.guruh ? "\n📚 " + htmlE(v.guruh) : ""}\n💰 ${pulF(v.summa)} so‘m${v.usul ? " · " + htmlE(v.usul) : ""}\n🧾 Chek № ${htmlE(v.raqam || "—")} · ${sanaN(v.sana)}${v.balans ? "\n📊 Balans: " + htmlE(v.balans) : ""}\n\nRahmat! «${htmlE(nomi)}»`;
        otaChatlar(b, v.oid).forEach(u => { tgYoz(b.token, u.chatId, matn); n++; });
        if (s.smsTolov && v.otaTel) smsQosh(o, v.otaTel, `${nomi}: ${v.ism} uchun ${pulF(v.summa)} so'm ${qayt ? "qaytarildi" : "to'lov qabul qilindi"}. Chek ${v.raqam || ""}. Rahmat!`, v.oid);
      }
      if (v.oqituvchiId) ustozChatlar(b, v.oqituvchiId).forEach(u => { tgYoz(b.token, u.chatId, `💳 <b>${htmlE(v.ism)}</b>${v.guruh ? " (" + htmlE(v.guruh) + ")" : ""} — ${qayt ? "qaytarildi " : ""}${pulF(v.summa)} so‘m to‘ladi.`); n++; });
    }
    if (v.tur === "bekor") {
      const matn = `🚫 <b>Dars bekor qilindi</b>\n📚 ${htmlE(v.guruh)}\n📅 ${sanaN(v.sana)}${v.vaqt ? " · " + htmlE(v.vaqt) : ""}${v.sabab ? "\nSabab: " + htmlE(v.sabab) : ""}`;
      (v.oquvchilar || []).forEach(x => {
        otaChatlar(b, x.oid).forEach(u => { tgYoz(b.token, u.chatId, matn.replace("<b>Dars", `<b>${htmlE(x.ism)}: dars`)); n++; });
        if (s.smsBekor && x.otaTel) smsQosh(o, x.otaTel, `${nomi}: ${sanaN(v.sana)} kungi "${v.guruh}" darsi bekor qilindi.${v.sabab ? " Sabab: " + v.sabab : ""}`, x.oid);
      });
      if (v.oqituvchiId) ustozChatlar(b, v.oqituvchiId).forEach(u => tgYoz(b.token, u.chatId, matn));
      botXodimlarga(b, ["direktor"], matn + (v.kim ? `\n👤 Bekor qildi: ${htmlE(v.kim)}` : ""));
    }
  });
  return { ok: true, yuborildi: n, bot: true };
}

/* ---------- CRM chizgan oylik kartalar (rasm) ---------- */
function tgRasm(token, chatId, base64, izoh) {
  try {
    const blob = Utilities.newBlob(Utilities.base64Decode(base64), "image/png", "hisobot.png");
    const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendPhoto", { method: "post", payload: { chat_id: String(chatId), caption: String(izoh || "").slice(0, 1000), parse_mode: "HTML", photo: blob }, muteHttpExceptions: true });
    return JSON.parse(r.getContentText()).ok;
  } catch (e) { return false; }
}
function tgFayl(token, chatId, blob, izoh) {
  try {
    const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendDocument", { method: "post", payload: { chat_id: String(chatId), caption: String(izoh || "").slice(0, 1000), parse_mode: "HTML", document: blob }, muteHttpExceptions: true });
    return JSON.parse(r.getContentText()).ok;
  } catch (e) { return false; }
}
function botRasmAmal(d, o) {
  const b = botTop(o.id);
  if (!b) return { ok: false, xato: "Bot ulanmagan." };
  let n = 0;
  (Array.isArray(d.rasmlar) ? d.rasmlar.slice(0, 10) : []).forEach(r => {
    const chatlar = r.rol === "ustoz" ? ustozChatlar(b, r.kim) : r.rol === "direktor" ? botfHammasi(b.markazId).filter(u => u.rol === "direktor") : otaChatlar(b, r.kim);
    chatlar.forEach(u => { if (tgRasm(b.token, u.chatId, r.png, r.izoh)) n++; });
  });
  return { ok: true, yuborildi: n };
}
function botBogliqAmal(o) {
  const b = botTop(o.id);
  if (!b) return { ok: true, bot: false };
  const l = botfHammasi(b.markazId), oquvchilar = {}, ustozlar = {};
  l.forEach(u => { if (u.rol === "otaona") String(u.kimId).split(",").forEach(id => { if (id) oquvchilar[id] = 1; }); if (u.rol === "ustoz" && u.kimId) ustozlar[u.kimId] = 1; });
  return { ok: true, bot: true, oquvchilar: Object.keys(oquvchilar), ustozlar: Object.keys(ustozlar), direktor: l.some(u => u.rol === "direktor") };
}

/* ---------- .xlsx (server) ---------- */
function xlsxServer(nom, varaqlar) {
  const xe = s => String(s).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const ust = j => { let s = ""; j++; while (j > 0) { const m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; };
  const sheet = v => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${v.kenglik ? `<cols>${v.kenglik.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${v.qatorlar.map((q, i) => `<row r="${i + 1}">${q.map((x, j) => { const r = ust(j) + (i + 1), s = i === 0 || (v.qalin || []).indexOf(i) >= 0 ? ' s="1"' : ""; return typeof x === "number" && isFinite(x) ? `<c r="${r}"${s}><v>${x}</v></c>` : x === "" || x == null ? "" : `<c r="${r}" t="inlineStr"${s}><is><t xml:space="preserve">${xe(x)}</t></is></c>`; }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const nomlar = varaqlar.map((v, i) => xe(String(v.nom).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Varaq" + (i + 1)));
  const fayllar = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${varaqlar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomlar.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${varaqlar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${varaqlar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
  ].concat(varaqlar.map((v, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(v)]));
  return Utilities.newBlob(zipBaytlar(fayllar), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nom);
}
// ZIP («store», siqmasdan) — fayl yo‘llari aniq saqlanadi
function zipBaytlar(fayllar) {
  const utf8 = s => Utilities.newBlob(s).getBytes().map(b => b & 255);
  const CRC = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  const crc = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  let out = [], markaz = [], off = 0;
  fayllar.forEach(([nom, matn]) => {
    const n = utf8(nom), d = utf8(matn), c = crc(d);
    const bosh = [0x50, 0x4b, 3, 4].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(c), u32(d.length), u32(d.length), u16(n.length), u16(0));
    out = out.concat(bosh, n, d);
    markaz = markaz.concat([0x50, 0x4b, 1, 2], u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0), u32(c), u32(d.length), u32(d.length), u16(n.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off), n);
    off += bosh.length + n.length + d.length;
  });
  const oxiri = [0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(u16(fayllar.length), u16(fayllar.length), u32(markaz.length), u32(off), [0, 0]);
  return out.concat(markaz, oxiri).map(b => (b > 127 ? b - 256 : b));
}

/* ---------- Hisob-kitob (markaz faylidan) ---------- */
// Admin panel uchun markaz ichi: sozlamalar, xodimlar, oylik tushum va asosiy ko‘rsatkichlar
function adminMarkaz(f) {
  const M = botMalumot(f), b = bugun(), oy = b.slice(0, 7), soz = M.soz || {};
  const faol = o => (o.azolik || []).some(a => !a.chiqqan || a.chiqqan > b);
  const oylar = []; for (let i = 5; i >= 0; i--) oylar.push(oyQosh(oy + "-01", -i).slice(0, 7));
  const summa = (l, m) => l.filter(t => (t.sana || "").slice(0, 7) === m).reduce((s, t) => s + (t.qaytarish ? -1 : 1) * (+t.summa || 0), 0);
  let keldi = 0, jami = 0; const dan = sanaQosh(b, -30);
  Object.keys(M.davomat).forEach(k => { const s = k.slice(-10); if (s < dan) return; const v = M.davomat[k]; Object.keys(v).forEach(id => { if (v[id] === "sababli") return; jami++; if (v[id] === "keldi" || v[id] === "kechikdi") keldi++; }); });
  return {
    soz: { markazNomi: soz.markazNomi || "", markazTel: soz.markazTel || "", manzil: soz.manzil || "", logo: soz.logo || "", chek: soz.chek || null, lavozimlar: soz.lavozimlar || null,
      yashirin: Array.isArray(soz.yashirin) ? soz.yashirin : [], hisobBoshi: soz.hisobBoshi || "" },
    xodimlar: M.xodimlar.map(x => ({ id: x.id, ism: x.ism || "", login: x.login || "", rol: x.rol || "", faol: x.faol !== false, tel: x.tel || "" })),
    oqituvchilar: M.oqit.map(t => ({ id: t.id, ism: t.ism || "" })),
    korsatkich: { oquvchi: M.oquvchilar.filter(faol).length, oquvchiJami: M.oquvchilar.length, guruh: M.guruhlar.filter(g => g.holat !== "yopilgan").length, oqituvchi: M.oqit.length,
      lidOy: M.lidlar.filter(l => l.yaratildi && Utilities.formatDate(new Date(+l.yaratildi), VAQT_ZONA, "yyyy-MM") === oy).length, filial: M.filiallar.length,
      dav: jami ? Math.round(keldi * 100 / jami) : null, oyTushum: summa(M.tolovlar, oy), oyXarajat: summa(M.xarajatlar, oy), tolovSoni: M.tolovlar.length },
    oylar: oylar.map(m => ({ oy: m, tushum: summa(M.tolovlar, m), xarajat: summa(M.xarajatlar, m),
      yangi: M.oquvchilar.filter(o => (o.azolik || []).some(a => (a.qoshilgan || "").slice(0, 7) === m)).length })),
  };
}
function botMalumot(f) {
  const ol = n => nsQator(f, n), obj = k => (((f.ns || {})._obj || {})[k] || {}).v || {};
  const davomat = {}, bekorlar = {}, baholar = {};
  Object.keys((f.ns || {}).baholar || {}).forEach(k => { const v = f.ns.baholar[k].v; if (v) baholar[k] = v; });
  Object.keys((f.ns || {}).davomat || {}).forEach(k => { const v = f.ns.davomat[k].v; if (v) davomat[k] = v; });
  Object.keys((f.ns || {}).bekorlar || {}).forEach(k => { const v = f.ns.bekorlar[k].v; if (v !== null && v !== undefined) bekorlar[k] = v; });
  return { tolovlar: ol("tolovlar"), xarajatlar: ol("xarajatlar"), guruhlar: ol("guruhlar"), oquvchilar: ol("oquvchilar"), oqit: ol("oqituvchilar"), xodimlar: ol("xodimlar"),
    filiallar: ol("filiallar"), lidlar: ol("lidlar"), xonalar: ol("xonalar"), davomat, bekorlar, baholar, soz: obj("sozlamalar") };
}
const guruhDarsKuni = (g, k) => (g.kunlar || []).indexOf(k) >= 0 && g.holat !== "yopilgan";
function kunHisobot(M, sana) {
  const t = M.tolovlar.filter(x => x.sana === sana), x = M.xarajatlar.filter(z => z.sana === sana);
  const summa = l => l.reduce((s, z) => s + (z.qaytarish ? -1 : 1) * (+z.summa || 0), 0);
  const gr = id => M.guruhlar.find(g => g.id === id), oq = id => M.oquvchilar.find(o => o.id === id), xd = id => M.xodimlar.find(z => z.id === id);
  const ust = id => M.oqit.find(z => z.id === id);
  const boyicha = (l, kalit) => { const r = {}; l.forEach(z => { const k = kalit(z) || "—"; (r[k] = r[k] || { n: 0, s: 0 }); r[k].n++; r[k].s += (z.qaytarish ? -1 : 1) * (+z.summa || 0); }); return Object.keys(r).map(k => ({ k, n: r[k].n, s: r[k].s })).sort((a, b) => b.s - a.s); };
  const k = HAFTA_K[+Utilities.formatDate(new Date(sana + "T12:00:00+05:00"), VAQT_ZONA, "u") - 1];
  const bugungi = M.guruhlar.filter(g => guruhDarsKuni(g, k));
  const davSiz = bugungi.filter(g => !M.davomat[g.id + "|" + sana] && M.bekorlar[g.id + "|" + sana] === undefined);
  let keldi = 0, kelmadi = 0;
  Object.keys(M.davomat).filter(z => z.slice(-10) === sana).forEach(z => { const v = M.davomat[z]; Object.keys(v).forEach(id => { if (v[id] === "keldi" || v[id] === "kechikdi") keldi++; else if (v[id] === "kelmadi") kelmadi++; }); });
  const yangi = M.oquvchilar.filter(o => (o.azolik || []).some(a => a.qoshilgan === sana));
  const ketgan = M.oquvchilar.filter(o => (o.azolik || []).some(a => a.chiqqan === sana));
  const lidlar = M.lidlar.filter(l => l.yaratildi && Utilities.formatDate(new Date(+l.yaratildi), VAQT_ZONA, "yyyy-MM-dd") === sana);
  const bekor = Object.keys(M.bekorlar).filter(z => z.slice(-10) === sana).map(z => ({ g: gr(z.split("|")[0]), sabab: M.bekorlar[z] })).filter(z => z.g);
  return { t, x, tushum: summa(t), chiqim: x.reduce((s, z) => s + (+z.summa || 0), 0),
    usul: boyicha(t, z => z.usul), kim: boyicha(t, z => (xd(z.xodimId) || {}).ism), filial: boyicha(t, z => { const o = oq(z.oquvchiId); const f = M.filiallar.find(f => f.id === (o || {}).filialId); return f ? f.nomi : ""; }),
    ustoz: boyicha(t, z => { const g = gr(z.guruhId); return g ? (ust(g.oqituvchiId) || {}).ism : ""; }),
    keldi, kelmadi, davSiz, bekor, yangi, ketgan, lidlar, gr, oq, xd, ust };
}
function botKunlik(b, o, M, sana, snap, faqatChat) {
  const h = kunHisobot(M, sana), q = (l, f) => l.map(f).join("\n");
  const oy = sana.slice(0, 7), oldingiOy = Utilities.formatDate(new Date(new Date(oy + "-15T12:00:00+05:00").getTime() - 31 * 864e5), VAQT_ZONA, "yyyy-MM");
  const oylikBerilmagan = +sana.slice(8, 10) >= 5 ? M.oqit.filter(t => t.faol !== false && !M.xarajatlar.some(x => x.kategoriya === "Oylik" && x.oqituvchiId === t.id && x.oy === oldingiOy)) : [];
  let qarz = null;
  try { const j = JSON.parse(snap || "[]"), l = Array.isArray(j) ? j : j.l || j.qarzdorlar; if (Array.isArray(l)) qarz = { n: l.length, s: l.reduce((s, z) => s + (+z.qarz || +z.summa || 0), 0) }; } catch (e) {}
  const matn = [`📊 <b>Kunlik hisobot</b> — ${htmlE(o.nomi)}\n📅 ${sanaN(sana)}`,
    `💰 <b>Tushum: ${pulF(h.tushum)} so‘m</b> (${h.t.length} ta to‘lov)` + (h.usul.length ? "\n" + q(h.usul, z => `   • ${htmlE(z.k)}: ${pulF(z.s)}`) : ""),
    h.kim.length ? `👤 <b>Kim qabul qildi</b>\n${q(h.kim, z => `   • ${htmlE(z.k)} — ${z.n} ta, ${pulF(z.s)}`)}` : "",
    h.filial.length > 1 ? `🏢 <b>Filiallar</b>\n${q(h.filial, z => `   • ${htmlE(z.k)} — ${pulF(z.s)}`)}` : "",
    h.ustoz.length ? `👩‍🏫 <b>Ustozlar bo‘yicha to‘lovlar</b>\n${q(h.ustoz, z => `   • ${htmlE(z.k)} — ${z.n} ta, ${pulF(z.s)}`)}` : "",
    `🧑‍🎓 Bugun darsga kelganlar: <b>${h.keldi}</b> · kelmaganlar: <b>${h.kelmadi}</b>`,
    h.davSiz.length ? `⚠️ <b>Davomat olinmagan</b>\n${q(h.davSiz, g => `   • ${htmlE(g.nomi)} — ${htmlE((h.ust(g.oqituvchiId) || {}).ism || "ustoz yo‘q")}${g.boshlanish ? ", " + g.boshlanish : ""}`)}` : "✅ Barcha darslarda davomat olingan",
    h.bekor.length ? `🚫 <b>Bekor qilingan darslar</b>\n${q(h.bekor, z => `   • ${htmlE(z.g.nomi)}${z.sabab ? " — " + htmlE(z.sabab) : ""}`)}` : "",
    `🆕 Yangi o‘quvchilar: <b>${h.yangi.length}</b>${h.yangi.length ? " (" + h.yangi.slice(0, 5).map(x => htmlE(x.ism)).join(", ") + (h.yangi.length > 5 ? "…" : "") + ")" : ""}\n🚪 Ketganlar: <b>${h.ketgan.length}</b>${h.ketgan.length ? " (" + h.ketgan.slice(0, 5).map(x => htmlE(x.ism)).join(", ") + ")" : ""}`,
    `📥 Yangi lidlar: <b>${h.lidlar.length}</b>${h.lidlar.filter(l => l.manba === "Telegram bot").length ? ` (botdan ${h.lidlar.filter(l => l.manba === "Telegram bot").length})` : ""}`,
    `💸 Xarajatlar: <b>${pulF(h.chiqim)} so‘m</b>${h.x.length ? ` (${h.x.length} ta)` : ""}`,
    oylikBerilmagan.length ? `👛 <b>${oyNom(oldingiOy)} oyligi berilmagan</b>: ${oylikBerilmagan.map(t => htmlE(t.ism)).join(", ")}` : "",
    qarz ? `💳 Qarzdorlar: <b>${qarz.n}</b> ta, jami <b>${pulF(qarz.s)} so‘m</b>` : "",
  ].filter(Boolean).join("\n\n");
  const direktorlar = faqatChat ? [{ chatId: faqatChat }] : botfHammasi(b.markazId).filter(u => u.rol === "direktor");
  direktorlar.forEach(u => tgYoz(b.token, u.chatId, matn));
  if (h.t.length || h.x.length) {
    const xl = xlsxServer(`Tolovlar ${sanaN(sana)}.xlsx`, [
      { nom: "To‘lovlar", kenglik: [8, 26, 22, 14, 12, 20, 24], qatorlar: [["Vaqt", "O‘quvchi", "Guruh", "Summa", "Usul", "Qabul qildi", "Izoh"]].concat(h.t.map(z => [z.yaratildi ? Utilities.formatDate(new Date(+z.yaratildi), VAQT_ZONA, "HH:mm") : "", (h.oq(z.oquvchiId) || {}).ism || "", (h.gr(z.guruhId) || {}).nomi || "", (z.qaytarish ? -1 : 1) * (+z.summa || 0), z.usul || "", (h.xd(z.xodimId) || {}).ism || "", z.izoh || ""])).concat([["JAMI", "", "", h.tushum]]), qalin: [h.t.length + 1] },
      { nom: "Xarajatlar", kenglik: [16, 14, 12, 30], qatorlar: [["Kategoriya", "Summa", "Usul", "Izoh"]].concat(h.x.map(z => [z.kategoriya || "", +z.summa || 0, z.usul || "", z.izoh || ""])) }]);
    direktorlar.forEach(u => tgFayl(b.token, u.chatId, xl, `📎 ${sanaN(sana)} — to‘lovlar va xarajatlar`));
  }
  return direktorlar.length;
}
function botOylikDirektor(b, o, M, oy, snap, faqatChat) {
  const ichida = s => (s || "").slice(0, 7) === oy;
  const t = M.tolovlar.filter(z => ichida(z.sana)), x = M.xarajatlar.filter(z => ichida(z.sana));
  const tushum = t.reduce((s, z) => s + (z.qaytarish ? -1 : 1) * (+z.summa || 0), 0), chiqim = x.reduce((s, z) => s + (+z.summa || 0), 0);
  const gr = id => M.guruhlar.find(g => g.id === id), ust = id => M.oqit.find(z => z.id === id), oq = id => M.oquvchilar.find(z => z.id === id);
  const guruhlar = M.guruhlar.filter(g => g.holat !== "yopilgan").map(g => { const l = t.filter(z => z.guruhId === g.id); return { g, n: l.length, s: l.reduce((s, z) => s + (z.qaytarish ? -1 : 1) * (+z.summa || 0), 0) }; }).sort((a, b) => b.s - a.s);
  let dj = 0, dk = 0; Object.keys(M.davomat).filter(k => k.slice(-10, -3) === oy).forEach(k => { const v = M.davomat[k]; Object.keys(v).forEach(id => { dj++; if (v[id] === "keldi" || v[id] === "kechikdi") dk++; }); });
  const yangi = M.oquvchilar.filter(o2 => (o2.azolik || []).some(a => ichida(a.qoshilgan))), ketgan = M.oquvchilar.filter(o2 => (o2.azolik || []).some(a => ichida(a.chiqqan)));
  let qarzdorlar = [];
  try { const j = JSON.parse(snap || "[]"); qarzdorlar = (Array.isArray(j) ? j : j.l || j.qarzdorlar || []).map(z => ({ ism: z.ism || (oq(z.pid || z.id) || {}).ism || "", tel: z.tel || z.phone || "", qarz: +z.qarz || +z.summa || 0, davr: z.davr || "" })).sort((a, b) => b.qarz - a.qarz); } catch (e) {}
  const kat = {}; x.forEach(z => { kat[z.kategoriya || "Boshqa"] = (kat[z.kategoriya || "Boshqa"] || 0) + (+z.summa || 0); });
  const html = `<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#0f172a;font-size:12px}h1{color:#1d4ed8;margin:0 0 4px}h2{margin:18px 0 6px;font-size:15px;border-bottom:2px solid #1d4ed8;padding-bottom:3px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:4px 6px;text-align:left}th{background:#eff6ff}.o{text-align:right}.k{display:inline-block;margin:0 14px 6px 0;padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px}.k b{display:block;font-size:16px}.q{color:#dc2626}</style></head><body>
<h1>${htmlE(o.nomi)} — oylik hisobot</h1><div>${oyNom(oy)} · tayyorlandi: ${hozir()}</div>
<h2>Asosiy ko‘rsatkichlar</h2>
<span class="k">Tushum<b>${pulF(tushum)} so‘m</b></span><span class="k">Xarajat<b>${pulF(chiqim)} so‘m</b></span><span class="k">Foyda<b>${pulF(tushum - chiqim)} so‘m</b></span>
<span class="k">To‘lovlar<b>${t.length} ta</b></span><span class="k">Davomat<b>${dj ? Math.round(dk * 100 / dj) + "%" : "—"}</b></span><span class="k">Yangi / ketgan<b>${yangi.length} / ${ketgan.length}</b></span>
<h2>Qarzdorlar (${qarzdorlar.length} ta, jami ${pulF(qarzdorlar.reduce((s, z) => s + z.qarz, 0))} so‘m)</h2>
${qarzdorlar.length ? `<table><tr><th>#</th><th>O‘quvchi</th><th>Telefon</th><th>Davr</th><th class="o">Qarz, so‘m</th></tr>${qarzdorlar.map((z, i) => `<tr><td>${i + 1}</td><td>${htmlE(z.ism)}</td><td>${htmlE(z.tel)}</td><td>${htmlE(z.davr)}</td><td class="o q">${pulF(z.qarz)}</td></tr>`).join("")}</table>` : "<p>Qarzdorlar ro‘yxati CRM ochilganda yangilanadi.</p>"}
<h2>Guruhlar bo‘yicha tushum</h2><table><tr><th>Guruh</th><th>Ustoz</th><th class="o">To‘lovlar</th><th class="o">Summa, so‘m</th></tr>${guruhlar.map(z => `<tr><td>${htmlE(z.g.nomi)}</td><td>${htmlE((ust(z.g.oqituvchiId) || {}).ism || "")}</td><td class="o">${z.n}</td><td class="o">${pulF(z.s)}</td></tr>`).join("")}</table>
<h2>Xarajatlar</h2><table><tr><th>Kategoriya</th><th class="o">Summa, so‘m</th></tr>${Object.keys(kat).map(k => `<tr><td>${htmlE(k)}</td><td class="o">${pulF(kat[k])}</td></tr>`).join("")}</table>
</body></html>`;
  const pdf = Utilities.newBlob(html, "text/html", "h.html").getAs("application/pdf").setName(`Oylik hisobot ${oyNom(oy)}.pdf`);
  const xl = xlsxServer(`Oylik hisobot ${oyNom(oy)}.xlsx`, [
    { nom: "To‘lovlar", kenglik: [12, 26, 22, 14, 12, 20], qatorlar: [["Sana", "O‘quvchi", "Guruh", "Summa", "Usul", "Qabul qildi"]].concat(t.map(z => [sanaN(z.sana), (oq(z.oquvchiId) || {}).ism || "", (gr(z.guruhId) || {}).nomi || "", (z.qaytarish ? -1 : 1) * (+z.summa || 0), z.usul || "", ((M.xodimlar.find(y => y.id === z.xodimId)) || {}).ism || ""])).concat([["JAMI", "", "", tushum]]), qalin: [t.length + 1] },
    { nom: "Qarzdorlar", kenglik: [26, 18, 18, 14], qatorlar: [["O‘quvchi", "Telefon", "Davr", "Qarz"]].concat(qarzdorlar.map(z => [z.ism, z.tel, z.davr, z.qarz])) },
    { nom: "Xarajatlar", kenglik: [12, 16, 14, 12, 30], qatorlar: [["Sana", "Kategoriya", "Summa", "Usul", "Izoh"]].concat(x.map(z => [sanaN(z.sana), z.kategoriya || "", +z.summa || 0, z.usul || "", z.izoh || ""])) },
    { nom: "Guruhlar", kenglik: [26, 22, 12, 14], qatorlar: [["Guruh", "Ustoz", "To‘lovlar", "Summa"]].concat(guruhlar.map(z => [z.g.nomi, (ust(z.g.oqituvchiId) || {}).ism || "", z.n, z.s])) }]);
  const matn = `📈 <b>Oylik hisobot — ${oyNom(oy)}</b>\n💰 Tushum: <b>${pulF(tushum)} so‘m</b>\n💸 Xarajat: <b>${pulF(chiqim)} so‘m</b>\n📊 Foyda: <b>${pulF(tushum - chiqim)} so‘m</b>\n💳 Qarzdorlar: <b>${qarzdorlar.length}</b> ta, ${pulF(qarzdorlar.reduce((s, z) => s + z.qarz, 0))} so‘m\n🆕 Yangi: ${yangi.length} · 🚪 Ketgan: ${ketgan.length} · ✅ Davomat: ${dj ? Math.round(dk * 100 / dj) + "%" : "—"}`;
  (faqatChat ? [{ chatId: faqatChat }] : botfHammasi(b.markazId).filter(u => u.rol === "direktor")).forEach(u => { tgYoz(b.token, u.chatId, matn); tgFayl(b.token, u.chatId, pdf, "📄 PDF"); tgFayl(b.token, u.chatId, xl, "📊 Excel"); });
}
function botUstozDarslar(b, M, sana, ertaga) {
  const k = HAFTA_K[+Utilities.formatDate(new Date(sana + "T12:00:00+05:00"), VAQT_ZONA, "u") - 1];
  const ustozlar = botfHammasi(b.markazId).filter(u => u.rol === "ustoz");
  ustozlar.forEach(u => {
    const gs = M.guruhlar.filter(g => g.oqituvchiId === u.kimId && guruhDarsKuni(g, k) && M.bekorlar[g.id + "|" + sana] === undefined).sort((a, c) => String(a.boshlanish).localeCompare(String(c.boshlanish)));
    if (!gs.length) return;
    tgYoz(b.token, u.chatId, `📅 <b>${ertaga ? "Ertangi" : "Bugungi"} darslaringiz</b> (${sanaN(sana)})\n\n${gs.map(g => `📚 <b>${htmlE(g.nomi)}</b> — ${g.boshlanish || "?"}${g.tugash ? "–" + g.tugash : ""}${(M.xonalar.find(x => x.id === g.xonaId) || {}).nomi ? " · " + htmlE(M.xonalar.find(x => x.id === g.xonaId).nomi) : ""}\n   👥 ${M.oquvchilar.filter(o => (o.azolik || []).some(a => a.guruhId === g.id && !a.chiqqan)).length} ta o‘quvchi`).join("\n")}${ertaga ? "" : "\n\nDavomatni CRM’da belgilashni unutmang ✅"}`);
  });
}
function botDavomatEslatma(b, M, sana, daqiqa) {
  const k = HAFTA_K[+Utilities.formatDate(new Date(), VAQT_ZONA, "u") - 1], kesh = CacheService.getScriptCache();
  M.guruhlar.filter(g => guruhDarsKuni(g, k) && g.tugash && M.bekorlar[g.id + "|" + sana] === undefined && !M.davomat[g.id + "|" + sana]).forEach(g => {
    const [h, m] = String(g.tugash).split(":").map(Number);
    if (h * 60 + (m || 0) + 15 > daqiqa) return;   // dars tugaganiga 15 daqiqa bo‘lmagan
    const kk = "dve_" + g.id + sana; if (kesh.get(kk)) return; kesh.put(kk, "1", 21600);
    ustozChatlar(b, g.oqituvchiId).forEach(u => tgYoz(b.token, u.chatId, `⚠️ <b>${htmlE(g.nomi)}</b> (${g.boshlanish || ""}–${g.tugash}) — davomat hali olinmadi.\nCRM → Davomat bo‘limida belgilang.`));
  });
}
function botSoatlik() {
  const d = new Date(), soat = +Utilities.formatDate(d, VAQT_ZONA, "H"), daqiqa = soat * 60 + +Utilities.formatDate(d, VAQT_ZONA, "m"), sana = bugun();
  const ertaga = Utilities.formatDate(new Date(d.getTime() + 864e5), VAQT_ZONA, "yyyy-MM-dd"), kun = +sana.slice(8, 10);
  const sh = varaq(), markazlar = qatorlar(sh), snaplar = qatorlarOl(smsSnapVaraq(), SMS_SNAP_U, "acc");
  qatorlarOl(botVaraq(), BOT_U, "markazId").forEach(b => {
    try {
      const o = markazlar.find(x => x.id === b.markazId);
      if (!o || o.holat === "bloklangan" || !o.fayl) return;
      const s = botSozT(b), M = botMalumot(faylOl(sh, o).f), snap = (snaplar.find(x => x.acc === "B:" + o.id) || snaplar.find(x => x.acc === o.id) || {}).json;
      if (s.ustozEslatma && soat === 7) botUstozDarslar(b, M, sana, false);
      if (s.ustozEslatma && soat === 19) botUstozDarslar(b, M, ertaga, true);
      if (s.ustozEslatma && soat >= 9 && soat <= 21) botDavomatEslatma(b, M, sana, daqiqa);
      if (s.kunlik && soat === +s.hisobotSoat) botKunlik(b, o, M, sana, snap);
      if (s.oylik && kun === 1 && soat === 9) { const oldin = Utilities.formatDate(new Date(d.getTime() - 2 * 864e5), VAQT_ZONA, "yyyy-MM"); botOylikDirektor(b, o, M, oldin, snap); }
    } catch (e) { console.error(b.markazId, e); }
  });
}
