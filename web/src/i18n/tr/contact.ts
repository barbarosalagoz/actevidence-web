import type { Copy } from '..';

// The request form is English-only for now, so the form, error and state strings below are not shown on
// the Turkish page yet. They are translated so the form can be switched on in Turkish later.
export const contact: Copy['contact'] = {
  meta: {
    title: 'İnceleme talep edin',
    description:
      'ActEvidence’ten Madde 50 kapsam kontrolü isteyin ya da ekip atölyesi planlayın. Form kısadır, hassas veri gerekmez.',
    emailDescription:
      'ActEvidence’ten e-postayla Madde 50 kapsam kontrolü isteyin ya da ekip atölyesi planlayın. Hassas veri gerekmez.',
  },
  hero: {
    eyebrow: 'İletişim',
    title: 'İnceleme ya da atölye talep edin.',
    lede: 'Bize yapay zekâ sisteminizi ya da ekibinizi anlatın. E-postayla yanıt veririz. Genellikle netleştirmek için birkaç soru sorar, bir kapsam öneririz.',
  },
  email: {
    title: 'Bize e-posta gönderin',
    text: 'Bize şu adresten yazabilirsiniz:',
    include: 'Şunları yazmanız işimizi kolaylaştırır:',
    items: [
      'Madde 50 incelemesiyle mi, ekip atölyesiyle mi ilgilendiğiniz',
      'şirketiniz ve web sitesi',
      'yapay zekâ ürünü ya da sistemi, kullanıcıların onunla nerede karşılaştığı',
      'hedef pazarlarınız',
      'neyin incelenmesini ya da ele alınmasını istediğinizi anlatan birkaç cümle',
    ],
    sensitive:
      'Lütfen hassas kişisel veri, parola gibi erişim bilgileri ya da kaynak kodu ve şirket içi belgeler gibi gizli teknik materyal göndermeyin.',
  },
  form: {
    legend: 'Talebiniz',
    topic: {
      label: 'Neyle ilgileniyorsunuz?',
      options: [
        { value: 'review', label: 'Madde 50 incelemesi (kapsam kontrolü)' },
        { value: 'workshop', label: 'Ekip atölyesi' },
        { value: 'other', label: 'Başka bir konu' },
      ],
    },
    fields: {
      name: { label: 'Ad soyad', autocomplete: 'name' },
      email: {
        label: 'İş e-postası',
        autocomplete: 'email',
        hint: 'Bu adresi yalnızca talebinizi yanıtlamak için kullanırız.',
      },
      company: { label: 'Şirket', autocomplete: 'organization' },
      website: { label: 'Şirketin web sitesi', autocomplete: 'url', hint: 'Örneğin https://example.com' },
      system: { label: 'Yapay zekâ ürünü ya da sistemi', hint: 'Örneğin “yardım merkezi sohbet asistanı”.' },
      touchpoint: {
        label: 'Kullanıcılar onunla nerede karşılaşıyor?',
        hint: 'Örneğin web sitesindeki sohbet, mobil uygulama, telefon hattı, üründe üretilen görseller.',
      },
      markets: { label: 'Hedef pazarlar', hint: 'Örneğin tüm AB, Almanya ve Fransa, Türkiye ve AB.' },
      message: {
        label: 'Neyin incelenmesini istiyorsunuz?',
        workshopLabel: 'Atölyede hangi konuların ele alınmasını istiyorsunuz?',
        hint: 'Birkaç cümle yeterli.',
      },
      consent: {
        // The privacy notice link follows this text, so the sentence ends before it.
        label: 'ActEvidence’in bu formdaki bilgileri talebimi yanıtlamak için kullanmasını kabul ediyorum. Ayrıntılar:',
      },
    },
    required: 'zorunlu',
    optional: 'atölye ve diğer talepler için isteğe bağlı',
    sensitive:
      'Lütfen hassas kişisel veri, parola gibi erişim bilgileri ya da kaynak kodu ve şirket içi belgeler gibi gizli teknik materyal yazmayın.',
    submit: 'Talebi gönderin',
    sending: 'Gönderiliyor…',
    noscript: 'Bu form, spam koruması için JavaScript gerektirir. Bize e-postayla da yazabilirsiniz:',
  },
  errors: {
    required: 'Bu alan zorunludur.',
    too_short: 'Lütfen biraz daha ayrıntı ekleyin.',
    too_long: 'Bu metin çok uzun. Lütfen kısaltın.',
    invalid_email: 'ad@sirket.com gibi bir e-posta adresi girin.',
    invalid_url: 'example.com gibi bir web sitesi adresi girin.',
    invalid_choice: 'Lütfen seçeneklerden birini seçin.',
    consent_required: 'Lütfen bu bilgileri size yanıt vermek için kullanabileceğimizi onaylayın.',
  },
  states: {
    errorSummary: 'Lütfen işaretlenen alanları kontrol edin.',
    notConfigured: {
      title: 'Bu form henüz bağlı değil',
      text: 'Bilgileriniz doğrulamadan geçti. Ancak hiçbir şey gönderilmedi, hiçbir şey saklanmadı. Lütfen bize e-postayla yazın:',
    },
    rateLimited: {
      title: 'Çok fazla istek',
      text: 'Lütfen bir dakika bekleyip yeniden deneyin ya da bize e-postayla yazın:',
    },
    verification: {
      title: 'Bu gönderimi doğrulayamadık',
      text: 'Lütfen spam kontrolünü tamamlayıp yeniden deneyin. Sorun sürerse bize e-postayla yazın:',
    },
    tooFast: {
      title: 'Çok hızlı oldu',
      text: 'Lütfen bilgilerinizi bir kez gözden geçirin, ardından formu yeniden gönderin.',
    },
    failed: {
      title: 'Bir sorun oluştu',
      text: 'Talebiniz gönderilmedi. Lütfen daha sonra yeniden deneyin ya da bize e-postayla yazın:',
    },
  },
  thanks: {
    meta: { title: 'Talebiniz alındı', description: 'Talebiniz ActEvidence’e iletildi.' },
    title: 'Teşekkürler. Talebiniz bize ulaştı.',
    text: 'Size e-postayla yanıt vereceğiz. Bu arada eklemek istediğiniz bir şey olursa şu adrese yazın:',
    next: 'Beklerken örnek raporu okuyabilirsiniz.',
  },
  aside: {
    title: 'Bundan sonra ne olur',
    items: [
      'Talebinizi okur, e-postayla yanıt veririz.',
      'İnceleme için kapsamı, rol varsayımlarını ve fiyatı öneririz.',
      'Siz onaylamadan hiçbir şey planlanmaz, hiçbir ücret alınmaz.',
    ],
    privacy: 'Bilgilerinizi nasıl kullandığımızı okuyun:',
    privacyLink: 'gizlilik bildirimi',
    preferEmail: 'E-postayı mı tercih edersiniz?',
  },
};
