
/* =====================================================================
   17. OMMAVIY AMALLAR (Qabulxona)
   O‘quvchilarni belgilab: boshqa guruhga ko‘chirish, guruhga qo‘shish,
   guruhdan chiqarish, o‘chirish. «Oxirgi yuklanganlar» — guruhga oxirgi
   Excel importida qo‘shilganlarni bir bosishda belgilaydi.
   ===================================================================== */
const qbTan = () => (UI.qb.tan = UI.qb.tan || {});
const ommaviyMumkin = () => !oqituvchiMi() && (ruxsat("importExcel") || ruxsat("oquvchiOchir"));
// Hozirgi ro‘yxatdagi belgilanganlar (filtrdan tashqaridagilar hisobga olinmaydi)
const qbTanlanganlar = () => { const t = qbTan(); return qabulRoyxati().filter(o => t[o.id]); };

// Guruhga oxirgi Excel importida qo‘shilganlar
function oxirgiYuklanganlar(gid) {
  if (!gid) return [];
  const azo = o => (o.azolik || []).find(a => a.guruhId === gid && !a.chiqqan);
  const l = OQ().filter(azo);
  const tegli = l.filter(o => azo(o).importId);
  if (tegli.length) { const max = tegli.map(o => azo(o).importId).sort().pop(); return tegli.filter(o => azo(o).importId === max); }
  // Eski importlar (teg yo‘q): «Excel’dan import» izohli, bir-biridan 2 daqiqadan uzoq bo‘lmagan eng oxirgi to‘da
  const imp = l.filter(o => o.izoh === "Excel’dan import" && o.yaratildi).sort((a, b) => b.yaratildi - a.yaratildi);
  const r = [];
  for (const o of imp) { if (r.length && r[r.length - 1].yaratildi - o.yaratildi > 120000) break; r.push(o); }
  return r;
}

function ommaviyPanel(l) {
  if (!ommaviyMumkin()) return "";
  const q = UI.qb, n = l.filter(o => qbTan()[o.id]).length, oxirgi = q.guruh ? oxirgiYuklanganlar(q.guruh) : [];
  const g = q.guruh && guruh(q.guruh);
  if (!n) return oxirgi.length ? `<div class="ommaviy-taklif"><span class="muted sm">«${esc(g.nomi)}»ga oxirgi Excel’dan ${oxirgi.length} ta ${T.oquvchi} qo‘shilgan.</span>
      <button class="btn btn-soft btn-sm" data-act="om-oxirgi">${icon("check", 16)} Ularni belgilash</button></div>` : "";
  return `<div class="ommaviy-panel" role="region" aria-label="Belgilanganlar bilan amallar">
    <b>${n} ta belgilandi</b>
    <div class="amal-qator" style="margin:0;gap:6px">
      <button class="btn btn-primary btn-sm" data-act="om-kochir">${icon("users", 16)} ${q.guruh ? "Boshqa guruhga ko‘chirish" : `${katta(T.guruh)}ga qo‘shish`}</button>
      ${q.guruh ? `<button class="btn btn-ghost btn-sm" data-act="om-chiqar">${katta(T.guruh)}dan chiqarish</button>` : ""}
      <button class="btn btn-ghost btn-sm btn-qizil-matn" data-act="om-ochir">${icon("trash", 16)} O‘chirish</button>
      <button class="btn btn-ghost btn-sm" data-act="om-bekor">Bekor qilish</button>
    </div></div>`;
}
const qbChk = o => ommaviyMumkin() ? `<label class="om-chk" title="Belgilash"><input type="checkbox" data-om="${o.id}" ${qbTan()[o.id] ? "checked" : ""} aria-label="${esc(o.ism)}ni belgilash"></label>` : "";
const qbChkHammasi = l => { if (!ommaviyMumkin()) return ""; const n = l.filter(o => qbTan()[o.id]).length;
  return `<label class="om-chk" title="Hammasini belgilash"><input type="checkbox" data-om-hammasi="1" ${n && n === l.length ? "checked" : ""} aria-label="Ro‘yxatdagi hammasini belgilash"></label>`; };
const qbYangila = () => { const r = $("#qb-royxat"); if (r) r.innerHTML = qabulJadval(); };

document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.om) { if (t.checked) qbTan()[t.dataset.om] = 1; else delete qbTan()[t.dataset.om]; qbYangila(); }
  else if (t.dataset && t.dataset.omHammasi) { const tan = qbTan(); qabulRoyxati().forEach(o => { if (t.checked) tan[o.id] = 1; else delete tan[o.id]; }); qbYangila(); }
});

Object.assign(AMALLAR, {
  "om-bekor": () => { UI.qb.tan = {}; qbYangila(); },
  "om-oxirgi": () => { const tan = (UI.qb.tan = {}); oxirgiYuklanganlar(UI.qb.guruh).forEach(o => { tan[o.id] = 1; }); qbYangila(); },
  "om-kochir": () => {
    const l = qbTanlanganlar(), dan = UI.qb.guruh;
    const gl = GR().filter(g => g.holat !== "yopilgan" && g.id !== dan).sort(ismBoyicha);
    if (!gl.length) return toast(`Boshqa ochiq ${T.guruh} yo‘q`, "warn");
    Modal.och(`<h2 class="sheet-h">${dan ? "Boshqa guruhga ko‘chirish" : `${katta(T.guruh)}ga qo‘shish`}</h2>
      <p class="sheet-p">${l.length} ta ${T.oquvchi}${dan ? ` «${esc(guruh(dan).nomi)}»dan` : ""} tanlangan ${T.guruh}ga ${dan ? "ko‘chiriladi" : "qo‘shiladi"}.${dan ? ` Qo‘shilgan sanasi o‘zgarmaydi — xato yuklanganlarni tuzatish uchun qulay.` : ""}</p>
      <label class="maydon"><span>Qaysi ${T.guruh}ga</span><select id="om-guruh">${gl.map(g => `<option value="${g.id}">${esc(g.nomi)}</option>`).join("")}</select></label>
      <div class="sheet-actions"><button class="btn btn-ghost" data-act="modal-yop">Bekor qilish</button><button class="btn btn-primary" data-act="om-kochir-ok">${dan ? "Ko‘chirish" : "Qo‘shish"}</button></div>`);
  },
  "om-kochir-ok": () => {
    const l = qbTanlanganlar(), dan = UI.qb.guruh, ga = $("#om-guruh").value, g = guruh(ga);
    let n = 0;
    l.forEach(o => {
      const y = toza(o), az = y.azolik || (y.azolik = []);
      const eski = dan ? az.findIndex(a => a.guruhId === dan && !a.chiqqan) : -1, bor = az.some(a => a.guruhId === ga && !a.chiqqan);
      if (eski >= 0) { if (bor) az.splice(eski, 1); else az[eski] = { ...az[eski], guruhId: ga }; }
      else if (!bor) az.push({ guruhId: ga, qoshilgan: bugun(), chiqqan: "", chegirma: 0, chegirmaId: "" });
      else return;
      Ombor.yoz("oquvchilar", y); n++;
    });
    UI.qb.tan = {}; Modal.yop(); render();
    toast(`${n} ta ${T.oquvchi} «${g.nomi}»ga ${dan ? "ko‘chirildi" : "qo‘shildi"}`);
  },
  "om-chiqar": async () => {
    const l = qbTanlanganlar(), dan = UI.qb.guruh, g = guruh(dan);
    if (!(await tasdiq(`${l.length} ta ${T.oquvchi} bugundan «${esc(g.nomi)}» ${T.guruh}idan chiqariladi. Bugundan keyin to‘lov hisoblanmaydi.`, { tugma: "Chiqarish", sarlavha: `${katta(T.guruh)}dan chiqarish` }))) return;
    l.forEach(o => { const y = toza(o); (y.azolik || []).forEach(a => { if (a.guruhId === dan && !a.chiqqan) a.chiqqan = bugun(); }); Ombor.yoz("oquvchilar", y); });
    UI.qb.tan = {}; render(); toast(`${l.length} ta ${T.oquvchi} ${T.guruh}dan chiqarildi`);
  },
  "om-ochir": async () => {
    const l = qbTanlanganlar(), ids = new Set(l.map(o => o.id));
    const tolovli = l.filter(o => DB.tolovlar.some(t => t.oquvchiId === o.id)).length;
    if (!(await tasdiq(`${l.length} ta ${T.oquvchi} butunlay o‘chiriladi.${tolovli ? ` <b>${tolovli} tasining to‘lovlari ham o‘chadi.</b>` : ""} Bu amalni qaytarib bo‘lmaydi.`, { tugma: `${l.length} tasini o‘chirish`, xavfli: true, sarlavha: `${katta(T.oquvchi)}larni o‘chirish` }))) return;
    DB.tolovlar.filter(t => ids.has(t.oquvchiId)).forEach(t => Ombor.ochir("tolovlar", t.id));
    Object.entries(DB.davomat).forEach(([k, v]) => { if (Object.keys(v).some(id => ids.has(id))) { const n = { ...v }; ids.forEach(id => delete n[id]); const bh = DB.baholar[k] ? { ...DB.baholar[k] } : undefined; if (bh) ids.forEach(id => delete bh[id]); Ombor.davomatYoz(k, n, bh); } });
    l.forEach(o => Ombor.ochir("oquvchilar", o.id));
    if (ids.has(UI.tf.oid)) UI.tf.oid = "";
    UI.qb.tan = {}; render(); toast(`${l.length} ta ${T.oquvchi} o‘chirildi`);
  },
});
