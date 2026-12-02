
/* =====================================================================
   20. CHEKLAR
   Har to‘lov, pul qaytarish, xarajat va ustoz oyligi uchun avtomatik chek.
   Chek alohida yozuv (DB.cheklar): to‘lov o‘chirilsa ham chek o‘chmaydi —
   «Bekor qilingan» deb belgilanadi. Raqam o‘zgarmaydi.
   Bo‘lim: kunlik papkalar (1.12.2026, 2.12.2026 …), hafta / oy / yil;
   kunlik va oylik Excel.
   ===================================================================== */
const CHEK_TUR = { tolov: "To‘lov", qaytarish: "Pul qaytarish", xarajat: "Xarajat", oylik: "Ustoz oyligi" };
const CH = () => DB.cheklar || [];
const chekMos = manbaId => CH().find(c => c.manbaId === manbaId);

// Yangi chek raqami: YYMMDD-NNN (kun ichida tartib)
function chekRaqam(sana) {
  const k = sana.slice(2).replace(/-/g, ""), n = CH().filter(c => (c.raqam || "").startsWith(k + "-")).length + 1;
  return `${k}-${String(n).padStart(3, "0")}`;
}
function chekYasa(tur, m) {
  if (chekMos(m.id)) return chekMos(m.id);
  const sana = m.sana || bugun(), x = xodim(m.xodimId);
  const c = { id: "ch-" + m.id, manbaId: m.id, raqam: chekRaqam(sana), tur, sana, vaqt: m.yaratildi || Date.now(), summa: +m.summa || 0, usul: m.usul || "",
    xodimId: m.xodimId || "", xodimIsm: x ? x.ism : "", filialId: m.filialId || "", bekor: null };
  if (tur === "tolov" || tur === "qaytarish") {
    const o = oquvchi(m.oquvchiId), g = m.guruhId && guruh(m.guruhId);
    Object.assign(c, { oquvchiId: m.oquvchiId, kimga: o ? o.ism : "", guruh: g ? g.nomi : "", izoh: m.izoh || "", filialId: c.filialId || (o && o.filialId) || "" });
  } else {
    const t = m.oqituvchiId && oqituvchi(m.oqituvchiId);
    Object.assign(c, { oqituvchiId: m.oqituvchiId || "", kategoriya: m.kategoriya || "", kimga: t ? t.ism : "", izoh: m.izoh || "" });
  }
  return Ombor.yoz("cheklar", c);
}
const tolovTuri = t => (t.qaytarish ? "qaytarish" : "tolov");
const xarajatTuri = x => (x.kategoriya === "Oylik" ? "oylik" : "xarajat");

// Ombor orqali: yangi to‘lov/xarajat → chek; o‘chirilsa → chek «bekor»
(() => {
  const yoz = Ombor.yoz, ochir = Ombor.ochir;
  Ombor.yoz = function (kol, obj) {
    const yangi = (kol === "tolovlar" || kol === "xarajatlar") && obj && !(DB[kol] || []).some(x => x.id === obj.id);
    const r = yoz.call(this, kol, obj);
    if (yangi && !Sinx.jim) { try { chekYasa(kol === "tolovlar" ? tolovTuri(r) : xarajatTuri(r), r); } catch (e) { console.error(e); } }
    return r;
  };
  Ombor.ochir = function (kol, id) {
    if ((kol === "tolovlar" || kol === "xarajatlar") && !Sinx.jim) {
      const c = chekMos(id), x = men();
      if (c && !c.bekor) Ombor.yoz("cheklar", { ...c, bekor: { sana: bugun(), vaqt: Date.now(), xodimIsm: x ? x.ism : "" } });
    }
    if (kol === "cheklar") return;   // cheklar hech qachon o‘chirilmaydi
    return ochir.call(this, kol, id);
  };
})();
// Bir marta: avvalgi to‘lov va xarajatlar uchun cheklar (id manbadan — qurilmalar orasida takrorlanmaydi)
function cheklarMigratsiya() {
  if (DB.meta.demo || DB.meta.cheklarV1 || !men()) return;
  const eski = [...DB.tolovlar.map(t => ["t", t]), ...DB.xarajatlar.map(x => ["x", x])].filter(([, m]) => !chekMos(m.id))
    .sort((a, b) => (a[1].sana || "").localeCompare(b[1].sana || "") || (a[1].yaratildi || 0) - (b[1].yaratildi || 0));
  eski.forEach(([k, m]) => chekYasa(k === "t" ? tolovTuri(m) : xarajatTuri(m), m));
  DB.meta.cheklarV1 = true; Ombor.saqla();
}

/* ---------- .xlsx yozish (kutubxonasiz, ZIP «store») ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipYasa(fayllar) {
  const te = new TextEncoder(), qism = [], markaz = []; let off = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  fayllar.forEach(([nom, matn]) => {
    const n = te.encode(nom), d = te.encode(matn), c = crc32(d);
    const bosh = [0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
    qism.push(new Uint8Array(bosh), n, d);
    markaz.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
    off += bosh.length + n.length + d.length;
  });
  const mHajm = markaz.reduce((s, x) => s + x.length, 0);
  const oxiri = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(fayllar.length), ...u16(fayllar.length), ...u32(mHajm), ...u32(off), 0, 0]);
  return new Blob([...qism, ...markaz, oxiri], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const xmlE = s => String(s).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
// varaqlar: [{ nom, qatorlar: [[...]], kenglik: [..] }]. Birinchi qator — sarlavha (qalin)
function xlsxYasa(varaqlar) {
  const ust = j => { let s = ""; j++; while (j > 0) { const m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; };
  const sheet = v => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
${v.kenglik ? `<cols>${v.kenglik.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${v.qatorlar.map((q, i) => `<row r="${i + 1}">${q.map((x, j) => {
      const r = ust(j) + (i + 1), s = i === 0 || (v.qalin || []).includes(i) ? ' s="1"' : "";
      return typeof x === "number" && isFinite(x) ? `<c r="${r}"${s}><v>${x}</v></c>` : x === "" || x == null ? "" : `<c r="${r}" t="inlineStr"${s}><is><t xml:space="preserve">${xmlE(x)}</t></is></c>`;
    }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const nomlar = varaqlar.map((v, i) => xmlE(String(v.nom).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Varaq" + (i + 1)));
  return zipYasa([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${varaqlar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomlar.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${varaqlar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${varaqlar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ...varaqlar.map((v, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(v)]),
  ]);
}
async function xlsxBer(nom, varaqlar) {
  const blob = xlsxYasa(varaqlar);
  if (typeof YUKLASH !== "undefined" && YUKLASH) {
    try { await YUKLASH.save({ filename: nom, data: new Uint8Array(await blob.arrayBuffer()) }); toast("Fayl saqlandi"); return; } catch (e) { if (e && e.code === "declined") return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast("Excel fayl yuklab olindi");
}

/* ---------- Cheklar bo‘limi ---------- */
const sanaNuqta = s => `${+s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;   // 1.12.2026
const haftaBoshi = s => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return sanaStr(d); };
function chekDavr() {
  const u = UI.chek = UI.chek || { tur: "tolov", davr: "oy", sana: bugun(), kun: "" };
  const s = u.sana;
  if (u.davr === "kun") return { dan: s, gacha: s, nom: sanaNuqta(s) };
  if (u.davr === "hafta") { const d = haftaBoshi(s), g = sanaQosh(d, 6); return { dan: d, gacha: g, nom: `${sanaNuqta(d)} – ${sanaNuqta(g)}` }; }
  if (u.davr === "yil") return { dan: s.slice(0, 4) + "-01-01", gacha: s.slice(0, 4) + "-12-31", nom: s.slice(0, 4) + " yil" };
  return { dan: s.slice(0, 7) + "-01", gacha: s.slice(0, 7) + "-31", nom: oyNomi(s.slice(0, 7)) };
}
const chekTurlari = t => (t === "tolov" ? ["tolov", "qaytarish"] : ["xarajat", "oylik"]);
function chekRoyxat(dan, gacha, tur) {
  const fl = UI.filial, tl = chekTurlari(tur);
  return CH().filter(c => tl.includes(c.tur) && c.sana >= dan && c.sana <= gacha && (!fl || !c.filialId || c.filialId === fl)).sort((a, b) => a.sana.localeCompare(b.sana) || a.vaqt - b.vaqt);
}
const chekJami = l => sum(l.filter(c => !c.bekor), c => (c.tur === "qaytarish" ? -c.summa : c.summa));

function renderCheklar() {
  cheklarMigratsiya();
  const u = UI.chek = UI.chek || { tur: "tolov", davr: "oy", sana: bugun(), kun: "" };
  const d = chekDavr(), l = chekRoyxat(d.dan, d.gacha, u.tur);
  const papkalar = {};
  l.forEach(c => { const k = u.davr === "yil" ? c.sana.slice(0, 7) : c.sana; (papkalar[k] = papkalar[k] || []).push(c); });
  const bosh = `<div class="qator-orasi">
      <div class="chiplar">${[["tolov", "To‘lov cheklari"], ["xarajat", "Xarajat cheklari"]].map(([k, n]) => `<button class="chip" data-act="chek-tur" data-v="${k}" aria-pressed="${u.tur === k}">${n}</button>`).join("")}</div>
      ${segTugmalar("chek-davr", [["kun", "Kun"], ["hafta", "Hafta"], ["oy", "Oy"], ["yil", "Yil"]], u.davr)}
    </div>
    <div class="qator-orasi chek-nav"><div class="amal-qator" style="align-items:center;margin:0">
        <button class="icon-btn tekis" data-act="chek-sur" data-n="-1" aria-label="Oldingi">${icon("chevL", 18)}</button><b class="chek-davr-nom">${esc(d.nom)}</b>
        <button class="icon-btn tekis" data-act="chek-sur" data-n="1" aria-label="Keyingi">${icon("chevR", 18)}</button>
        ${u.sana.slice(0, 7) !== bugun().slice(0, 7) || u.davr === "kun" && u.sana !== bugun() ? `<button class="btn btn-ghost btn-sm" data-act="chek-bugun">Bugun</button>` : ""}</div>
      <div class="amal-qator" style="margin:0">
        <button class="btn btn-ghost btn-sm" data-act="chek-excel" data-v="davr">${icon("download", 16)} Excel (${u.davr === "kun" ? "kun" : u.davr === "hafta" ? "hafta" : u.davr === "yil" ? "yil" : "oy"})</button></div></div>`;
  const tile2 = `<div class="tilelar">${tile(u.tur === "tolov" ? "Tushum" : "Chiqim", pulV(chekJami(l)), `${l.filter(c => !c.bekor).length} ta chek`, u.tur === "tolov" ? "wallet" : "cash")}
    ${tile("Bekor qilingan", l.filter(c => c.bekor).length, "o‘chirilgan to‘lovlar cheki saqlanadi", "alert")}</div>`;
  if (!l.length) return bosh + boshHolat({ ic: "receipt", sarlavha: `${d.nom}: chek yo‘q`, matn: u.tur === "tolov" ? "To‘lov qabul qilinganda chek shu yerga o‘zi tushadi." : "Xarajat yoki ustoz oyligi kiritilganda chek shu yerga o‘zi tushadi." });
  // Kun ko‘rinishi — ro‘yxat; boshqalari — papkalar
  if (u.davr === "kun") return bosh + tile2 + chekJadval(l);
  const ochiq = u.kun && papkalar[u.kun] ? u.kun : "";
  return bosh + tile2 + `<section class="card"><div class="papkalar">${Object.keys(papkalar).sort().reverse().map(k => {
      const p = papkalar[k], nom = u.davr === "yil" ? oyNomi(k) : sanaNuqta(k);
      return `<div class="papka ${ochiq === k ? "ochiq" : ""}"><button class="papka-bosh" data-act="chek-papka" data-v="${k}" aria-expanded="${ochiq === k}">
          <span class="papka-ic">${icon("file", 20)}</span><span class="q-mat"><b>${esc(nom)}</b><span class="muted sm">${p.length} ta chek${p.some(c => c.bekor) ? ` · ${p.filter(c => c.bekor).length} ta bekor` : ""}</span></span>
          <b>${pulS(chekJami(p))}</b>${icon(ochiq === k ? "chevL" : "chevR", 18)}</button>
        ${ochiq === k ? `<div class="papka-ich">${chekJadval(p)}<div class="amal-qator"><button class="btn btn-ghost btn-sm" data-act="chek-excel" data-v="${k}">${icon("download", 16)} ${esc(nom)} — Excel</button></div></div>` : ""}</div>`;
    }).join("")}</div></section>`;
}
function chekJadval(l) {
  return `<div class="royxat chek-royxat">${l.map(c => `<div class="qator ${c.bekor ? "chek-bekor" : ""}"><button class="qator-btn" data-act="chek-kor" data-id="${c.id}">
      <span class="avatar">${icon(c.tur === "tolov" ? "wallet" : c.tur === "qaytarish" ? "refresh" : c.tur === "oylik" ? "teacher" : "cash", 18)}</span>
      <span class="q-mat"><span class="q-nom">${esc(c.kimga || c.kategoriya || CHEK_TUR[c.tur])}</span>
        <span class="q-sub">№ ${esc(c.raqam)} · ${chekSoat(c)} · ${esc(c.usul || "")}${c.xodimIsm ? ` · ${esc(c.xodimIsm)}` : ""}${c.bekor ? ` · <b class="qizil">Bekor qilingan</b>` : ""}${c.tarix && c.tarix.length ? ` · <b>O‘zgartirilgan</b>` : ""}</span></span>
      <b class="${c.tur === "qaytarish" ? "qizil" : ""}">${c.tur === "qaytarish" ? "−" : ""}${pulS(c.summa)}</b></button></div>`).join("")}</div>`;
}
const chekSoat = c => { const d = new Date(c.vaqt || 0); return c.vaqt ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : sanaNuqta(c.sana); };

function chekKorish(id) {
  const c = CH().find(x => x.id === id); if (!c) return;
  const tolov = c.tur === "tolov" || c.tur === "qaytarish";
  const matn = [`${markazNomi()} — ${CHEK_TUR[c.tur]} cheki № ${c.raqam}`, `${tolov ? katta(T.oquvchi) : "Kimga"}: ${c.kimga || c.kategoriya || "—"}`, c.guruh ? `${katta(T.guruh)}: ${c.guruh}` : "",
    `Summa: ${pul(c.summa, " ")} ${SOZLAMALAR.valyuta}`, `Sana: ${sanaNuqta(c.sana)} ${chekSoat(c)}`, c.usul ? `Usul: ${c.usul}` : "", c.xodimIsm ? `${tolov ? "Qabul qildi" : "Kiritdi"}: ${c.xodimIsm}` : "", c.bekor ? `BEKOR QILINGAN: ${sanaNuqta(c.bekor.sana)}` : ""].filter(Boolean).join("\n");
  Modal.och(`<h2 class="sheet-h">${CHEK_TUR[c.tur]} cheki</h2>
    <div class="chek ${c.bekor ? "chek-bekor" : ""}">
      <div class="ch-sar">${esc(markazNomi())}</div><div class="muted sm" style="text-align:center">${esc(markazTel())}</div>
      <div class="ch-jami">${c.tur === "qaytarish" ? "Qaytarildi: " : ""}${pulS(c.summa)}</div>
      ${c.bekor ? `<div class="ch-bekor">BEKOR QILINGAN · ${sanaNuqta(c.bekor.sana)}${c.bekor.xodimIsm ? ` · ${esc(c.bekor.xodimIsm)}` : ""}</div>` : ""}
      <div class="ch-q"><span>Chek №</span><b>${esc(c.raqam)}</b></div>
      <div class="ch-q"><span>${tolov ? katta(T.oquvchi) : c.tur === "oylik" ? katta(T.oqituvchi) : "Turi"}</span><b>${esc(c.kimga || c.kategoriya || "—")}</b></div>
      ${c.guruh ? `<div class="ch-q"><span>${katta(T.guruh)}</span><b>${esc(c.guruh)}</b></div>` : ""}
      ${!tolov && c.kategoriya && c.kimga ? `<div class="ch-q"><span>Turi</span><b>${esc(c.kategoriya)}</b></div>` : ""}
      <div class="ch-q"><span>Sana</span><b>${sanaNuqta(c.sana)} ${chekSoat(c)}</b></div>
      ${c.usul ? `<div class="ch-q"><span>Usul</span><b>${esc(c.usul)}</b></div>` : ""}
      ${c.xodimIsm ? `<div class="ch-q"><span>${tolov ? "Qabul qildi" : "Kiritdi"}</span><b>${esc(c.xodimIsm)}</b></div>` : ""}
      ${c.izoh ? `<div class="ch-q"><span>Izoh</span><b>${esc(c.izoh)}</b></div>` : ""}
    </div>
    ${c.tarix && c.tarix.length ? tolovTarixBlok({ id: c.manbaId }) : ""}
    <textarea id="chek-matn2" rows="4" class="vh" readonly>${esc(matn)}</textarea>
    <div class="sheet-actions"><button class="btn btn-ghost" data-act="chek-chop">${icon("printer", 18)} Chop etish</button><button class="btn btn-ghost" data-act="nusxa" data-target="chek-matn2">${icon("copy", 18)} Nusxalash</button>
      <a class="btn btn-soft" href="${esc(tgHavola(matn))}" target="_blank" rel="noopener">${icon("send", 18)} Telegram</a>
      <button class="btn btn-primary" data-act="modal-yop">Yopish</button></div>`);
}

/* ---------- To‘lovni tahrirlash (faqat direktor) ----------
   Saqlangan to‘lov muzlatiladi. Direktor o‘zgartirsa, chek raqami o‘zgarmaydi,
   avvalgi qiymatlar chekning «tarix» ida qoladi. */
function tolovTarixBlok(t) {
  const c = chekMos(t.id), tr = (c && c.tarix) || [];
  if (!tr.length) return "";
  return `<div class="chek-tarix"><b>${icon("edit", 14)} Direktor o‘zgartirgan</b>${tr.map(x => `<div class="muted sm">${(d => `${d.getDate()}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`)(new Date(x.vaqt))} ${chekSoat({ vaqt: x.vaqt })} · ${esc(x.xodimIsm || "Direktor")}: avval ${pulS(x.summa)}${x.usul ? `, ${esc(x.usul)}` : ""}${x.tolovSana ? `, ${sanaNuqta(x.tolovSana)}` : ""}</div>`).join("")}</div>`;
}
function tolovTahrirForma(tid) {
  const t = TL().find(x => x.id === tid); if (!t) return;
  const o = oquvchi(t.oquvchiId);
  Modal.och(`<form id="t-tahrir-forma" class="forma" data-id="${esc(t.id)}">
    <h2 class="sheet-h">To‘lovni tahrirlash</h2>
    <p class="muted sm" style="margin:-6px 0 0">${esc(o ? o.ism : "")} · chek № ${esc((chekMos(t.id) || {}).raqam || "—")}. Chek raqami o‘zgarmaydi, avvalgi summa chekda yozilib qoladi.</p>
    <div class="ikki"><label class="maydon"><span>Summa, ${SOZLAMALAR.valyuta} *</span><input id="tt-summa" inputmode="numeric" data-pul value="${pul(t.summa, " ")}" autocomplete="off"></label>
      <label class="maydon"><span>Sana</span><input id="tt-sana" type="date" value="${esc(t.sana)}"></label></div>
    <div class="ikki"><label class="maydon"><span>Usul</span><select id="tt-usul">${SOZLAMALAR.tolovUsullari.map(u => `<option ${u === t.usul ? "selected" : ""}>${esc(u)}</option>`).join("")}</select></label>
      <label class="maydon"><span>Izoh</span><input id="tt-izoh" value="${esc(t.izoh || "")}" autocomplete="off"></label></div>
    <p class="xato" id="tt-xato" hidden></p>
    <div class="sheet-actions"><button type="button" class="btn btn-ghost" data-act="chek" data-id="${esc(t.id)}">Bekor qilish</button><button class="btn btn-primary">Saqlash</button></div></form>`);
}
FORMALAR["t-tahrir-forma"] = f => {
  if (!direktorMi()) { Modal.yop(); return toast("Saqlangan to‘lovni faqat direktor o‘zgartira oladi.", "warn"); }
  const t = TL().find(x => x.id === f.dataset.id); if (!t) return Modal.yop();
  const summa = raqam($("#tt-summa").value), sana = $("#tt-sana").value || t.sana, usul = $("#tt-usul").value, izoh = $("#tt-izoh").value.trim();
  if (!summa) return xatoKorsat("#tt-xato", "Summani kiriting.");
  if (summa === +t.summa && sana === t.sana && usul === t.usul && izoh === (t.izoh || "")) { chekOch(t.id); return; }
  const c = chekMos(t.id), x = men();
  Ombor.yoz("tolovlar", { ...t, summa, sana, usul, izoh, tahrirlandi: Date.now() });
  if (c) Ombor.yoz("cheklar", { ...c, summa, usul, izoh, tarix: [...(c.tarix || []), { vaqt: Date.now(), xodimIsm: x ? x.ism : "", summa: c.summa, usul: c.usul, tolovSana: t.sana }] });
  render(); chekOch(t.id); toast("To‘lov o‘zgartirildi");
};

/* ---------- O‘quvchining cheklari (ro‘yxatdagi 🧾 belgisi) ---------- */
function oquvchiCheklari(oid) {
  const o = oquvchi(oid), l = TL().filter(t => t.oquvchiId === oid).sort((a, b) => (b.sana || "").localeCompare(a.sana || "") || (b.yaratildi || 0) - (a.yaratildi || 0));
  if (!o || !l.length) return toast("Bu o‘quvchida hali to‘lov yo‘q");
  if (l.length === 1) return chekOch(l[0].id);
  Modal.och(`<h2 class="sheet-h">${esc(o.ism)} — cheklar</h2>
    <div class="royxat">${l.map(t => { const c = chekMos(t.id); return `<div class="qator"><button class="qator-btn" data-act="chek" data-id="${t.id}"><span class="avatar">${icon("receipt", 18)}</span>
      <span class="q-mat"><span class="q-nom">${sanaMatn(t.sana)}${t.guruhId && guruh(t.guruhId) ? ` · ${esc(guruh(t.guruhId).nomi)}` : ""}</span><span class="q-sub">${c ? `№ ${esc(c.raqam)} · ` : ""}${esc(t.usul || "")}</span></span>
      <b class="${t.qaytarish ? "qizil" : ""}">${t.qaytarish ? "−" : ""}${pulS(t.summa)}</b></button></div>`; }).join("")}</div>
    <div class="sheet-actions"><button class="btn btn-primary" data-act="modal-yop">Yopish</button></div>`);
}

/* ---------- Chekni chop etish (80 mm chek printer yoki oddiy printer) ---------- */
function chekChop() {
  const ch = document.querySelector(".sheet .chek"); if (!ch) return;
  let q = document.getElementById("chop-joy");
  if (!q) { q = document.createElement("div"); q.id = "chop-joy"; document.body.appendChild(q); }
  const tarix = document.querySelector(".sheet .chek-tarix");
  q.innerHTML = ch.outerHTML + (tarix ? tarix.outerHTML : "") + `<div class="chop-oxir">Rahmat!</div>`;
  document.body.classList.add("chop-rejim");
  const tozala = () => { document.body.classList.remove("chop-rejim"); q.innerHTML = ""; window.removeEventListener("afterprint", tozala); };
  window.addEventListener("afterprint", tozala);
  setTimeout(() => { window.print(); setTimeout(tozala, 1000); }, 50);
}

function chekExcel(dan, gacha, nom) {
  const qator = c => [c.raqam, sanaNuqta(c.sana), chekSoat(c), CHEK_TUR[c.tur], c.kimga || "", c.guruh || c.kategoriya || "", c.tur === "qaytarish" ? -c.summa : c.summa, c.usul || "", c.xodimIsm || "", c.izoh || "", c.bekor ? `Bekor: ${sanaNuqta(c.bekor.sana)}` : c.tarix && c.tarix.length ? `O‘zgartirilgan (avval ${pul(c.tarix[0].summa, " ")})` : ""];
  const sar = ["Chek №", "Sana", "Vaqt", "Turi", "Kimga / o‘quvchi", "Guruh / kategoriya", `Summa (${SOZLAMALAR.valyuta})`, "Usul", "Kim kiritdi", "Izoh", "Holat"];
  const kenglik = [14, 12, 8, 14, 26, 22, 16, 12, 18, 24, 18];
  const tl = chekRoyxat(dan, gacha, "tolov"), xl = chekRoyxat(dan, gacha, "xarajat");
  // Kunlar bo‘yicha jami
  const kunlar = [...new Set([...tl, ...xl].map(c => c.sana))].sort();
  const jami = [["Sana", "Tushum", "Chiqim", "Farq", "To‘lov cheklari", "Xarajat cheklari"],
    ...kunlar.map(k => { const a = tl.filter(c => c.sana === k), b = xl.filter(c => c.sana === k); return [sanaNuqta(k), chekJami(a), chekJami(b), chekJami(a) - chekJami(b), a.length, b.length]; }),
    ["JAMI", chekJami(tl), chekJami(xl), chekJami(tl) - chekJami(xl), tl.length, xl.length]];
  xlsxBer(`Cheklar ${nom} — ${markazNomi()}.xlsx`.replace(/[\\/:*?"<>|]/g, "-"), [
    { nom: "Jami", qatorlar: jami, kenglik: [14, 16, 16, 16, 16, 16], qalin: [jami.length - 1] },
    { nom: "To‘lov cheklari", qatorlar: [sar, ...tl.map(qator)], kenglik },
    { nom: "Xarajat cheklari", qatorlar: [sar, ...xl.map(qator)], kenglik },
  ]);
}

Object.assign(AMALLAR, {
  "oq-cheklar": el => oquvchiCheklari(el.dataset.id),
  "chek-chop": () => chekChop(),
  "t-tahrir": el => (direktorMi() ? tolovTahrirForma(el.dataset.id) : toast("Saqlangan to‘lovni faqat direktor o‘zgartira oladi.", "warn")),
  "bolim-ot": el => ot(el.dataset.v),
  "chek-tur": el => { UI.chek.tur = el.dataset.v; UI.chek.kun = ""; render(); },
  "chek-davr": el => { UI.chek.davr = el.dataset.v; UI.chek.kun = ""; render(); },
  "chek-papka": el => { UI.chek.kun = UI.chek.kun === el.dataset.v ? "" : el.dataset.v; render(); },
  "chek-bugun": () => { UI.chek.sana = bugun(); UI.chek.kun = ""; render(); },
  "chek-sur": el => {
    const u = UI.chek, n = +el.dataset.n;
    u.sana = u.davr === "kun" ? sanaQosh(u.sana, n) : u.davr === "hafta" ? sanaQosh(u.sana, 7 * n) : u.davr === "yil" ? `${+u.sana.slice(0, 4) + n}-01-01` : oyQosh(u.sana.slice(0, 7), n) + "-01";
    u.kun = ""; render();
  },
  "chek-kor": el => chekKorish(el.dataset.id),
  "chek-excel": el => {
    const v = el.dataset.v, d = chekDavr();
    if (v === "davr") return chekExcel(d.dan, d.gacha, d.nom);
    if (/^\d{4}-\d{2}$/.test(v)) return chekExcel(v + "-01", v + "-31", oyNomi(v));
    chekExcel(v, v, sanaNuqta(v));
  },
});
