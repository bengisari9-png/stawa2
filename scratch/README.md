# Stawa: Yanlışından öğren

Stawa, ortaokul öğrencileri için bir çalışma ve takip platformudur. Öğrenci yanlış yaptığında **hangi kavramı karıştırdığını** hemen görür, benzer bir soruyla tekrar dener ve bir hafta içinde aynı soruyla yeniden karşılaşır. Veli ise öğretmenin verdiği tek kullanımlık kodla yalnızca kendi çocuğunun ilerlemesini, erişilebilir bir haftalık raporla takip eder.

**Tema:** Öğrenmeyi Yeniden Tasarla

## Hemen dene

### 1. İnternet sürümü (her cihaz, yapay zekâ dahil)

**Adres:** https://stawa.onrender.com

Ücretsiz planda çalışır: 15 dakika kimse girmezse uyur, sonraki ilk açılış yaklaşık 1 dakika sürer ve demo verileri ilk hâline döner.

Bilgisayar, Mac, tablet ya da telefondan açılır; hiçbir şey kurmak gerekmez. "Demo öğrenciyle dene" ve "Demo veliyle dene" düğmeleriyle tek tıkla girilir. Yapay zekâ (Hatamı Açıkla, Konuyu Anlat, Asistan) GroqCloud üzerinden çalışır. Kurulum adımları: [YAYINLAMA.md](YAYINLAMA.md)

### 2. Bilgisayar sürümü (Windows)

1. Depoyu indirip klasöre çıkarın.
2. `yanlisima-gore-quiz` klasöründeki **`baslat.bat`** dosyasına çift tıklayın. Tarayıcıda `http://localhost:8765` açılır.
3. Yapay zekâ için iki seçenek var: `.env` dosyasına Groq anahtarı yazmak ([YAYINLAMA.md](YAYINLAMA.md), 1. adım) ya da `kur-yapay-zeka.bat` ile yerel Ollama kurmak. İkisi de yoksa uygulama kayıtlı hazır açıklamalarla çalışır.

Ayrıntılar ve telefonlardan bağlanma: [KURULUM.md](yanlisima-gore-quiz/KURULUM.md)

## Demo hesapları

| Rol | Giriş | Parola |
|---|---|---|
| Öğrenci (Elif) | Atatürk Ortaokulu, no 412 | demo123 |
| Öğrenci, KVKK onayı yok (Zeynep) | Atatürk Ortaokulu, no 105 | eski123 |
| Veli (Ayşe) | veli.yilmaz@demo.local | veli123 |

Kullanılmamış öğretmen eşleştirme kodu: `OGR-2026-MERT`

## Özellikler

| Özellik | Ne yapar |
|---|---|
| Yanlışıma göre quiz | Her yanlış şıkkın kendi kavram yanılgısı açıklaması var; ardından benzer bir tekrar sorusu gelir |
| Hatamı açıkla ve Konuyu anlat | Yapay zekâ (internette GroqCloud openai/gpt-oss-20b, bilgisayarda isteğe göre Ollama) kısa Türkçe açıklama yapar; modele yalnızca konu, soru, cevaplar ve sınıf düzeyi gider |
| Sınav karnesi | Ders ve konu bazında doğru, yanlış, boş, net; sınıf ortalaması, önceki sınava göre değişim, en zayıf 3 konu |
| Yanlışlarım | Tüm sınav ve test yanlışları; "Nerede karıştı?" açıklaması ve benzer soru |
| Haftalık tekrar | Son 7 günün yanlışları yeniden sorulur; hatırlanmayanlar açık kalır |
| Yapay zekâ asistanı | Cevabı hemen vermeyen, ipucuyla yönlendiren öğretmen asistanı |
| Odak zamanı | Ayarlanabilir odak ve mola süresi, tam ekran, haftalık grafik |
| Ders sırasında izinli uygulamalar | Veli seçer; odak sırasında diğerleri kilitlenir, uygulamadan çıkışlar sayılır |
| Erişilebilir haftalık veli raporu | Sade dilli özet, sesli dinleme, büyük yazı, yüksek kontrast, ekran okuyucu uyumu |
| KVKK ve açık rıza | Ayrı öğrenci ve veli aydınlatma metinleri, onay kayıtları, değiştirilebilir rıza tercihleri |
| Yetki kontrolü | Öğrenci veli sayfasına, veli bağlı olmadığı öğrenciye erişemez |

## Teknik yapı

- `yanlisima-gore-quiz/server.ps1`: PowerShell ile yazılmış HTTP sunucu ve API (ek kurulum gerektirmez)
- `yanlisima-gore-quiz/public/`: arayüz (saf HTML, CSS, JavaScript; gömülü yazı tipleri)
- `yanlisima-gore-quiz/data/seed.json`: demo verileri; çalışma verisi `data/db.json` içinde oluşur
- `yanlisima-gore-quiz/Dockerfile` ve `render.yaml`: Render yayını (PowerShell 7, tek web servisi)
- `yanlisima-gore-quiz/tools/build-static.ps1`: yapay zekâsız, sunucusuz tarayıcı demosu üretir (isteğe bağlı)
- Proje devir belgesi: [handoff.md](yanlisima-gore-quiz/handoff.md)
