import { PortalLogin } from '@/components/PortalLogin';

export default function AdminLoginPage() {
  return <PortalLogin portal="admin" seasonalSnow={process.env.PRINTLY_SEASONAL_SNOW === '1'} />;
}
