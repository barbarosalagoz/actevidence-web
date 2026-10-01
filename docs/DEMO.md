# The demo (partner meeting)

One command runs the engine end to end against a fictional shop that lives inside the stack. No
third-party site is touched. `infra/demo.sh` prints seven numbered steps; with `DEMO_PAUSE=1` it waits
for Enter before each one, so the narration below keeps pace. Outputs land in `demo-out/`.

```sh
./infra/dev-secrets.sh                      # once
docker compose -f infra/compose.yml -f infra/compose.engine.yml -f infra/compose.e2e.yml build
docker compose -f infra/compose.yml up -d --wait && ./infra/engine-credential.sh   # once
DEMO_PAUSE=1 ./infra/demo.sh
```

Start the stack before recording (`./infra/demo.sh` once, without the pause), so the recording starts
at the scan and not at a build. What the demo shows exists in the product today; the images on the
test page carry an AI-generated mark in their metadata, and the demo shows them being masked in the
evidence, not read. Reading that mark is roadmap work, and the script says so.

## Script (Turkish, about three minutes, ~25 seconds a step)

**Açılış (adım 1'den önce)**
> ActEvidence, müşteriyle konuşan yapay zekânın AB Yapay Zekâ Yasası Madde 50 kapsamındaki
> şeffaflık yükümlülüğünü, ziyaretçinin gördüğü hâliyle inceler. Şimdi motoru baştan sona, bizim
> kontrolümüzdeki kurgusal bir mağaza sitesinde çalıştıracağım. Gerçek bir siteye dokunulmuyor.

**1. Altyapı**
> Beş parça var: veritabanı, API, tarama işçisi, kum havuzundaki tarayıcı ve çıkış vekili. Tarayıcı
> internete yalnızca bu vekil üzerinden çıkabiliyor; vekil de yalnızca izin verilen adrese.

**2. Test sitesi**
> Bu, demo.test adlı kurgusal bir outdoor mağazası. Sayfada bir sohbet aracı var; asistan adıyla
> selamlıyor ve ilk mesajda yapay zekâ olduğunu söylemiyor. Sayfadaki iki görsel de üretken yapay zekâ
> işareti taşıyor; bunu birazdan göreceğiz.

**3. Onay**
> Bir inceleme talebi kaydedildi. Bir uzman onaylamadan hiçbir sayfa açılmıyor. Onayı veriyorum;
> kayıt denetim günlüğüne düşüyor.

**4. Tarama**
> İşçi siteyi kum havuzundaki tarayıcıda açıyor. Vekil, demo.test'e izin verdi; sohbet aracının
> sağlayıcı adresini ve diğer her şeyi reddetti. Tuzak sunucuya tek bir istek bile ulaşmadı.

**5. Kanıt ve maskeleme**
> Bulgu şu: yapay zekâ asistanı olması muhtemel, ilk mesajda bilgilendirme yok. Asistanın adı her
> yerde "[name]" olarak maskelendi: metinde, kanıtta, ekran görüntüsünde. Görseller de ekran
> görüntüsünde karartıldı. Görsellerdeki yapay zekâ işaretini okumak yol haritamızda; bugün göstermiyoruz.
> Ve dikkat: henüz bir rapor yok. Bir uzman bakmadan müşteriye hiçbir şey yazılmıyor.

**6. Uzman onayı**
> Uzman bulguyu onaylıyor. Rapor yalnızca onaylı bulgulardan oluşturuluyor ve içeriğin SHA-256
> özeti hesaplanıyor. Uzman raporu okuyor, tam olarak okuduğu içeriğin özetiyle onaylıyor ve ayrı bir
> adımda, onay cümlesini yazarak yayımlıyor. Her adım denetim günlüğünde.

**7. Çıktılar**
> Elimizde üç şey var: özetle kilitlenmiş JSON rapor, maskelenmiş ekran görüntüsü ve vekil günlüğü.
> PDF, yalnızca bu onaylı JSON'dan, sabit şablonla, Türkçe ve İngilizce üretiliyor; özet her
> sayfanın altında. Metnin hiçbir yeri bir dil modeli tarafından yazılmıyor.

**Kapanış**
> Özetle: onay olmadan tarama yok, yalıtım olmadan tarayıcı yok, uzman olmadan rapor yok. Hukuki
> görüş, resmî denetim ya da uyum sertifikası değildir; teknik hazırlık incelemesidir.

## Recording on Windows

- **Simplest:** Snipping Tool, `Win+Shift+R`, select the terminal area, microphone on. It saves an MP4;
  Clipchamp (built in) trims it.
- **Better quality:** OBS Studio, a *Window Capture* of Windows Terminal, a microphone source,
  1920×1080 at 30 fps.
- Before recording: terminal font 18 pt, Focus assist on, the stack already running, one dry run.
  Open `demo-out/report-tr.pdf` in a second window for step 7.
