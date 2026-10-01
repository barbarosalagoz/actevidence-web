import { LegalLayout } from '@/components/layout/LegalLayout';
import { useRoutes } from '@/i18n';

// Turkish translation of pages/cookies/+Page.tsx. Change both together.
export default function Page() {
  const to = useRoutes();
  return (
    <LegalLayout title="Çerezler" updated="2026-09-30">
      <h2>Özet</h2>
      <p>
        Bu web sitesi çerez yerleştirmez. Yerel depolama, oturum depolaması ya da benzeri teknolojiler kullanmaz.
        Analitik, reklam ya da izleme kullanmaz. Üçüncü taraflardan hiçbir şey yüklemez. Onayınızı gerektiren bir şey
        olmadığı için çerez onay penceresi de yoktur.
      </p>
      <h2>Değişiklikler</h2>
      <p>
        Çerez ya da benzeri teknolojiler eklersek önce bu sayfayı güncelleriz. Gereken durumlarda onayınızı isteriz.
      </p>
      <p>
        Kişisel verileri nasıl işlediğimiz hakkında daha fazla bilgi: <a href={to('privacy')}>gizlilik bildirimi</a>.
      </p>
    </LegalLayout>
  );
}
