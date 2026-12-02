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
  "holat", "xabar", "izoh", "oxirgiKirish", "oquvchilar", "guruhlar", "xodimlar", "versiya", "tarif", "tiklash", "fayl", "smsCfg"];
const TOLOV_VARAQ = "Tolovlar";
const TOLOV_USTUNLAR = ["billId", "markazId", "markaz", "tarif", "oylar", "summa", "holat", "yaratildi", "tolandi", "usul", "havola", "muhit", "izoh"];
const XABAR_VARAQ = "Xabarlar";   // markaz ↔ sotuvchi chati (parolni unutish va boshqa savollar)
const XABAR_USTUNLAR = ["id", "markazId", "markaz", "kimdan", "turi", "matn", "vaqt", "oqildi", "login"];
const LOGIN_VARAQ = "Loginlar";
const LOGIN_USTUNLAR = ["markazId", "login", "xesh", "faol", "xodimId", "ism", "rol"];
// Sinxronlanadigan bo‘limlar (CRM dagi KOLLEKSIYALAR + davomat, bekor darslar, sozlamalar)
const NOMLAR = ["xodimlar", "oqituvchilar", "xonalar", "guruhlar", "oquvchilar", "tolovlar", "lidlar", "xarajatlar",
  "filiallar", "kurslar", "mavsumlar", "chegirmalar", "vazifalar", "sorovlar", "cheklar", "davomat", "bekorlar", "_obj"];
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
  const r = {}; USTUNLAR.forEach(k => { if (k !== "token" && k !== "tiklash" && k !== "smsCfg") r[k] = o[k]; }); return r;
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
  try { lock.waitLock(25000); } catch (x) { return javob({ ok: false, xato: "Server band. Birozdan keyin urinib ko‘ring." }); }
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
    tg(token, "setMyCommands", { commands: [
      { command: "start", description: "Boshlash" }, { command: "royxat", description: "Kursga ro‘yxatdan o‘tish" }, { command: "otaona", description: "Ota-ona sifatida ulanish" },
      { command: "ustoz", description: "Ustoz sifatida ulanish" }, { command: "admin", description: "Administrator sifatida ulanish" }, { command: "direktor", description: "Direktor sifatida ulanish" },
      { command: "chiqish", description: "Botdan uzilish" }] });
    const eski = l.find(r => r.markazId === o.id);
    const r = Object.assign(eski || {}, { markazId: o.id, token, username: me.result.username, nomi: me.result.first_name, kalit, ulangan: hozir(), sozlama: (eski && eski.sozlama) || "{}" });
    yozOl(bsh, BOT_U, r);
    return Object.assign({ ok: true }, botHolatJavob(r));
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
  const r = { ulangan: true, username: b.username, nomi: b.nomi, link: "https://t.me/" + b.username, ulanganVaqt: b.ulangan, sozlama: botSoz(b), son };
  if (toliq) { const w = tg(b.token, "getWebhookInfo"); if (w.ok) r.webhook = { kutmoqda: w.result.pending_update_count || 0, xato: w.result.last_error_message || "", xatoVaqt: w.result.last_error_date || 0 }; }
  return r;
}

/* ---------- Webhook ---------- */
function botWebhook(e) {
  const mid = String(e.parameter.bot || ""), b = botTop(mid);
  if (!b || b.kalit !== String(e.parameter.k || "")) return;
  let u; try { u = JSON.parse(e.postData.contents); } catch (x) { return; }
  const kesh = CacheService.getScriptCache(), dk = "tgu_" + mid + "_" + u.update_id;
  if (kesh.get(dk)) return;   // takror kelgan update
  kesh.put(dk, "1", 21600);
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (x) { return; }
  try { botIshla(b, u); } catch (x) { console.error(x); } finally { lock.releaseLock(); }
}

const BOT_MENYU = { keyboard: [[{ text: "📝 Ro‘yxatdan o‘tish" }], [{ text: "👨‍👩‍👧 Ota-ona" }, { text: "👩‍🏫 Ustoz" }]], resize_keyboard: true };
const kontaktTugma = m => ({ keyboard: [[{ text: m || "📱 Telefon raqamni yuborish", request_contact: true }], [{ text: "⬅️ Bekor qilish" }]], resize_keyboard: true, one_time_keyboard: true });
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

  if (cmd === "/start" || text === "⬅️ Bekor qilish") {
    tozala(); botfSaqla(u);
    if (u.rol && cmd !== "/start") return y("Bekor qilindi.", BOT_MENYU);
    return y(`Assalomu alaykum, <b>${htmlE(m.from.first_name || "")}</b>! 👋\n«<b>${htmlE(nomi)}</b>» botiga xush kelibsiz.\n\n` +
      (u.rol ? `Siz <b>${ROL_BOT[u.rol]}</b> sifatida ulangansiz.\n\n` : "") +
      `📝 Kursga yozilish uchun — «Ro‘yxatdan o‘tish».\n👨‍👩‍👧 Farzandingiz haqida xabar olish uchun — «Ota-ona».\n\nXodimlar uchun: /ustoz, /admin, /direktor`, BOT_MENYU);
  }
  if (cmd === "/chiqish") {
    if (u._qator) bsh.deleteRow(u._qator);
    return y("Botdan uzildingiz. Qayta ulanish uchun /start bosing.", { remove_keyboard: true });
  }
  const rolCmd = { "/direktor": "direktor", "/admin": "admin", "/ustoz": "ustoz", "/otaona": "otaona", "/ota-ona": "otaona", "👨‍👩‍👧 ota-ona": "otaona", "👩‍🏫 ustoz": "ustoz" }[cmd === "👨‍👩‍👧" || cmd === "👩‍🏫" ? text.toLowerCase() : cmd];
  if (rolCmd) {
    u.holat = "ulash"; u.data = JSON.stringify({ rol: rolCmd }); botfSaqla(u);
    return y(`<b>${ROL_BOT[rolCmd]}</b> sifatida ulanish.\nPastdagi tugma orqali telefon raqamingizni yuboring — u markaz bazasidan tekshiriladi.`, kontaktTugma());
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
    if (!topildi) { botfSaqla(u); return y(`❌ Siz bazamizda <b>${ROL_BOT[rol]}</b> sifatida topilmadingiz (${telKor(t9)}).\nMarkazga murojaat qiling${o.tel ? ": <b>" + htmlE(telKor(o.tel)) + "</b>" : "."}`, BOT_MENYU); }
    u.rol = rol; u.tel = telKor(t9); u.ism = topildi.ism || ism0; u.kimId = topildi.kim; botfSaqla(u);
    if (rol !== "otaona") botXodimlarga(b, ["direktor"], `🔗 Botga ulandi: <b>${htmlE(u.ism)}</b> — ${ROL_BOT[rol]} (${u.tel})`, chat);
    return y(matn, BOT_MENYU);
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
    const fl = faylOl(sh, o), id = "bot" + Date.now().toString(36);
    const lid = { id, ism: data.ism, tel: data.tel, qiziqish: [data.kurs, data.vaqt].filter(Boolean).join(" · "), manba: "Telegram bot", holat: "yangi",
      sinovSana: "", keyingiAloqa: bugun(), izoh: `Telegram botdan ro‘yxatdan o‘tdi. Qulay vaqt: ${data.vaqt}`, yaratildi: Date.now(), oquvchiId: "", filialId: "", tgChat: chat };
    faylgaYoz(fl, "lidlar", id, lid, o);
    tozala(); u.ism = data.ism; u.tel = u.tel || data.tel; if (!u.rol) u.rol = ""; botfSaqla(u);
    const ism1 = data.ism.split(" ").slice(-1)[0] || data.ism;
    smsQosh(o, data.tel, `${nomi}: ${ism1}, ro'yxatdan o'tganingiz uchun rahmat! Tez orada siz bilan bog'lanamiz.${o.tel ? " Tel: " + telKor(o.tel) : ""}`, id);
    const xabar = `🆕 <b>Yangi ariza</b> (Telegram bot)\n👤 ${htmlE(data.ism)}\n📞 ${htmlE(data.tel)}\n📚 ${htmlE(data.kurs || "—")}\n🕐 ${htmlE(data.vaqt)}\n\nCRM → Lidlar bo‘limida.`;
    botXodimlarga(b, ["direktor", "admin"], xabar);
    if (o.tel) smsQosh(o, o.tel, `${nomi}: yangi ariza - ${data.ism}, ${data.tel}, ${data.kurs || ""}`, id);
    return y(`🎉 Tabriklaymiz, <b>${htmlE(data.ism)}</b>!\nSiz${data.kurs && data.kurs !== "Hali bilmayman" ? ` «<b>${htmlE(data.kurs)}</b>» kursiga` : ""} muvaffaqiyatli ro‘yxatdan o‘tdingiz.\n\nTez orada siz bilan bog‘lanamiz.${o.tel ? `\n📞 ${htmlE(telKor(o.tel))}` : ""}`, BOT_MENYU);
  }

  // Boshqa matn
  return y(u.rol ? `Siz <b>${ROL_BOT[u.rol]}</b> sifatida ulangansiz. Xabarlar shu yerga keladi.\n\nMenyu: /start` : "Quyidagilardan birini tanlang 👇", BOT_MENYU);
}
