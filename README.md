# Batakhane

Arkadaşlarla online gömmeli batak (3 kişi), koz maça (4 kişi) ve eşli batak (4 kişi).
Oyun sonunda skor tablosu: 1. **Kink**, 2. **Barnahçı**, sonuncu **Gavaşlayan**.
Vale ile el alana **"Bacağa İş Yazdı ya"**, kızı atıp eli alamayana **"Kızını SİKTİRTİ"** kartı çıkar.

## Nasıl oynanır

1. Siteye gir, adını yaz, oyunu ve el sayısını seçip **Oda aç**.
2. **Davet linkini kopyala** ve arkadaşlarına gönder (ya da 4 harfli oda kodunu söyle).
3. Herkes oturunca oda sahibi **Oyunu başlat**'a basar.

## Tek bilgisayarda denemek

Her tarayıcı sekmesi ayrı bir oyuncudur. Bir sekmede oda aç, davet linkini kopyala,
yeni sekmelere yapıştırıp farklı isimlerle katıl.

## Geliştirme

```bash
npm install
npm run dev      # sunucu :3001, arayüz :5173
npm test         # kurallar, odalar ve tam oyun simülasyonları
npm run typecheck
```

- `src/`: oyun motoru (kurallar, puan, özel kartlar, lakaplar)
- `server/`: Socket.IO sunucusu ve oda yönetimi (kimse başkasının kartını göremez)
- `client/`: React arayüzü

## Yayına alma (Render, ücretsiz)

1. [render.com](https://render.com)'da GitHub hesabınla giriş yap.
2. **New → Blueprint** seç, bu repoyu bağla. `render.yaml` ayarları otomatik okur.
3. Bitince `https://batakhane-xxxx.onrender.com` gibi bir adres verir. Arkadaşlarına bu linki gönder.

Not: Ücretsiz planda site 15 dakika boş kalınca uyur, ilk açılış 30-60 saniye sürebilir.
Odalar şimdilik bellekte tutulur; sunucu yeniden başlarsa süren oyunlar sıfırlanır.
