# Stawa'yı başka bir bilgisayarda çalıştırma

Stawa, Windows 10 ve 11'de ek program kurmadan çalışır. Gereken her şey (sunucu, sayfalar, yazı tipleri, demo verileri) bu klasörün içindedir.

## 1. Klasörü kopyala

`yanlisima-gore-quiz` klasörünün tamamını USB belleğe, Google Drive'a ya da zip olarak e-postayla diğer bilgisayara aktar. Klasörü masaüstü gibi bir yere çıkar. Zip'in içinden doğrudan çalıştırma; önce "Tümünü ayıkla" de.

## 2. Başlat

`baslat.bat` dosyasına çift tıkla.

- Siyah bir pencere açılır ve birkaç saniye sonra tarayıcıda Stawa açılır: **http://localhost:8765**
- Pencereyi kapatırsan Stawa da kapanır.
- Windows "Bilinmeyen yayımcı" ya da SmartScreen uyarısı verirse **Ek bilgi → Yine de çalıştır** de.
- Windows Güvenlik Duvarı izin sorarsa **İzin ver** de.

Demo hesapları:

| Rol | Giriş |
|---|---|
| Öğrenci | "Demo öğrenciyle dene" düğmesi (Elif, no 412, parola demo123) |
| Veli | "Demo veliyle dene" düğmesi (veli.yilmaz@demo.local, parola veli123) |

## 3. Yapay zekâyı kur (isteğe bağlı, bir kez)

"Hatamı açıkla" ve "Asistan" yapay zekâ kullanır. Kurulu değilse uygulama hazır açıklamalarla çalışmaya devam eder.

`kur-yapay-zeka.bat` dosyasına çift tıkla. Ollama'yı kurar ve hızlı Türkçe modeli (yaklaşık 2,5 GB) indirir. Bir kez internet gerekir; sonra internetsiz çalışır. Bitince `baslat.bat` ile yeniden aç.

Bilgisayarın en az 8 GB belleği olması önerilir.

## 4. Telefonlardan açmak (isteğe bağlı)

Jüri ya da öğrenciler aynı Wi-Fi'deki kendi telefonlarından açabilsin istiyorsan:

1. `ag-paylasimini-ac.bat` dosyasına çift tıkla ve yönetici iznine **Evet** de (bir kez yeterli).
2. `baslat.bat` ile Stawa'yı aç. Siyah pencerede `http://192.168.x.x:8765` gibi bir adres yazar.
3. Telefonda bu adresi aç.

Okul veya etkinlik ağları cihazların birbirini görmesini engelleyebilir. O zaman telefonundan kişisel erişim noktası (hotspot) açıp bilgisayarı ona bağlamak en kolay çözümdür.

İşin bitince `ag-paylasimini-kapat.bat` ile izni geri alabilirsin.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| "Port kullanımda" yazıyor | Stawa zaten açık. Açık olan siyah pencereyi kapat ya da tarayıcıda http://localhost:8765 adresine git. |
| Tarayıcı açılmadı | Tarayıcıyı kendin aç ve http://localhost:8765 yaz. |
| Demo verilerini sıfırlamak istiyorum | Stawa'yı kapat, `data\db.json` dosyasını sil, yeniden başlat. |
| Yapay zekâ cevap vermiyor | Sistem tepsisinde Ollama simgesi olmalı. Yoksa Başlat menüsünden Ollama'yı aç. |
| Farklı port kullanmak istiyorum | Komut isteminde `set STAWA_PORT=8790` yazıp aynı pencereden `baslat.bat` çalıştır. |
