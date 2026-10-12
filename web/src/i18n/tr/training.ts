import type { Copy } from '..';

export const training: Copy['training'] = {
  meta: {
    title: 'Kurumsal Yapay Zekâ Eğitimi',
    description:
      'Türkçe ve İngilizce kurumsal yapay zekâ okuryazarlığı, iş ekipleri için uygulama ve LLM değerlendirme program önerileri. Katılımcılar, öğrenme çıktıları ve kapsam teklifle belirlenir.',
  },
  hero: {
    eyebrow: 'Kurumsal eğitim',
    title: 'Ekibinizin ihtiyaçlarına göre uygulamalı yapay zekâ eğitimi.',
    lede: 'Ortak bir temel oluşturun, yararlı iş akışlarını deneyin. Çıktıyı sorgulamayı öğrenin. Eğitimi ekibinizin rollerine, mevcut bilgisine ve hedeflerine göre tasarlıyoruz.',
    cta: 'Eğitim teklifi talep edin',
  },
  audiences: {
    title: 'Kimler için tasarlanır',
    items: ['İK ve öğrenme ekipleri', 'Ekip yöneticileri', 'İş ekipleri', 'SaaS ve ürün ekipleri', 'Eğitim kurumları'],
  },
  programs: {
    title: 'Üç program önerisi',
    intro:
      'Bunlar ilk program taslaklarıdır. Müfredat, eğitmen yetkinliği, dil, takvim ve ücret rezervasyondan önce yazılı olarak netleştirilir. İleri teknik eğitimler, uygun uzmanların ya da iş ortaklarının katılımına bağlıdır.',
    labels: {
      audience: 'Kimler için',
      objectives: 'Hedefler',
      format: 'Önerilen biçim',
      outcomes: 'Hedeflenen öğrenme çıktıları',
      deliverables: 'Önerilen materyaller',
    },
    items: [
      {
        title: 'Kurumsal Yapay Zekâ Okuryazarlığı ve Güvenli Kullanım',
        status: 'Öneri · kapsam talebe göre belirlenir',
        audience: 'Ortak bir yapay zekâ temeli oluşturmak isteyen çalışanlar, yöneticiler ve İK/öğrenme ekipleri.',
        objectives:
          'Yaygın yapay zekâ yeteneklerini ve sınırlılıklarını anlamak; hassas bilgileri ve insan kararı gerektiren durumları ayırt etmek.',
        format:
          'Rehberli senaryolarla eğitmen eşliğinde giriş atölyesi. Süre ile çevrim içi ya da yüz yüze eğitim seçimi teklifte belirlenir.',
        outcomes: [
          'Yararlı kullanım alanlarını ve yaygın hata türlerini sade bir dille açıklamak.',
          'Herkese açık ya da kurgusal girdileri seçmek, uzman desteği gerektiren görevi ayırt etmek.',
          'Üretilen yanıtta dayanaksız iddiaları ve eksik bağlamı kontrol etmek.',
        ],
        deliverables: [
          'Katılımcı başvuru rehberi',
          'Senaryo alıştırmaları ve öğrenme kontrolleri',
          'Kurum içi değerlendirme için güvenli kullanım kontrol listesi taslağı',
        ],
      },
      {
        title: 'İş Ekipleri için Uygulamalı Yapay Zekâ',
        status: 'Öneri · kapsam talebe göre belirlenir',
        audience: 'Günlük iş akışlarını keşfeden operasyon, destek, pazarlama ve diğer iş ekipleri.',
        objectives:
          'Görevleri açık adımlara bölmek, istem yazmayı denemek ve yapay zekâ destekli işlere tekrarlanabilir kontroller eklemek.',
        format:
          'Herkese açık ya da kurgusal belgelerle uygulamalı atölye veya kısa eğitim dizisi. Araçlar ve ön koşullar önceden belirlenir.',
        outcomes: [
          'Görev, bağlam ve çıktı biçimi açık olan bir istem yazmak, geliştirmek.',
          'Basit bir kalite kontrol listesiyle çıktıları karşılaştırmak.',
          'İnsan incelemesi ve açık sınırlar içeren bir iş akışını belgelemek.',
        ],
        deliverables: [
          'Yeniden kullanılabilir istem örnekleri',
          'İş akışı çalışma sayfası ve çıktı kontrol listesi',
          'Ekip eylem planı ve kaynak listesi',
        ],
      },
      {
        title: 'LLM Değerlendirmesi ve Sorumlu Yapay Zekâ Temelleri',
        status: 'Öneri · uzman/iş ortağı ile eğitim teyit edilecek',
        audience: 'Değerlendirme kavramlarını keşfeden SaaS, ürün ve teknik eğitim ekipleri.',
        objectives:
          'Değerlendirme sorularını, küçük test kümelerini ve model yanıtlarının sınırlarını anlamak; sorumlu kullanımı uygulamalı inceleme alışkanlıklarına bağlamak.',
        format:
          'Temel kavram semineri ve rehberli değerlendirme alıştırması. Kodlama laboratuvarları ya da modele özgü çalışmalar uygun bir teknik uzman gerektirir. Teyit edilmiş bir eğitim ortağı yoktur.',
        outcomes: [
          'Bir görevi ve çıktısını değerlendirmek için gözlemlenebilir ölçütleri tanımlamak.',
          'Küçük bir temsili test kümesini ve hata kategorilerini tartışmak.',
          'Sınırlılıkları, teknik uzman veya avukat gerektiren soruları belirlemek.',
        ],
        deliverables: [
          'Temsili değerlendirme çalışma sayfası',
          'Değerlendirme ölçütleri taslağı',
          'Öğrenme yol haritası ve uzmanlara yöneltilecek sorular',
        ],
      },
    ],
  },
  approach: {
    title: 'Öğrenmenin nasıl gözlemleneceğini önceden belirleyelim.',
    text: 'Kısa başlangıç soruları, rehberli alıştırmalar ve katılımcı değerlendirmeleriyle öğrenenlerin neleri anladığını ve uygulayabildiğini görebiliriz. Dahil olan etkinlikler ve materyaller teklifte belirlenir.',
    items: [
      'Türkçe ya da İngilizce eğitim',
      'Varsayılan olarak herkese açık ya da kurgusal alıştırma materyali',
      'Katılımcılar, erişilebilirlik ihtiyaçları ve araç erişimi önceden belirlenir',
      'Her yeni kurumsal program için özel teklif',
    ],
  },
  workshop: {
    eyebrow: 'Mevcut kapsamı belirli atölye',
    title: 'Madde 50 ekip atölyesi',
    text: 'Mevcut eğitim atölyemiz; Madde 50 şeffaflık sorularına, sağlayıcı (provider) ve uygulayıcı (deployer) rollerine, temsili senaryolara ve bir eylem planına odaklanır. Aşağıdaki yarım günlük fiyat yalnızca bu atölye içindir.',
    pricingLink: 'Madde 50 hizmet fiyatları',
  },
  limitsTitle: 'Sınırları açık bir eğitim',
  limits:
    'Eğitim amaçlıdır. Program taslakları, doğrulanmış kurumsal sonuçları değil hedeflenen öğrenmeyi anlatır. Hukuki değerlendirme nitelikli bir avukat gerektirir. İleri teknik laboratuvarlar, uygun uzmanlık ve eğitim koşulları teyit edildikten sonra sunulur.',
  final: {
    title: 'Öğrenme ihtiyaçlarınızla başlayın.',
    text: 'Katılımcıları, yaklaşık kişi sayısını, tercih ettiğiniz dili, konuları ve zamanı paylaşın. Kapsamı ve teklifi görüşelim. Bilgi talebi göndermek rezervasyon oluşturmaz.',
    cta: 'Eğitim teklifi talep edin',
  },
};
