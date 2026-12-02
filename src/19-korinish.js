/* =====================================================================
   21. ORQAGA, MARKAZ LOGOSI VA CHEK SOZLAMALARI
   — Orqaga: telefon/brauzer «orqaga» tugmasi va ekrandagi ← bir qadam
     orqaga qaytaradi: ochiq oyna yopiladi, keyin oldingi bo‘lim.
   — Logo: direktor yuklaydi (DB.sozlamalar.logo), yon menyu, tepa,
     kirish ekrani va chekda chiqadi.
   — Chek: direktor sozlaydi (DB.sozlamalar.chek): logo, matnlar,
     qatorlar, qog‘oz o‘lchami, avtomatik chop etish, nusxalar soni.
   ===================================================================== */

/* ---------- Orqaga ---------- */
const Tarix = {
  chuqur: () => (history.state && +history.state.d) || 0,
  surish(hash) { try { history.pushState({ d: this.chuqur() + 1 }, "", hash); } catch (e) {} },
  almashtir(hash) { try { history.replaceState({ d: this.chuqur() }, "", hash); } catch (e) {} },
  jim: 0,   // o‘zimiz chaqirgan history.back() dan kelgan popstate e’tiborsiz qoladi
};
// Oyna ochilganda tarixga bir qadam qo‘shiladi — «orqaga» uni yopadi
(() => {
  const och = Modal.och, yop = Modal.yop;
  Modal.och = function (html, opt) {
    const bor = !!this.ochiq;
    if (bor) { this._ichki = true; yop.call(this); this._ichki = false; }
    const w = och.call(this, html, opt);
    if (!bor || !this.tarix) { if (Ilova.holat === "ichida") { Tarix.surish(location.hash || "#" + UI.bolim); this.tarix = true; } }
    return w;
  };
  Modal.yop = function (opt = {}) {
    if (!this.ochiq) return;
    const t = this.tarix && !this._ichki;
    if (!this._ichki) this.tarix = false;
    yop.call(this);
    if (t && opt.tarix !== "yoq") { Tarix.jim++; history.back(); }
  };
})();
// Bo‘limga o‘tish tarixga yoziladi (avval replaceState edi)
function ot(b) {
  if (!BOLIMLAR[b] || !mumkin(b)) b = "bosh";
  const oynaBor = Modal.tarix;
  Modal.yop({ tarix: "yoq" });
  const yangi = UI.bolim !== b;
  UI.bolim = b; render(); window.scrollTo(0, 0);
  if (oynaBor || !yangi) Tarix.almashtir("#" + b); else Tarix.surish("#" + b);
}
window.addEventListener("popstate", () => {
  if (Tarix.jim) { Tarix.jim--; return; }
  if (Modal.ochiq) { Modal.yop({ tarix: "yoq" }); return; }
  if (Ilova.holat !== "ichida") return;
  const b = (location.hash || "").slice(1) || "bosh";
  if (BOLIMLAR[b] && mumkin(b) && b !== UI.bolim) { UI.bolim = b; render(); window.scrollTo(0, 0); }
});
function orqaga() {
  if (Modal.ochiq) return Modal.yop();
  if (Tarix.chuqur() > 0) return history.back();
  if (UI.bolim !== "bosh") ot("bosh");
}
// Ilova ochilganda boshlang‘ich holat
(() => { try { if (!history.state) history.replaceState({ d: 0 }, "", location.hash || ""); } catch (e) {} })();

/* ---------- Markaz logosi ---------- */
const markazLogoUrl = () => DB.sozlamalar.logo || "";
// Logo bo‘lsa rasm, bo‘lmasa bosh harflar
function logoHTML(cls = "logo") {
  const u = markazLogoUrl();
  return u ? `<span class="${cls} logo-rasm"><img src="${esc(u)}" alt="${esc(markazNomi())}"></span>` : `<span class="${cls}">${esc(markazLogo())}</span>`;
}
// Rasmni kvadrat 256 px ga kichraytiradi (bazada kam joy egallaydi)
function logoKichrayt(fayl) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(fayl.type)) return rej(new Error("Rasm fayl tanlang (PNG yoki JPG)."));
    if (fayl.size > 8 * 1024 * 1024) return rej(new Error("Rasm juda katta (8 MB dan oshmasin)."));
    const r = new FileReader();
    r.onerror = () => rej(new Error("Rasm o‘qilmadi."));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error("Rasm ochilmadi."));
      img.onload = () => {
        const N = 256, k = Math.min(1, N / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        let u = c.toDataURL("image/png");
        if (u.length > 90000) u = c.toDataURL("image/jpeg", 0.85);
        res(u);
      };
      img.src = r.result;
    };
    r.readAsDataURL(fayl);
  });
}
function logoKarta() {
  if (!direktorMi()) return "";
  const u = markazLogoUrl();
  return `<section class="card forma"><div class="card-h" style="margin:0"><div><h2>Markaz logosi</h2><div class="muted sm">Menyu, kirish ekrani va chekda chiqadi</div></div></div>
    <div class="logo-joy">${logoHTML("logo logo-katta")}
      <div class="amal-qator" style="margin:0"><button class="btn btn-soft" data-act="logo-tanla">${icon("upload", 18)} ${u ? "Almashtirish" : "Logo yuklash"}</button>
        ${u ? `<button class="btn btn-ghost btn-qizil-matn" data-act="logo-ochir">${icon("trash", 18)} Olib tashlash</button>` : ""}</div></div>
    <p class="muted sm" style="margin:0">Kvadrat PNG yoki JPG, oq yoki shaffof fonda yaxshi chiqadi.</p>
    <input type="file" id="logo-fayl" accept="image/png,image/jpeg,image/webp" hidden></section>`;
}
document.addEventListener("change", async e => {
  if (e.target.id !== "logo-fayl") return;
  const f = e.target.files && e.target.files[0]; e.target.value = "";
  if (!f || !direktorMi()) return;
  try { DB.sozlamalar.logo = await logoKichrayt(f); Ombor.sozYoz(); render(); faviconYangila(); toast("Logo saqlandi"); }
  catch (er) { toast(er.message, "warn"); }
});
function faviconYangila() {
  const u = markazLogoUrl(); if (!u) return;
  let l = document.querySelector('link[rel="icon"]'); if (!l) { l = document.createElement("link"); l.rel = "icon"; document.head.appendChild(l); }
  l.href = u;
}

/* ---------- Chek sozlamalari ---------- */
const CHEK_QATOR = { guruh: "Guruh", sana: "Sana va vaqt", usul: "To‘lov usuli", xodim: "Qabul qilgan xodim", balans: "Joriy balans", izoh: "Izoh", tel: "Markaz telefoni", manzil: "Markaz manzili" };
const chekAsl = () => ({ logo: true, yuqori: "", pastki: "Rahmat! Bilim — eng yaxshi sarmoya.", qator: { guruh: true, sana: true, usul: true, xodim: true, balans: true, izoh: true, tel: true, manzil: false }, qogoz: "80", avtoChop: false, nusxa: 1, shrift: "orta" });
function chekSoz() {
  const s = DB.sozlamalar.chek || {}, a = chekAsl();
  return { ...a, ...s, qator: { ...a.qator, ...(s.qator || {}) } };
}
// Bitta chek ko‘rinishi — to‘lov oynasi, Cheklar bo‘limi, chop etish va sozlamalardagi namuna uchun
function chekQogoz(c, { balans = null, namuna = false } = {}) {
  const S = chekSoz(), q = S.qator, tolov = c.tur === "tolov" || c.tur === "qaytarish";
  const qator = (k, n, v, cls = "") => (k && !q[k]) || v === "" || v == null ? "" : `<div class="ch-q"><span>${n}</span><b class="${cls}">${v}</b></div>`;
  const manzil = DB.sozlamalar.manzil || "";
  return `<div class="chek chek-${S.qogoz} chek-sh-${S.shrift}${c.bekor ? " chek-bekor" : ""}">
    ${S.logo && markazLogoUrl() ? `<div class="ch-logo"><img src="${esc(markazLogoUrl())}" alt=""></div>` : ""}
    <div class="ch-sar">${esc(markazNomi())}</div>
    ${q.tel && markazTel() ? `<div class="ch-kichik">${esc(markazTel())}</div>` : ""}
    ${q.manzil && manzil ? `<div class="ch-kichik">${esc(manzil)}</div>` : ""}
    ${S.yuqori ? `<div class="ch-kichik ch-matn">${esc(S.yuqori)}</div>` : ""}
    <div class="ch-chiziq"></div>
    <div class="ch-tur">${esc(CHEK_TUR[c.tur] || "Chek")}</div>
    <div class="ch-jami">${c.tur === "qaytarish" ? "−" : ""}${pulS(c.summa)}</div>
    ${c.bekor ? `<div class="ch-bekor">BEKOR QILINGAN · ${sanaNuqta(c.bekor.sana)}</div>` : ""}
    ${qator("", "Chek №", esc(c.raqam || "—"))}
    ${qator("", tolov ? katta(T.oquvchi) : c.tur === "oylik" ? katta(T.oqituvchi) : "Turi", esc(c.kimga || c.kategoriya || "—"))}
    ${qator("guruh", katta(T.guruh), esc(c.guruh || ""))}
    ${!tolov && c.kategoriya && c.kimga ? qator("", "Turi", esc(c.kategoriya)) : ""}
    ${qator("sana", "Sana", `${sanaNuqta(c.sana)}${c.vaqt ? " " + chekSoat(c) : ""}`)}
    ${qator("usul", "Usul", esc(c.usul || ""))}
    ${qator("xodim", tolov ? "Qabul qildi" : "Kiritdi", esc(c.xodimIsm || ""))}
    ${qator("izoh", "Izoh", esc(c.izoh || ""))}
    ${balans && tolov ? qator("balans", "Joriy balans", balans.qarz ? "Qarz " + pulS(balans.qarz) : pulS(balans.ortiqcha || 0), balans.qarz ? "qizil" : "yashil") : ""}
    ${S.pastki ? `<div class="ch-chiziq"></div><div class="ch-kichik ch-matn">${esc(S.pastki)}</div>` : ""}
    ${namuna ? `<div class="ch-namuna">Namuna</div>` : ""}
  </div>`;
}
// To‘lov uchun chek obyekti (chek yozuvi bo‘lmasa ham)
function tolovChekObj(t) {
  const c = chekMos(t.id); if (c) return c;
  const o = oquvchi(t.oquvchiId), x = xodim(t.xodimId), g = t.guruhId && guruh(t.guruhId);
  return { tur: t.qaytarish ? "qaytarish" : "tolov", raqam: "—", summa: t.summa, sana: t.sana, vaqt: t.yaratildi, usul: t.usul, kimga: o ? o.ism : "", guruh: g ? g.nomi : "", xodimIsm: x ? x.ism : "", izoh: t.izoh || "" };
}

function chekSozKarta() {
  if (!direktorMi()) return boshHolat({ ic: "lock", sarlavha: "Faqat direktor uchun", matn: "Chek sozlamalarini faqat direktor o‘zgartira oladi." });
  const S = chekSoz(), U = UI.chekSoz || (UI.chekSoz = { ...S, qator: { ...S.qator } });
  const namuna = { tur: "tolov", raqam: chekRaqam(bugun()), summa: 400000, sana: bugun(), vaqt: Date.now(), usul: "Naqd", kimga: "Aliyev Vali", guruh: "Ingliz tili A1", xodimIsm: (men() || {}).ism || "Admin", izoh: "Dekabr uchun" };
  const DBsoz = DB.sozlamalar.chek; DB.sozlamalar.chek = U;
  const korinish = chekQogoz(namuna, { balans: { qarz: 0, ortiqcha: 0 }, namuna: true });
  DB.sozlamalar.chek = DBsoz;
  return `<div class="ikki-ustun chek-soz">
    <section class="card"><form id="chek-soz-forma" class="forma" novalidate>
      <div class="card-h" style="margin:0"><div><h2>Chek sozlamalari</h2><div class="muted sm">Faqat direktor o‘zgartiradi</div></div></div>
      <label class="toggle"><input type="checkbox" data-cs="logo" ${U.logo ? "checked" : ""}> Chekda logo chiqsin${markazLogoUrl() ? "" : ` <span class="muted sm">(avval «Markaz» bo‘limida logo yuklang)</span>`}</label>
      <label class="maydon"><span>Yuqori matn</span><input data-cs="yuqori" maxlength="120" value="${esc(U.yuqori)}" placeholder="Masalan: Instagram: @markaz · t.me/markaz"></label>
      <label class="maydon"><span>Pastki matn</span><input data-cs="pastki" maxlength="160" value="${esc(U.pastki)}" placeholder="Masalan: Rahmat! To‘lov muddati — har oyning 5-kuni"></label>
      <fieldset class="maydon lav-fs"><legend>Chekda chiqadigan qatorlar</legend><div class="lav-chk">
        ${Object.entries(CHEK_QATOR).map(([k, n]) => `<label class="toggle"><input type="checkbox" data-csq="${k}" ${U.qator[k] ? "checked" : ""}> ${n}</label>`).join("")}</div>
        <p class="muted sm" style="margin:0">Chek raqami, ${T.oquvchi} va summa har doim chiqadi.</p></fieldset>
      <div class="maydon"><span>Qog‘oz o‘lchami</span>${segTugmalar("cs-qogoz", [["58", "58 mm"], ["80", "80 mm"], ["a4", "A4"]], U.qogoz)}</div>
      <div class="maydon"><span>Yozuv o‘lchami</span>${segTugmalar("cs-shrift", [["kichik", "Kichik"], ["orta", "O‘rta"], ["katta", "Katta"]], U.shrift)}</div>
      <div class="ikki"><label class="maydon"><span>Bir to‘lovga nechta chek chiqsin</span><select data-cs="nusxa">${[1, 2, 3].map(n => `<option value="${n}" ${+U.nusxa === n ? "selected" : ""}>${n} ta</option>`).join("")}</select></label>
        <span></span></div>
      <label class="toggle"><input type="checkbox" data-cs="avtoChop" ${U.avtoChop ? "checked" : ""}> To‘lov saqlanganda chek darhol chop etilsin</label>
      <p class="xato" id="cs-xato" hidden></p>
      <div class="amal-qator"><button type="button" class="btn btn-ghost" data-act="cs-asl">Asl holatiga</button><button type="button" class="btn btn-ghost" data-act="cs-sinov">${icon("printer", 18)} Sinov chop etish</button><button class="btn btn-primary">Saqlash</button></div>
    </form></section>
    <section class="card"><div class="card-h"><h2>Ko‘rinishi</h2></div><div class="chek-namuna" id="chek-namuna">${korinish}</div></section></div>`;
}
// Formadagi o‘zgarish darhol namunada ko‘rinadi
function chekSozOqi() {
  const U = UI.chekSoz; if (!U) return;
  qsa("[data-cs]").forEach(el => { const k = el.dataset.cs; U[k] = el.type === "checkbox" ? el.checked : k === "nusxa" ? +el.value : el.value.trim(); });
  qsa("[data-csq]").forEach(el => { U.qator[el.dataset.csq] = el.checked; });
}
function chekNamunaYangila() {
  const j = document.getElementById("chek-namuna"); if (!j) return;
  chekSozOqi();
  const S0 = DB.sozlamalar.chek; DB.sozlamalar.chek = UI.chekSoz;
  j.innerHTML = chekQogoz({ tur: "tolov", raqam: chekRaqam(bugun()), summa: 400000, sana: bugun(), vaqt: Date.now(), usul: "Naqd", kimga: "Aliyev Vali", guruh: "Ingliz tili A1", xodimIsm: (men() || {}).ism || "Admin", izoh: "Dekabr uchun" }, { balans: { qarz: 0, ortiqcha: 0 }, namuna: true });
  DB.sozlamalar.chek = S0;
}
document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#chek-soz-forma")) chekNamunaYangila(); });
document.addEventListener("change", e => { if (e.target.closest && e.target.closest("#chek-soz-forma")) chekNamunaYangila(); });
FORMALAR["chek-soz-forma"] = () => {
  if (!direktorMi()) return toast("Chek sozlamalarini faqat direktor o‘zgartira oladi.", "warn");
  chekSozOqi();
  DB.sozlamalar.chek = JSON.parse(JSON.stringify(UI.chekSoz)); Ombor.sozYoz(); UI.chekSoz = null; render(); toast("Chek sozlamalari saqlandi");
};

/* ---------- Chop etish (sozlamaga qarab) ---------- */
function chekChop(html) {
  const S = chekSoz();
  const ch = html || (document.querySelector(".sheet .chek") || {}).outerHTML; if (!ch) return;
  let q = document.getElementById("chop-joy");
  if (!q) { q = document.createElement("div"); q.id = "chop-joy"; document.body.appendChild(q); }
  q.className = "chop-" + S.qogoz;
  q.innerHTML = Array.from({ length: Math.max(1, +S.nusxa || 1) }, () => `<div class="chop-bet">${ch}</div>`).join("");
  let st = document.getElementById("chop-sahifa");
  if (!st) { st = document.createElement("style"); st.id = "chop-sahifa"; document.head.appendChild(st); }
  st.textContent = `@media print { @page { size: ${S.qogoz === "a4" ? "A4" : S.qogoz + "mm auto"}; margin: ${S.qogoz === "a4" ? "12mm" : "2mm"}; } }`;
  document.body.classList.add("chop-rejim");
  const tozala = () => { document.body.classList.remove("chop-rejim"); q.innerHTML = ""; window.removeEventListener("afterprint", tozala); };
  window.addEventListener("afterprint", tozala);
  setTimeout(() => { window.print(); setTimeout(tozala, 1000); }, 50);
}

Object.assign(AMALLAR, {
  orqaga: () => orqaga(),
  "logo-tanla": () => { if (direktorMi()) $("#logo-fayl").click(); },
  "logo-ochir": async () => {
    if (!direktorMi()) return;
    if (!(await tasdiq("Markaz logosi olib tashlansinmi?", { tugma: "Olib tashlash", xavfli: true }))) return;
    delete DB.sozlamalar.logo; Ombor.sozYoz(); render(); toast("Logo olib tashlandi");
  },
  "chek-chop": () => chekChop(),
  "cs-qogoz": el => { UI.chekSoz.qogoz = el.dataset.v; $$('[data-act="cs-qogoz"]').forEach(x => x.setAttribute("aria-pressed", String(x === el))); chekNamunaYangila(); },
  "cs-shrift": el => { UI.chekSoz.shrift = el.dataset.v; $$('[data-act="cs-shrift"]').forEach(x => x.setAttribute("aria-pressed", String(x === el))); chekNamunaYangila(); },
  "cs-asl": () => { UI.chekSoz = chekAsl(); render(); },
  "cs-sinov": () => {
    chekSozOqi();
    const S0 = DB.sozlamalar.chek; DB.sozlamalar.chek = UI.chekSoz;
    const h = document.querySelector("#chek-namuna .chek").outerHTML.replace(/<div class="ch-namuna">Namuna<\/div>/, "");
    chekChop(h); DB.sozlamalar.chek = S0;
  },
});
