
/* =====================================================================
   16. EXCEL / CSV DAN O‘QUVCHI IMPORTI
   .xlsx to‘g‘ridan-to‘g‘ri o‘qiladi (kutubxonasiz: ZIP + XML, brauzerning
   o‘z DecompressionStream’i bilan). Ustunlar sarlavhadan topiladi:
   Familiya / Ism / Otasining ismi / ФИО / Telefon / Ota-ona telefoni / Guruh.
   Kurs yoki guruh kartasidan yuklansa — hammasi o‘sha guruhga qo‘shiladi.
   Telefoni yo‘qlar ham qo‘shiladi.
   ===================================================================== */

// ---------- .xlsx o‘qish ----------
async function xlsxVaraqlar(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder("utf-8");
  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Bu fayl Excel (.xlsx) emas.");
  const fayllar = {}, n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), kl = dv.getUint16(p + 32, true);
    fayllar[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { usul: dv.getUint16(p + 10, true), hajm: dv.getUint32(p + 20, true), lh: dv.getUint32(p + 42, true) };
    p += 46 + nl + xl + kl;
  }
  const oqi = async nom => {
    const f = fayllar[nom.replace(/^\//, "")];
    if (!f) return "";
    const bosh = f.lh + 30 + dv.getUint16(f.lh + 26, true) + dv.getUint16(f.lh + 28, true), d = u8.subarray(bosh, bosh + f.hajm);
    if (f.usul === 0) return td.decode(d);
    if (f.usul !== 8) throw new Error("Fayl siqish usuli tanilmadi. Excel’da qayta saqlab ko‘ring.");
    if (typeof DecompressionStream === "undefined") throw new Error("Brauzeringiz eski. Chrome’ni yangilang yoki faylni Excel’da «CSV UTF-8» qilib saqlab yuklang.");
    return new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const teg = (el, nom) => Array.from(el.getElementsByTagNameNS("*", nom));
  // Umumiy matnlar
  const ss = teg(xml(await oqi("xl/sharedStrings.xml") || "<a/>"), "si").map(si => teg(si, "t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join(""));
  // Varaqlar ro‘yxati: workbook.xml + rels
  const rels = {};
  teg(xml(await oqi("xl/_rels/workbook.xml.rels") || "<a/>"), "Relationship").forEach(r => { rels[r.getAttribute("Id")] = r.getAttribute("Target"); });
  const varaqlar = teg(xml(await oqi("xl/workbook.xml") || "<a/>"), "sheet").filter(s => s.getAttribute("state") !== "hidden").map(s => {
    const rid = s.getAttribute("r:id") || Array.from(s.attributes).filter(a => a.localName === "id").map(a => a.value)[0];
    let t = rels[rid] || "";
    t = t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, "");
    return { nom: s.getAttribute("name") || "Varaq", yol: t };
  });
  if (!varaqlar.length) varaqlar.push({ nom: "Varaq1", yol: "xl/worksheets/sheet1.xml" });
  const ustunRaqam = r => { let n = 0; for (const c of r.replace(/\d+/g, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const natija = [];
  for (const v of varaqlar) {
    const s = await oqi(v.yol);
    if (!s) continue;
    const qatorlar = teg(xml(s), "row").map(row => {
      const q = [];
      teg(row, "c").forEach((c, i) => {
        const r = c.getAttribute("r"), j = r ? ustunRaqam(r) : i, t = c.getAttribute("t"), vEl = teg(c, "v")[0];
        let val = vEl ? vEl.textContent : "";
        if (t === "s") val = ss[+val] || "";
        else if (t === "inlineStr") val = teg(c, "t").map(x => x.textContent).join("");
        else if (t !== "str" && t !== "b" && val !== "" && /e/i.test(val) && isFinite(+val)) val = Number(val).toLocaleString("fullwide", { useGrouping: false });
        q[j] = val;
      });
      return Array.from(q, x => (x === undefined ? "" : String(x).trim()));
    });
    natija.push({ nom: v.nom, qatorlar });
  }
  return natija;
}

// ---------- CSV ----------
function csvQatorlar(matn) {
  const qatorlar = matn.replace(/^﻿/, "").split(/\r?\n/).filter(x => x.trim());
  if (!qatorlar.length) return [];
  const ajr = [";", "\t", ","].map(a => [a, qatorlar[0].split(a).length]).sort((a, b) => b[1] - a[1])[0][0];
  return qatorlar.map(q => { const r = []; let cur = "", qq = false; for (const c of q) { if (c === '"') qq = !qq; else if (c === ajr && !qq) { r.push(cur.trim()); cur = ""; } else cur += c; } r.push(cur.trim()); return r; });
}

// ---------- Qatorlarni o‘quvchiga aylantirish ----------
const impTel = s => {
  const r = String(s || "").replace(/\D/g, "");
  if (!r) return "";
  const n = r.length === 9 ? "998" + r : r.length === 12 && r.startsWith("998") ? r : "";
  return n ? `+${n.slice(0, 3)} ${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8, 10)} ${n.slice(10)}` : String(s).trim();
};
const impSana = s => {
  s = String(s || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}`;
  if (/^\d{4,5}(\.\d+)?$/.test(s) && +s > 1000 && +s < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);   // Excel sana raqami
  return "";
};
const impIsm = s => String(s || "").replace(/\s+/g, " ").trim();
const telMi = s => String(s || "").replace(/\D/g, "").length >= 9 && !/[a-zа-яё]/i.test(String(s));

function importTahlil(rows) {
  rows = (rows || []).filter(r => r && r.some(x => String(x || "").trim()));
  if (!rows.length) return [];
  // Sarlavha qatori: birinchi 5 qatordan ustun nomi bor birinchisi
  const SAR = /^(ism|ismi|имя|name|first name|full name|f\.?\s?i\.?\s?(o|sh|sh?)\.?|fish|фио|фиш|ф\.и\.(о|ш)\.?|familiya|фамилия|surname|o.quvchi|ученик|talaba|студент|tel|telefon|телефон|phone|raqam|номер)(?![a-zа-яё])/i;
  let si = rows.slice(0, 5).findIndex(r => r.some(x => String(x || "").length <= 40 && SAR.test(String(x || "").trim())) && !r.some(telMi));
  let u = {};
  if (si >= 0) {
    const sar = rows[si].map(x => String(x || "").toLowerCase().trim());
    const top = (re, yoq) => sar.findIndex(x => x && re.test(x) && !(yoq && yoq.test(x)));
    const ota = /ota|ona|родит|parent|мама|папа|otasi|onasi/;
    u = {
      otch: top(/otasining ismi|отчество|sharifi/),
      fam: top(/familiya|фамилия|surname|last name/),
      ism: top(/^ism|ismi|^имя|first name|^name|f\.?\s?i\.?\s?(o|sh)|^fish|фио|фиш|ф\.и\.(о|ш)|o.quvchi|ученик|talaba|студент|full name/, /otasining|отчество|guruh|группа/),
      tel: top(/tel|телефон|phone|raqam|номер|mobil/, ota),
      ota: top(ota),
      guruh: top(/guruh|группа|group|sinf|класс/),
      tug: top(/tug|рожд|birth/),
      sana: top(/sana|дата|date|qo.shil/, /tug|рожд|birth/),
    };
    if (u.ism === u.fam) u.ism = -1;
    rows = rows.slice(si + 1);
  } else {
    // Sarlavhasiz: harfli ustunlar — ism (ketma-ket 2–3 tasi qo‘shiladi), raqamli — telefon
    const namuna = rows.slice(0, 20), ustunlar = Math.max(...namuna.map(r => r.length));
    const harfli = j => namuna.filter(r => /[a-zа-яёʻ'’‘]/i.test(String(r[j] || "")) && !/\d/.test(String(r[j] || ""))).length >= namuna.length * 0.6;
    const telUst = Array.from({ length: ustunlar }, (_, j) => j).filter(j => namuna.filter(r => telMi(r[j])).length >= namuna.length * 0.3);
    const ismUst = Array.from({ length: ustunlar }, (_, j) => j).filter(harfli);
    if (!ismUst.length) return [];
    u = { ism: ismUst[0] ?? 0, fam: -1, otch: -1, tel: telUst[0] ?? -1, ota: telUst[1] ?? -1, guruh: -1, tug: -1, sana: -1, qoshimcha: ismUst.slice(1, 3).filter(j => j === ismUst[0] + 1 || j === ismUst[0] + 2) };
  }
  const ol = (r, j) => (j >= 0 ? String(r[j] || "").trim() : "");
  const gNom = new Map(GR().map(g => [g.nomi.toLowerCase().trim(), g.id]));
  return rows.map(r => {
    const ism = impIsm([ol(r, u.fam), ol(r, u.ism), ...(u.qoshimcha || []).map(j => ol(r, j)), ol(r, u.otch)].filter(Boolean).join(" "));
    const gn = ol(r, u.guruh);
    return { ism, tel: impTel(ol(r, u.tel)), otaTel: impTel(ol(r, u.ota)), guruhNomi: gn, guruhId: gn ? gNom.get(gn.toLowerCase()) || "" : "",
      tugilgan: impSana(ol(r, u.tug)), sana: impSana(ol(r, u.sana)) || bugun() };
  }).filter(x => x.ism && /[a-zа-яёʻ'’‘]/i.test(x.ism) && !SAR.test(x.ism.replace(/\s+/g, " ")) && !/^(t\/r|№)$/i.test(x.ism) && !/^(jami|итого|всего|total|hammasi)(?![a-zа-яё])/i.test(x.ism));
}

// Bazadagi o‘quvchini topish: telefon bo‘lsa ism+telefon, bo‘lmasa — ismi bitta odamga to‘g‘ri kelsa
function importMos(x) {
  const k = x.ism.toLowerCase(), t9 = x.tel.replace(/\D/g, "").slice(-9);
  const bir = DB.oquvchilar.filter(o => impIsm(o.ism).toLowerCase() === k);
  if (t9) return bir.find(o => (o.tel || "").replace(/\D/g, "").slice(-9) === t9) || bir.find(o => !(o.tel || "").replace(/\D/g, "")) || null;
  return bir.length === 1 ? bir[0] : null;
}
const azoMi = (o, gid) => (o.azolik || []).some(a => a.guruhId === gid && !a.chiqqan);

// ---------- Fayl tanlash ----------
async function importFayl(f) {
  const nom = (f.name || "").toLowerCase();
  try {
    if (/\.xls$/.test(nom)) throw new Error("Eski Excel formati (.xls). Faylni Excel’da oching va «Сохранить как → Книга Excel (.xlsx)» qilib saqlang.");
    if (/\.(xlsx|xlsm)$/.test(nom)) {
      const v = await xlsxVaraqlar(await f.arrayBuffer());
      if (!v.length) throw new Error("Faylda varaq topilmadi.");
      const sonlar = v.map(x => importTahlil(x.qatorlar).length);
      UI.impVaraqlar = v; UI.impVaraq = sonlar.indexOf(Math.max(...sonlar));   // eng ko‘p o‘quvchi bor varaq
    } else {
      UI.impVaraqlar = [{ nom: f.name, qatorlar: csvQatorlar(await f.text()) }]; UI.impVaraq = 0;
    }
    importOyna();
  } catch (e) { toast(e.message || "Fayl o‘qilmadi", "warn"); }
}

function importOyna() {
  const v = UI.impVaraqlar || [], m = UI.importMaqsad || {}, l0 = importTahlil((v[UI.impVaraq] || {}).qatorlar);
  // Fayl ichidagi takrorlar bitta
  const kor = new Set(), l = l0.filter(x => { const k = x.ism.toLowerCase() + "|" + x.tel.replace(/\D/g, "").slice(-9); if (kor.has(k)) return false; kor.add(k); return true; });
  const kurs = m.kursId && byId("kurslar").get(m.kursId);
  const kursG = kurs ? GR().filter(g => g.kursId === kurs.id && g.holat !== "yopilgan").sort(ismBoyicha) : [];
  if (kurs && UI.impGuruh === undefined) UI.impGuruh = kursG.length ? kursG[0].id : "";
  const gid = m.guruhId || (kurs ? UI.impGuruh : "");
  // Har qator holati
  l.forEach(x => { x.bor = importMos(x); x.holat = !x.bor ? "yangi" : gid && !azoMi(x.bor, gid) ? "qoshiladi" : "bor"; });
  UI.importlar = l;
  const yangi = l.filter(x => x.holat === "yangi").length, qoshiladi = l.filter(x => x.holat === "qoshiladi").length, bor = l.filter(x => x.holat === "bor").length;
  const telsiz = l.filter(x => x.holat === "yangi" && !x.tel).length;
  const yoq = gid ? [] : [...new Set(l.filter(x => x.holat === "yangi" && !x.guruhId && x.guruhNomi).map(x => x.guruhNomi.trim()))];
  const maqsadNom = m.guruhId ? `«${esc(guruh(m.guruhId).nomi)}» ${T.guruh}iga` : kurs ? `«${esc(kurs.nomi)}» kursiga` : "";
  const HOL = { yangi: ["Yangi", "ok"], qoshiladi: [`${katta(T.guruh)}ga qo‘shiladi`, "primary"], bor: ["Bazada bor", ""] };
  const html = `<div id="imp-oyna"><h2 class="sheet-h">Excel’dan ${T.oquvchi} qo‘shish</h2>
    ${maqsadNom ? `<p class="sheet-p" style="margin-top:-6px">${maqsadNom} yuklanadi</p>` : ""}
    ${v.length > 1 ? `<label class="maydon"><span>Varaq</span><select id="imp-varaq">${v.map((x, i) => `<option value="${i}" ${i === UI.impVaraq ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>` : ""}
    ${kurs ? `<label class="maydon"><span>${katta(T.guruh)}</span><select id="imp-kurs-guruh">${kursG.map(g => `<option value="${g.id}" ${g.id === UI.impGuruh ? "selected" : ""}>${esc(g.nomi)}</option>`).join("")}<option value="" ${!UI.impGuruh ? "selected" : ""}>+ Yangi ${T.guruh} ochish</option></select></label>
      ${!UI.impGuruh ? `<div class="ikki"><label class="maydon"><span>Yangi ${T.guruh} nomi</span><input id="imp-yangi-nom" value="${esc(kurs.nomi + (kursG.length ? " " + (kursG.length + 1) : ""))}" autocomplete="off"></label>
        <label class="maydon"><span>Oylik narx, ${SOZLAMALAR.valyuta}</span><input id="imp-yangi-narx" inputmode="numeric" data-pul value="${kurs.narx ? pul(kurs.narx, " ") : ""}" placeholder="400 000" autocomplete="off"></label></div>` : ""}` : ""}
    ${l.length ? `<p class="sheet-p">${l.length} ta ${T.oquvchi} topildi: <b>${yangi}</b> ta yangi${qoshiladi ? `, <b>${qoshiladi}</b> tasi bazada bor — ${T.guruh}ga qo‘shiladi` : ""}${bor ? `, ${bor} tasi ${gid ? `allaqachon shu ${T.guruh}da` : "bazada bor"} (o‘tkazib yuboriladi)` : ""}.</p>
      ${telsiz ? `<div class="info-quti"><span class="matn">${telsiz} tasida telefon raqami yo‘q — baribir qo‘shiladi. Raqamni keyin ${T.oquvchi} sahifasida kiritasiz.</span></div>` : ""}
      <div class="imp-jadval"><table class="mini-jadval"><thead><tr><th>Ism familiya</th><th>Telefon</th><th></th></tr></thead><tbody>${l.slice(0, 50).map(x => `<tr><td>${esc(x.ism)}</td><td>${x.tel ? esc(x.tel) : `<span class="muted">—</span>`}</td><td><span class="pill ${HOL[x.holat][1]}">${HOL[x.holat][0]}</span></td></tr>`).join("")}</tbody></table></div>
      ${l.length > 50 ? `<p class="muted sm">…va yana ${l.length - 50} ta</p>` : ""}
      ${yoq.length ? `<div class="info-quti"><label class="toggle"><input type="checkbox" id="imp-guruh" checked> Topilmagan ${yoq.length} ta ${T.guruh}ni ochish</label>
        <div class="kunlar">${yoq.map(n => `<span class="pill primary">${esc(n)}</span>`).join("")}</div>
        <label class="maydon"><span>Bu ${T.guruhlar} narxi (oylik), ${SOZLAMALAR.valyuta}</span><input id="imp-narx" inputmode="numeric" data-pul placeholder="400 000" autocomplete="off"></label></div>` : ""}
      <p class="xato" id="imp-xato" hidden></p>`
    : `<p class="sheet-p">Bu varaqda ${T.oquvchi} topilmadi. Birinchi qatorda ustun nomlari bo‘lsin: <b>Familiya</b>, <b>Ism</b> (yoki <b>F.I.O</b>), <b>Telefon</b>. Faqat ism ustuni bo‘lsa ham yetadi.</p>`}
    <div class="sheet-actions"><button class="btn btn-ghost" data-act="modal-yop">Bekor qilish</button>${yangi + qoshiladi ? `<button class="btn btn-primary" data-act="import-tasdiq">${yangi + qoshiladi} tasini qo‘shish</button>` : ""}</div></div>`;
  const ochiq = Modal.ochiq && Modal.ochiq.querySelector("#imp-oyna");
  if (ochiq) ochiq.parentNode.innerHTML = html; else Modal.och(html, { keng: true });
}

Object.assign(AMALLAR, {
  "import": () => { UI.importMaqsad = UI.bolim === "oquvchilar" && UI.qb && UI.qb.guruh ? { guruhId: UI.qb.guruh } : {}; UI.impGuruh = undefined; $("#fayl-import").click(); },
  "import-kurs": el => { UI.importMaqsad = { kursId: el.dataset.id }; UI.impGuruh = undefined; $("#fayl-import").click(); },
  "import-guruh": el => { UI.importMaqsad = { guruhId: el.dataset.id }; UI.impGuruh = undefined; $("#fayl-import").click(); },
  "import-tasdiq": () => {
    const l = (UI.importlar || []).filter(x => x.holat !== "bor"), m = UI.importMaqsad || {}, och = $("#imp-guruh") && $("#imp-guruh").checked;
    const kurs = m.kursId && byId("kurslar").get(m.kursId);
    let gid = m.guruhId || (kurs ? UI.impGuruh : "");
    const lx = limitXato(l.filter(x => gid || kurs || x.guruhId || (och && x.guruhNomi)).length);
    if (lx) return xatoKorsat("#imp-xato", lx);
    const yangiGuruh = (nom, narx, kursId) => Ombor.yoz("guruhlar", { id: yangiId(), nomi: nom, fan: kurs ? kurs.nomi : "", oqituvchiId: "", xonaId: "", ...nomdanJadval(nom), narxTuri: "oylik", narx,
      holat: "faol", ochilgan: bugun(), kursId: kursId || "", mavsumId: "", filialId: joriyFilial(), sigim: "", tugashSana: "" }).id;
    if (kurs && !gid) {
      const nom = impIsm(($("#imp-yangi-nom") || {}).value), narx = raqam(($("#imp-yangi-narx") || {}).value);
      if (!nom) return xatoKorsat("#imp-xato", `Yangi ${T.guruh} nomini yozing.`);
      if (!narx) return xatoKorsat("#imp-xato", `Yangi ${T.guruh} uchun oylik narxni kiriting.`);
      gid = yangiGuruh(nom, narx, kurs.id);
    }
    if (!gid && och) {
      const narx = raqam($("#imp-narx").value);
      if (!narx) return xatoKorsat("#imp-xato", `Yangi ${T.guruhlar} uchun oylik narxni kiriting.`);
      const yg = new Map();
      l.filter(x => !x.guruhId && x.guruhNomi).forEach(x => { const nom = x.guruhNomi.trim(); if (!yg.has(nom)) yg.set(nom, yangiGuruh(nom, narx, "")); x.guruhId = yg.get(nom); });
    }
    const g = gid && guruh(gid), importId = "imp" + Date.now();
    let yangi = 0, qoshildi = 0;
    l.forEach(x => {
      const tg = gid || x.guruhId, azo = tg ? { guruhId: tg, qoshilgan: x.sana, chiqqan: "", chegirma: 0, chegirmaId: "", importId } : null;
      if (x.bor) {
        const o = { ...x.bor, azolik: [...(x.bor.azolik || []), ...(azo ? [azo] : [])] };
        if (!o.tel && x.tel) o.tel = x.tel;
        if (!o.otaTel && x.otaTel) o.otaTel = x.otaTel;
        Ombor.yoz("oquvchilar", o); qoshildi++;
      } else {
        Ombor.yoz("oquvchilar", { id: yangiId(), ism: x.ism, tel: x.tel, otaTel: x.otaTel, tugilgan: x.tugilgan || "", manba: "", izoh: "Excel’dan import", yaratildi: Date.now(),
          filialId: (g && g.filialId) || joriyFilial(), azolik: azo ? [azo] : [] });
        yangi++;
      }
    });
    UI.importlar = null; UI.impVaraqlar = null; Modal.yop(); render();
    toast(`${yangi} ta yangi ${T.oquvchi} qo‘shildi${qoshildi ? `, ${qoshildi} tasi ${T.guruh}ga biriktirildi` : ""}${g ? ` — «${g.nomi}»` : ""}`);
  },
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "imp-varaq") { UI.impVaraq = +t.value; importOyna(); }
  else if (t.id === "imp-kurs-guruh") { UI.impGuruh = t.value; importOyna(); }
});
