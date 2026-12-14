# HITAROUND — 2v2 Cylindrical Tower Tactical Shooter

**HITAROUND**, telefon ve masaüstü tarayıcılarında yüksek hızda çalışan, 2v2 silindir kule çatışması oyunudur.

## Temel Özellikler
- **Tek Başparmak Kontrolü (One-Thumb)**:
  - Parmağı düşmana doğru sürükle = **Siperden tatlı atağa çıkış & nişan al + ateş et**
  - Parmağı bırak veya geri çek = **Anında sipere dön**
  - Yukarı / aşağı sürükle = **Boru etrafında 360° tur atarak kat değiştir** (tur sırasında iç tarafa geçerken ateşe açık olursun!)
  - Çift dokunma veya alttaki Gadget tuşu = **Gadget kullan**
  - Masaüstü klavye: `W`/`S` (kat turu), `D`/`Boşluk` (çık & ateş et), `F` (gadget) veya fareyle sürükleme.
- **Takım İçi Kat Kuralı**: Aynı katta 2 takım arkadaşı kulenin arkasında güvenle durabilir, ancak iç tarafa bakan ateşe açık ateş noktasında aynı anda sadece 1 kişi durabilir (sıra bekleme mekaniği).
- **14 Katmanlı Dikey İlerleme**:
  - **Dünya (10 Konsept)**: Sarı Taş Kale, Zümrüt Orman, Savaş Gemisi, Liman Kuleleri, Antik Kum Tapınağı, Buzul Zirvesi (soğukta nefes buharı!), Volkanik Rafineri, Neon Metropol, Dev Şelale Barajı, Fırlatma Rampası.
  - **Gökyüzü (2 Konsept)**: Bulut Filosu, Stratosfer İstasyonu.
  - **Galaktik (2 Konsept)**: Ay Yörüngesi ve Derin Uzay Nebulası (**Galaktik Oksijen Tulumu** aktif).
- **Kalıcı Kule Hasar İzleri**: Silahların **VELO** ve **STRENGTH** değerlerine göre kule yüzeylerinde mermi delikleri, çatlaklar, plazma yanıkları ve roket kraterleri kalıcı olarak birikir.
- **Küresel Online Çok Oyunculu & AI**:
  - **Global Hızlı Maç** ile dünyadan oyuncularla eşleşme (boş yerler akıllı AI ile tamamlanır).
  - **Oda Kur / Katıl** ile arkadaş davet linki paylaşma ve her takım yuvasını **AI Bot** veya **Açık Oyuncu** olarak seçebilme.

## Yerel Çalıştırma (Python 3 — Ek Kurulum Gerektirmez)
```bash
python3 server.py
```
Tarayıcıda açın: `http://localhost:8765` (aynı Wi-Fi üzerinden telefonla oynamak için bilgisayarınızın yerel IP adresini `http://<IP>:8765` olarak açabilirsiniz).

## Dünyaya Açma / Deploy (Cloud)
- **Render / Fly.io / Docker**: `Dockerfile` ve `render.yaml` hazırdır (`python3 server.py` veya `npm install && npm start` ile `server.mjs`).
- **Netlify Server**: `netlify.toml` ve `netlify/server/index.mjs` dosyaları WebSocket destekli Netlify Server için hazırdır.
