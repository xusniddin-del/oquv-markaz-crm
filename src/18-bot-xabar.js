
/* =====================================================================
   22. BOT XABARLARI (CRM tomoni)
   — Hodisalar: davomat saqlandi, to‘lov qabul qilindi, dars bekor qilindi →
     serverga (navbat orqali, internet bo‘lmasa kutadi) → ota-ona, ustoz, direktor.
   — Qarzdorlar ro‘yxati serverga (kunlik va oylik hisobot uchun).
   — Oylik kartalar: ota-onaga farzandining oyi (davomat kalendari, to‘lovlar,
     balans, baho), ustozga o‘z guruhlari — rasm qilib chiziladi va yuboriladi.
   ===================================================================== */
const botBor = () => Sinx.faol() && !!(DB.sozlamalar.bot && DB.sozlamalar.bot.username);
const BotQ = {
  kalit: () => SOZLAMALAR.omborKaliti + "-botq",
  ol() { try { return JSON.parse(Mahalliy.ol(this.kalit()) || "[]"); } catch (e) { return []; } },
  qosh(v) { if (!botBor()) return; const l = this.ol(); l.push({ ...v, qid: Date.now() + "" + Math.random().toString(36).slice(2, 6) }); Mahalliy.qoy(this.kalit(), JSON.stringify(l.slice(-300))); clearTimeout(this.t); this.t = setTimeout(() => this.yubor(), 1500); },
  ish: false,
  async yubor() {
    const l = this.ol(); if (!l.length || this.ish || !botBor()) return;
    this.ish = true;
    try {
      const qism = l.slice(0, 40), j = await botSorov("botVoqea", { voqealar: qism });
      if (j.ok) { const ids = new Set(qism.map(x => x.qid)); Mahalliy.qoy(this.kalit(), JSON.stringify(this.ol().filter(x => !ids.has(x.qid)))); }
    } catch (e) {}
    this.ish = false;
    if (this.ol().length) { clearTimeout(this.t); this.t = setTimeout(() => this.yubor(), 30000); }
  },
};
const balansMatn = o => { const h = hisobHolati(o); return h.qarz ? `qarz ${pul(h.qarz, " ")} ${SOZLAMALAR.valyuta}` : h.ortiqcha ? `oldindan ${pul(h.ortiqcha, " ")} ${SOZLAMALAR.valyuta}` : "qarz yo‘q"; };

// Hodisa ilgaklari (faqat shu qurilmada bajarilgan amal — sinxrondan kelgani emas)
(() => {
  const dav = Ombor.davomatYoz, bekor = Ombor.bekorYoz, yoz = Ombor.yoz;
  Ombor.davomatYoz = function (kalit, b, bh) {
    const eski = { ...(DB.davomat[kalit] || {}) }, eskiB = { ...(DB.baholar[kalit] || {}) };
    dav.call(this, kalit, b, bh);
    const yB = DB.baholar[kalit] || {};
    if (Sinx.jim || !botBor()) return;
    const [gid, sana] = [kalit.split("|")[0], kalit.slice(-10)], g = guruh(gid);
    if (!g || sana < sanaQosh(bugun(), -1)) return;   // faqat bugungi va kechagi davomat
    Object.keys(b || {}).filter(oid => b[oid] && (b[oid] !== eski[oid] || (yB[oid] && yB[oid] !== eskiB[oid]))).forEach(oid => {
      const o = oquvchi(oid); if (!o) return;
      BotQ.qosh({ tur: "davomat", oid, ism: o.ism, otaTel: o.otaTel || o.tel || "", guruh: g.nomi, vaqt: g.boshlanish || "", holat: b[oid], sana, ...(yB[oid] ? { baho: yB[oid] } : {}) });
    });
  };
  Ombor.bekorYoz = function (kalit, sabab) {
    const oldin = kalit in DB.bekorlar;
    bekor.call(this, kalit, sabab);
    if (Sinx.jim || !botBor() || sabab === null || oldin) return;
    const gid = kalit.split("|")[0], g = guruh(gid); if (!g) return;
    BotQ.qosh({ tur: "bekor", guruh: g.nomi, sana: kalit.slice(-10), vaqt: g.boshlanish || "", sabab: sabab || "", oqituvchiId: g.oqituvchiId || "", kim: (men() || {}).ism || "",
      oquvchilar: guruhOquvchilari(gid).map(o => ({ oid: o.id, ism: o.ism, otaTel: o.otaTel || o.tel || "" })) });
  };
  Ombor.yoz = function (kol, obj) {
    const yangi = kol === "tolovlar" && obj && !DB.tolovlar.some(x => x.id === obj.id);
    const r = yoz.call(this, kol, obj);
    if (yangi && !Sinx.jim && botBor()) {
      const o = oquvchi(r.oquvchiId), g = r.guruhId && guruh(r.guruhId), c = typeof chekMos === "function" ? chekMos(r.id) : null;
      if (o) BotQ.qosh({ tur: "tolov", oid: o.id, ism: o.ism, otaTel: o.otaTel || o.tel || "", summa: r.summa, qaytarish: !!r.qaytarish, usul: r.usul || "", sana: r.sana,
        raqam: c ? c.raqam : "", guruh: g ? g.nomi : "", oqituvchiId: g ? g.oqituvchiId || "" : "", balans: balansMatn(o) });
    }
    return r;
  };
})();

// Qarzdorlar ro‘yxati serverga (kunlik/oylik hisobotdagi «Qarzdorlar» uchun)
const BotSnap = { imzo: "", vaqt: 0 };
async function botSnapYubor() {
  if (!botBor() || !ruxsat("moliyaKorish")) return;
  const l = OQ().filter(oquvchiFaol).map(o => ({ o, h: hisobHolati(o) })).filter(x => x.h.qarz > 0)
    .map(x => ({ pid: x.o.id, ism: x.o.ism, tel: x.o.otaTel || x.o.tel || "", qarz: Math.round(x.h.qarz), davr: davrMatni(x.h) }));
  const imzo = bugun() + JSON.stringify(l);
  if (imzo === BotSnap.imzo && Date.now() - BotSnap.vaqt < 6 * 3600000) return;
  try { const j = await botSorov("botSnap", { qarzdorlar: l }); if (j.ok) { BotSnap.imzo = imzo; BotSnap.vaqt = Date.now(); } } catch (e) {}
}
setInterval(() => { if (Ilova.holat === "ichida") { BotQ.yubor(); botSnapYubor(); } }, 10 * 60000);
setTimeout(() => { if (Ilova.holat === "ichida") { BotQ.yubor(); botSnapYubor(); oylikAvto(); } }, 8000);

/* ---------- Oylik kartalar (rasm) ---------- */
if (typeof CanvasRenderingContext2D !== "undefined" && !CanvasRenderingContext2D.prototype.roundRect)
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
const kunlarOy = oy => { const n = new Date(+oy.slice(0, 4), +oy.slice(5, 7), 0).getDate(); return Array.from({ length: n }, (_, i) => `${oy}-${pad2(i + 1)}`); };
const KART_RANG = { keldi: "#16a34a", kechikdi: "#eab308", kelmadi: "#dc2626", sababli: "#94a3b8" };
function oquvchiOyi(o, oy) {
  const gids = (o.azolik || []).map(a => a.guruhId), kun = {}, son = { keldi: 0, kechikdi: 0, kelmadi: 0, sababli: 0 };
  Object.entries(DB.davomat).forEach(([k, v]) => { const s = k.slice(-10); if (s.startsWith(oy) && gids.includes(k.split("|")[0]) && v[o.id]) { kun[s] = v[o.id]; son[v[o.id]] = (son[v[o.id]] || 0) + 1; } });
  const jami = son.keldi + son.kechikdi + son.kelmadi + son.sababli, foiz = jami ? Math.round((son.keldi + son.kechikdi) * 100 / jami) : null;
  const tl = TL().filter(t => t.oquvchiId === o.id && (t.sana || "").startsWith(oy)).sort((a, b) => a.sana.localeCompare(b.sana));
  const baho = foiz === null ? { n: "Ma’lumot yo‘q", r: "#94a3b8" } : foiz >= 90 && son.kechikdi <= 2 ? { n: "A’lo", r: "#16a34a" } : foiz >= 75 ? { n: "Yaxshi", r: "#2563eb" } : foiz >= 55 ? { n: "O‘rtacha", r: "#eab308" } : { n: "E’tibor kerak", r: "#dc2626" };
  const izoh = foiz === null ? "Bu oyda davomat belgilanmagan." : son.kelmadi >= 3 ? `${son.kelmadi} marta sababsiz kelmadi — darslarni qoldirmaslikka e’tibor bering.`
    : son.kechikdi >= 3 ? `${son.kechikdi} marta kechikdi — vaqtida kelishga e’tibor bering.` : foiz >= 90 ? "Davomat a’lo darajada. Shunday davom eting!"
    : foiz >= 75 ? "Davomat yaxshi, yanada yaxshilash mumkin." : son.kelmadi ? `${son.kelmadi} marta darsga kelmadi — darslarni qoldirmaslikka e’tibor bering.` : "Davomatni yaxshilash kerak.";
  return { kun, son, foiz, tl, baho, izoh, guruhlar: oquvchiGuruhlari(o) };
}
function kartaBosh(cx, W, sarlavha, oy) {
  cx.fillStyle = "#1d4ed8"; cx.fillRect(0, 0, W, 190);
  cx.fillStyle = "#fff"; cx.font = "700 44px Inter, system-ui, sans-serif"; cx.fillText(markazNomi(), 60, 90);
  cx.font = "500 30px Inter, system-ui, sans-serif"; cx.globalAlpha = .85; cx.fillText(`${sarlavha} · ${oyNomi(oy)}`, 60, 140); cx.globalAlpha = 1;
}
const qisqaMatn = (cx, s, w) => { s = String(s); if (cx.measureText(s).width <= w) return s; while (s.length > 1 && cx.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; };
function oquvchiKarta(o, oy) {
  const d = oquvchiOyi(o, oy), W = 1080, kunlar = kunlarOy(oy), boshK = (new Date(kunlar[0] + "T12:00:00").getDay() + 6) % 7;
  const kw = 120, kh = 84, x0 = 60, y0 = 600, ly = y0 + Math.ceil((kunlar.length + boshK) / 7) * (kh + 9) + 20, ty = ly + 70;
  const qatorN = Math.max(1, Math.min(d.tl.length, 4)), boxH = 98 + qatorN * 40 + 70, H = ty + boxH + 90;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const cx = c.getContext("2d"); cx.fillStyle = "#f1f5fb"; cx.fillRect(0, 0, W, H); kartaBosh(cx, W, "Oylik hisobot", oy);
  cx.fillStyle = "#0f172a"; cx.font = "800 54px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, o.ism, W - 120), 60, 285);
  cx.fillStyle = "#475569"; cx.font = "500 28px Inter, system-ui, sans-serif";
  cx.fillText(qisqaMatn(cx, d.guruhlar.map(g => g.nomi + (oqituvchiNomi(g) ? " — " + oqituvchiNomi(g) : "")).join(" · ") || "—", W - 120), 60, 335);
  // Baho
  cx.fillStyle = "#fff"; cx.beginPath(); cx.roundRect(60, 375, W - 120, 150, 24); cx.fill();
  cx.fillStyle = d.baho.r; cx.font = "800 64px Inter, system-ui, sans-serif"; cx.fillText(d.foiz === null ? "—" : d.foiz + "%", 100, 470);
  cx.font = "700 34px Inter, system-ui, sans-serif"; cx.fillText(d.baho.n, 330, 445);
  cx.fillStyle = "#475569"; cx.font = "500 24px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, d.izoh, W - 420), 330, 490);
  // Kalendar
  cx.fillStyle = "#64748b"; cx.font = "600 22px Inter, system-ui, sans-serif";
  ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].forEach((k, i) => cx.fillText(k, x0 + i * (kw + 9) + 44, y0 - 16));
  kunlar.forEach((s, i) => {
    const p = i + boshK, x = x0 + (p % 7) * (kw + 9), y = y0 + Math.floor(p / 7) * (kh + 9), h = d.kun[s];
    cx.fillStyle = h ? KART_RANG[h] : "#fff"; cx.beginPath(); cx.roundRect(x, y, kw, kh, 14); cx.fill();
    cx.fillStyle = h ? "#fff" : "#94a3b8"; cx.font = `${h ? 800 : 500} 30px Inter, system-ui, sans-serif`; cx.fillText(String(i + 1), x + 16, y + 48);
  });
  cx.font = "600 24px Inter, system-ui, sans-serif";
  [["keldi", "Keldi"], ["kechikdi", "Kechikdi"], ["kelmadi", "Kelmadi"], ["sababli", "Sababli"]].forEach(([k, n], i) => {
    const x = 60 + i * 245; cx.fillStyle = KART_RANG[k]; cx.beginPath(); cx.roundRect(x, ly, 28, 28, 7); cx.fill();
    cx.fillStyle = "#0f172a"; cx.fillText(`${n}: ${d.son[k]}`, x + 40, ly + 23);
  });
  // To‘lovlar va balans
  cx.fillStyle = "#fff"; cx.beginPath(); cx.roundRect(60, ty, W - 120, boxH, 24); cx.fill();
  cx.fillStyle = "#0f172a"; cx.font = "700 30px Inter, system-ui, sans-serif"; cx.fillText("To‘lovlar", 100, ty + 52);
  cx.font = "500 26px Inter, system-ui, sans-serif";
  if (!d.tl.length) { cx.fillStyle = "#64748b"; cx.fillText("Bu oyda to‘lov qilinmagan", 100, ty + 98); }
  d.tl.slice(0, 4).forEach((t, i) => { cx.fillStyle = "#0f172a"; cx.fillText(`${sanaMatn(t.sana)}`, 100, ty + 98 + i * 40); cx.textAlign = "right"; cx.fillText(`${t.qaytarish ? "−" : ""}${pul(t.summa, " ")} ${SOZLAMALAR.valyuta}`, W - 100, ty + 98 + i * 40); cx.textAlign = "left"; });
  const h = hisobHolati(o); cx.font = "700 28px Inter, system-ui, sans-serif"; cx.fillStyle = h.qarz ? "#dc2626" : "#16a34a";
  cx.fillText(h.qarz ? `Qarz: ${pul(h.qarz, " ")} ${SOZLAMALAR.valyuta}` : "Qarz yo‘q ✓", 100, ty + 98 + qatorN * 40 + 30);
  cx.fillStyle = "#64748b"; cx.font = "500 22px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, `${markazNomi()}${markazTel() ? " · " + markazTel() : ""}`, W - 120), 60, H - 40);
  return { c, d };
}
function ustozKarta(t, oy) {
  const gs = GR().filter(g => g.oqituvchiId === t.id && g.holat !== "yopilgan"), W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const cx = c.getContext("2d"); cx.fillStyle = "#f1f5fb"; cx.fillRect(0, 0, W, H); kartaBosh(cx, W, "Ustoz hisoboti", oy);
  cx.fillStyle = "#0f172a"; cx.font = "800 54px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, t.ism, W - 120), 60, 285);
  const qatorlar = gs.map(g => {
    let dj = 0, dk = 0, dars = 0;
    Object.entries(DB.davomat).forEach(([k, v]) => { if (k.startsWith(g.id + "|") && k.slice(-10).startsWith(oy)) { dars++; Object.values(v).forEach(h => { dj++; if (h === "keldi" || h === "kechikdi") dk++; }); } });
    const tushum = sum(TL().filter(x => x.guruhId === g.id && (x.sana || "").startsWith(oy)), x => (x.qaytarish ? -x.summa : x.summa));
    return { g, n: guruhOquvchilari(g.id).length, dars, foiz: dj ? Math.round(dk * 100 / dj) : null, tushum };
  });
  const jamiOq = sum(qatorlar, x => x.n), jamiDars = sum(qatorlar, x => x.dars), jamiT = sum(qatorlar, x => x.tushum);
  const tile = (x, y, n, q) => { cx.fillStyle = "#fff"; cx.beginPath(); cx.roundRect(x, y, 300, 150, 22); cx.fill(); cx.fillStyle = "#64748b"; cx.font = "600 24px Inter, system-ui, sans-serif"; cx.fillText(n, x + 28, y + 50); cx.fillStyle = "#0f172a"; cx.font = "800 46px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, q, 250), x + 28, y + 115); };
  tile(60, 340, "Guruhlar", String(gs.length)); tile(390, 340, "O‘quvchilar", String(jamiOq)); tile(720, 340, "Darslar", String(jamiDars));
  let y = 560;
  qatorlar.slice(0, 6).forEach(q => {
    cx.fillStyle = "#fff"; cx.beginPath(); cx.roundRect(60, y, W - 120, 105, 20); cx.fill();
    cx.fillStyle = "#0f172a"; cx.font = "700 30px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, q.g.nomi, 520), 90, y + 45);
    cx.fillStyle = "#64748b"; cx.font = "500 22px Inter, system-ui, sans-serif"; cx.fillText(`${q.n} o‘quvchi · ${q.dars} dars · ${pul(q.tushum, " ")} ${SOZLAMALAR.valyuta}`, 90, y + 82);
    const f = q.foiz === null ? 0 : q.foiz; cx.fillStyle = "#e2e8f0"; cx.beginPath(); cx.roundRect(650, y + 40, 260, 26, 13); cx.fill();
    cx.fillStyle = f >= 85 ? "#16a34a" : f >= 70 ? "#eab308" : "#dc2626"; cx.beginPath(); cx.roundRect(650, y + 40, Math.max(26, 2.6 * f), 26, 13); cx.fill();
    cx.fillStyle = "#0f172a"; cx.font = "800 26px Inter, system-ui, sans-serif"; cx.fillText(q.foiz === null ? "—" : q.foiz + "%", 925, y + 63);
    y += 120;
  });
  cx.fillStyle = "#0f172a"; cx.font = "700 30px Inter, system-ui, sans-serif"; cx.fillText(`Guruhlaringizdan tushum: ${pul(jamiT, " ")} ${SOZLAMALAR.valyuta}`, 60, Math.max(y + 40, 1180));
  cx.fillStyle = "#64748b"; cx.font = "500 22px Inter, system-ui, sans-serif"; cx.fillText(qisqaMatn(cx, `${markazNomi()}${markazTel() ? " · " + markazTel() : ""}`, W - 120), 60, H - 40);
  return { c, qatorlar, jamiOq, jamiDars, jamiT };
}
const canvasB64 = c => c.toDataURL("image/jpeg", 0.88).split(",")[1];
async function oylikKartalarYubor(oy, jim = false) {
  if (!botBor()) return toast("Avval Telegram botni ulang", "warn");
  let b;
  try { b = await botSorov("botBogliq"); if (!b.ok || !b.bot) throw new Error(b.xato || "Bot ulanmagan"); } catch (e) { if (!jim) toast(e.message || "Server bilan bog‘lanib bo‘lmadi", "warn"); return; }
  const ishlar = [];
  b.oquvchilar.map(oquvchi).filter(Boolean).forEach(o => ishlar.push(() => { const { c, d } = oquvchiKarta(o, oy); return { rol: "otaona", kim: o.id, png: canvasB64(c),
    izoh: `📊 <b>${o.ism}</b> — ${oyNomi(oy)}\nDavomat: ${d.foiz === null ? "—" : d.foiz + "%"} (${d.baho.n})\n✅ ${d.son.keldi} · ⏰ ${d.son.kechikdi} · ❌ ${d.son.kelmadi} · 📝 ${d.son.sababli}\n${d.izoh}` }; }));
  b.ustozlar.map(oqituvchi).filter(Boolean).forEach(t => ishlar.push(() => { const k = ustozKarta(t, oy); return { rol: "ustoz", kim: t.id, png: canvasB64(k.c),
    izoh: `📊 <b>${t.ism}</b> — ${oyNomi(oy)}\n${k.qatorlar.length} guruh · ${k.jamiOq} o‘quvchi · ${k.jamiDars} dars\n💰 Guruhlaringizdan tushum: ${pul(k.jamiT, " ")} ${SOZLAMALAR.valyuta}` }; }));
  if (!ishlar.length) { if (!jim) toast("Botga ulangan ota-ona yoki ustoz hali yo‘q", "warn"); return; }
  let n = 0;
  for (let i = 0; i < ishlar.length; i += 4) {
    const qism = ishlar.slice(i, i + 4).map(f => f());
    try { const j = await botSorov("botRasm", { rasmlar: qism }); if (j.ok) n += j.yuborildi; } catch (e) {}
    if (!jim) toast(`Oylik kartalar yuborilmoqda: ${Math.min(i + 4, ishlar.length)} / ${ishlar.length}`);
  }
  DB.sozlamalar.botOylik = oy; Ombor.sozYoz();
  toast(`${oyNomi(oy)}: ${n} ta oylik karta yuborildi`, "ok");
}
// Yangi oy boshlanganda direktor CRM’ni ochsa — o‘tgan oy kartalari bir marta o‘zi yuboriladi
function oylikAvto() {
  if (!botBor() || !direktorMi()) return;
  const oldin = oyQosh(joriyOy(), -1), kun = +bugun().slice(8, 10), s = (BotUI.j && BotUI.j.sozlama) || {};
  if (s.oylik === false || kun > 10 || DB.sozlamalar.botOylik === oldin) return;
  oylikKartalarYubor(oldin, true);
}

/* ---------- Sozlamalar → Telegram bot: xabarlar ---------- */
const BOT_SOZ_NOMI = { kunlik: "Direktorga kunlik hisobot (+ to‘lovlar Excel’da)", oylik: "Oylik hisobot: direktorga PDF va Excel, ota-ona va ustozlarga rasmli karta", ustozEslatma: "Ustozga: bugungi va ertangi darslar, olinmagan davomat",
  otaDavomat: "Ota-onaga: farzandi keldi / kechikdi / kelmadi", otaTolov: "Ota-onaga: to‘lov cheki", smsKelmadi: "SMS: sababsiz kelmasa", smsTolov: "SMS: to‘lov qabul qilinganda", smsBekor: "SMS: dars bekor qilinsa" };
function botXabarKarta() {
  const j = BotUI.j; if (!j || !j.ulangan) return "";
  const s = j.sozlama || {}, oldin = oyQosh(joriyOy(), -1);
  return `<section class="card forma"><div class="card-h" style="margin:0"><div><h2>Xabarlar va hisobotlar</h2><div class="muted sm">Bot orqali; SMS — Avto-SMS telefoni ulangan bo‘lsa</div></div></div>
    <div class="lav-chk" style="grid-template-columns:1fr">${Object.entries(BOT_SOZ_NOMI).map(([k, n]) => `<label class="toggle"><input type="checkbox" data-bot-soz="${k}" ${s[k] !== false ? "checked" : ""}> ${n}</label>`).join("")}</div>
    <label class="maydon"><span>Kunlik hisobot soati</span><select id="bot-soat">${[17, 18, 19, 20, 21, 22, 23].map(h => `<option value="${h}" ${+s.hisobotSoat === h || (!s.hisobotSoat && h === 20) ? "selected" : ""}>${h}:00</option>`).join("")}</select></label>
    <button class="btn btn-primary btn-sm" data-act="bot-soz-saqla">Saqlash</button>
    <div class="amal-qator"><button class="btn btn-ghost btn-sm" data-act="bot-kunlik-hozir">${icon("send", 16)} Kunlik hisobotni hozir yuborish</button>
      <button class="btn btn-ghost btn-sm" data-act="bot-oylik-hozir" data-v="${oldin}">${icon("send", 16)} ${oyNomi(oldin)} kartalarini yuborish</button></div>
    ${DB.sozlamalar.botOylik ? `<p class="muted sm" style="margin:0">Oxirgi oylik kartalar: ${oyNomi(DB.sozlamalar.botOylik)}</p>` : ""}</section>`;
}
Object.assign(AMALLAR, {
  "bot-soz-saqla": async el => {
    const soz = Object.fromEntries(Array.from(document.querySelectorAll("[data-bot-soz]")).map(c => [c.dataset.botSoz, c.checked]));
    soz.hisobotSoat = +$("#bot-soat").value; el.disabled = true;
    try { const j = await botSorov("botSozla", { sozlama: soz }); if (!j.ok) throw new Error(j.xato); BotUI.j = { ...BotUI.j, ...j }; toast("Saqlandi"); } catch (e) { toast(e.message || "Xato", "warn"); }
    el.disabled = false;
  },
  "bot-kunlik-hozir": async el => {
    el.disabled = true; await botSnapYubor();
    try { const j = await botSorov("botKunlikHozir"); if (!j.ok) throw new Error(j.xato); toast(j.yuborildi ? "Kunlik hisobot direktorga yuborildi" : "Botga ulangan direktor yo‘q: botda /direktor buyrug‘i bilan ulaning", j.yuborildi ? "ok" : "warn"); }
    catch (e) { toast(e.message || "Xato", "warn"); }
    el.disabled = false;
  },
  "bot-oylik-hozir": async el => { el.disabled = true; await oylikKartalarYubor(el.dataset.v); el.disabled = false; },
});
