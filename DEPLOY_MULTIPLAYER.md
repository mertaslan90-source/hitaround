# HITAROUND — Gizli Git + Netlify + Render Çok Oyunculu Yayın Rehberi

Bu rehber, oyunun fikrini gizli tutarak (**Private GitHub deposu**) tüm dünyadan oyuncuların oda kurup hızlı maç atabileceği canlı çok oyunculu sürümü internete açmak içindir.

---

## Adım A — Gizli (Private) GitHub Deposu Oluşturma ve Gönderme

1. GitHub'da (`https://github.com/new`) **Visibility: Private (Gizli)** seçeneğiyle `hitaround` adında boş bir repo oluşturun (README eklemeyin).
2. Bilgisayarınızda terminalde şu komutları çalıştırın:

```bash
cd /Users/mertaslan/.gemini/antigravity/scratch/hitaround
git remote add origin https://github.com/<KULLANICI_ADINIZ>/hitaround.git
git push -u origin main
```

---

## Adım B — Render Üzerinde Ücretsiz Canlı WebSocket Sunucusu (`render.yaml`)

1. `https://dashboard.render.com/blueprints` sayfasına gidin ve **New Blueprint Instance** butonuna tıklayın.
2. GitHub hesabınızdan az önce oluşturduğunuz **gizli `hitaround`** reposunu seçin.
3. Render, repo kökündeki `render.yaml` dosyasını otomatik algılar (`hitaround-server`, Python 3, `/healthz` sağlık kontrolü, `free` plan). **Apply** deyip yayına alın.
4. Oluşan adres (örneğin `https://hitaround-server.onrender.com`) tek başına bile hem oyunu hem canlı WebSocket odalarını çalıştırır!

---

## Adım C — Netlify Projesini (`hitaround`) Aynı Gizli Repoya Bağlama

1. Netlify proje ayarlarınıza gidin: `https://app.netlify.com/projects/hitaround`
2. **Project configuration → Build & deploy → Link repository** üzerinden aynı gizli GitHub reposunu seçin (`publish = public` zaten `netlify.toml` içinde tanımlıdır).
3. Netlify ortam değişkenlerine (`Environment variables`) şunu ekleyin (veya yeni Render URL'nizi asistana iletin, sizin yerinize Netlify MCP üzerinden doğrudan tanımlasın):
   - Anahtar: `MULTIPLAYER_SERVER_URL`
   - Değer: `https://hitaround-server.onrender.com`
4. Sonraki her `git push` işleminde Netlify `public/js/serverConfig.js` dosyasını otomatik güncelleyerek doğrudan Render WebSocket sunucusuna bağlanan ön yüzü yayınlar.
