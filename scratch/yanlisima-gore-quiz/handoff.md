# Stawa — Proje Devir Belgesi (Handoff)

> **Proje:** Stawa — Öğrenmeyi Yeniden Tasarla  
> **Tarih:** 29 Kasım 2026  
> **Durum:** Hackathon demo sürümü, geliştirmeye hazır

---

## 1. Proje Nedir?

Stawa, eğitim hackathonu için geliştirilen bir çalışma ve takip platformudur. Öğrenci kesirlerle ilgili üç soruluk bir test çözer; yanlış yaptığı soruda anında kısa açıklama, yerel yapay zekâ (Ollama `qwen3:4b`) ile kişiselleştirilmiş hata analizi ve benzer bir pekiştirme sorusu alır. Veli ise yetkili öğretmenin tek kullanımlık koduyla yalnızca kendi öğrencisinin programını ve bildirimlerini takip eder.

**Tema:** Öğrenmeyi Yeniden Tasarla  
**Tasarım kararları:** Renkli ve motive edici (2B), Lacivert + Kırık Beyaz + Turkuaz (3A), Açık tema / Telefon öncelikli / Girişte Bugünkü Program (4A)

---

## 2. Dosya Yapısı

```
yanlisima-gore-quiz/
├── baslat.bat                 # Çift tıkla: sunucu + tarayıcı açılır
├── server.ps1                 # PowerShell HTTP sunucu (tüm API'ler + yetki kontrolü)
├── index.html                 # Eski bağımsız tek dosya quiz (artık /ogrenci paneli kullanılıyor)
│
├── data/
│   ├── seed.json              # İlk kurulum verileri (kullanıcılar, KVKK metinleri, eşleştirme kodları)
│   └── db.json                # Çalışma zamanı veritabanı (sunucu ilk açılışta seed'den oluşturur)
│
├── public/
│   ├── styles.css             # Paylaşılan stiller (tüm sayfalar kullanır)
│   ├── app.js                 # Kimlik doğrulama, KVKK modal, panel mantığı
│   └── quiz.js                # Yanlışıma Göre Quiz motoru + Hatamı Açıkla AI bağlantısı
│
└── views/
    ├── welcome.html           # Karşılama: Öğrenci Girişi / Veli Girişi kartları
    ├── student-login.html     # Öğrenci giriş formu + demo düğmesi
    ├── student-register.html  # Öğrenci kayıt formu + KVKK onay + açık rıza tercihleri
    ├── parent-login.html      # Veli giriş formu + demo düğmesi
    ├── parent-register.html   # Veli kayıt formu + eşleştirme kodu + KVKK onay
    ├── kvkk.html              # Tam sayfa KVKK aydınlatma metni (öğrenci/veli sekmeleri)
    ├── kvkk-ack.html          # İlk giriş KVKK onay ekranı (mevcut hesap, kayıt yok)
    ├── student-panel.html     # Öğrenci çalışma paneli (program + quiz)
    ├── parent-panel.html      # Veli paneli (bağlı öğrenci program + bildirim + sonuçlar)
    ├── profile.html           # Profil ve Ayarlar (açık rıza tercihleri + KVKK kayıtları)
    └── forbidden.html         # 403 erişim reddedildi sayfası
```

---

## 3. Nasıl Çalıştırılır

### Hızlı Başlatma

```
baslat.bat
```

dosyasına çift tıklayın. Sunucu `http://localhost:8765` adresinde başlar ve tarayıcı otomatik açılır.

### Manuel Başlatma (PowerShell)

```powershell
cd C:\Users\pc\Desktop\scratch\yanlisima-gore-quiz
powershell -NoProfile -ExecutionPolicy Bypass -File server.ps1
```

Tarayıcıda `http://localhost:8765` adresini açın.

### Veritabanını Sıfırlama

`data/db.json` dosyasını silin. Sunucu bir sonraki başlatmada `seed.json`'dan yeniden oluşturur.

```powershell
Remove-Item .\data\db.json -ErrorAction SilentlyContinue
```

### Ollama + qwen3:4b (Yapay Zekâ Desteği)

**Hatamı Açıkla** düğmesi canlı çalışması için Ollama'nın arka planda açık olması gerekir.

| Adım | Komut |
|---|---|
| Ollama aç | Windows sistem tepsisinde Ollama simgesine tıkla veya `ollama serve` çalıştır |
| Model kontrol | `ollama list` (çıktıda `qwen3:4b` görünmeli) |
| İlk kurulum | `ollama run qwen3:4b` (~2.5 GB indirir, bir kez yeterli) |

Ollama kapanık olsa bile uygulama çalışmaya devam eder; **Hatamı Açıkla** düğmesi otomatik olarak `Hazır açıklama` etiketiyle kayıtlı geri bildirimi gösterir.

---

## 4. Demo Hesapları

### Öğrenci Hesapları

| Hesap | Okul | Öğrenci No | Parola | Özel Durum |
|---|---|---|---|---|
| **Elif Yılmaz** (demo) | Atatürk Ortaokulu | 412 | `demo123` | KVKK onaylı, AI rızası açık, veli bağlı |
| **Zeynep Kaya** | Atatürk Ortaokulu | 105 | `eski123` | KVKK onayı **YOK** (ilk girişte onay ekranı test edilir) |
| **Mert Demir** | Atatürk Ortaokulu | 518 | `mert123` | KVKK onaylı, AI rızası kapalı |

### Veli Hesabı

| Hesap | E-posta | Parola | Bağlı Öğrenci |
|---|---|---|---|
| **Ayşe Yılmaz** (demo) | `veli.yilmaz@demo.local` | `veli123` | Elif Yılmaz |

### Öğretmen Tek Kullanımlık Eşleştirme Kodları

| Kod | Hedef Öğrenci | Durum |
|---|---|---|
| `OGR-412-DEMO` | Elif Yılmaz | ✅ Kullanılmış (Ayşe Yılmaz) |
| `OGR-2026-MERT` | Mert Demir | ⬜ Kullanılmamış |
| `OGR-2026-ELIF` | Elif Yılmaz | ⬜ Kullanılmamış |

---

## 5. API Uç Noktaları

### Kimlik Doğrulama & Kayıt

| Yöntem | Yol | Açıklama |
|---|---|---|
| `POST` | `/api/auth/student/login` | Okul + öğrenci no + parola ile giriş |
| `POST` | `/api/auth/student/demo` | Demo öğrenci hesabıyla tek tıkla giriş |
| `POST` | `/api/auth/student/register` | Yeni öğrenci kaydı (KVKK onayı zorunlu) |
| `POST` | `/api/auth/parent/login` | E-posta + parola ile veli girişi |
| `POST` | `/api/auth/parent/demo` | Demo veli hesabıyla tek tıkla giriş |
| `POST` | `/api/auth/parent/register` | Yeni veli kaydı (KVKK onayı zorunlu, isteğe bağlı eşleştirme kodu) |
| `POST` | `/api/auth/logout` | Oturum sonlandır |

### Kullanıcı & Tercihler

| Yöntem | Yol | Açıklama |
|---|---|---|
| `GET` | `/api/me` | Giriş yapan kullanıcının profili, KVKK kayıtları, rıza tercihleri |
| `PUT` | `/api/preferences` | Açık rıza tercihlerini güncelle |

### KVKK

| Yöntem | Yol | Açıklama |
|---|---|---|
| `GET` | `/api/kvkk/notices` | Öğrenci ve veli KVKK metinlerini getir (herkese açık) |
| `PUT` | `/api/kvkk/notice` | Taslak KVKK metin alanlarını düzenle |
| `POST` | `/api/kvkk/acknowledge` | Kullanıcının "Okudum ve anladım" beyanını kaydet |

### Paneller

| Yöntem | Yol | Yetki | Açıklama |
|---|---|---|---|
| `GET` | `/api/student/dashboard` | student | Öğrenci programı, quiz sonuçları, rıza tercihleri |
| `POST` | `/api/student/quiz-result` | student | Quiz sonucunu kaydet |
| `GET` | `/api/parent/dashboard` | parent | Bağlı öğrencilerin program + bildirim + sonuçları |
| `POST` | `/api/parent/link` | parent | Tek kullanımlık kodla öğrenci eşleştir |
| `GET` | `/api/parent/student?studentId=X` | parent | Tekil öğrenci bilgisi (bağlantı kontrolü yapılır) |

### Yapay Zekâ

| Yöntem | Yol | Yetki | Açıklama |
|---|---|---|---|
| `POST` | `/api/ai/feedback` | student + `aiFeedbackConsent` açık | Ollama qwen3:4b'ye soru, yanlış cevap ve doğru cevabı gönderir |

---

## 6. Erişim Yetki Kontrolü

Tüm yetki kontrolleri **sunucu tarafında** (server.ps1) yapılır:

| Kural | Nasıl Çalışır |
|---|---|
| **Oturum zorunluluğu** | Korumalı sayfalara ve API'lere `stawa_session` çerezi olmadan erişilirse giriş sayfasına yönlendirilir |
| **Rol kontrolü** | Öğrenci → `/veli` adresine girerse **403 Forbidden** sayfası döner. Veli → `/ogrenci` adresine girerse aynı şekilde reddedilir |
| **KVKK ön koşulu** | KVKK onayı olmayan kullanıcı paneline yönlendirilmez, önce `/kvkk-onay` sayfasına gider |
| **Veli-öğrenci izolasyonu** | Veli yalnızca `parentLinks` tablosunda kendisine bağlı öğrencilerin verilerini görebilir. API üzerinden farklı öğrenciye erişim denenirse **403** döner |
| **AI açık rıza** | `aiFeedbackConsent` kapalıysa `/api/ai/feedback` çağrısı **403** döner ve istemci tarafında hazır açıklama gösterilir |

---

## 7. KVKK Aydınlatma ve Rıza Sistemi

### Aydınlatma Metni

- Öğrenci ve veli için **ayrı ayrı** aydınlatma metinleri hazırlandı
- Metinler `/kvkk` sayfasında ve kayıt/giriş ekranlarındaki **modal pencerede** kayıt gönderilmeden önce erişilebilir durumda
- Her bölümün `editable` ve `isIncomplete` alanları var; taslaktaki `[TAMAMLANACAK: ...]` alanları ayırt edilir
- `/kvkk` sayfasında alt kısımdaki düzenleyiciyle taslak alanlar güncellenebilir

### Kayıt Sırasında

- "KVKK Aydınlatma Metni'ni okudum ve anladım" kutusu başlangıçta **boş** gelir; işaretlenmeden kayıt gönderilemez
- Veritabanına kaydedilen bilgiler: `presentedAt` (aydınlatmanın sunulduğu zaman), `noticeVersion` (metin sürümü), `acknowledgedAt` (onay zamanı), `acknowledged: true`

### Mevcut Hesaplarda İlk Giriş

- `hasInitialKvkk: false` olan hesaplar (örn. Zeynep Kaya) girişte otomatik olarak `/kvkk-onay` sayfasına yönlendirilir
- Kullanıcı aydınlatmayı okuyup onay kutusunu işaretleyene kadar panele erişemez

### Açık Rıza Tercihleri

| Tercih Anahtarı | Özellik | Veri | Amaç |
|---|---|---|---|
| `aiFeedbackConsent` | Yapay Zekâ ("Hatamı Açıkla") | Soru metni, seçilen cevap, doğru cevap | Yerel qwen3:4b ile hata açıklaması |
| `learningAnalyticsConsent` | Kişiselleştirilmiş Çalışma Özeti | Soru sayıları, yanlış konular, puanlar | Zorlanılan alanlarda kişisel öneri |

- Her tercih kayıt sırasında ve **Profil ve Ayarlar** (`/profil`) ekranından değiştirilebilir
- Her tercihin açıklamasında hangi verinin hangi amaçla kullanıldığı yazılıdır
- Rıza verilmezse ilgili özellik devre dışı kalır (AI → hazır açıklama gösterilir)

---

## 8. Veritabanı (db.json)

Sunucu ilk açılışta `seed.json`'dan `db.json`'u oluşturur. JSON tabanlıdır ve şu tabloları içerir:

| Tablo | İçerik | Mevcut Kayıt |
|---|---|---|
| `users` | Öğrenci ve veli hesapları (tuzlanmış parola hash'i) | 4 |
| `sessions` | Aktif oturumlar | 0 (sunucu açılınca oluşur) |
| `parentLinks` | Veli–öğrenci bağlantıları | 1 (Ayşe → Elif) |
| `pairingCodes` | Öğretmen tek kullanımlık kodları | 3 (1 kullanılmış, 2 beklemede) |
| `kvkkAcknowledgements` | KVKK okuma beyanları | 3 (Elif, Mert, Ayşe; Zeynep eksik) |
| `consentPreferences` | Açık rıza tercihleri | 4 |
| `schedules` | Ders ve çalışma oturumları | 3 |
| `notifications` | Veli bildirimleri | 2 |
| `quizResults` | Quiz sonuçları | 0 (quiz tamamlandıkça eklenir) |
| `kvkkNotices` | Aydınlatma metinleri (öğrenci + veli) | 2 |
| `consentDefinitions` | Açık rıza tanımları | 2 |

---

## 9. Jüri Demosu — 2 Dakikalık Senaryo

### Akış 1: Öğrenci Girişi ve Yanlışıma Göre Quiz (90 sn)

1. `http://localhost:8765` → **Öğrenci Girişi** kartına tıkla
2. **"Öğrenci Demosunu Aç"** düğmesiyle Elif Yılmaz olarak gir
3. Panelde **"Bugünkü Program"** ve **"Kesirler Çalışma Oturumu"** kartını göster
4. **"Teste Başla"** → İlk soruda bilerek **2/5** seç
5. Açıklama kutusunu göster: "Toplamadan önce paydaları eşitle…"
6. **"Hatamı Açıkla"** düğmesine bas → `Canlı AI · qwen3:4b` etiketini göster
7. Pekiştirme sorusunda **3/4** seç → Doğru → **Devam Et**
8. Kalan iki soruyu doğru çöz → Sonuç ekranı: **İlk denemede 2 / 3 doğru**

### Akış 2: Veli Girişi ve Erişim Kontrolü (30 sn)

1. Çıkış yap → **Veli Girişi** → **"Veli Demosunu Aç"**
2. Veli panelinde yalnızca **Elif Yılmaz**'ın programını ve bildirimlerini gör
3. Adres çubuğuna `/ogrenci` yaz → **403 Erişim Reddedildi** sayfasını göster

### Kilit Cümle

> "Öğrenci yanlış yaptığında hemen açıklama ve yapay zekâ destekli hata analizi alıyor. Veli ise yalnızca yetkili öğretmenin koduyla bağlı olduğu öğrenciyi takip edebiliyor."

---

## 10. Bilinen Sınırlamalar

| Konu | Durum |
|---|---|
| `qwen3:4b` ilk çağrıda ~40 sn sürebilir | Modelin düşünme (thinking) süreci nedeniyle; sonraki çağrılar daha hızlı |
| Parola sıfırlama | Yok (hackathon kapsamı dışı) |
| Gerçek e-posta / SMS bildirimi | Yok; veli bildirimleri uygulama içi önizleme olarak gösterilir |
| Tarayıcı push bildirimi | İstemci tarafı `Notification.requestPermission()` henüz eklenmedi |
| HTTPS | Yok; yerel demo `http://localhost` üzerinden çalışır |
| Çoklu sunucu oturumu | Tek PowerShell süreci; üretim için ölçeklenmez |
| `index.html` (eski) | Artık bağımsız tek dosya quiz; `/ogrenci` paneli güncel sürümdür |

---

## 11. KVKK Taslak Metninde Tamamlanacak Alanlar

> [!IMPORTANT]
> Aşağıdaki bilgiler henüz bilinmediği için `[TAMAMLANACAK: ...]` olarak işaretlenmiştir. Hukuk danışmanı ve proje sahibi tarafından doldurulmalıdır.

| Alan | Hem Öğrenci Hem Veli Metninde |
|---|---|
| **Veri Sorumlusu** | Kurum / Okul / Şirket unvanı, MERSİS/Vergi numarası, açık adres |
| **Hukuki Sebep** | KVKK m.5/2 kapsamındaki spesifik hukuki sebepler (sözleşme ifası, meşru menfaat, hukuki yükümlülük) ve çocuk verisi için veli onay şartları |
| **Veri Aktarımı** | Canlı sunucuya geçilirse yurt içi/yurt dışı aktarım yapılacak alıcı grupları; üçüncü taraf bildirim sağlayıcıları |
| **Başvuru Bilgileri** | İlgili kişi hakları için başvuru e-postası, KEP adresi ve fiziki posta adresi |

Bu alanlar `/kvkk` sayfasındaki düzenleyiciden veya doğrudan `data/seed.json` dosyasından güncellenebilir. Veritabanını sıfırlayarak (`db.json` sil) güncel metinleri yükleyebilirsiniz.

---

## 12. Sonraki Adımlar (Stawa Tam Sürüm Planı)

Hackathon sonrası uygulamayı genişletmek isterseniz Tur 1–3'te kararlaştırılan tüm özellikler şunlardır:

- [ ] Çalışma oturumu zamanlayıcı (geri sayım, `2 / 5 soru çözüldü`, erken giriş kilidi, bitiş saatinde açık soru tamamlama)
- [ ] Tarayıcı `Web Notification` izni ve uygulama içi bildirim zili
- [ ] Veli gecikme bildirimi (10 dk kuralı, tek seferlik)
- [ ] Demo zaman ilerletme kontrolü (jüri sunumunda saati beklememek için)
- [ ] "Konuyu Anlat" düğmesi (AI ile kısa konu özeti)
- [ ] "Sesli Dinle" düğmesi (tarayıcı `SpeechSynthesis` API)
- [ ] "Etüt Talep Et" (talep oluştur + durum takibi: Beklemede → Planlandı)
- [ ] Oturum sonu mini quiz (3 soru) + ertesi gün tekrar mini quizi (3 soru)
- [ ] Haftalık Takvim sekmesi
- [ ] Ders ve çalışma oturumu ekleme formu
- [ ] Öğretmen paneli (eşleştirme kodu üretme, etüt taleplerini yönetme)
- [ ] Node.js veya Python tabanlı gerçek sunucu + SQLite veritabanı
- [ ] HTTPS ve üretim ortamına dağıtım

---

## 13. Eklenen Özellikler (29 Kasım 2026)

| Özellik | Sayfa | Not |
|---|---|---|
| Sınav karnesi ve analiz | `/ogrenci/karne` | Ders ve konu bazında doğru/yanlış/boş, net (3 yanlış 1 doğruyu götürür), sınıf ortalaması, önceki sınava göre değişim, en zayıf/güçlü 3 konu |
| Yanlışlarım + benzer soru | `/ogrenci/yanlislarim` | Her yanlışta "Nerede karıştı?" açıklaması ve benzer soru; benzer soru çözülünce "öğrenildi" olur. Quizdeki yanlışlar da buraya eklenir |
| Yanlışa göre geri bildirim | `/ogrenci` quiz | Her yanlış şıkkın kendi kavram yanılgısı açıklaması var (`misconceptions`) |
| Haftalık tekrar | `/ogrenci/tekrar` | Son 7 günün yanlışlarının aslı, şıklar karışık; ilk denemede doğru olmazsa soru açık kalır |
| Yapay zekâ asistanı | `/ogrenci/asistan` | Ollama ile sohbet; açık rıza gerekir; ipucu veren öğretmen rolü |
| Odak süresi | `/ogrenci/odak` | 15–45 dk odak, 5–15 dk mola, tam ekran, sesli uyarı, haftalık grafik |
| Ders sırasında izinli uygulamalar | `/ogrenci/odak` | Veli seçer; odak sırasında diğerleri kilitli görünür, uygulamadan çıkışlar sayılır. Gerçek telefon uygulamalarını kilitlemek için yerel mobil uygulama gerekir |
| Erişilebilir haftalık veli raporu | `/veli/rapor?ogrenci=ID` | Sade dilli özet, sesli dinleme (tr-TR), büyük yazı, yüksek kontrast, yazdırma, ekran okuyucu uyumlu tablolar |

**Başka bilgisayarlarda çalıştırma:** `KURULUM.md` dosyasına bakın. Yazı tipleri `public/fonts` içinde gömülü (internet gerekmez). `kur-yapay-zeka.bat` Ollama ve hızlı modeli kurar. `ag-paylasimini-ac.bat` (bir kez, yönetici) sonrası sunucu tüm ağ adreslerinde dinler ve aynı Wi-Fi'deki telefonlar `http://<bilgisayar-ip>:8765` ile bağlanabilir; izin yoksa yalnızca localhost'ta çalışır.

**Yapay zekâ artık sunucuyu dondurmuyor:** Ollama istekleri arka planda (runspace) çalışır; beklerken diğer sayfalar açılmaya devam eder. Sunucu açılışta modeli belleğe alır. `qwen3:4b` her cevaptan önce uzun düşündüğü için yavaştır (15 sn – 2 dk); `ollama pull qwen3:4b-instruct-2507` ile hızlı model indirilirse sunucu onu otomatik seçer. Model elle `STAWA_MODEL` ortam değişkeniyle de seçilebilir. Port `STAWA_PORT` ile değiştirilebilir.

**Yeni API'ler:** `GET /api/student/report-card`, `GET /api/student/mistakes`, `POST /api/student/mistakes/attempt`, `GET /api/student/focus`, `PUT /api/student/focus-settings`, `POST /api/student/focus-session`, `POST /api/ai/chat`, `GET /api/parent/weekly-report?studentId=`, `PUT /api/parent/app-policy`.

**Veritabanı:** Yeni tablolar (`exams`, `mistakes`, `focusSettings`, `focusSessions`, `appPolicies`, `reviewLog`) eski `db.json` dosyalarına sunucu açılışında `seed.json`'dan otomatik eklenir; demo tarihleri "kaç gün önce" olarak tutulur ve açılış gününe göre hesaplanır.

---

*Bu belge, projenin mevcut durumunu ekibe veya devralacak geliştiriciye aktarmak için hazırlanmıştır.*
