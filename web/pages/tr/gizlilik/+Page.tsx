import { LegalLayout } from '@/components/layout/LegalLayout';
import { site } from '@/config/site';
import { useCopy } from '@/i18n';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

// Turkish translation of pages/privacy/+Page.tsx, paragraph by paragraph. Change both together.
// Describes the site as deployed: static pages, no form, no API. Update before PUBLIC_ENV__CONTACT_FORM=1.
export default function Page() {
  const { ui } = useCopy();
  const a = site.legalEntity.address;
  return (
    <LegalLayout title="Gizlilik bildirimi" updated="2026-09-30">
      <h2>Veri sorumlusu kim</h2>
      <p>
        {ui.footer.brandOf} Veri sorumlusu: {site.legalEntity.name}, {a.street}, {a.locality}, {a.region}, {a.country}.
        İletişim: {mail}.
      </p>

      <h2>Bu web sitesini ziyaret ettiğinizde</h2>
      <p>
        Bu web sitesi çerez yerleştirmez ve tarayıcınızda hiçbir şey saklamaz. Analitik, reklam ya da izleme kullanmaz.
        Üçüncü taraflardan hiçbir şey yüklemez. Sitede form yoktur.
      </p>
      <p>
        Sayfalar Cloudflare üzerinden sunulur. Cloudflare, sayfaları size ulaştırmak ve siteyi korumak için IP adresiniz
        gibi teknik verileri zorunlu olarak işler. Kendi erişim kayıtlarımızı tutmuyoruz.
      </p>

      <h2>Bize e-posta yazdığınızda</h2>
      <p>
        {mail} adresine yazdığınızda e-posta adresiniz, belirttiyseniz adınız ve yazdıklarınız bize ulaşır. Bunları
        yalnızca size yanıt vermek için kullanırız. E-postalarımız Google Workspace üzerinden çalışır. Google bu
        verileri veri işleyen sıfatıyla bizim adımıza işler. Verileri Türkiye ve Avrupa Birliği dışındaki sunucularda
        saklayabilir ve işleyebilir. E-postanızı yalnızca size yanıt vermek ve talebinizi takip etmek için gereken süre
        boyunca saklar, sonra sileriz.
      </p>
      <p>Verilerinizi satmayız ve pazarlama için kullanmayız.</p>

      <h2>Haklarınız</h2>
      <p>
        Size uygulanan hukuka göre kişisel verilerinize erişme, bunları düzeltme ya da silme hakkınız olabilir.
        Verilerinizin kullanımını kısıtlama, bu kullanıma itiraz etme ve bir veri koruma otoritesine şikâyette bulunma
        hakkınız da olabilir. Bu hakları kullanmak için {mail} adresine yazın.
      </p>

      <h2>Değişiklikler</h2>
      <p>
        Veri işleme biçimimiz değişmeden önce, örneğin bir iletişim formu eklemeden önce, bu bildirimi güncelleriz. Son
        sürümün tarihini bu sayfada gösteririz.
      </p>
    </LegalLayout>
  );
}
