import { JsonLd } from '@/components/content/JsonLd';
import { organizationSchema } from '@/lib/structured-data';

export default function Head() {
  return <JsonLd data={organizationSchema()} />;
}
