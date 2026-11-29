# Stawa'yı internete açma rehberi (GroqCloud + Render)

Bu rehber Stawa'yı herkesin telefondan ve bilgisayardan açabileceği bir web sitesine dönüştürür. Yapay zekâ özellikleri (Hatamı Açıkla, Konuyu Anlat, Asistan) bu sürümde **GroqCloud** üzerinden çalışır. Sizin bilgisayarınızın ya da Ollama'nın açık olması gerekmez.

Adımlar küçük gruplar hâlinde. Her grubu bitirince bir sonrakine geçin.

---

## 1. Groq API anahtarı (yaklaşık 3 dakika, ücretsiz)

1. https://console.groq.com adresine gidip Google ya da e-posta ile hesap açın.
2. Sol menüden **API Keys → Create API Key** deyin. Ad olarak `stawa` yazın.
3. Çıkan anahtarı kopyalayın. `gsk_` ile başlar ve **yalnızca bir kez gösterilir**.
4. Anahtarı kimseyle paylaşmayın, ekran görüntüsü almayın, GitHub'a ya da sohbete yapıştırmayın.

### Bilgisayarınızda denemek için

1. Şu dosyayı Not Defteri ile açın (dosya gizli değildir, adı noktayla başlar):

   `C:\Users\pc\Desktop\scratch\yanlisima-gore-quiz\.env`

2. Şu satırı bulun:

   `GROQ_API_KEY=gsk_BURAYA_ANAHTARINIZI_YAPISTIRIN`

3. Eşittirden sonraki yer tutucuyu silip kendi anahtarınızı yapıştırın. Satır `GROQ_API_KEY=gsk_...` gibi görünmeli; tırnak işareti ya da boşluk koymayın. Kaydedin.
4. Açık Stawa penceresini (siyah pencere) kapatın, ardından `yanlisima-gore-quiz\baslat.bat` dosyasına çift tıklayın.
5. Siyah pencerede `Yapay zeka: GroqCloud (openai/gpt-oss-20b)` yazısını görmelisiniz.

`.env` dosyası GitHub'a gönderilmez; bu, `.gitignore` ile engellenmiştir.

---

## 2. GitHub'da özel depo (yaklaşık 5 dakika, ücretsiz)

1. https://github.com adresinde hesabınız yoksa açın.
2. Sağ üstteki **+ → New repository** deyin.
   - Repository name: `stawa`
   - **Private** seçin.
   - "Add a README", ".gitignore" ve "license" seçeneklerini **boş bırakın** (bunlar projede zaten var).
   - **Create repository** deyin.
3. Bilgisayarı GitHub'a bağlamak için bir kez giriş yapmanız gerekiyor. Claude'a "GitHub girişini başlat" deyin; terminalde bir kod gösterilir. O kodu tarayıcıda açılan GitHub sayfasına girin. Parolanızı yalnızca GitHub'ın kendi sayfasına yazın.
4. Gönderme işini Claude yapar. Gönderilmeden önce `.env`, `data/db.json` ve zip dosyalarının dışarıda kaldığı kontrol edilir.
5. Hocanızı eklemek için: depo sayfasında **Settings → Collaborators → Add people** deyip hocanın GitHub kullanıcı adını yazın.

---

## 3. Render'da web servisi (yaklaşık 10 dakika)

1. https://render.com adresinde **GitHub ile giriş yapın** ve Render'ın `stawa` deposunu görmesine izin verin.
2. **New → Web Service** deyin ve `stawa` deposunu seçin.
3. Ayarları **tam olarak** şöyle girin:

| Alan | Değer |
|---|---|
| Name | `stawa` (adres `https://stawa.onrender.com` gibi olur; ad alınmışsa Render ek getirir) |
| Language / Runtime | **Docker** |
| Branch | `main` |
| Region | **Frankfurt (EU Central)** |
| Root Directory | `yanlisima-gore-quiz` |
| Dockerfile Path | `./Dockerfile` (varsayılan) |
| Build Command | Docker'da yoktur; Render `Dockerfile`'ı kendisi derler |
| Start Command / Docker Command | **Boş bırakın**. `Dockerfile` içindeki komut kullanılır: `pwsh -NoLogo -NoProfile -File /app/server.ps1` |
| Health Check Path | `/api/health` |
| Instance Type | **Free** (seçilen plan; ayrıntılar aşağıda "Plan ve ücret" bölümünde) |

4. **Environment Variables** bölümüne şunları ekleyin:

| Ad | Değer | Değer nereden gelir |
|---|---|---|
| `GROQ_API_KEY` | `gsk_...` | 1. adımdaki Groq anahtarınız. Yalnızca buraya yazın |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Sabit |
| `AI_PROVIDER` | `groq` | Sabit |
| `STAWA_SECURE_COOKIE` | `1` | Sabit (çerezler yalnızca HTTPS'te gönderilir) |
| `AI_RATE_LIMIT` | `20` | Öğrenci başına, 10 dakikada en fazla istek |
| `AI_RATE_WINDOW_SECONDS` | `600` | Sabit |
| `PORT` | `10000` | Sabit (Render bunu kendisi de verir) |

5. **Disk:** Free planda disk eklenemez; bu adımı atlayın. İleride Starter plana geçerseniz **Advanced → Add Disk** ile ekleyin ve `STAWA_DATA_DIR` = `/app/storage` değişkenini de girin:

| Alan | Değer |
|---|---|
| Name | `stawa-data` |
| Mount Path | `/app/storage` |
| Size | `1 GB` |

6. **Create Web Service** deyin. İlk derleme 3–6 dakika sürer. **Logs** sekmesinde `Stawa sunucusu calisiyor (port 10000)` ve `Yapay zeka: GroqCloud (openai/gpt-oss-20b)` satırlarını görünce adres hazırdır.

Bu ayarların aynısı depodaki `render.yaml` dosyasında da var. İsterseniz **New → Blueprint** ile tek seferde de kurabilirsiniz.

---

## Plan ve ücret (Render'ın sitesinden, Kasım 2026)

**Seçilen plan: Free.** Uygulama ücretsiz çalışır; kayıtlar yeniden başlatma, uyuma ve yeni yayın sonrasında demo hâline döner.

| Seçenek | Aylık | Verilerin kalıcılığı | Not |
|---|---|---|---|
| **Free** | 0 USD | **Kalıcı değil.** 15 dakika kimse girmezse uyur; uyanınca, yeniden başlayınca ya da her yeni yayında veriler `seed.json`'daki demo hâline döner | Uyandıktan sonra ilk açılış yaklaşık 1 dakika sürer. Disk eklenemez |
| **Starter + 1 GB disk** (ileride kalıcı kayıt gerekirse) | 7 USD + 0,25 USD = **7,25 USD** | **Kalıcı.** Kayıtlar, çalışma oturumları ve sonuçlar yeniden başlatma ve yeni yayınlardan sonra da korunur | Uyumaz. Disk günlük yedeklenir, yedekler 7 gün saklanır. Yayın sırasında birkaç saniye kesinti olur |

- **Yalnızca jüriye kısa bir gösterim** yapılacaksa Free yeterlidir. Gösterimden birkaç dakika önce adresi bir kez açıp uyandırın. Gösterim sırasında oluşan veriler 15 dakika sessizlikten sonra silinir.
- **Hoca ya da öğrenciler günlerce kullanacaksa** Starter + disk gerekir. Ücretli planı seçmeden önce Claude'a onay verin; kendiliğinden seçilmez.
- **Groq:** Ücretsiz planda yalnızca dakika ve gün başına istek sınırı vardır (hesabınızdaki **Settings → Limits** sayfasında görünür). Ücretli kullanımda bu model 1 milyon giriş kelime parçası için 0,075 USD, 1 milyon çıkış için 0,30 USD'dir; bir açıklama bunun çok küçük bir kısmıdır.

---

## Veritabanı

- Ayrı bir veritabanı kurmanız **gerekmez**. Stawa tek bir JSON dosyası (`db.json`) kullanır. Bu dosya SQLite değildir.
- İlk açılışta `data/seed.json` dosyasındaki **hayali** demo hesaplarıyla oluşturulur: Elif, Zeynep, Mert ve veli Ayşe. Gerçek kişiler değildir.
- Sunucu her açılışta eksik tabloları ekler ve aydınlatma metni sürümü değiştiyse yeni metni yükler. Ayrıca bir "migration" komutu çalıştırmanız gerekmez.
- Kayıt güvenli yapılır: önce geçici dosyaya yazılır, sonra yer değiştirilir. Böylece yazma sırasında kapanma olsa bile dosya bozulmaz.
- Free planda bu dosya geçicidir. Starter planda `/app/storage` diskinde kalıcıdır.

## Zamanlanmış bildirimler

Stawa'da zamanla çalışan bir hatırlatıcı yoktur. Veli panelindeki bildirimler örnek kayıtlardır; "10 dakika geç kalırsa haber ver" kuralı yalnızca metinde geçer, uygulanmaz. İleride eklenirse:

- Free planda servis uyuduğu için zamanında çalışmaz.
- Starter planda çalışır, ama yeniden başlatma anında bekleyen bir hatırlatma kaçabilir. Saati kesin olması gereken hatırlatmalar için Render **Cron Job** (ücretli) ya da dış bir zamanlayıcı gerekir.

---

## Yayından sonra test listesi (ikinci bir cihazdan)

Bilgisayarınızda Stawa'yı **ve** Ollama'yı kapatın, sonra telefondan Render adresini açın:

1. **Öğrenci girişi:** "Demo öğrenciyle dene", panel açılmalı.
2. **Hatamı açıkla:** Teste başla, ilk soruda 2/5'i seç, düğmeye bas. Kutuda **"Yapay zekâ · GroqCloud"** etiketi görünmeli.
3. **Konuyu anlat:** Aynı yerde, aynı etiketle.
4. **Çalışma oturumu kaydı:** Odak sekmesinde 15 dakikalık oturum başlatıp "Bitir" deyin, ya da testi sonuna kadar çözün.
5. **Kalıcılık (yalnızca Starter):** Render'da **Manual Deploy → Restart service** deyin. Yeniden girince karnedeki test sonucu ve odak dakikaları duruyor olmalı.
6. **Veli:** Çıkış yapıp "Demo veliyle dene", "Haftalık raporu aç".

Bir adım hata verirse Render'daki **Logs** sekmesinden son 30 satırı kopyalayıp Claude'a gönderin. Anahtar loglara yazılmaz.

## Bilgisayarda geliştirme

- `yanlisima-gore-quiz\baslat.bat`: `http://localhost:8765` adresini açar.
- `.env`'de Groq anahtarı varsa Groq kullanılır. Yoksa ya da `AI_PROVIDER=ollama` yazılırsa yerel Ollama kullanılır.
- Yapay zekâ ulaşılamazsa her yerde **"Kayıtlı hazır açıklama"** etiketiyle saklı açıklama gösterilir; puanlama her zaman uygulamadaki cevap anahtarıyla yapılır.
