# Batakhane

Arkadaşlarla online gömmeli batak (3 kişi), koz maça (4 kişi) ve eşli batak (4 kişi).
Oyun sonunda skor tablosu: 1. **Kink**, 2. **Barnahçı**, sonuncu **Gavaşlayan**.
Vale ile el alana **"Bacağa İş Yazdı ya"**, kızı atıp eli alamayana **"Kızını SİKTİRTİ"** kartı çıkar.

## Nasıl oynanır

1. Siteye gir, **Kayıt ol** ile kullanıcı adı ve şifre oluştur.
2. **MENÜ → Batak mıdır ?** ile oyunu seç: Ağır Gömmeli, Koz Maça ya da Eşli ya.
3. **Oyuna Gel**'e bas, çıkan 4 harfli kodu arkadaşlarına gönder.
4. Arkadaşların aynı oyunun sayfasında **Kodu gir ag** kısmına kodu yazar.
5. Masadaki herkes **Hazır** deyince oyun başlar.
6. Biten oyunlar **Yaz Bozcu Gel** sayfasına yazılır: geçmiş skorlar ve her oyun için galibiyet, lakap, özel kart sayıları. Eşli ya'da eşlerin galibiyetleri ayrıca gösterilir.

## Tek bilgisayarda denemek

Aynı tarayıcıdaki sekmeler aynı hesabı kullanır. Birkaç oyuncuyla denemek için farklı tarayıcılar
ya da gizli pencere kullan, her birinde ayrı bir hesapla giriş yap.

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

## Yayına alma (Render + Neon, ikisi de ücretsiz)

Kullanıcılar ve skorlar kalıcı bir veritabanında durur. Render'ın ücretsiz sunucusu yeniden başlayınca
dosyaları siler, bu yüzden veritabanı için Neon kullanıyoruz.

1. [neon.tech](https://neon.tech)'te ücretsiz hesap aç, yeni proje oluştur.
   **Connection string**'i kopyala (`postgresql://...` ile başlar).
2. [render.com](https://render.com)'da GitHub ile giriş yap, **New → Blueprint** seç, bu repoyu bağla.
3. Render `DATABASE_URL` isteyecek: Neon'dan kopyaladığın adresi yapıştır, **Apply**'a bas.
4. Bitince `https://batakhane-xxxx.onrender.com` gibi bir adres verir. Arkadaşlarına bu linki gönder.

Tablolar ilk açılışta kendiliğinden oluşur. `DATABASE_URL` verilmezse veriler `data/batakhane.json`
dosyasına yazılır (sadece kendi bilgisayarında denemek için).

Not: Ücretsiz planda site 15 dakika boş kalınca uyur, ilk açılış 30-60 saniye sürebilir.
Süren oyunlar bellekte tutulur; sunucu yeniden başlarsa yarım kalan oyun silinir, bitmiş oyunlar kalır.
