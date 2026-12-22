WALL STREET LAB - YEREL AĞ KURULUMU

GEREKSİNİMLER
- Sunucu bilgisayarda Node.js 18 veya üzeri kurulu olmalı.
- Sunucu bilgisayar ve oyuncular aynı Wi-Fi / yerel ağda olmalı.
- İlk kurulumda internet bağlantısı gerekir; npm paketlerini indirir.

BAŞLATMA
1. ZIP dosyasını çıkarın.
2. Klasörü açın.
3. Windows'ta klasörün içinde adres çubuğuna cmd yazıp Enter'a basın.
   Mac'te Terminal açıp bu klasöre cd ile gidin.
4. Şu komutları çalıştırın:
   npm install
   npm start
5. Terminalde yazan http://192.168.x.x:3000 benzeri yerel ağ adresini bulun.
6. Bu adresi sınıfa verin veya ekrana yansıtıp QR kod oluşturun.
   Öğrenciler telefonlarından aynı adrese girer.
7. Ana ekranda oyun türünü seçin, yönetici PIN'ini girip oda açın.
8. Oda kodunu öğrencilerle paylaşın. Öğrenciler aynı sayfada oda kodu ve adlarıyla katılır.

YÖNETİCİ
- Varsayılan PIN: 2520
- PIN'i değiştirmek için:
  Windows PowerShell: $env:ADMIN_PIN="yeniPIN"; npm start
  Mac/Linux: ADMIN_PIN="yeniPIN" npm start
- Oda açan tarayıcı yönetici ekranıdır. Başlat, haber yayınla/tur ilerlet ve bitir kontrolleri buradadır.
- İki oyun birbirinden bağımsız odalarda çalışır. İsterseniz iki farklı oyun odası açabilirsiniz.

AĞ / GÜVENLİK
- Windows Güvenlik Duvarı Node.js için özel ağlarda erişim izni isterse izin verin.
- Yalnızca güvendiğiniz yerel ağda kullanın. Bu demo internete açık sunucu olarak tasarlanmamıştır.
- Oyuncu sayısı oda başına 100 ile sınırlandırılmıştır.
- Oyun verileri sunucu belleğinde tutulur; sunucu kapanırsa odalar ve skorlar silinir.
- Para ve fiyatlar tamamen sanaldır; gerçek yatırım tavsiyesi veya gerçek işlem değildir.

OYUN KURALLARI
IPO: Oyuncular 100.000 TL sanal nakitle başlar. Nova Teknoloji hissesi 10 TL'den açılır. Yönetici haber yayınlayıp hisse fiyatını yüzde olarak değiştirir. Oyuncular hisse alıp satabilir.
Büyük Yatırım Yarışı: Oyuncular 1.000.000 TL sanal nakitle başlar. Hisse, altın, tahvil, fon ve nakit varlıkları 100 TL birim fiyatla başlar. Yönetici her haberle varlık fiyatlarını yüzde olarak değiştirir. Oyuncular alım-satım yapar.
