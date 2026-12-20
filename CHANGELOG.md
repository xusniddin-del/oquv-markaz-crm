# Versiyalar tarixi

## 1.20.0 — 2026-12-20
- Admin panel → markaz → «Boshqaruv»: «Pul va qarzlarni 0 ga tushirish». To‘lovlar va cheklar, xarajatlar o‘chadi, qarz esa tanlangan sanadan (odatda keyingi oyning 1-kuni) boshlab hisoblanadi (`sozlamalar.hisobBoshi`). O‘quvchi, guruh va xodimlar saqlanadi. Tasdiqlash uchun «NOL» yoziladi.
- Admin panel → markaz → yangi «Bo‘limlar» sahifasi: keraksiz bo‘limlar markaz menyusidan (direktor uchun ham) yashiriladi (`sozlamalar.yashirin`). «Faqat qabul va moliya» tayyor to‘plami: davomat, jadval, uy vazifalari, so‘rovlar, mavsumlar, filiallar yashirinadi. Davomat yashirilsa, «Diqqat»da davomat eslatmalari ham chiqmaydi.
- Qabulxona: «Ma’lumoti to‘liq emas» filtri (ism bitta so‘zdan iborat yoki telefon yo‘q) va har qatorda ism/telefonni tezkor tuzatish tugmasi (ruxsat: «O‘quvchi qo‘shish va tahrirlash»). Telefon majburiy emas.
- Server: `admin_nol` amali; `admin_soz` endi `yashirin` ro‘yxatini qabul qiladi (Code.gs yangilanib, qayta Deploy qilinishi kerak).

## 1.19.0 — 2026-12-04
- Davomatda baho: «Keldi» yoki «Kechikdi» belgilangan o‘quvchiga 1–5 baho qo‘yiladi (qayta bosilsa olib tashlanadi). «Kelmadi»/«Sababli» bo‘lsa baho qo‘yilmaydi. Davomat bilan birga saqlanadi va boshqa qurilmalarga sinxronlanadi (DB.baholar).
- O‘quvchi profilida «Baholar»: 30 kunlik o‘rtacha va oxirgi baholar.
- Ota-onaga bot: davomat xabarida darsdagi baho, «📊 Davomat» bo‘limida o‘rtacha baho va har dars yonida baho.

## 1.18.1 — 2026-12-03
- Bot «Read timeout expired» xatosi: bot xabarlari endi CRM sinxroni navbatini kutmaydi (alohida qulf). Markaz fayliga yozadigan joylar (ariza, /qabul) umumiy qulfni faqat qisqa vaqtga oladi.
- CRM: bot xatosi faqat yangi bo‘lsa ko‘rsatiladi (10 daqiqa, navbat bo‘lsa 1 soat); kechikish xatosi uchun tushunarli matn.

## 1.18.0 — 2026-12-03
- Telegram bot: har rolga o‘z menyusi va buyruqlari. Mehmon — Ro‘yxatdan o‘tish, Ota-ona, Xodimlar uchun (Ustoz/Administrator/Direktor). Ota-ona — davomat, to‘lovlar va qarz, dars jadvali, farzandlar, markaz bilan aloqa. Ustoz — bugungi darslar, haftalik jadval, olinmagan davomat, guruhlari, guruhidagi qarzdorlar. Administrator — qabul, arizalar, qarzdorlar, bugungi darslar, tushum. Direktor — qabul, kunlik va oylik hisobot (so‘ralganda), qarzdorlar, arizalar, botdagi xodimlar. Telegram «Menu» ro‘yxati ham har chatga rolga qarab. Chiqishda tasdiq so‘raladi.
- «Internet yo‘q» xatosi: server bir marta javob bermasa dastur yopilmaydi — tepada kichik eslatma chiqadi va o‘zi qayta urinadi (5 s, 15 s, 30 s…). Oxirgi 3 kun ichida tekshirilgan bo‘lsa ishlash davom etadi. So‘rov 45 soniya kutadi va uzilsa bir marta qayta yuboriladi. Internet bor bo‘lsa «Server bilan aloqa yo‘q» deb aniq yoziladi.
- Server band bo‘lsa ham holat so‘roviga javob beradi (faqat o‘qib).
- Ochiq turganda sinxron har 20 soniyada (avval 60).
- «Markaz topilmadi» oynasida markaz ID va «Login bilan kirish» — serverdagi markaz ma’lumotlari yuklanadi.

## 1.17.0 — 2026-12-03
- Telegram bot: /qabul (yoki «➕ O‘quvchi qabul qilish» tugmasi) — faqat botga ulangan admin va direktor. Ism → telefon → ota-ona telefoni → guruh → tasdiqlash. O‘quvchi CRM’ga tushadi, shu telefon bilan lid bo‘lsa «Yozildi» bo‘ladi, ota-onaga xush kelibsiz SMS, direktor/adminga botda xabar. Tarif limiti va guruh sig‘imi tekshiriladi, o‘xshash o‘quvchi bo‘lsa ogohlantiradi.
- Bot buyruqlari menyusi eski ulangan botlarda ham avtomatik yangilanadi.

## 1.16.0 — 2026-12-03
- Admin panel qayta yozildi: yon menyu, bosh panel (tushum va yangi markazlar grafigi, muddati tugayotgan va uzoq kirmagan markazlar), markazlar ro‘yxatida shu oy tushumi va qarz.
- Har markaz uchun alohida sahifa: Umumiy (ko‘rsatkichlar, grafiklar), Obuna va to‘lov, Sozlamalar (nom, logo, chek), Xodimlar (yangi parol, login, kirish), Lavozimlar, Chat, Boshqaruv.
- «Direktor bo‘lib kirish» (yordam rejimi): bir martalik havola, alohida xotira, markaz direktoriga 🔔 xabar.
- Admin panelda brauzer/telefon «orqaga» tugmasi ishlaydi.
- CRM serverga qisqa ko‘rsatkichlar yuboradi (qarz, shu oy tushum/xarajat, davomat) — faqat raqamlar.
- Server: admin_markaz, admin_soz, admin_xodim, admin_yordam, yordam_kirish; Markazlar varag‘iga «stat» ustuni.

## 1.15.0 — 2026-12-03
- Telefonda O‘quvchilar ro‘yxati: ismlar endi harfma-harf sinmaydi, telefon va qarz alohida qatorda, chek va to‘lov tugmalari ustun bo‘lib.
- Tepada orqaga tugmasi bo‘lsa telefonda logo yashiriladi — sarlavha to‘liq ko‘rinadi.
- Segment tugmalar ikki qatorga bo‘linmaydi; karta sarlavhalari joy yetmasa tartibli pastga tushadi.
- Kompyuterda Menyu ixcham to‘r, yon menyu ixchamroq (hamma bo‘lim sig‘adi).
- Xodimlar: eskirgan «Lavozimlar nimani ko‘radi» jadvali o‘rniga Lavozimlar sozlamasiga havola.

## 1.14.0 — 2026-12-03
- Orqaga: telefon/brauzer «orqaga» tugmasi va tepadagi ← bir qadam orqaga qaytaradi (avval oyna yopiladi, keyin oldingi bo‘lim).
- Markaz logosi (faqat direktor): menyu, kirish ekrani, sayt belgisi va chekda.
- Chek sozlamalari (faqat direktor): logo, yuqori/pastki matn, qatorlarni yoqish-o‘chirish, 58/80 mm yoki A4, yozuv o‘lchami, nusxalar soni, to‘lovdan keyin avtomatik chop etish, sinov chop etish.

## 1.13.1 — 2026-12-03
- Chekni chop etish (80 mm chek printer yoki oddiy printer).
- O‘quvchilar ro‘yxatida har qatorda 🧾 chek belgisi: o‘quvchining cheklari ochiladi.

## 1.13.0 — 2026-12-03
- To‘lov saqlangach muzlatiladi: o‘zgartirish, o‘chirish va pul qaytarish faqat direktorda (lavozim sozlamasidan qat’i nazar).
- Direktor to‘lovni tahrirlashi mumkin: chek raqami o‘zgarmaydi, avvalgi summa chekda «Direktor o‘zgartirgan» bo‘lib qoladi.
- To‘lov formasida «chek avtomatik chiqadi» yozuvi, tarixda har to‘lovda chek belgisi va «Cheklar» tugmasi.
- Bildirishnomalar: «Yangi» (eng ko‘pi 5) va «O‘qilganlar» (oxirgi 100). 6-chisi kelsa eng eskisi O‘qilganlarga o‘tadi, o‘chmaydi.

## 1.12.0 — 2026-12-03

Bot hisobotlari va eslatmalari.

- **Direktorga:** har kuni belgilangan soatda (standart 20:00) hisobot — tushum (usul bo‘yicha), kim qabul qildi, filiallar, ustozlar bo‘yicha to‘lovlar, bugun kelgan/kelmaganlar, davomat olinmagan darslar, bekor qilingan darslar, yangi va ketgan o‘quvchilar, yangi lidlar, xarajatlar, o‘tgan oy oyligi berilmagan ustozlar, qarzdorlar; to‘lovlar va xarajatlar Excel’da. Oyning 1-kuni — oylik hisobot PDF va Excel (to‘lovlar, qarzdorlar, xarajatlar, guruhlar).
- **Ota-onaga:** farzandi keldi / kechikdi / kelmadi / sababli; to‘lov cheki (raqam, summa, balans); dars bekor qilinsa. SMS — sababsiz kelmasa, to‘lov va bekor qilingan dars (Avto-SMS ulangan bo‘lsa).
- **Ustozga:** ertalab bugungi, kechqurun ertangi darslar; dars tugagach davomat olinmagan bo‘lsa eslatma; guruhidagi o‘quvchi to‘lov qilganda xabar.
- **Oylik kartalar (rasm):** ota-onaga — davomat kalendari, keldi/kechikdi/kelmadi, baho va izoh, to‘lovlar, qarz; ustozga — guruhlar, o‘quvchilar, darslar, davomat foizi, tushum. Yangi oyda direktor CRM’ni ochganda o‘tgan oy kartalari bir marta o‘zi yuboriladi; qo‘lda ham yuborish mumkin.
- Sozlamalar → Telegram bot → «Xabarlar va hisobotlar»: har bir xabar turini yoqish/o‘chirish, hisobot soati, «Kunlik hisobotni hozir yuborish».
- Hodisalar navbatda: internet bo‘lmasa kutadi, keyin yuboriladi.

## 1.11.0 — 2026-12-02

Telegram bot (asos).

- Sozlamalar → «Telegram bot»: markaz BotFather’dan olgan tokenni qo‘yadi — server botni o‘zi sozlaydi (webhook, buyruqlar). Bot nomi va havolasi tokendan olinadi.
- Botda ro‘yxatdan o‘tish: telefon (tugma yoki yozib) → kurs (direktor tanlagan kurslar) → ism-familiya → qulay vaqt → «Tabriklaymiz, …!». Ariza «Lidlar»ga tushadi (manba: Telegram bot), direktor va adminga bot orqali, markaz telefoniga va arizachiga SMS (Avto-SMS ulangan bo‘lsa). CRM’da 🔔 ga ham tushadi.
- Ulanish: /direktor, /admin, /ustoz, /otaona — faqat o‘z telefon raqamini tugma orqali yuborish; markaz bazasi bilan tekshiriladi. Ota-onaga farzand(lar)i, guruhi va ustozi ko‘rsatiladi. Topilmasa — «bazamizda yo‘qsiz, markazga murojaat qiling» va markaz raqami. /chiqish — uzilish.
- Xodimga telefon maydoni qo‘shildi (botga ulanish uchun).
- Server: «Botlar» va «BotFoydalanuvchilar» varaqlari. Telegram 302 yo‘naltirishni qabul qilmagani uchun webhookka HtmlService bilan javob beriladi; takror kelgan xabar bir marta ishlanadi.

## 1.10.0 — 2026-12-02

Cheklar.

- Har to‘lov, pul qaytarish, xarajat va ustoz oyligi uchun avtomatik chek. Raqami `YYMMDD-NNN` (masalan 261202-016) — o‘zgarmaydi.
- To‘lov o‘chirilsa ham chek o‘chmaydi: «Bekor qilingan» deb belgilanadi (kim, qachon). Chekni o‘chirib bo‘lmaydi.
- Yangi bo‘lim «Cheklar» (Moliya): To‘lov cheklari va Xarajat cheklari alohida; Kun / Hafta / Oy / Yil; har kun alohida papka (1.12.2026, 2.12.2026 …), yil ko‘rinishida — oylar.
- Excel: kun papkasi, hafta, oy yoki yil bo‘yicha — «Jami» (kunma-kun tushum, chiqim, farq), «To‘lov cheklari», «Xarajat cheklari» varaqlari.
- To‘lovdan keyingi chek oynasida ham shu o‘zgarmas raqam.
- Avvalgi to‘lov va xarajatlarga cheklar bir marta avtomatik yaratiladi.
- Server: `cheklar` sinxronlanadi (Code.gs yangilangach; ungacha yaratilgan cheklar server yangilanganda o‘zi yuboriladi).

## 1.9.0 — 2026-12-02

Lavozimlar, ruxsatlar va ish vaqti.

- Sozlamalar → «Lavozimlar»: direktor lavozim yaratadi (nomini o‘zi yozadi) va har biriga belgilaydi:
  - ko‘radigan bo‘limlari (Qabulxona, To‘lovlar, Statistika, Kassa…);
  - bajara oladigan amallari: to‘lov qabul qilish, to‘lovni o‘chirish, tushum va qarzlarni ko‘rish, xarajat, ustozlarga oylik berish, o‘z oyligini ko‘rish, davomat, o‘quvchi qo‘shish/o‘chirish, Excel, kurs va guruh, eksport;
  - kirish vaqti: kunlar va soat nechadan nechagacha. Boshqa vaqtda «Hozir ish vaqti emas» chiqadi.
- «Tushum va qarzlarni ko‘rish» o‘chirilsa — Bosh sahifadagi pul ko‘rsatkichlari yashiriladi.
- Ruxsat berilmagan tugma ko‘rinib qolsa ham amal bajarilmaydi.
- Turi «Ustoz» bo‘lgan lavozim faqat o‘z guruhlarini ko‘radi. Avvalgi lavozimlar (Administrator, Sotuv menejeri, Kassir, Ustoz) o‘zgarishsiz ishlayveradi.

## 1.8.0 — 2026-12-02

Bildirishnomalar.

- «Sotuvchidan xabar», bepul sinov va obuna tugashi eslatmalari ekranning tepasida turmaydi — yuqoridagi 🔔 qo‘ng‘iroqchaga tushadi (qizil raqam — nechta yangi).
- «O‘qildi» bosilsa xabar o‘chadi va qayta chiqmaydi. «Hammasi o‘qildi» tugmasi.
- Eng ko‘pi 5 ta xabar saqlanadi: yangisi kelsa, eng eskisi chiqib ketadi. Har xodimga alohida.

## 1.7.0 — 2026-12-02

Ommaviy amallar.

- Qabulxona: har bir o‘quvchi yonida belgi va «hammasini belgilash». Belgilanganlarni bir bosishda: boshqa guruhga ko‘chirish (guruh tanlanmagan bo‘lsa — guruhga qo‘shish), guruhdan chiqarish, o‘chirish.
- Guruh tanlanganda «Oxirgi Excel’dan N ta qo‘shilgan — Ularni belgilash» taklifi: xato guruhga yuklanganlarni tez topish va ko‘chirish uchun.
- Excel import endi har yuklashni belgilab qo‘yadi (aynan oxirgi yuklanganlar aniq topiladi).

## 1.6.1 — 2026-12-02

- Bulutda saqlanayotgan markazda «Zaxira oling. Ma’lumotlar faqat shu brauzerda turibdi» degan eskirgan ogohlantirish chiqmaydi. O‘rniga faqat o‘zgarishlar uzoq vaqt serverga yuborilmay qolsa ogohlantiriladi.
- Excel import: «F.I.Sh» (Familiya Ism Sharif) sarlavhasi taniladi; sarlavha so‘zi yoki «t/r» o‘quvchi bo‘lib qo‘shilmaydi.

## 1.6.0 — 2026-12-02

Excel’dan o‘quvchi yuklash.

- Excel (.xlsx) fayl to‘g‘ridan-to‘g‘ri yuklanadi — CSV’ga saqlash shart emas. CSV ham ishlayveradi.
- Har bir kurs kartasida «Excel’dan o‘quvchi», har bir guruh kartasida yuklash tugmasi: fayldagi hamma o‘quvchi o‘sha guruhga qo‘shiladi. Kursda guruh bo‘lmasa, shu yerning o‘zida yangi guruh ochiladi.
- Ustunlar o‘zi topiladi: Familiya + Ism alohida yoki «F.I.O / ФИО» bitta ustunda, Telefon, Ota-ona telefoni, Tug‘ilgan sana. Sarlavhasiz ro‘yxat, sarlavhadan oldingi qatorlar, «Итого/Jami» qatori, bir nechta varaq ham to‘g‘ri o‘qiladi.
- Telefoni yo‘q o‘quvchilar ham qo‘shiladi; raqam keyin kiritiladi. Telefonlar +998 XX XXX XX XX ko‘rinishiga keltiriladi.
- Bazada bor o‘quvchi takror yaratilmaydi: tanlangan guruhga qo‘shiladi (telefoni bo‘sh bo‘lsa, fayldagisi yoziladi).

## 1.5.1 — 2026-11-30

- Demo rejimida Avto-SMS bo‘limi namuna ko‘rinishda: ulangan telefon, bugungi statistika, sozlamalar va SMS tarixi (tugmalar ishlamaydi).
- Avto-SMS: yuklab olish havolasi «O‘quv Markaz SMS ilovasini yuklab olish» deb yoziladi (fayl manzili ko‘rinmaydi).
- Telefonda filial tanlovida «Barcha filiallar» o‘rniga «Hammasi» — yozuv kesilmaydi.

## 1.5.0 — 2026-11-26

Avto-SMS: eslatmalar markaz telefonidagi SIM kartadan avtomatik ketadi.

- Yangi «Avto-SMS» bo‘limi: rozilik, 3 qadam (ilovani yuklab olish — kompyuterda QR kod, ruxsat berish, 6 xonali ulash kodi), telefon holati (model, onlayn, SIM), bugungi statistika, sozlamalar va 100 tagacha tarix.
- Avtomatik qarz eslatmasi: har kuni 10:00 dan keyin, muddati tanlangan kunlarga (1, 3, 7, 14, 30) o‘tganlarga; bir odamga 3 kunda ko‘pi bilan 1 ta. Kunlik limit, ish vaqti va matn sozlanadi.
- Xabarlar oynasida birinchi variant: «Avtomatik yuborish (telefon orqali)». Nusxalash va Telegram o‘zgarmadi.
- O‘quvchi kartasida «Avto-SMS yuborilmasin» tugmasi.
- Navbatdagi SMS’ni bekor qilish, telefonni uzish; telefondagi ilova eski bo‘lsa — «Yangi versiya chiqdi» kartasi.
- Tarifda bo‘lmasa bo‘lim qulflangan; iPhone’da «faqat Android telefon orqali ishlaydi».
- Server yangilanishi shart: SOZLASH.md, 7-bo‘lim.

## 1.4.1 — 2026-11-22

- Eski versiyada ro‘yxatdan o‘tgan va ma’lumoti hali serverga yuklanmagan markazga boshqa qurilmadan kirilsa, «Login yoki parol noto‘g‘ri» o‘rniga nima qilish kerakligi yoziladi.
- Admin: bunday markazga yangi parol yuborilganda ogohlantirish chiqadi.
- Kirish oynasidagi «Bu mening qurilmam emas» belgisi oddiy o‘lchamda.

## 1.4.0 — 2026-11-22

Istalgan qurilmadan kirish.

- Ma’lumotlar serverda ham saqlanadi (sotuvchining Google Drive'i). Boshqa kompyuter yoki telefonda login va parol bilan kirilsa, markazning hamma ma’lumoti yuklanadi.
- Bir nechta qurilma bir vaqtda: har bir yozuv alohida birlashtiriladi, bir yozuvni ikki joyda o‘zgartirilsa — oxirgisi qoladi. Internet yo‘qda o‘zgarishlar navbatda kutadi.
- Mavjud mijozlar: dastur yangi versiyada birinchi ochilganda qurilmadagi ma’lumot avtomatik serverga yuklanadi, hech narsa o‘chmaydi.
- «Bu mening qurilmam emas» belgisi: chiqishda ma’lumot o‘sha brauzerdan o‘chiriladi.
- Boshqa qurilmadan «Parolni unutdim»: rahbar logini bilan so‘rov; sotuvchi yuborgan yangi parol hamma qurilmada ishlaydi.
- Yangi qurilmada birinchi «Kirish» oynasi ochiladi. Sozlamalar → Ma’lumotlarda bulut holati ko‘rinadi.
- Zaxiradan tiklash markazning barcha qurilmalariga tarqaladi.
- Server yangilanishi shart: SOZLASH.md, 6-bo‘lim.

## 1.3.2 — 2026-11-21

Xavfsizlik va ishonchlilik.

- Obuna tekshiruvini aylanib o‘tish yopildi: «bilim.akmal» loginli xodim yoki zaxira faylidagi `demo: true` endi markazni demo qilib qo‘ymaydi.
- Demo rejim 3 kun ishlaydi, keyin ro‘yxatdan o‘tish taklif qilinadi (demo’ni haqiqiy ish uchun bepul ishlatib bo‘lmaydi).
- Brauzer xotirasi to‘lsa, qizil ogohlantirish chiqadi (avval ma’lumot jim-jit yo‘qolardi). Sozlamalar → Ma’lumotlarda band joy ko‘rinadi. Joy yetmasa, eski arxiv nusxasi o‘chiriladi.
- Brauzerdan «doimiy xotira» so‘raladi: ma’lumot o‘z-o‘zidan o‘chirilmaydi.
- Server: jadvalga formula yozib bo‘lmaydi; ro‘yxatdan o‘tishda spam cheklovi (soatiga 30, bir raqamdan kuniga 1); o‘qilmagan yangi parol 24 soatdan keyin eskiradi; to‘lov summasi chekdagi summa bilan ham solishtiriladi; holat so‘rovi kamroq jadval o‘qiydi.
- Admin panel: parol o‘rniga 6 soatlik sessiya kaliti. Begona odam noto‘g‘ri parol terib blok qo‘zg‘atsa ham, ochiq panel ishlayveradi. «Chiqish» sessiyani serverda ham yopadi.
- Admin panel: ishlamay qolgan eski «Rahbar parolini tiklash» bo‘limi olib tashlandi.

## 1.3.0 — 2026-11-10

- «Parolni unutdim» chati: rahbar kirish oynasida tugmani bosadi, sotuvchi bilan chat ochiladi va so‘rov avtomatik yuboriladi.
- Admin panelda bildirishnomalar qo‘ng‘iroqchasi: qaysi markaz yozgani, rahbar, telefon va login. Sotuvchi chatda javob yozadi yoki «Yangi parol yuborish» qiladi — parol markaz qurilmasida avtomatik o‘rnatiladi va chatda bir marta ko‘rinadi.
- (1.2.0 dagi tiklash kodi o‘rniga.)

## 1.1.0 — 2026-11-09

- Tariflar: Start 100 000 so‘m (100 tagacha o‘quvchi), Standart 150 000 so‘m (300 tagacha), Premium 200 000 so‘m (cheksiz, bir nechta filial).
- Online to‘lov TezCheck orqali: Click, Payme, Uzcard/Humo. Markaz Sozlamalar → Obuna yoki muddat tugagan oynadan tarif va muddatni tanlab to‘laydi; to‘lovdan keyin obuna o‘zi uzayadi.
- Tarif chegarasi: limitdan ortiq o‘quvchi va (Premium’dan boshqa tariflarda) ikkinchi filial qo‘shib bo‘lmaydi. Bepul sinovda cheklov yo‘q.
- Admin panel: shu oy va o‘tgan oy tushumi, to‘lovlar ro‘yxati, tarifni o‘zgartirish, naqd/kartaga to‘lovni qo‘lda qabul qilish.

## 1.0.0 — 2026-11-08

Birinchi ommaviy versiya.

- Ro‘yxatdan o‘tish (markaz o‘z login va parolini o‘ylab topadi), 14 kun bepul sinov.
- Kirish: login + parol. Xodimlar: rahbar login, 8 xonali parol va lavozim beradi (direktor, administrator, sotuv menejeri, kassir, o‘qituvchi).
- Bo‘limlar: Bosh sahifa, Statistika, Qabulxona, Davomat, Diqqat, Xabarlar, So‘rovlar, Lidlar, Kurslar, Guruhlar, Dars jadvali, Uy vazifalari, To‘lovlar, Qarzdorlar, Kassa, Chegirmalar, Mavsumlar, O‘qituvchilar, Filiallar, Sozlamalar.
- To‘lov: oylik yoki har dars uchun, chegirmalar, qaytarish, chek.
- O‘quvchilarni CSV/Excel’dan import: guruhlar kun va vaqti bilan avtomatik ochiladi.
- Zaxira olish va tiklash (JSON), CSV eksport.
- Markazlar serveri (Google Sheets) va sotuvchi uchun admin sayt: barcha markazlar, bloklash, obunani uzaytirish, markazga xabar, izoh.
- Dastur har ochilganda va har 10 daqiqada holatni tekshiradi; internet kerak.
- Bir telefon raqamiga qayta bepul sinov berilmaydi.
